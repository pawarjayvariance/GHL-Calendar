import { useEffect, useRef } from 'react';
import { CalendarGrid } from './CalendarGrid';
import { SlotList } from './SlotList';
import { BookingForm } from './BookingForm';
import { SuccessView } from './SuccessView';
import { getTimezoneLabel } from '../utils/dateUtils';
import type { Slot } from '../types';

interface BookingFlowLayoutProps {
  slotsHook: {
    currentMonth: number;
    currentYear: number;
    selectedDate: { day: number; month: number; year: number } | null;
    setSelectedDate: (date: { day: number; month: number; year: number } | null) => void;
    blankDays: number[];
    daysInMonth: number[];
    changeMonth: (offset: number) => void;
    selectDate: (day: number) => void;
    selectToday: () => void;
    timezoneReady: boolean;
    returningFromForm: boolean;
    isPastDate: (day: number) => boolean;
    isToday: (day: number) => boolean;
    selectedTimezone: string;
    handleTimezoneChange: (tz: string) => void;
    is24HourFormat: boolean;
    loading: boolean;
    slots: Slot[];
    selectedSlot: Slot | null;
    setSelectedSlot: (slot: Slot | null) => void;
    slotError: string;
  };
  bookingHook: {
    view: 'calendar' | 'form' | 'success';
    setView: (view: 'calendar' | 'form' | 'success') => void;
    submitting: boolean;
    errorMsg: string;
    setErrorMsg: (msg: string) => void;
    goToForm: () => void;
    resetBooking: () => void;
    submitBooking: (e?: React.FormEvent, overrideData?: { name: string; email: string; phone: string }, overrideSlot?: Slot | null) => void;
    formId: string;
    bookedEmail: string;
    mappedGhlCalendarId?: string;
  };
  config?: any; // Added config to get slot duration
}

export function BookingFlowLayout({ slotsHook, bookingHook, config }: BookingFlowLayoutProps) {
  const isNexHealth = config?.availabilityProvider !== 'GHL';
  const duration = config?.slotLength || config?.slot_length || (isNexHealth ? 45 : 30);

  // Select today's date by default (on first load and after "Book Another Appointment"),
  // so the patient sees today's slots straight away.
  // - Waits until the timezone is final, so today's slots load in the right timezone.
  // - On the return trip from the GHL form redirect, waits until the patient has left the calendar
  //   once; selecting a date then would clear the slot that is being booked.
  const hasLeftCalendarRef = useRef(false);
  const { view } = bookingHook;
  const { selectedDate, timezoneReady, returningFromForm, selectToday } = slotsHook;
  useEffect(() => {
    if (view !== 'calendar') {
      hasLeftCalendarRef.current = true;
      return;
    }
    if (selectedDate || !timezoneReady) return;
    if (returningFromForm && !hasLeftCalendarRef.current) return;
    selectToday();
    // selectToday is a new function every render; re-running on it would refetch in a loop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, selectedDate, timezoneReady, returningFromForm]);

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
              mappedGhlCalendarId={bookingHook.mappedGhlCalendarId}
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
              timezoneAbbr={getTimezoneLabel(
                slotsHook.selectedTimezone,
                slotsHook.selectedSlot ? new Date(slotsHook.selectedSlot.iso) : undefined
              )}
              selectedTimezone={slotsHook.selectedTimezone}
              email={bookingHook.bookedEmail}
              duration={duration}
              resetBooking={() => {
                bookingHook.resetBooking();
                slotsHook.setSelectedSlot(null);
                slotsHook.setSelectedDate(null);
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
