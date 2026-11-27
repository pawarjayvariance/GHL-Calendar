import { useState, useCallback } from 'react';
import type { Slot } from '../types';
import { PENDING_TIMEZONE_KEY, isReturningFromForm } from '../utils/pendingBooking';

export function useCalendarState() {
  const [currentMonth, setCurrentMonth] = useState(new Date().getMonth());
  const [currentYear, setCurrentYear] = useState(new Date().getFullYear());
  const [selectedDate, setSelectedDate] = useState<{ day: number, month: number, year: number } | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<Slot | null>(null);
  // Start with the timezone the patient picked before the GHL form redirect, if coming back from it.
  // Otherwise use the system timezone (the slots hooks may then switch it to the IP-detected one).
  const [selectedTimezone, setSelectedTimezone] = useState(() => {
    const storedTimezone = isReturningFromForm() ? localStorage.getItem(PENDING_TIMEZONE_KEY) : null;
    return storedTimezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  });
  const [is24HourFormat, setIs24HourFormat] = useState(false);

  // Calculate empty padding days for the calendar grid based on the first day of the month.
  let firstDay = new Date(currentYear, currentMonth, 1).getDay();
  // Convert JS Sunday-start to UI Monday-start (0 = Sunday, 1 = Monday, etc.)
  firstDay = firstDay === 0 ? 6 : firstDay - 1;
  
  const blankDays = Array.from({ length: firstDay }, (_, i) => i);
  const totalDays = new Date(currentYear, currentMonth + 1, 0).getDate();
  const daysInMonth = Array.from({ length: totalDays }, (_, i) => i + 1);

  const changeMonth = useCallback((step: number) => {
    setCurrentMonth((prevMonth) => {
      let newMonth = prevMonth + step;
      let newYear = currentYear;
      
      if (newMonth > 11) {
        newMonth = 0;
        newYear++;
      } else if (newMonth < 0) {
        newMonth = 11;
        newYear--;
      }
      
      setCurrentYear(newYear);
      return newMonth;
    });
  }, [currentYear]);

  const isPastDate = useCallback((day: number) => {
    const date = new Date(currentYear, currentMonth, day);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    date.setHours(0, 0, 0, 0);
    return date < today;
  }, [currentYear, currentMonth]);

  const isToday = useCallback((day: number) => {
    const today = new Date();
    return (
      day === today.getDate() &&
      currentMonth === today.getMonth() &&
      currentYear === today.getFullYear()
    );
  }, [currentYear, currentMonth]);

  return {
    currentMonth,
    setCurrentMonth,
    currentYear,
    setCurrentYear,
    selectedDate,
    setSelectedDate,
    selectedSlot,
    setSelectedSlot,
    selectedTimezone,
    setSelectedTimezone,
    is24HourFormat,
    setIs24HourFormat,
    blankDays,
    daysInMonth,
    changeMonth,
    isPastDate,
    isToday
  };
}
