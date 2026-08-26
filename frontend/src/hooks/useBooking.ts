import { useState } from 'react';
import axios from 'axios';
import type { BookingFormData, Slot, ViewState } from '../types';
import { fetchConfigWithRetry } from '../utils/apiUtils';

// Using relative paths to hit Vite proxy
export function useBooking(selectedSlot: Slot | null, locationId: string, onSuccess: () => void) {
  const [formData, setFormData] = useState<BookingFormData>({ name: '', email: '', phone: '' });
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [view, setView] = useState<ViewState>('calendar');
  const [formId, setFormId] = useState<string>(''); // No default for production

  const goToForm = async () => {
    if (!selectedSlot) return;
    
    setErrorMsg('');
    
    try {
      const config = await fetchConfigWithRetry(locationId);
      if (config.formId || config.ghlFormId) {
        setFormId(config.formId || config.ghlFormId);
      } else { //remove this in production
        console.warn('No formId returned from backend for this location!');
        // TODO: COMMENT THIS OUT FOR PRODUCTION! 
        // This is just a fallback for local testing.
        setFormId('awezJkGlXj0SURh4nbCx');
      }
    } catch (e) {
      console.warn('Failed to fetch formId from config.');
      // TODO: COMMENT THIS OUT FOR PRODUCTION! 
      // This is just a fallback for local testing.
      setFormId('awezJkGlXj0SURh4nbCx'); //remove this in production
    }

    // Now that we have the dynamic formId, show the form
    setView('form');
  };

  const resetBooking = () => {
    setView('calendar');
    setFormData({ name: '', email: '', phone: '' });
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
    if (!activeSlot) return;

    setSubmitting(true);
    setErrorMsg('');

    const finalName = overrideData?.name || formData.name;
    const finalEmail = overrideData?.email || formData.email;
    const finalPhone = overrideData?.phone || formData.phone;

    if (overrideData) {
      setFormData({ name: finalName, email: finalEmail, phone: finalPhone });
    }

    try {
      let startTimeUTC = activeSlot.iso;
      if (startTimeUTC.includes('.')) {
        startTimeUTC = startTimeUTC.replace(/\.\d{3}Z$/, 'Z');
      }
      if (!startTimeUTC.endsWith('Z')) {
        startTimeUTC = new Date(startTimeUTC).toISOString().replace(/\.\d{3}Z$/, 'Z');
      }

      // 1. Fetch Config from .NET API
      const { ghlToken, targetCalendarIds } = await fetchConfigWithRetry(locationId);

      // Split finalName into first and last name to prevent "Michael Brown Brown" issue
      let fName = finalName;
      let lName = "";
      if (finalName) {
        const nameParts = finalName.trim().split(/\s+/);
        if (nameParts.length > 1) {
          fName = nameParts[0];
          lName = nameParts.slice(1).join(" ");
        }
      }

      // 2. Upsert Contact in GoHighLevel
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

      // 3. Waterfall Calendar Booking
      const startUTCISO = startTimeUTC;
      const endUTCISO = new Date(new Date(startUTCISO).getTime() + 30 * 60 * 1000).toISOString();
      const targetTimestamp = new Date(startUTCISO).getTime();
      let booked = null;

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

          // 4. Book Appointment
          const bookRes = await axios.post(
            'https://services.leadconnectorhq.com/calendars/events/appointments',
            {
              calendarId: calId,
              locationId: locationId,
              contactId: contactId,
              startTime: startUTCISO,
              endTime: endUTCISO,
              title: formData.name,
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
      
      // Show user-friendly message (technical details are logged above for developers)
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
    formData,
    setFormData,
    submitting,
    errorMsg,
    setErrorMsg,
    goToForm,
    resetBooking,
    submitBooking,
    formId
  };
}
