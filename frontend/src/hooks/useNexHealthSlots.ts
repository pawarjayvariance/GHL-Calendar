import { useState, useCallback, useEffect } from 'react';
import axios from 'axios';
import type { Slot } from '../types';
import { formatSlotTime, formatUTCTime } from '../utils/dateUtils';
import type { LocationConfig } from '../types/config';
import { useCalendarState } from './useCalendarState';

export function useNexHealthSlots(config: LocationConfig | null, _locationId: string) {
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

  useEffect(() => {
    if (selectedSlot) {
      localStorage.setItem('pending_ghl_slot', JSON.stringify(selectedSlot));
    } else {
      localStorage.removeItem('pending_ghl_slot');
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
  }, [setSelectedTimezone]);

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
      const slotMap: Record<string, { count: number; providerIds: string[]; operatoryIds: string[] }> = {};
      
      if (config.availabilityProvider === 'GHL') {
        // TODO: Implement GHL Slot Fetching
        // Loop through config.providerCalendarMappings and fetch from GHL API using ghlCalendarId
        console.warn('GHL slot fetching is not yet implemented.');
      } else {
        const authToken = `Bearer ${config.nexhealthToken}`;

        // Fetch available slots from NexHealth for all providers at once
        const providerIds = config.targetDoctorIds && config.targetDoctorIds.length > 0 
          ? config.targetDoctorIds 
          : config.providerCalendarMappings.map(m => m.pmsOperatorId);
        
        try {
          const params = new URLSearchParams();
          params.append('subdomain', config.subDomain || '');
          params.append('start_date', `${year}-${monthStr}-${dayStr}`);
          params.append('days', '1');
          if (config.nexhealthLocationId) {
            params.append('lids[]', config.nexhealthLocationId);
          }
          providerIds.forEach((id: string) => {
            params.append('pids[]', id);
          });
          
          const operatoryIds = config.providerCalendarMappings?.map(m => m.pmsOperatorId) || [];
          operatoryIds.forEach((id: string) => {
            if (id) {
              params.append('operatory_ids[]', id);
            }
          });

          params.append('slot_length', String(config.slotLength || 45));

          // NexHealth GET /available_slots
          const response = await axios.get(`https://nexhealth.info/available_slots`, {
            params,
            headers: {
              Authorization: authToken,
              Accept: 'application/json',
              'Nex-Api-Version': 'v3.0.0'
            },
            // @ts-ignore
            locationContext: { locationId: config.ghlLocationId, provider: config.availabilityProvider }
          });

          const data = response.data?.data || response.data || [];
          
          if (Array.isArray(data)) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            data.forEach((locationData: any) => {
              if (locationData.slots && Array.isArray(locationData.slots)) {
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                locationData.slots.forEach((slot: any) => {
                  const slotIso = slot.time;
                  const opId = slot.operatory_id || slot.operatoryId;
                  const providerId = slot.provider_id || slot.providerId || providerIds[0];

                  if (typeof slotIso === 'string') {
                    if (!slotMap[slotIso]) {
                      slotMap[slotIso] = { count: 0, providerIds: [], operatoryIds: [] };
                    }
                    slotMap[slotIso].count++;
                    slotMap[slotIso].providerIds.push(String(providerId));
                    if (opId) {
                      slotMap[slotIso].operatoryIds.push(String(opId));
                    }
                  }
                });
              }
            });
          }
        } catch (err: unknown) {
          console.warn(`Failed to fetch slots for providers`, err);
        }
      } // End NexHealth else block

      // Format, filter, and sort the aggregated slots.
      // Removes any slots that are in the past relative to the exact current time.
      const formattedSlots = Object.entries(slotMap)
        .map(([iso, meta]): Slot | null => {
          if (new Date(iso) <= now) return null;
          return {
            iso,
            display: formatSlotTime(iso, timezone, is24HourFormat),
            utcTime: formatUTCTime(iso),
            count: meta.count || 1,
            providerIds: meta.providerIds,
            operatoryIds: meta.operatoryIds,
            providerId: meta.providerIds[0]
          };
        })
        .filter((s): s is Slot => s !== null)
        .sort((a, b) => new Date(a.iso).getTime() - new Date(b.iso).getTime());
        
      setSlots(formattedSlots);
      
    } catch (error: unknown) {
      if (axios.isAxiosError(error)) {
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
      } else {
        setSlotError('An unexpected error occurred. Please try again in a moment.');
      }
    } finally {
      setLoading(false);
    }
  }, [config, is24HourFormat]); // Dependencies explicitly declared to avoid stale closures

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
    ...calendarState,
    slots,
    loading,
    selectDate,
    handleTimezoneChange,
    slotError
  };
}

