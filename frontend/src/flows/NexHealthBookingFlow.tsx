import { useNexHealthSlots } from '../hooks/useNexHealthSlots';
import { useNexHealthBooking } from '../hooks/useNexHealthBooking';
import { BookingFlowLayout } from '../components/BookingFlowLayout';
import { useEffect } from 'react';
import type { LocationConfig } from '../types/config';
import { formatSlotTime } from '../utils/dateUtils';

interface NexHealthBookingFlowProps {
  locationId: string;
  config: LocationConfig;
}

export function NexHealthBookingFlow({ locationId, config }: NexHealthBookingFlowProps) {
  const slotsHook = useNexHealthSlots(config, locationId);
  const bookingHook = useNexHealthBooking(slotsHook.selectedSlot, config, () => {
  });

  // Handle redirect from the GoHighLevel form submission.
  // This fires when the user returns after submitting the GHL form via "Open URL" redirect.
  useEffect(() => {
    if (!locationId) return;

    const urlParams = new URLSearchParams(window.location.search);
    const isRedirectPending = localStorage.getItem('ghl_redirect_pending') === 'true';

    if (urlParams.get('booking_completed') === 'true' || isRedirectPending) {
      // Clear the redirect flag immediately so it doesn't loop on future loads
      localStorage.removeItem('ghl_redirect_pending');

      // Remove PII from URL history immediately
      const cleanUrl = `/${locationId}`;
      window.history.replaceState({}, '', cleanUrl);

      // Read contact info from URL parameters first (if available), then fallback to localStorage
      let email = urlParams.get('email') || urlParams.get('contact.email') || '';
      let name = urlParams.get('name') || urlParams.get('first_name') || urlParams.get('contact.name') || 'Guest';
      let phone = urlParams.get('phone') || urlParams.get('contact.phone') || '';

      // Fallback: Read contact info from localStorage (saved by BookingForm before redirect)
      const contactDataStr = localStorage.getItem('pending_ghl_contact');
      if (contactDataStr) {
        try {
          const contactData = JSON.parse(contactDataStr);
          if (!email) email = contactData.email || '';
          if (name === 'Guest' || !name) name = contactData.name || 'Guest';
          if (!phone) phone = contactData.phone || '';
        } catch (e) {
          console.error('[Redirect Error] Failed to parse stored contact data:', e);
        }
      }
      
      // Read the saved slot from localStorage
      const storedSlotStr = localStorage.getItem('pending_ghl_slot');
      let slot = null;

      if (storedSlotStr) {
        try {
          slot = JSON.parse(storedSlotStr);
        } catch (e) {
          console.error('[Redirect Error] Failed to parse stored slot:', e);
        }
      }

      // Restore the timezone the patient picked before the redirect reload.
      // Without this the page falls back to the system/IP timezone and the success screen shows the wrong zone.
      const storedTimezone = localStorage.getItem('pending_ghl_timezone');
      const timezone = storedTimezone || slotsHook.selectedTimezone;
      if (storedTimezone) slotsHook.setSelectedTimezone(storedTimezone);

      // Fallback: If localStorage was cleared by the browser boundary, read the date from the URL
      if (!slot && urlParams.has('appointment_date')) {
        const iso = urlParams.get('appointment_date')!;
        slot = { iso, display: '', providerIds: [], operatoryIds: [] };
      }

      // Format the time in the restored timezone so the success screen matches what the patient picked.
      if (slot) {
        slot = { ...slot, display: formatSlotTime(slot.iso, timezone, slotsHook.is24HourFormat) };
      }

      if (!slot) {
        console.error('[Redirect Error] No pending_ghl_slot found in localStorage or URL.');
        bookingHook.setView('form');
        bookingHook.setErrorMsg('Your session has expired. Please select a new time slot and try again.');
        return;
      }

      if (!email) {
        console.error('[Redirect Error] No email found in redirect session data.');
        bookingHook.setView('form');
        bookingHook.setErrorMsg('We couldn\'t retrieve your details from the form. Please go back and try again.');
        localStorage.removeItem('pending_ghl_slot');
        localStorage.removeItem('pending_ghl_timezone');
        localStorage.removeItem('pending_ghl_contact');
        return;
      }

      // Execute the booking!
      slotsHook.setSelectedSlot(slot);
      bookingHook.setView('form');
      bookingHook.submitBooking(undefined, { name, email, phone }, slot);
        
      // Clean up localStorage after processing
      localStorage.removeItem('pending_ghl_slot');
      localStorage.removeItem('pending_ghl_timezone');
      localStorage.removeItem('pending_ghl_contact');
    }
  }, [locationId]);

  return <BookingFlowLayout slotsHook={slotsHook} bookingHook={bookingHook} config={config} />;
}
