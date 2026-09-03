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
    
    const activeSlot = overrideSlot || selectedSlot;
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

      const selectedDoctorId = activeSlot.providerId || (config?.providerCalendarMappings[0]?.pmsOperatorId);
      const matchedCalendarMapping = config?.providerCalendarMappings.find((mappingObj: any) => mappingObj.pmsOperatorId === selectedDoctorId);
      const targetGhlCalendarId = matchedCalendarMapping?.ghlCalendarId || '';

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
            Authorization: `Bearer eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.eyJhdXRoQ2xhc3MiOiJMb2NhdGlvbiIsImF1dGhDbGFzc0lkIjoiWThQWHIzWFlCdEtrNmN6SmZ4Wk8iLCJzb3VyY2UiOiJJTlRFR1JBVElPTiIsInNvdXJjZUlkIjoiNjgzNjlhMzM0ZjBiOTQyNmU2NjU4MDA1LW1iN2phZzRzIiwiY2hhbm5lbCI6Ik9BVVRIIiwicHJpbWFyeUF1dGhDbGFzc0lkIjoiWThQWHIzWFlCdEtrNmN6SmZ4Wk8iLCJvYXV0aE1ldGEiOnsic2NvcGVzIjpbIm9hdXRoLndyaXRlIiwib2F1dGgucmVhZG9ubHkiLCJjb250YWN0cy5yZWFkb25seSIsImNvbnRhY3RzLndyaXRlIiwidXNlcnMucmVhZG9ubHkiLCJ1c2Vycy53cml0ZSIsImxvY2F0aW9ucy5yZWFkb25seSIsImxvY2F0aW9ucy9jdXN0b21GaWVsZHMucmVhZG9ubHkiLCJsb2NhdGlvbnMvY3VzdG9tRmllbGRzLndyaXRlIiwiY29tcGFuaWVzLnJlYWRvbmx5IiwiY3VzdG9tLW1lbnUtbGluay5yZWFkb25seSIsImN1c3RvbS1tZW51LWxpbmsud3JpdGUiLCJtYXJrZXRwbGFjZS1pbnN0YWxsZXItZGV0YWlscy5yZWFkb25seSIsIm9iamVjdHMvc2NoZW1hLnJlYWRvbmx5Iiwib2JqZWN0cy9zY2hlbWEud3JpdGUiLCJvYmplY3RzL3JlY29yZC5yZWFkb25seSIsIm9iamVjdHMvcmVjb3JkLndyaXRlIiwib3Bwb3J0dW5pdGllcy5yZWFkb25seSIsIm9wcG9ydHVuaXRpZXMud3JpdGUiLCJhc3NvY2lhdGlvbnMud3JpdGUiLCJhc3NvY2lhdGlvbnMucmVhZG9ubHkiLCJhc3NvY2lhdGlvbnMvcmVsYXRpb24ucmVhZG9ubHkiLCJhc3NvY2lhdGlvbnMvcmVsYXRpb24ud3JpdGUiLCJjYWxlbmRhcnMucmVhZG9ubHkiLCJjYWxlbmRhcnMud3JpdGUiLCJjYWxlbmRhcnMvZXZlbnRzLnJlYWRvbmx5IiwiY2FsZW5kYXJzL2V2ZW50cy53cml0ZSIsImNhbGVuZGFycy9ncm91cHMucmVhZG9ubHkiLCJjYWxlbmRhcnMvZ3JvdXBzLndyaXRlIiwiY2FsZW5kYXJzL3Jlc291cmNlcy5yZWFkb25seSIsImNhbGVuZGFycy9yZXNvdXJjZXMud3JpdGUiXSwiY2xpZW50IjoiNjgzNjlhMzM0ZjBiOTQyNmU2NjU4MDA1IiwidmVyc2lvbklkIjoiNjlkZTBlNTgyMjdhZWRiYzllY2ViYTJiIiwiY2xpZW50S2V5IjoiNjgzNjlhMzM0ZjBiOTQyNmU2NjU4MDA1LW1iN2phZzRzIn0sImlhdCI6MTc4ODI2MjYwMy40NzQsImV4cCI6MTc4ODM0OTAwMy40NzR9.vgbAZF3fEOU08YIe9TpiNTrcAKahh82aJsrXSI1XSUcZX9Dw1Adnv1QSVmpOeot-dNTHMkrJnEucRgqjYhslaHlxVFGjYR6GfkZQCeA1bX8Y0KwQpIVQ5C5h1wbD0Ufh0L1JyXrBkKj4uG4Mnuny6rOV3oL0zVaU3V28B3YI2KqM1r3p8xFwgPDMroOvIPc4gI7D19Q-c9rCNZIYmJeGE-4TAofBehKZ7EMRz-T1Ncq1f5PWxclVTwA9VqJNyBFKFSW3Ah4P7sdT2KJfKjB8JCaDlO08vLWp3eTSocYP-zeeSm9p2oek_fZDoQVj8o8bJuO31MjqMT146NBm1-bTR2Ahzte4oQ8GWT1U0yKkvWO_IpiCxj_66wGxeMYVXyEP_HCy0MK5i7OuWxFk45hpui22pu-X3Qsrkzm4ZDSgAOUy9dne3puQR_RCH_z0pPLlVsmnHxwKYPDk_l80kuzQvqG-w0VrRhy-LYd6kYyAY8f-aYz2ovpD8oGFLJheJKXHDnwTcbEzhoNz5N6YrXaDrwbd4GnuYcV2i_6N3sHgI4iToeD3NbQZjZT6l78iG0EwcYkUVzZp1gmD1MYqJJ8MH_icZBn0EChqyEAYTRWDbIiATeDXy8VlRSy1BKii-qU74gWH61h0dIq4yofNdqAwAyJhR4T0JNaX6yo6SOcv58g`,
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

      // Determine provider IDs to iterate over (waterfall)
      const providerIds = [...(activeSlot.providerIds || [])];
      if (providerIds.length === 0 && activeSlot.providerId) {
        providerIds.push(activeSlot.providerId);
      }
      if (providerIds.length === 0 && config?.providerCalendarMappings?.length > 0) {
        providerIds.push(config.providerCalendarMappings[0].pmsOperatorId);
      }

      const ghlToken = config?.providerToken || 'YOUR_HARDCODED_GHL_TOKEN';
      const targetTimestamp = new Date(startUTCISO).getTime();
      let booked = false;

      // Step 2: Book the Appointment in GHL natively (Waterfall)
      for (const pmsOperatorId of providerIds) {
        const matchedCalendarMapping = config?.providerCalendarMappings?.find((mappingObj: any) => mappingObj.pmsOperatorId === pmsOperatorId);
        const targetGhlCalendarId = matchedCalendarMapping?.ghlCalendarId;
        
        if (!targetGhlCalendarId) continue;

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
          const bookRes = await axios.post(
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
                Authorization: `Bearer ${ghlToken}`,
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
        throw new Error("Unfortunately, this time slot was just booked by someone else. Please go back and choose a different time.");
      }

      setView('success');
      onSuccess();
    } catch (error: any) {
      console.error('[Booking Error]', error);
      setErrorMsg('We couldn\'t complete your booking right now. Please try again.');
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
