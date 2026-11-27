import { useState, useCallback, useEffect, useRef } from 'react';
import { PENDING_SLOT_KEY, PENDING_TIMEZONE_KEY, clearPendingBooking, isReturningFromForm } from '../utils/pendingBooking';
import axios from 'axios';
import type { Slot, GHLFreeSlotsResponse } from '../types';
import type { LocationConfig } from '../types/config';
import { convertLocalToUTC, formatSlotTime, formatUTCTime } from '../utils/dateUtils';
import { useCalendarState } from './useCalendarState';

export function useGhlSlots(config: LocationConfig, locationId: string) {
  const calendarState = useCalendarState();
  const {
    currentMonth,
    currentYear,
    selectedDate,
    setSelectedDate,
    selectedSlot,
    setSelectedSlot,
    selectedTimezone,
    setSelectedTimezone,
    is24HourFormat,
    isPastDate
  } = calendarState;

  const [slots, setSlots] = useState<Slot[]>([]);
  const [loading, setLoading] = useState(false);
  const [slotError, setSlotError] = useState('');

  // Save the chosen slot and timezone so they can be restored after the GHL form redirect reloads the page.
  // Clear them when the patient deselects the slot (Go Back / Book Another Appointment), but not on first
  // mount: on the redirect reload selectedSlot starts as null, and clearing then would wipe the slot
  // before the flow reads it.
  const hadSlotRef = useRef(false);
  useEffect(() => {
    if (selectedSlot) {
      hadSlotRef.current = true;
      localStorage.setItem(PENDING_SLOT_KEY, JSON.stringify(selectedSlot));
      localStorage.setItem(PENDING_TIMEZONE_KEY, selectedTimezone);
    } else if (hadSlotRef.current) {
      hadSlotRef.current = false;
      clearPendingBooking();
    }
  }, [selectedSlot, selectedTimezone]);

  // Attempt to detect the user's timezone based on their IP address on initial load.
  // Falls back to system timezone if the request fails.
  // Skipped when returning from the GHL form, so it can't overwrite the timezone the patient picked.
  const [returningFromForm] = useState(isReturningFromForm);
  // True once the timezone is final (IP check done, failed, timed out, or skipped), so today's
  // slots can be loaded in the right timezone.
  const [timezoneReady, setTimezoneReady] = useState(returningFromForm);
  useEffect(() => {
    if (returningFromForm) return;

    let isMounted = true;
    const controller = new AbortController();
    // Don't keep the patient waiting on a slow IP lookup.
    const timeout = setTimeout(() => controller.abort(), 3000);
    const fetchIpTimezone = async () => {
      try {
        const response = await fetch('https://ipapi.co/timezone/', { signal: controller.signal });
        if (!response.ok) return;
        const tzText = await response.text();
        if (isMounted && tzText && tzText.includes('/')) {
          setSelectedTimezone(tzText.trim());
        }
      } catch (err) {
        console.warn('IP timezone detection failed, keeping system timezone', err);
      } finally {
        clearTimeout(timeout);
        if (isMounted) setTimezoneReady(true);
      }
    };
    fetchIpTimezone();
    return () => {
      isMounted = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [setSelectedTimezone, returningFromForm]);

  // Fetches available slots for a specific date across all configured calendars.
  const fetchSlots = useCallback(async (targetDay: number, targetMonth: number, targetYear: number, timezone: string) => {
    setLoading(true);
    setSlots([]);
    setSlotError('');

    try {
      const now = new Date();
      const today = new Date();
      const isTargetToday = targetDay === today.getDate() && targetMonth === today.getMonth() && targetYear === today.getFullYear();

      // If searching for slots today, restrict the start time to the current hour/minute
      // so users cannot book slots that have already passed earlier in the day.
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

      const ghlToken = config.ghlToken;
      const targetCalendarIds = config.providerCalendarMappings?.map((m) => m.ghlCalendarId) || [];
      const baseUrl = 'https://services.leadconnectorhq.com';

      const slotMap: Record<string, { count: number; calendarIds: string[] }> = {};
      
      // Fetch available slots from all configured calendars concurrently.
      // This merges availability from multiple staff members or resources into a single view.
      await Promise.all(
        targetCalendarIds.map(async (calId: string) => {
          try {
            const response = await axios.get<GHLFreeSlotsResponse>(`${baseUrl}/calendars/${calId}/free-slots`, {
              params: {
                startDate: startMs,
                endDate: endMs,
                timezone: timezone
              },
              headers: {
                Authorization: `Bearer ${ghlToken}`,
                Version: '2021-07-28'
              },
              // @ts-ignore
              locationContext: { locationId, provider: config.availabilityProvider }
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

      // Format, filter, and sort the aggregated slots.
      // Removes any slots that are in the past relative to the exact current time.
      const formattedSlots = Object.entries(slotMap)
        .map(([iso, meta]) => {
          if (new Date(iso) <= now) return null;
          return {
            iso,
            display: formatSlotTime(iso, timezone, is24HourFormat),
            utcTime: formatUTCTime(iso),
            count: meta.count || 1
          };
        })
        .filter((s): s is Slot => s !== null)
        .sort((a, b) => new Date(a.iso).getTime() - new Date(b.iso).getTime());
        
      setSlots(formattedSlots);
      
    } catch (error: unknown) {
      if (axios.isAxiosError(error)) {
        console.error('[Slot Fetch Error]', {
          locationId,
          status: error.response?.status,
          message: error.message,
          data: error.response?.data
        });
        
        if (!error.response || error.message === 'Network Error') {
          setSlotError('We\'re having trouble connecting right now. Please check your internet and try again.');
        } else if (error.response?.status === 404) {
          setSlotError('We\'re unable to load available appointments right now. Please try again shortly or contact the clinic directly.');
        } else if (error.response?.status === 401 || error.response?.status === 403) {
          setSlotError('Something went wrong on our end. Please try again later or contact the clinic directly.');
        } else {
          setSlotError('We couldn\'t load available times right now. Please try again in a moment.');
        }
      } else {
        setSlotError('An unexpected error occurred. Please try again in a moment.');
      }
    } finally {
      setLoading(false);
    }
  }, [config, locationId, is24HourFormat]); // Dependencies explicitly declared to avoid stale closures

  const selectDate = (day: number) => {
    if (isPastDate(day)) return;
    setSelectedDate({ day, month: currentMonth, year: currentYear });
    setSelectedSlot(null);
    fetchSlots(day, currentMonth, currentYear, selectedTimezone);
  };

  // Select today's date (switching the calendar to the current month) and load today's slots.
  const selectToday = () => {
    const today = new Date();
    const day = today.getDate();
    const month = today.getMonth();
    const year = today.getFullYear();
    calendarState.setCurrentMonth(month);
    calendarState.setCurrentYear(year);
    setSelectedDate({ day, month, year });
    setSelectedSlot(null);
    fetchSlots(day, month, year, selectedTimezone);
  };

  const handleTimezoneChange = (tz: string) => {
    setSelectedTimezone(tz);
    if (selectedDate) {
      fetchSlots(selectedDate.day, selectedDate.month, selectedDate.year, tz);
    }
  };

  return {
    ...calendarState,
    slots,
    loading,
    selectDate,
    selectToday,
    handleTimezoneChange,
    slotError,
    timezoneReady,
    returningFromForm
  };
}
