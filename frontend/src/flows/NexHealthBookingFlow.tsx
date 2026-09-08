import { useNexHealthSlots } from '../hooks/useNexHealthSlots';
import { useNexHealthBooking } from '../hooks/useNexHealthBooking';
import { BookingFlowLayout } from '../components/BookingFlowLayout';
import { useEffect } from 'react';
import type { LocationConfig } from '../types/config';

interface NexHealthBookingFlowProps {
  locationId: string;
  config: LocationConfig;
}

export function NexHealthBookingFlow({ locationId, config }: NexHealthBookingFlowProps) {
  const slotsHook = useNexHealthSlots(config, locationId);
  const bookingHook = useNexHealthBooking(slotsHook.selectedSlot, config, () => {
  });

  // Handle redirect from the GoHighLevel form submission.
  useEffect(() => {
    if (!locationId) return;

    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('booking_completed') === 'true') {

      // Remove PII from URL history immediately
      const cleanUrl = `/${locationId}`;
      window.history.replaceState({}, '', cleanUrl);

      // Read contact info from URL parameters first (if passed via GHL form redirect), then securely fallback to sessionStorage
      let email = urlParams.get('email') || urlParams.get('contact.email') || '';
      let name = urlParams.get('name') || urlParams.get('first_name') || urlParams.get('contact.name') || 'Guest';
      let phone = urlParams.get('phone') || urlParams.get('contact.phone') || '';
      let dateOfBirth = urlParams.get('date_of_birth') || urlParams.get('dateOfBirth') || urlParams.get('contact.date_of_birth') || '';

      const contactDataStr = sessionStorage.getItem('pending_ghl_contact');

      if (contactDataStr) {
        try {
          const contactData = JSON.parse(contactDataStr);
          if (!email) email = contactData.email || '';
          if (name === 'Guest' || !name) name = contactData.name || 'Guest';
          if (!phone) phone = contactData.phone || '';
          if (!dateOfBirth) dateOfBirth = contactData.dateOfBirth || contactData.date_of_birth || '';
        } catch (e) {
          console.error('[Redirect Error] Failed to parse stored contact data:', e);
        }
      }
      
      const storedSlotStr = localStorage.getItem('pending_ghl_slot');

      if (!storedSlotStr) {
        console.error('[Redirect Error] No pending_ghl_slot found in localStorage.');
        bookingHook.setView('form');
        bookingHook.setErrorMsg('Your session has expired. Please select a new time slot and try again.');
        return;
      }

      if (!email) {
        console.error('[Redirect Error] No email found in redirect session data.');
        bookingHook.setView('form');
        bookingHook.setErrorMsg('We couldn\'t retrieve your details from the form. Please go back and try again.');
        localStorage.removeItem('pending_ghl_slot');
        sessionStorage.removeItem('pending_ghl_contact');
        return;
      }

      try {
        const slot = JSON.parse(storedSlotStr);
        slotsHook.setSelectedSlot(slot);
        bookingHook.setView('form');
          
        bookingHook.submitBooking(undefined, { name, email, phone, dateOfBirth }, slot);
          
        localStorage.removeItem('pending_ghl_slot');
        sessionStorage.removeItem('pending_ghl_contact');
      } catch (e) {
        console.error('[Redirect Error] Failed to parse stored slot:', e);
        bookingHook.setView('form');
        bookingHook.setErrorMsg('Something went wrong. Please select a new time slot and try again.');
        localStorage.removeItem('pending_ghl_slot');
      }
    }
  }, [locationId]);

  return <BookingFlowLayout slotsHook={slotsHook} bookingHook={bookingHook} />;
}
