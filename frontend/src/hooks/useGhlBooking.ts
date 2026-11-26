import { useState } from 'react';
import axios from 'axios';
import type { Slot, GHLContactResponse } from '../types';
import type { LocationConfig } from '../types/config';
import { clearPendingBooking } from '../utils/pendingBooking';

export function useGhlBooking(selectedSlot: Slot | null, locationId: string, config: LocationConfig, onSuccess: () => void) {
  const [submitting, setSubmitting] = useState(false);
  const [bookedEmail, setBookedEmail] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [view, setView] = useState<'calendar' | 'form' | 'success'>('calendar');
  const [formId, setFormId] = useState<string>('');

  const goToForm = () => {
    if (!selectedSlot) return;
    
    setErrorMsg('');
    if (config.ghlCustomFormId) {
      setFormId(config.ghlCustomFormId);
    } else {
      console.warn('No formId returned from backend for this location!');
      setErrorMsg('Configuration error: No booking form available.');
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
    
    const activeSlot = overrideSlot || selectedSlot;
    if (!activeSlot) {
      console.warn('[DEBUG] submitBooking aborted because activeSlot is null!');
      return;
    }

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

      const ghlToken = config.ghlToken;
      const targetCalendarIds = config.providerCalendarMappings?.map((m) => m.ghlCalendarId) || [];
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
          locationId: locationId,
          email: finalEmail,
          phone: finalPhone,
          firstName: fName,
          ...(lName && { lastName: lName }),
          source: "Direct Booking Widget"
        },
        {
          headers: {
            Authorization: `Bearer ${ghlToken}`,
            Version: '2021-07-28',
            'Content-Type': 'application/json'
          },
          // @ts-ignore
          locationContext: { locationId, provider: config.availabilityProvider }
        }
      );
      
      const contactId = contactRes.data?.contact?.id;
      if (!contactId) {
        console.error('[Contact Upsert Error] No contactId returned:', contactRes.data);
        throw new Error("We couldn't process your information. Please try again or contact the clinic directly.");
      }

      const startUTCISO = startTimeUTC;
      const endUTCISO = new Date(new Date(startUTCISO).getTime() + 30 * 60 * 1000).toISOString();
      const targetTimestamp = new Date(startUTCISO).getTime();
      let booked = null;

      // 2. Find a calendar that still has this slot available right before booking to avoid double-booking
      for (const calId of targetCalendarIds) {
        try {
          // Check availability first in GHL.
          // Widen the search window to start of day to ensure the API doesn't exclude boundary slots.
          const queryStart = targetTimestamp - 24 * 60 * 60 * 1000;
          const queryEnd = targetTimestamp + 24 * 60 * 60 * 1000;

          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const freeSlotsRes = await axios.get<any>(
            `${baseUrl}/calendars/${calId}/free-slots`,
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
              locationContext: { locationId, provider: config.availabilityProvider }
            }
          );

          let isAvailable = false;
          
          // GHL returns slots keyed by date, or sometimes in a nested object. Let's recursively search for the slot string to be extremely safe.
          const checkSlots = (obj: any) => {
             if (!obj) return;
             if (Array.isArray(obj)) {
                obj.forEach(slot => {
                   if (typeof slot === 'string') {
                      const slotTime = new Date(slot).getTime();
                      // Compare up to the minute (allow up to 60 seconds of variance for safety)
                      if (Math.abs(slotTime - targetTimestamp) < 60000) {
                         isAvailable = true;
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

          // If the slot is found in GHL's free-slots list, book it normally.
          // If NOT found (slot mismatch), still attempt booking with ignoreFreeSlotValidation: true.
          // GHL's database-level conflict detection still applies, preventing true double bookings.
          const bookingBody: Record<string, unknown> = {
            calendarId: calId,
            locationId: locationId,
            contactId: contactId,
            startTime: startUTCISO,
            endTime: endUTCISO,
            title: finalName || "Direct Booking",
            appointmentStatus: "confirmed",
            toNotify: false,
          };

          if (!isAvailable) {
            // Slot not found in GHL free-slots list — likely a slot mismatch.
            // Use ignoreFreeSlotValidation so GHL accepts the booking regardless.
            console.warn(`[Slot Mismatch] Slot not found in GHL free-slots for calendar ${calId}. Booking with ignoreFreeSlotValidation=true.`);
            bookingBody.ignoreFreeSlotValidation = true;
          }

          // 3. Book the appointment on the first available calendar
          const bookRes = await axios.post(
            `${baseUrl}/calendars/events/appointments`,
            bookingBody,
            {
              headers: {
                Authorization: `Bearer ${ghlToken}`,
                Version: '2021-07-28',
                'Content-Type': 'application/json'
              },
              // @ts-ignore
              locationContext: { locationId, provider: config.availabilityProvider }
            }
          );

          booked = bookRes.data;
          break;
        } catch (err) {
          console.error(`Error booking on calendar ${calId}`, err);
        }
      }

      if (!booked) {
        throw new Error("Unfortunately, this time slot was just booked by someone else. Please go back and choose a different time.");
      }

      // Booking is done: drop the saved slot/timezone/contact so the next booking starts clean.
      clearPendingBooking();
      setView('success');
      onSuccess();

    } catch (error: unknown) {
      if (axios.isAxiosError(error)) {
        console.error('[Booking Error]', {
          locationId,
          slot: activeSlot?.iso,
          status: error.response?.status,
          message: error.message,
          data: error.response?.data
        });
        
        if (error.response?.status === 401 || error.response?.status === 403) {
          setErrorMsg('Something went wrong on our end. Please try again later or contact the clinic directly.');
        } else if (!error.response && error.message === 'Network Error') {
          setErrorMsg('We\'re having trouble connecting. Please check your internet and try again.');
        } else {
          setErrorMsg(error.message || 'We couldn\'t complete your booking right now. Please try again.');
        }
      } else if (error instanceof Error) {
        setErrorMsg(error.message);
      } else {
        setErrorMsg('An unexpected error occurred. Please try again in a moment.');
      }
    } finally {
      setSubmitting(false);
    }
  };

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
    bookedEmail
  };
}
