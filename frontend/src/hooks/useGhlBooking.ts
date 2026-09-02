import { useState } from 'react';
import axios from 'axios';
import type { Slot, ViewState } from '../types';
import { fetchConfigWithRetry } from '../utils/apiUtils';

export function useGhlBooking(selectedSlot: Slot | null, locationId: string, onSuccess: () => void) {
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
      const config = await fetchConfigWithRetry(locationId);
      if (config.ghlCustomFormId) {
        setFormId(config.ghlCustomFormId);
      } else {
        console.warn('No formId returned from backend for this location!');
        setErrorMsg('Configuration error: No booking form available.');
      }
    } catch (e) {
      console.warn('Failed to fetch formId from config.', e);
      setErrorMsg('Failed to load booking form configuration.');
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

      const config = await fetchConfigWithRetry(locationId);
      const ghlToken = config.providerToken;
      const targetCalendarIds = config.providerCalendarMappings?.map((m: any) => m.ghlCalendarId) || [];

      let fName = finalName;
      let lName = "";
      if (finalName) {
        const nameParts = finalName.trim().split(/\s+/);
        if (nameParts.length > 1) {
          fName = nameParts[0];
          lName = nameParts.slice(1).join(" ");
        }
      }

      // Step 1: Upsert Contact
      // We must create or update the contact in GoHighLevel first before booking an appointment.
      const contactRes = await axios.post(
        'https://services.leadconnectorhq.com/contacts/upsert',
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
      const targetTimestamp = new Date(startUTCISO).getTime();
      let booked = null;

      // Step 2: Find a calendar that still has this slot available.
      // Since multiple calendars may offer the same time, we need to check which one is truly free
      // right before booking to avoid double-booking.
      for (const calId of targetCalendarIds) {
        try {
          const freeSlotsRes = await axios.get(
            `https://services.leadconnectorhq.com/calendars/${calId}/free-slots`,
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

          if (!isAvailable) continue; // Try next calendar

          // Step 3: Book the appointment on the first available calendar.
          const bookRes = await axios.post(
            'https://services.leadconnectorhq.com/calendars/events/appointments',
            {
              calendarId: calId,
              locationId: locationId,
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

          booked = bookRes.data;
          break; // Stop once booked
        } catch (err) {
          console.error(`Error booking on calendar ${calId}`, err);
        }
      }

      if (!booked) {
        throw new Error("Unfortunately, this time slot was just booked by someone else. Please go back and choose a different time.");
      }

      setView('success');
      onSuccess();

    } catch (error: any) {
      console.error('[Booking Error]', {
        locationId,
        slot: activeSlot?.iso,
        status: error.response?.status,
        message: error.message,
        data: error.response?.data
      });
      
      // Step 4: Map technical API errors to user-friendly messages.
      if (error.response?.status === 401 || error.response?.status === 403) {
        setErrorMsg('Something went wrong on our end. Please try again later or contact the clinic directly.');
      } else if (!error.response && error.message === 'Network Error') {
        setErrorMsg('We\'re having trouble connecting. Please check your internet and try again.');
      } else {
        setErrorMsg(error.message || 'We couldn\'t complete your booking right now. Please try again.');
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
