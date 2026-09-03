import { useState, useCallback, useEffect } from 'react';
import axios from 'axios';
import type { Slot } from '../types';
import { formatSlotTime, formatUTCTime } from '../utils/dateUtils';
import type { LocationConfig } from '../types/config';

import { forceRefreshToken } from '../utils/apiUtils';

export function useNexHealthSlots(config: LocationConfig | null, locationId: string) {
  const [currentMonth, setCurrentMonth] = useState(new Date().getMonth());
  const [currentYear, setCurrentYear] = useState(new Date().getFullYear());
  const [selectedDate, setSelectedDate] = useState<{ day: number, month: number, year: number } | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<Slot | null>(null);
  const [selectedTimezone, setSelectedTimezone] = useState(Intl.DateTimeFormat().resolvedOptions().timeZone);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [loading, setLoading] = useState(false);
  const [slotError, setSlotError] = useState('');
  const [is24HourFormat, setIs24HourFormat] = useState(false);

  const [activeToken, setActiveToken] = useState(config?.providerToken || '');

  useEffect(() => {
    if (config?.providerToken) {
      setActiveToken(config.providerToken);
    }
  }, [config?.providerToken]);

  useEffect(() => {
    if (selectedSlot) {
      localStorage.setItem('pending_ghl_slot', JSON.stringify(selectedSlot));
    }
  }, [selectedSlot]);

  // Attempt to detect the user's timezone based on their IP address on initial load.
  // Falls back to system timezone if the request fails.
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

  // Calculate empty padding days for the calendar grid based on the first day of the month.
  let firstDay = new Date(currentYear, currentMonth, 1).getDay();
  // Convert JS Sunday-start to UI Monday-start (0 = Sunday, 1 = Monday, etc.)
  firstDay = firstDay === 0 ? 6 : firstDay - 1;
  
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

  // Fetches available slots for a specific date across all configured calendars.
  const fetchSlots = useCallback(async (targetDay: number, targetMonth: number, targetYear: number, timezone: string) => {
    if (!config) return;
    
    setLoading(true);
    setSlots([]);
    setSlotError('');

    try {
      const now = new Date();
      const year = targetYear;
      const monthStr = String(targetMonth + 1).padStart(2, '0');
      const dayStr = String(targetDay).padStart(2, '0');
      const slotMap: Record<string, { count: number; providerIds: string[] }> = {};
      
      if (config.availabilityProvider === 'GHL') {
        // TODO: Implement GHL Slot Fetching
        // Loop through config.providerCalendarMappings and fetch from GHL API using ghlCalendarId
        console.warn('GHL slot fetching is not yet implemented.');
      } else {
        const authToken = `Bearer ${config.providerToken}`;

        // Fetch available slots from NexHealth for each provider in the waterfall
        // Using targetDoctorIds as requested by the user, falling back to mappings
        const providerIds = config.targetDoctorIds && config.targetDoctorIds.length > 0 
          ? config.targetDoctorIds 
          : config.providerCalendarMappings.map(m => m.pmsOperatorId);
        
        // Helper to fetch from NexHealth, so we can retry on 401
        const attemptFetch = async (token: string) => {
          await Promise.all(
            providerIds.map(async (providerId: string) => {
              try {
                // NexHealth GET /available_slots
                const response = await axios.get(`https://nexhealth.info/available_slots`, {
                  params: {
                    subdomain: config.subDomain,
                    start_date: `${year}-${monthStr}-${dayStr}`,
                    days: 1,
                    'lids[]': config.institutionId,
                    'pids[]': providerId
                  },
                  headers: {
                    Authorization: `Bearer ${token}`,
                    Accept: 'application/json',
                    'Nex-Api-Version': 'v3.0.0'
                  }
                });

                const data = response.data?.data || response.data || [];
                
                if (Array.isArray(data)) {
                  data.forEach((locationData: any) => {
                    if (locationData.slots && Array.isArray(locationData.slots)) {
                      locationData.slots.forEach((slot: any) => {
                        const slotIso = slot.time;
                        if (typeof slotIso === 'string') {
                          if (!slotMap[slotIso]) {
                            slotMap[slotIso] = { count: 0, providerIds: [] };
                          }
                          slotMap[slotIso].count++;
                          slotMap[slotIso].providerIds.push(providerId);
                        }
                      });
                    }
                  });
                }
              } catch (err: any) {
                if (err.response?.status === 401) {
                  throw err; // Escalate 401 so the outer block can catch it and refresh
                }
                console.warn(`Failed to fetch slots for provider ${providerId}`, err);
              }
            })
          );
        };

        try {
          await attemptFetch(activeToken);
        } catch (fetchErr: any) {
          if (fetchErr.response?.status === 401 && locationId) {
            console.warn('[NexHealth Slots] Token expired. Attempting refresh...');
            // Refresh token
            const freshConfig = await forceRefreshToken(locationId);
            if (freshConfig && freshConfig.providerToken) {
              setActiveToken(freshConfig.providerToken);
              console.log('[NexHealth Slots] Token refreshed. Retrying slots fetch...');
              // Retry with fresh token
              await attemptFetch(freshConfig.providerToken);
            } else {
              throw fetchErr;
            }
          } else {
            throw fetchErr;
          }
        }
      } // End NexHealth else block

      // Format, filter, and sort the aggregated slots.
      // Removes any slots that are in the past relative to the exact current time.
      const formattedSlots = Object.entries(slotMap)
        .map(([iso, meta]: [string, any]) => {
          if (new Date(iso) <= now) return null;
          return {
            iso,
            display: formatSlotTime(iso, timezone, is24HourFormat),
            utcTime: formatUTCTime(iso),
            count: meta.count || 1,
            providerIds: meta.providerIds, // Keep all available providers for waterfall booking
            providerId: meta.providerIds[0] // Kept for backwards compatibility
          };
        })
        .filter(Boolean)
        .sort((a, b) => new Date(a!.iso).getTime() - new Date(b!.iso).getTime()) as Slot[];
        
      setSlots(formattedSlots);
      
    } catch (error: any) {
      console.error('[Slot Fetch Error]', {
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
    } finally {
      setLoading(false);
    }
  }, [config]);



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
