import { Calendar as CalendarIcon } from 'lucide-react';
import type { Slot } from '../types';
import { formatSlotTime } from '../utils/dateUtils';

interface SlotListProps {
  selectedDate: { day: number, month: number, year: number } | null;
  loading: boolean;
  slots: Slot[];
  selectedSlot: Slot | null;
  selectSlot: (slot: Slot) => void;
  goToForm: () => void;
  is24HourFormat: boolean;
  selectedTimezone: string;
  slotError: string;
}

export const SlotList: React.FC<SlotListProps> = ({
  selectedDate,
  loading,
  slots,
  selectedSlot,
  selectSlot,
  goToForm,
  is24HourFormat,
  selectedTimezone,
  slotError
}) => {
  return (
    <div className="h-full flex flex-col bg-transparent overflow-hidden px-2 pb-2">
      {!selectedDate ? (
        <div className="flex-1 flex flex-col items-center justify-center text-gray-500 animate-fade-in duration-300">
          <div className="w-20 h-20 bg-gray-50 rounded-full flex items-center justify-center mb-6 shadow-sm">
            <CalendarIcon className="w-8 h-8 text-gray-400" />
          </div>
          <p className="text-[18px] font-semibold text-gray-900">No date selected</p>
          <p className="text-[14px] mt-2 text-gray-500">Please select a date from the calendar</p>
        </div>
      ) : loading ? (
        <div className="flex-1 flex flex-col items-center justify-center space-y-5 animate-fade-in">
          <div className="w-10 h-10 border-[3px] border-[#1a56db] border-t-transparent rounded-full animate-spin"></div>
          <p className="text-[14px] font-semibold text-gray-500 animate-pulse">Finding available times...</p>
        </div>
      ) : slotError ? (
        <div className="flex-1 flex items-center justify-center text-center animate-fade-in">
          <div>
            <div className="w-16 h-16 bg-red-50 rounded-full flex items-center justify-center mx-auto mb-4 shadow-sm">
              <span className="text-2xl">😔</span>
            </div>
            <p className="text-[16px] font-bold text-gray-900 mb-2">Oops! Something went wrong</p>
            <p className="text-[13px] text-gray-500 max-w-[250px] mx-auto">{slotError}</p>
          </div>
        </div>
      ) : null}

      {selectedDate && !loading && !slotError && slots.length === 0 && (() => {
        const dateObj = new Date(selectedDate.year, selectedDate.month, selectedDate.day);
        const isWeekend = dateObj.getDay() === 0 || dateObj.getDay() === 6;
        
        return (
          <div className="flex-1 flex items-center justify-center text-center animate-fade-in">
            <div>
              <div className="w-16 h-16 bg-amber-50 rounded-full flex items-center justify-center mx-auto mb-4 shadow-sm">
                <span className="text-2xl">🌙</span>
              </div>
              <p className="text-[18px] font-bold text-gray-900">No appointments available</p>
              <p className="text-[13px] text-gray-500 mt-2 max-w-[280px] mx-auto leading-relaxed">
                {isWeekend 
                  ? "The clinic may be closed for the weekend. Please select another date." 
                  : "All appointments for this day are fully booked or outside business hours. Please select another date."}
              </p>
            </div>
          </div>
        );
      })()}

      {selectedDate && !loading && slots.length > 0 && (
        <div className="flex-1 flex flex-col min-h-0 animate-fade-in">
          <div className="text-gray-900 mb-6 font-semibold px-2 text-[16px]">
            {new Date(slots[0]?.iso || Date.now()).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: selectedTimezone })}
          </div>
          <div className="flex-1 overflow-y-auto scroller pr-3 space-y-3 pb-2 relative">
            {slots.map((slot) => {
              const isSelected = selectedSlot?.iso === slot.iso;
              const formattedTime = formatSlotTime(slot.iso, selectedTimezone, is24HourFormat);
              
              if (isSelected) {
                return (
                  <div key={slot.iso} className="flex w-full justify-between h-[54px]">
                    <div className="animate-split-left rounded-xl flex justify-center items-center border shadow-inner">
                      <span className="text-[15px] tracking-wide font-bold">{formattedTime}</span>
                    </div>
                    <button 
                      onClick={goToForm}
                      className="animate-slide-next-in rounded-xl bg-[#1a56db] text-white font-bold flex justify-center items-center shadow-[0_4px_14px_0_rgba(26,86,219,0.39)] hover:bg-[#1e40af] hover:shadow-[0_6px_20px_rgba(26,86,219,0.23)] hover:-translate-y-[1px] transition-all duration-300"
                    >
                      <span>Next</span>
                    </button>
                  </div>
                );
              }

              return (
                <button
                  key={slot.iso}
                  onClick={() => selectSlot(slot)}
                  className="w-full rounded-xl px-5 py-4 text-center transition-all duration-300 relative border border-gray-200 text-[#1a56db] font-semibold hover:border-[#1a56db] hover:bg-[#eff6ff] hover:shadow-md hover:-translate-y-[1px] overflow-hidden"
                >
                  <div className="flex justify-center items-center relative z-10">
                    <span className="text-[15px] font-bold tracking-wide">{formattedTime}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
