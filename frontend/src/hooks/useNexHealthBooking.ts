import { useState } from 'react';
import axios from 'axios';
import type { Slot, GHLContactResponse } from '../types';
import type { LocationConfig } from '../types/config';
import { buildContinuousWindows, isSlotAvailableInWindows } from '../utils/dateUtils';
import { clearPendingBooking } from '../utils/pendingBooking';

export function useNexHealthBooking(selectedSlot: Slot | null, config: LocationConfig, onSuccess: () => void) {
  const [submitting, setSubmitting] = useState(false);
  const [bookedEmail, setBookedEmail] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [view, setView] = useState<'calendar' | 'form' | 'success'>('calendar');
  const [formId, setFormId] = useState<string>('');

  const goToForm = () => {
    if (!selectedSlot) return;
    
    setErrorMsg('');
    
    try {
      if (config && config.ghlCustomFormId) {
        setFormId(config.ghlCustomFormId);
      } else {
        setFormId('');
      }
    } catch (e) {
      setFormId('');
    }

    setView('form');
  };

  const resetBooking = () => {
    setView('calendar');
    setErrorMsg('');
  };

  const submitBooking = async (
    e?: React.FormEvent,
    overrideData?: { name: string; email: string; phone: string },
    overrideSlot?: Slot | null
  ) => {
    if (e && e.preventDefault) {
      e.preventDefault();
    }
    
    let activeSlot = overrideSlot || selectedSlot;
    
    // Fallback to localStorage if state was lost (e.g., page refresh)
    if (!activeSlot) {
      const stored = localStorage.getItem('pending_ghl_slot');
      if (stored) {
        try {
          activeSlot = JSON.parse(stored);
        } catch (e) {}
      }
    }

    if (!activeSlot) return;

    setSubmitting(true);
    setErrorMsg('');

    const finalName = overrideData?.name || '';
    const finalEmail = overrideData?.email || '';
    const finalPhone = overrideData?.phone || '';
    setBookedEmail(finalEmail);

    try {
      let startTimeUTC = activeSlot.iso;
      if (startTimeUTC.includes('.')) {
        startTimeUTC = startTimeUTC.replace(/\.\d{3}Z$/, 'Z');
      }
      if (!startTimeUTC.endsWith('Z')) {
        startTimeUTC = new Date(startTimeUTC).toISOString().replace(/\.\d{3}Z$/, 'Z');
      }

      const baseUrl = 'https://services.leadconnectorhq.com';

      let fName = finalName;
      let lName = "";
      if (finalName) {
        const nameParts = finalName.trim().split(/\s+/);
        if (nameParts.length > 1) {
          fName = nameParts[0];
          lName = nameParts.slice(1).join(" ");
        }
      }

      // 1. Upsert Contact in GHL before booking an appointment
      const contactRes = await axios.post<GHLContactResponse>(
        `${baseUrl}/contacts/upsert`,
        {
          locationId: config?.ghlLocationId,
          email: finalEmail,
          phone: finalPhone,
          firstName: fName,
          ...(lName && { lastName: lName }),
          source: "Direct Booking Widget"
        },
        {
          headers: {
            Authorization: `Bearer ${config?.ghlToken}`,
            Version: '2021-07-28',
            'Content-Type': 'application/json'
          },
          // @ts-ignore
          locationContext: { locationId: config?.ghlLocationId, provider: config?.availabilityProvider }
        }
      );
      
      const contactId = contactRes.data?.contact?.id;
      if (!contactId) {
        console.error('[Contact Upsert Error] No contactId returned:', contactRes.data);
        throw new Error("We couldn't process your information. Please try again or contact the clinic directly.");
      }

      const startUTCISO = startTimeUTC;
      // @ts-ignore
        const slotDurationMinutes = Number(activeSlot.duration || config?.slot_length || config?.slotLength || 45);
      const endUTCISO = new Date(new Date(startUTCISO).getTime() + slotDurationMinutes * 60 * 1000).toISOString();

      // Determine all possible IDs (providers + operatories) to iterate over (waterfall)
      const possibleIds = [...(activeSlot.providerIds || []), ...(activeSlot.operatoryIds || [])];
      if (possibleIds.length === 0 && activeSlot.providerId) {
        possibleIds.push(activeSlot.providerId);
      }
      if (possibleIds.length === 0 && config?.providerCalendarMappings?.length > 0) {
        possibleIds.push(config.providerCalendarMappings[0].pmsOperatorId);
      }

      const ghlToken = config?.ghlToken;
      const targetTimestamp = new Date(startUTCISO).getTime();
      let booked = false;

      // 2. Book the Appointment in GHL natively (Waterfall)
      let checkedCalendars = 0;
      for (const pmsOperatorId of possibleIds) {
        // Using loose equality (==) in case pmsOperatorId is a number from the API but a string in config
        // eslint-disable-next-line eqeqeq
        const matchedCalendarMapping = config?.providerCalendarMappings?.find((mappingObj) => mappingObj.pmsOperatorId == pmsOperatorId);
        const targetGhlCalendarId = matchedCalendarMapping?.ghlCalendarId;
        
        if (!targetGhlCalendarId) {
          console.warn(`[Mapping Missing] No GHL Calendar ID mapped for NexHealth provider: ${pmsOperatorId}`);
          continue;
        }
        
        checkedCalendars++;

        try {
          // Check availability first in GHL.
          // Widen the search window to start of day to ensure the API doesn't exclude boundary slots.
          const queryStart = targetTimestamp - 24 * 60 * 60 * 1000;
          const queryEnd = targetTimestamp + 24 * 60 * 60 * 1000;

          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const freeSlotsRes = await axios.get<any>(
            `${baseUrl}/calendars/${targetGhlCalendarId}/free-slots`,
            {
              params: {
                startDate: queryStart,
                endDate: queryEnd,
                timezone: "UTC"
              },
              headers: {
                Authorization: `Bearer ${ghlToken}`,
                Version: '2021-07-28'
              },
              // @ts-ignore
              locationContext: { locationId: config?.ghlLocationId, provider: config?.availabilityProvider }
            }
          );

          let exactMatch = false;
          const calendarSlotIsos: string[] = [];
          
          // GHL returns slots keyed by date, or sometimes in a nested object. Let's recursively search for the slot string to be extremely safe.
          const checkSlots = (obj: any) => {
             if (!obj) return;
             if (Array.isArray(obj)) {
                obj.forEach(slot => {
                   if (typeof slot === 'string') {
                      calendarSlotIsos.push(slot);
                      const slotTime = new Date(slot).getTime();
                      // Compare up to the minute (allow up to 60 seconds of variance for safety)
                      if (Math.abs(slotTime - targetTimestamp) < 60000) {
                         exactMatch = true;
                      }
                   } else if (typeof slot === 'object') {
                      checkSlots(slot);
                   }
                });
             } else if (typeof obj === 'object') {
                Object.values(obj).forEach(val => checkSlots(val));
             }
          };

          checkSlots(freeSlotsRes.data);

          let fitsWindow = false;
          if (!exactMatch) {
            const windows = buildContinuousWindows(calendarSlotIsos);
            if (isSlotAvailableInWindows(targetTimestamp, slotDurationMinutes, windows)) {
              fitsWindow = true;
            }
          }

          if (!exactMatch && !fitsWindow) {
             // Genuine Ghost Slot (not exact, doesn't mathematically fit the free space)
             console.warn(`[Slot Mismatch] Slot at ${startUTCISO} is blocked in GHL. Rejecting booking.`);
             throw new Error("Unfortunately, this time slot was just booked by someone else. Please go back and choose a different time.");
          }

          const bookingBody: Record<string, unknown> = {
            calendarId: targetGhlCalendarId,
            locationId: config?.ghlLocationId,
            contactId: contactId,
            startTime: startUTCISO,
            endTime: endUTCISO,
            title: finalName || "Direct Booking",
            appointmentStatus: "confirmed",
            toNotify: false,
          };

          if (!exactMatch && fitsWindow) {
            // Mathematically fits, but is off-grid (in-between slot).
            // We MUST use ignoreFreeSlotValidation so GHL doesn't reject the off-grid start time.
            console.log(`[Off-Grid Slot] Slot verified via continuous window math. Appending ignoreFreeSlotValidation=true.`);
            bookingBody.ignoreFreeSlotValidation = true;
          }

          // Book the appointment
          await axios.post(
            `${baseUrl}/calendars/events/appointments`,
            bookingBody,
            {
              headers: {
                Authorization: `Bearer ${config?.ghlToken}`,
                Version: '2021-07-28',
                'Content-Type': 'application/json'
              },
              // @ts-ignore
              locationContext: { locationId: config?.ghlLocationId, provider: config?.availabilityProvider }
            }
          );

          booked = true;
          break; // Stop once booked
        } catch (err) {
          console.error(`Error booking on calendar ${targetGhlCalendarId}`, err);
        }
      }

      if (!booked) {
        if (checkedCalendars === 0) {
           throw new Error("Configuration Error: No GoHighLevel Calendars are mapped to this NexHealth provider. Please check your backend configuration.");
        }
        throw new Error("Unfortunately, this time slot was just booked by someone else. Please go back and choose a different time.");
      }

      // Booking is done: drop the saved slot/timezone/contact so the next booking starts clean.
      clearPendingBooking();
      setView('success');
      onSuccess();
    } catch (error: unknown) {
      if (axios.isAxiosError(error)) {
        console.error('[Booking Error]', error);
        setErrorMsg(error.message || 'We couldn\'t complete your booking right now. Please try again.');
      } else if (error instanceof Error) {
        setErrorMsg(error.message);
      } else {
        setErrorMsg('An unexpected error occurred. Please try again in a moment.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const mappedGhlCalendarId = '';

  return {
    view,
    setView,
    submitting,
    errorMsg,
    setErrorMsg,
    goToForm,
    resetBooking,
    submitBooking,
    formId,
    bookedEmail,
    mappedGhlCalendarId
  };
}
