import { useState, useCallback, useEffect, useRef } from 'react';
import { PENDING_SLOT_KEY, PENDING_TIMEZONE_KEY, clearPendingBooking, isReturningFromForm } from '../utils/pendingBooking';
import axios from 'axios';
import type { Slot } from '../types';
import {
  formatSlotTime,
  formatUTCTime,
  buildContinuousWindows,
  isSlotAvailableInWindows,
  type TimeWindow
} from '../utils/dateUtils';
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
    if (!config) return;
    
    setLoading(true);
    setSlots([]);
    setSlotError('');

    try {
      const now = new Date();
      const year = targetYear;
      const slotMap: Record<string, { count: number; duration?: number; providerIds: string[]; operatoryIds: string[] }> = {};
      
      const ghlToken = config.ghlToken;
      const targetCalendarIds = config.providerCalendarMappings?.map((m) => m.ghlCalendarId).filter(Boolean) || [];
      const baseUrl = 'https://services.leadconnectorhq.com';
      const ghlCalendarWindows: Record<string, TimeWindow[]> = {};
      const ghlCalendarTimestamps: Record<string, number[]> = {};
      const allGhlSlotIsos: string[] = [];

      // Widen the GHL search window (+/- 24 hours around target date in UTC)
      // so cross-timezone queries (e.g. IST user viewing a US clinic) are never cut off.
      const targetDayUtcMs = Date.UTC(year, targetMonth, targetDay, 12, 0, 0);
      const queryStartMs = targetDayUtcMs - 48 * 60 * 60 * 1000;
      const queryEndMs = targetDayUtcMs + 48 * 60 * 60 * 1000;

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
          const [nexhealthResponse] = await Promise.all([
            (async () => {
              const params = new URLSearchParams();
              params.append('subdomain', config.subDomain || '');
              const prevDay = new Date(year, targetMonth, targetDay - 1);
              const pYear = prevDay.getFullYear();
              const pMonth = String(prevDay.getMonth() + 1).padStart(2, '0');
              const pDay = String(prevDay.getDate()).padStart(2, '0');

              params.append('start_date', `${pYear}-${pMonth}-${pDay}`);
              params.append('days', '3');
              if (config.nexhealthLocationId) {
                params.append('lids[]', config.nexhealthLocationId);
              }
              providerIds.forEach((id: string) => {
                if (id) params.append('pids[]', id);
              });
              
              const operatoryIds = config.providerCalendarMappings?.map(m => m.pmsOperatorId) || [];
              operatoryIds.forEach((id: string) => {
                if (id) params.append('operatory_ids[]', id);
              });

              params.append('slot_length', String(config.slot_length || config.slotLength || 45));

              return axios.get(`https://nexhealth.info/available_slots`, {
                params,
                headers: {
                  Authorization: authToken,
                  Accept: 'application/json',
                  'Nex-Api-Version': 'v3.0.0'
                },
                // @ts-ignore
                locationContext: { locationId: config.ghlLocationId, provider: config.availabilityProvider }
              });
            })(),
            
            (async () => {
              if (!ghlToken || targetCalendarIds.length === 0) return;
              
              await Promise.all(
                targetCalendarIds.map(async (calId) => {
                  if (!calId) return;
                  try {
                    const response = await axios.get(`${baseUrl}/calendars/${calId}/free-slots`, {
                      params: {
                        startDate: queryStartMs,
                        endDate: queryEndMs,
                        timezone: 'UTC'
                      },
                      headers: {
                        Authorization: `Bearer ${ghlToken}`,
                        Version: '2021-07-28'
                      },
                      // @ts-ignore
                      locationContext: { locationId: config.ghlLocationId, provider: config.availabilityProvider }
                    });

                    const calendarSlotIsos: string[] = [];
                    // Recursively extract all slot ISO strings from GHL response safely
                    const extractSlots = (obj: any) => {
                      if (!obj) return;
                      if (Array.isArray(obj)) {
                        obj.forEach((s) => {
                          if (typeof s === 'string') {
                            calendarSlotIsos.push(s);
                            allGhlSlotIsos.push(s);
                          } else if (typeof s === 'object') {
                            extractSlots(s);
                          }
                        });
                      } else if (typeof obj === 'object') {
                        Object.values(obj).forEach((val) => extractSlots(val));
                      }
                    };
                    extractSlots(response.data);
                    
                    ghlCalendarTimestamps[calId] = calendarSlotIsos.map(iso => new Date(iso).getTime());
                    ghlCalendarWindows[calId] = buildContinuousWindows(calendarSlotIsos);
                  } catch (err) {
                    console.warn(`Failed to fetch GHL slots for calendar ${calId}`, err);
                    throw new Error('GHL_API_FAILURE');
                  }
                })
              );
            })()
          ]);

          const data = nexhealthResponse.data?.data || nexhealthResponse.data || [];

          console.log('[NexHealth Slots] Raw response locations count:', data?.length || 0);
          console.log('[GHL Free Slots] Total slots returned by GHL:', allGhlSlotIsos.length);
          
          if (Array.isArray(data)) {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            data.forEach((locationData: any) => {
              if (locationData.slots && Array.isArray(locationData.slots)) {
                console.log('[NexHealth Slots] Slots for location:', locationData.slots.length);
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                locationData.slots.forEach((slot: any) => {
                  const slotIso = slot.time;
                  const opId = slot.operatory_id || slot.operatoryId;
                  const providerId = slot.provider_id || slot.providerId || providerIds[0];

                  if (typeof slotIso === 'string') {
                    const nexTimeMs = new Date(slotIso).getTime();
                    const hasGhlIntegration = Boolean(ghlToken && targetCalendarIds.length > 0);
                    const slotDurationMinutes = Number(
                      slot.duration || slot.length || slot.slot_length || config.slot_length || config.slotLength || 45
                    );

                    let isAvailableInGhl = true;
                    if (hasGhlIntegration) {
                      if (isNaN(nexTimeMs)) {
                        isAvailableInGhl = false;
                      } else {
                        // Find candidate GHL calendars mapped to this operatory or provider
                        const candidateCalIds: string[] = [];
                        config.providerCalendarMappings?.forEach((m) => {
                          if (
                            (opId && String(m.pmsOperatorId) === String(opId)) ||
                            (providerId && String(m.pmsOperatorId) === String(providerId))
                          ) {
                            if (m.ghlCalendarId && !candidateCalIds.includes(m.ghlCalendarId)) {
                              candidateCalIds.push(m.ghlCalendarId);
                            }
                          }
                        });

                        // No mapping for this slot: check every configured calendar.
                        const calIdsToCheck = candidateCalIds.length > 0 ? candidateCalIds : targetCalendarIds;

                        // GHL and NexHealth build their slot grids from different start points
                        // (e.g. GHL 1:30/2:15 vs NexHealth 1:15/2:00), so start times often differ even when GHL is free.
                        // Show the slot if GHL offers the same start time, or if the whole slot fits inside
                        // one calendar's continuous free time. Calendars are checked one at a time so free time
                        // from different calendars is never combined. If GHL returned no free slots, nothing matches.
                        isAvailableInGhl = calIdsToCheck.some((calId) => {
                          const exactMatch = (ghlCalendarTimestamps[calId] || []).some(
                            (t) => Math.abs(t - nexTimeMs) < 60000
                          );
                          return exactMatch || isSlotAvailableInWindows(
                            nexTimeMs,
                            slotDurationMinutes,
                            ghlCalendarWindows[calId] || []
                          );
                        });
                      }
                    }

                    if (isAvailableInGhl) {
                      if (!slotMap[slotIso]) {
                        slotMap[slotIso] = { count: 0, duration: slotDurationMinutes, providerIds: [], operatoryIds: [] };
                      }
                      slotMap[slotIso].count++;
                      slotMap[slotIso].providerIds.push(String(providerId));
                      if (opId) {
                        slotMap[slotIso].operatoryIds.push(String(opId));
                      }
                    }
                  }
                });
              }
            });
          }
        } catch (err: unknown) {
          if (err instanceof Error && err.message === 'GHL_API_FAILURE') {
            throw err;
          }
          console.warn(`Failed to fetch slots for providers`, err);
        }
      } // End NexHealth else block

      // Format, filter, and sort the aggregated slots.
      // Removes any slots that are in the past relative to the exact current time.
      const formattedSlots = Object.entries(slotMap)
        .map(([iso, meta]): Slot | null => {
          if (new Date(iso) <= now) return null;
          
          // Strict Timezone Date filtering:
          // Ensure the slot's actual date in the selected timezone matches the user's selected calendar date
          const slotDateParts = new Intl.DateTimeFormat('en-US', {
            year: 'numeric',
            month: 'numeric',
            day: 'numeric',
            timeZone: timezone
          }).formatToParts(new Date(iso));
          
          const sMonth = Number(slotDateParts.find(p => p.type === 'month')?.value);
          const sDay = Number(slotDateParts.find(p => p.type === 'day')?.value);
          const sYear = Number(slotDateParts.find(p => p.type === 'year')?.value);
          
          if (sYear !== year || sMonth !== targetMonth + 1 || sDay !== targetDay) {
            return null; // Slot falls on a different day in the user's selected timezone
          }

          return {
            iso,
            display: formatSlotTime(iso, timezone, is24HourFormat),
            utcTime: formatUTCTime(iso),
            count: meta.count || 1,
            duration: meta.duration,
            providerIds: meta.providerIds,
            operatoryIds: meta.operatoryIds,
            providerId: meta.providerIds[0]
          };
        })
        .filter((s): s is Slot => s !== null)
        .sort((a, b) => new Date(a.iso).getTime() - new Date(b.iso).getTime());
        
      console.log('[Slot Aggregation] Formatted valid slots count:', formattedSlots.length);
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

