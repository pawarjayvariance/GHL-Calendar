import { useState, useCallback, useEffect } from 'react';
import axios from 'axios';
import type { Slot } from '../types';
import { convertLocalToUTC, formatSlotTime, formatUTCTime } from '../utils/dateUtils';
import { fetchConfigWithRetry } from '../utils/apiUtils';

// Using relative paths to hit Vite proxy

export function useSlots(locationId: string) {
  const [currentMonth, setCurrentMonth] = useState(new Date().getMonth());
  const [currentYear, setCurrentYear] = useState(new Date().getFullYear());
  const [selectedDate, setSelectedDate] = useState<{ day: number, month: number, year: number } | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<Slot | null>(null);
  const [selectedTimezone, setSelectedTimezone] = useState(Intl.DateTimeFormat().resolvedOptions().timeZone);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [loading, setLoading] = useState(false);
  const [slotError, setSlotError] = useState('');
  const [is24HourFormat, setIs24HourFormat] = useState(false);

  // Save selected slot to localStorage for redirect hack
  useEffect(() => {
    if (selectedSlot) {
      localStorage.setItem('pending_ghl_slot', JSON.stringify(selectedSlot));
    }
  }, [selectedSlot]);

  // IP-based timezone detection on mount
  useEffect(() => {
    let isMounted = true;
    const fetchIpTimezone = async () => {
      try {
        const response = await fetch('https://ipapi.co/timezone/');
        if (!response.ok) return;
        const tzText = await response.text();
        if (isMounted && tzText && tzText.includes('/')) {
          setSelectedTimezone(tzText.trim());
        }
      } catch (err) {
        console.warn('IP timezone detection failed, keeping system timezone', err);
      }
    };
    fetchIpTimezone();
    return () => { isMounted = false; };
  }, []);

  // Calendar calculations
  const firstDay = new Date(currentYear, currentMonth, 1).getDay();
  const blankDays = Array.from({ length: firstDay });
  const totalDays = new Date(currentYear, currentMonth + 1, 0).getDate();
  const daysInMonth = Array.from({ length: totalDays }, (_, i) => i + 1);

  const changeMonth = (step: number) => {
    let newMonth = currentMonth + step;
    let newYear = currentYear;
    
    if (newMonth > 11) {
      newMonth = 0;
      newYear++;
    } else if (newMonth < 0) {
      newMonth = 11;
      newYear--;
    }
    
    setCurrentMonth(newMonth);
    setCurrentYear(newYear);
    // Intentionally not resetting selectedDate, selectedSlot, or slots
    // so the slot list remains visible when changing calendar months
  };

  const isPastDate = (day: number) => {
    const date = new Date(currentYear, currentMonth, day);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    date.setHours(0, 0, 0, 0);
    return date < today;
  };

  const isToday = (day: number) => {
    const today = new Date();
    return (
      day === today.getDate() &&
      currentMonth === today.getMonth() &&
      currentYear === today.getFullYear()
    );
  };

  const fetchSlots = useCallback(async (targetDay: number, targetMonth: number, targetYear: number, timezone: string) => {
    setLoading(true);
    setSlots([]);
    setSlotError('');

    try {
      const now = new Date();
      const today = new Date();
      const isTargetToday = targetDay === today.getDate() && targetMonth === today.getMonth() && targetYear === today.getFullYear();

      let startHour = 6, startMin = 0, startSec = 0;
      if (isTargetToday) {
        const nowInTZ = new Date(now.toLocaleString('en-US', { timeZone: timezone }));
        startHour = nowInTZ.getHours();
        startMin = nowInTZ.getMinutes();
        startSec = nowInTZ.getSeconds();
      }

      const year = targetYear;
      const monthStr = String(targetMonth + 1).padStart(2, '0');
      const dayStr = String(targetDay).padStart(2, '0');
      
      const startTimeStr = `${String(startHour).padStart(2, '0')}:${String(startMin).padStart(2, '0')}:${String(startSec).padStart(2, '0')}`;
      const endTimeStr = `23:59:59`;
      
      const startUTCDate = convertLocalToUTC(`${monthStr}/${dayStr}/${year}`, startTimeStr, timezone);
      const endUTCDate = convertLocalToUTC(`${monthStr}/${dayStr}/${year}`, endTimeStr, timezone);
      
      const startMs = startUTCDate.getTime();
      const endMs = endUTCDate.getTime();

      // 1. Fetch config from .NET API
      const { ghlToken, targetCalendarIds } = await fetchConfigWithRetry(locationId);

      // 2. Parallel fetch for all target calendar IDs directly to GHL
      const slotMap: Record<string, { count: number; calendarIds: string[] }> = {};
      
      await Promise.all(
        targetCalendarIds.map(async (calId: string) => {
          try {
            const response = await axios.get(`https://services.leadconnectorhq.com/calendars/${calId}/free-slots`, {
              params: {
                startDate: startMs,
                endDate: endMs,
                timezone: timezone
              },
              headers: {
                Authorization: `Bearer ${ghlToken}`,
                Version: '2021-07-28'
              }
            });

            const datesObj = response.data;
            Object.keys(datesObj).forEach((dateKey) => {
              if (dateKey === 'traceId') return;
              const dayData = datesObj[dateKey];
              if (dayData.slots && Array.isArray(dayData.slots)) {
                dayData.slots.forEach((slotIso: string) => {
                  if (!slotMap[slotIso]) {
                    slotMap[slotIso] = { count: 0, calendarIds: [] };
                  }
                  slotMap[slotIso].count++;
                  slotMap[slotIso].calendarIds.push(calId);
                });
              }
            });
          } catch (err) {
            console.warn(`Failed to fetch slots for calendar ${calId}`, err);
          }
        })
      );

      // 3. Format the merged slots
      const formattedSlots = Object.entries(slotMap)
        .map(([iso, meta]: [string, any]) => {
          if (new Date(iso) <= now) return null;
          return {
            iso,
            display: formatSlotTime(iso, timezone, is24HourFormat),
            utcTime: formatUTCTime(iso),
            count: meta.count || 1
          };
        })
        .filter(Boolean)
        .sort((a, b) => new Date(a!.iso).getTime() - new Date(b!.iso).getTime()) as Slot[];
        
      setSlots(formattedSlots);
      
    } catch (error: any) {
      console.error('[Slot Fetch Error]', {
        locationId,
        status: error.response?.status,
        message: error.message,
        data: error.response?.data
      });
      
      // User-friendly messages (technical details are logged above for developers)
      if (!error.response || error.message === 'Network Error') {
        setSlotError('We\'re having trouble connecting right now. Please check your internet and try again.');
      } else if (error.response?.status === 404) {
        setSlotError('We\'re unable to load available appointments right now. Please try again shortly or contact the clinic directly.');
      } else if (error.response?.status === 401 || error.response?.status === 403) {
        setSlotError('Something went wrong on our end. Please try again later or contact the clinic directly.');
      } else {
        setSlotError('We couldn\'t load available times right now. Please try again in a moment.');
      }
    } finally {
      setLoading(false);
    }
  }, [locationId]);



  const selectDate = (day: number) => {
    if (isPastDate(day)) return;
    setSelectedDate({ day, month: currentMonth, year: currentYear });
    setSelectedSlot(null);
    fetchSlots(day, currentMonth, currentYear, selectedTimezone);
  };

  const handleTimezoneChange = (tz: string) => {
    setSelectedTimezone(tz);
    if (selectedDate) {
      fetchSlots(selectedDate.day, selectedDate.month, selectedDate.year, tz);
    }
  };

  return {
    currentMonth,
    currentYear,
    selectedDate,
    selectedSlot,
    setSelectedSlot,
    selectedTimezone,
    handleTimezoneChange,
    is24HourFormat,
    setIs24HourFormat,
    slots,
    loading,
    blankDays,
    daysInMonth,
    changeMonth,
    isPastDate,
    isToday,
    selectDate,
    slotError
  };
}
