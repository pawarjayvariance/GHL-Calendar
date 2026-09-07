import { CalendarGrid } from '../components/CalendarGrid';
import { SlotList } from '../components/SlotList';
import { BookingForm } from '../components/BookingForm';
import { SuccessView } from '../components/SuccessView';
import { useNexHealthSlots } from '../hooks/useNexHealthSlots';
import { useNexHealthBooking } from '../hooks/useNexHealthBooking';
import { getTimezoneAbbr } from '../utils/dateUtils';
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

      // Read contact info securely from sessionStorage instead of URL params
      const contactDataStr = sessionStorage.getItem('pending_ghl_contact');
      let email = '';
      let name = 'Guest';
      let phone = '';

      if (contactDataStr) {
        try {
          const contactData = JSON.parse(contactDataStr);
          email = contactData.email || '';
          name = contactData.name || 'Guest';
          phone = contactData.phone || '';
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
          
        bookingHook.submitBooking(undefined, { name, email, phone }, slot);
          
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

  return (
    <div className="grid grid-cols-1 min-h-[500px]">
      <div className="p-5 sm:p-6 lg:p-8 bg-white relative">
        {bookingHook.view === 'calendar' && (
          <div className="animate-fade-in duration-500 h-full flex flex-col">
            <h2 className="text-[28px] font-bold text-gray-900 mb-8 tracking-tight">Select a Date & Time</h2>
            <div className="flex flex-col lg:flex-row w-full flex-1 gap-8">
              <div className="transition-all duration-500 ease-in-out w-full lg:w-[55%]">
                <CalendarGrid
                  currentMonth={slotsHook.currentMonth}
                  currentYear={slotsHook.currentYear}
                  selectedDate={slotsHook.selectedDate}
                  blankDays={slotsHook.blankDays}
                  daysInMonth={slotsHook.daysInMonth}
                  changeMonth={slotsHook.changeMonth}
                  selectDate={slotsHook.selectDate}
                  isPastDate={slotsHook.isPastDate}
                  isToday={slotsHook.isToday}
                  selectedTimezone={slotsHook.selectedTimezone}
                  onTimezoneChange={slotsHook.handleTimezoneChange}
                  is24HourFormat={slotsHook.is24HourFormat}
                />
              </div>
              
              <div className="transition-all duration-500 ease-in-out overflow-hidden relative w-full lg:w-[45%] opacity-100 transform translate-x-0">
                <div className="h-[450px] lg:h-[480px] w-full">
                  <SlotList
                    selectedDate={slotsHook.selectedDate}
                    loading={slotsHook.loading}
                    slots={slotsHook.slots}
                    selectedSlot={slotsHook.selectedSlot}
                    selectSlot={slotsHook.setSelectedSlot}
                    goToForm={bookingHook.goToForm}
                    is24HourFormat={slotsHook.is24HourFormat}
                    selectedTimezone={slotsHook.selectedTimezone}
                    slotError={slotsHook.slotError}
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {bookingHook.view === 'form' && (
          <div className="h-full flex flex-col justify-center max-w-lg mx-auto w-full animate-slide-up">
            <BookingForm
              selectedSlot={slotsHook.selectedSlot}
              formId={bookingHook.formId}
              submitting={bookingHook.submitting}
              errorMsg={bookingHook.errorMsg}
              submitBooking={bookingHook.submitBooking}
              onGoBack={() => {
                bookingHook.resetBooking();
                slotsHook.setSelectedSlot(null);
              }}
            />
          </div>
        )}

        {bookingHook.view === 'success' && (
          <div className="animate-slide-up">
            <SuccessView
              selectedSlot={slotsHook.selectedSlot}
              timezoneAbbr={getTimezoneAbbr(slotsHook.selectedTimezone)}
              email={bookingHook.bookedEmail}
              resetBooking={() => {
                bookingHook.resetBooking();
                slotsHook.setSelectedSlot(null);
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
