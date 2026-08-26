import { CalendarGrid } from './components/CalendarGrid';
import { SlotList } from './components/SlotList';
import { BookingForm } from './components/BookingForm';
import { SuccessView } from './components/SuccessView';
import { useSlots } from './hooks/useSlots';
import { useBooking } from './hooks/useBooking';
import { getTimezoneAbbr } from './utils/dateUtils';
import { useState, useEffect } from 'react';

function App() {
  const [locationId, setLocationId] = useState<string>('');

  const [isInitialized, setIsInitialized] = useState(false);

  // Initialize the location ID from either the URL path, URL parameters, or local storage.
  // This allows the app to know which clinic/location the user is booking for.
  useEffect(() => {
    // Check if location ID is part of the path (e.g. /my-location-id)
    const path = window.location.pathname.replace(/^\/+|\/+$/g, '');
    let foundId = path;
    if (!foundId) {
      // Fallback to query parameter (e.g. ?locationId=my-location-id)
      const urlParams = new URLSearchParams(window.location.search);
      foundId = urlParams.get('locationId') || '';
      
      // If returning from a completed booking redirect, check local storage
      if (!foundId && urlParams.get('booking_completed') === 'true') {
         foundId = localStorage.getItem('ghl_location_id') || '';
      }

      if (foundId) {
        setLocationId(foundId);
        localStorage.setItem('ghl_location_id', foundId); // Persist for future visits
        
        // Clean up the URL to hide query parameters for a cleaner look
        if (!urlParams.get('booking_completed')) {
          window.history.replaceState({}, '', `/${foundId}`);
        }
      }
    } else {
       setLocationId(foundId);
       localStorage.setItem('ghl_location_id', foundId);
    }
    setIsInitialized(true);
  }, []);

  const slotsHook = useSlots(locationId);
  const bookingHook = useBooking(slotsHook.selectedSlot, locationId, () => {
  });

  // Handle redirect from the GoHighLevel form submission.
  // The form redirects back here with 'booking_completed=true' and contact info in the URL.
  useEffect(() => {
    if (!locationId) return;

    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.get('booking_completed') === 'true') {

      // Clean the URL to hide the sensitive query parameters
      const cleanUrl = `/${locationId}`;
      window.history.replaceState({}, '', cleanUrl);

      // Extract details passed back from the form
      const email = urlParams.get('email') || '';
      const name = urlParams.get('name') || 'Guest';
      const phone = urlParams.get('phone') || '';
      
      // Retrieve the slot the user originally selected before filling the form
      const storedSlotStr = localStorage.getItem('pending_ghl_slot');

      if (!storedSlotStr) {
        console.error('[Redirect Error] No pending_ghl_slot found in localStorage.');
        bookingHook.setView('form');
        bookingHook.setErrorMsg('Your session has expired. Please select a new time slot and try again.');
        return;
      }

      if (!email) {
        console.error('[Redirect Error] No email found in redirect URL params.');
        bookingHook.setView('form');
        bookingHook.setErrorMsg('We couldn\'t retrieve your details from the form. Please go back and try again.');
        localStorage.removeItem('pending_ghl_slot');
        return;
      }

      try {
        // Parse the stored slot and trigger the final backend booking API call
        const slot = JSON.parse(storedSlotStr);
        slotsHook.setSelectedSlot(slot);
        bookingHook.setView('form'); // Force UI to show loading screen
          
        bookingHook.submitBooking(undefined, { name, email, phone }, slot);
          
        // Clean up stored slot
        localStorage.removeItem('pending_ghl_slot');
      } catch (e) {
        console.error('[Redirect Error] Failed to parse stored slot:', e);
        bookingHook.setView('form');
        bookingHook.setErrorMsg('Something went wrong. Please select a new time slot and try again.');
        localStorage.removeItem('pending_ghl_slot');
      }
    }
  }, [locationId]); // Run when location is set

  if (!isInitialized) return null;

  if (!locationId) {
    return (
      <div className="bg-[#f9fafb] min-h-screen p-4 md:p-8 flex items-center justify-center font-sans">
         <div className="bg-white p-8 rounded-[24px] shadow-2xl text-center max-w-md w-full">
           <div className="text-4xl mb-4">📅</div>
           <h2 className="text-xl font-bold text-gray-900 mb-2">Booking Page Not Found</h2>
           <p className="text-gray-600 mb-4">It looks like this booking link is incomplete. Please use the link provided by your clinic to schedule an appointment.</p>
           <div className="bg-gray-50 rounded-lg p-4 text-sm text-gray-500 break-all text-left border border-gray-100">
             <span className="font-semibold text-gray-700 block mb-1">Example Format:</span>
             {window.location.origin}/{"{LocationId}"}
           </div>
         </div>
      </div>
    );
  }

  return (
    <div className="bg-[#f9fafb] min-h-screen p-4 md:p-8 font-sans flex items-center justify-center overflow-hidden">
      <div className="w-full transition-all duration-700 ease-[cubic-bezier(0.4,0,0.2,1)] max-w-[780px]">
        <div className="glass-panel bg-white sm:rounded-[24px] shadow-2xl overflow-hidden animate-fade-in relative z-10">
          <div className="grid grid-cols-1 min-h-[500px]">

            <div className="p-5 sm:p-6 lg:p-8 bg-white relative">
              {/* View 1: Calendar and Time Slot Selection */}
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

              {/* View 2: Booking Form (Iframe) */}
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

              {/* View 3: Success Confirmation Screen */}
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
        </div>
        
        {}
        <div className="fixed top-[-10%] left-[-10%] w-[40%] h-[40%] rounded-full bg-blue-100 blur-[100px] opacity-60 z-0 pointer-events-none"></div>
        <div className="fixed bottom-[-10%] right-[-10%] w-[30%] h-[30%] rounded-full bg-blue-50 blur-[80px] opacity-60 z-0 pointer-events-none"></div>
      </div>
    </div>
  );
}

export default App;


