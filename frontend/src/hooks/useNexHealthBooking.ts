import { useState } from 'react';
import axios from 'axios';
import type { Slot, ViewState } from '../types';
export function useNexHealthBooking(selectedSlot: any, config: any, onSuccess: () => void) {
  const [submitting, setSubmitting] = useState(false);
  const [bookedEmail, setBookedEmail] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [view, setView] = useState<ViewState>('calendar');
  const [formId, setFormId] = useState<string>(''); // No default for production

  // Transitions the view from calendar to the booking form.
  // Fetches the dynamically configured form ID from the backend.
  const goToForm = async () => {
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

  // Submits the final booking to GoHighLevel API.
  // Can be called via form submission event or directly with override data.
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



      let fName = finalName;
      let lName = "";
      if (finalName) {
        const nameParts = finalName.trim().split(/\s+/);
        if (nameParts.length > 1) {
          fName = nameParts[0];
          lName = nameParts.slice(1).join(" ");
        }
      }

      // Step 1: Upsert Contact in GHL
      const contactRes = await axios.post(
        'https://services.leadconnectorhq.com/contacts/upsert',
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
          }
        }
      );
      
      const contactId = contactRes.data?.contact?.id;
      if (!contactId) {
        console.error('[Contact Upsert Error] No contactId returned:', contactRes.data);
        throw new Error("We couldn't process your information. Please try again or contact the clinic directly.");
      }

      const startUTCISO = startTimeUTC;
      const endUTCISO = new Date(new Date(startUTCISO).getTime() + 30 * 60 * 1000).toISOString();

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

      // Step 2: Book the Appointment in GHL natively (Waterfall)
      let checkedCalendars = 0;
      for (const pmsOperatorId of possibleIds) {
        // Using loose equality (==) in case pmsOperatorId is a number from the API but a string in config
        const matchedCalendarMapping = config?.providerCalendarMappings?.find((mappingObj: any) => mappingObj.pmsOperatorId == pmsOperatorId);
        const targetGhlCalendarId = matchedCalendarMapping?.ghlCalendarId;
        
        if (!targetGhlCalendarId) {
          console.warn(`[Mapping Missing] No GHL Calendar ID mapped for NexHealth provider: ${pmsOperatorId}`);
          continue;
        }
        
        checkedCalendars++;

        try {
          // Check availability first
          const freeSlotsRes = await axios.get(
            `https://services.leadconnectorhq.com/calendars/${targetGhlCalendarId}/free-slots`,
            {
              params: {
                startDate: targetTimestamp,
                endDate: targetTimestamp + 60 * 60 * 1000,
                timezone: "UTC"
              },
              headers: {
                Authorization: `Bearer ${ghlToken}`,
                Version: '2021-07-28'
              }
            }
          );

          let isAvailable = false;
          Object.values(freeSlotsRes.data || {}).forEach((d: any) => {
            if (Array.isArray(d.slots)) {
              d.slots.forEach((slot: string) => {
                if (new Date(slot).getTime() === targetTimestamp) {
                  isAvailable = true;
                }
              });
            }
          });

          if (!isAvailable) continue; // Try next provider

          // Book the appointment
          await axios.post(
            'https://services.leadconnectorhq.com/calendars/events/appointments',
            {
              calendarId: targetGhlCalendarId,
              locationId: config?.ghlLocationId,
              contactId: contactId,
              startTime: startUTCISO,
              endTime: endUTCISO,
              title: finalName || "Direct Booking",
              appointmentStatus: "confirmed"
            },
            {
              headers: {
                Authorization: `Bearer ${config?.ghlToken}`,
                Version: '2021-07-28',
                'Content-Type': 'application/json'
              }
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

      setView('success');
      onSuccess();
    } catch (error: any) {
      console.error('[Booking Error]', error);
      setErrorMsg(error.message || 'We couldn\'t complete your booking right now. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  // We no longer return a static mappedGhlCalendarId since it's evaluated at booking time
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
