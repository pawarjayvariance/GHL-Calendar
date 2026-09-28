import { ChevronLeft, ChevronRight } from 'lucide-react';
import { TimezonePicker } from './TimezonePicker';

interface CalendarGridProps {
  currentMonth: number;
  currentYear: number;
  selectedDate: { day: number, month: number, year: number } | null;
  blankDays: any[];
  daysInMonth: number[];
  changeMonth: (step: number) => void;
  selectDate: (day: number) => void;
  isPastDate: (day: number) => boolean;
  isToday: (day: number) => boolean;
  selectedTimezone: string;
  onTimezoneChange: (tz: string) => void;
  is24HourFormat: boolean;
}

export const CalendarGrid: React.FC<CalendarGridProps> = ({
  currentMonth,
  currentYear,
  selectedDate,
  blankDays,
  daysInMonth,
  changeMonth,
  selectDate,
  isPastDate,
  isToday,
  selectedTimezone,
  onTimezoneChange,
  is24HourFormat
}) => {
  const monthYearLabel = new Date(currentYear, currentMonth).toLocaleString('en-US', {
    month: 'long',
    year: 'numeric'
  });

  const now = new Date();
  const isPrevMonthDisabled = currentYear < now.getFullYear() || (currentYear === now.getFullYear() && currentMonth <= now.getMonth());

  return (
    <div className="flex flex-col h-full">
      <div className="flex justify-center items-center mb-8 space-x-6">
        <button 
          onClick={() => changeMonth(-1)} 
          disabled={isPrevMonthDisabled}
          className={`p-2 rounded-full transition-all duration-300 focus:outline-none flex items-center justify-center bg-gray-50 hover:bg-[#eff6ff] ${isPrevMonthDisabled ? 'text-gray-300 cursor-not-allowed bg-transparent hover:bg-transparent' : 'text-[#1a56db] hover:shadow-sm'}`}
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <span className="font-bold text-gray-900 w-48 text-center text-[18px] whitespace-nowrap">{monthYearLabel}</span>
        <button 
          onClick={() => changeMonth(1)} 
          className="p-2 rounded-full transition-all duration-300 focus:outline-none flex items-center justify-center text-[#1a56db] bg-gray-50 hover:bg-[#eff6ff] hover:shadow-sm"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-y-2 mb-4 text-[12px] text-gray-400 font-bold text-center uppercase tracking-wider">
        <div>Mon</div><div>Tue</div><div>Wed</div><div>Thu</div><div>Fri</div><div>Sat</div><div>Sun</div>
      </div>

      <div className="grid grid-cols-7 gap-y-3 gap-x-1 mb-8">
        {/* Render empty slots for the days before the 1st of the month */}
        {blankDays.map((_, i) => (
          <div key={`blank-${i}`} className="calendar-day"></div>
        ))}
        {daysInMonth.map((day) => {
          // Determine the state of each day to apply the correct styling
          const past = isPastDate(day);
          const selected = selectedDate?.day === day && selectedDate?.month === currentMonth && selectedDate?.year === currentYear;
          const today = isToday(day);

          return (
            <button
              key={day}
              onClick={() => selectDate(day)}
              disabled={past}
              className={`
                calendar-day rounded-full w-11 h-11 mx-auto flex items-center justify-center text-[15px] font-bold transition-all duration-300 relative
                ${selected ? 'bg-[#1a56db] text-white shadow-lg shadow-blue-500/30 transform scale-110' : ''}
                ${!past && !selected && !today ? 'text-[#1a56db] bg-[#f8fafc] hover:bg-[#eff6ff] hover:scale-105 hover:shadow-sm' : ''}
                ${past && !today ? 'text-gray-300 cursor-not-allowed font-medium' : ''}
                ${today && !selected && past ? 'text-gray-400 font-medium' : ''}
                ${today && !selected && !past ? 'text-[#1a56db] bg-blue-100 hover:bg-blue-200 hover:scale-105 hover:shadow-sm font-extrabold' : ''}
              `}
            >
              <div className="flex flex-col items-center justify-center w-full h-full">
                <span>{day}</span>
                {!past && !selected && (
                  <div className="w-[4px] h-[4px] bg-blue-200 rounded-full absolute bottom-1"></div>
                )}
                {selected && (
                  <div className="w-[4px] h-[4px] bg-white rounded-full absolute bottom-1"></div>
                )}
              </div>
            </button>
          );
        })}
      </div>

      <TimezonePicker 
        selectedTimezone={selectedTimezone} 
        onTimezoneChange={onTimezoneChange} 
        is24HourFormat={is24HourFormat}
      />
    </div>
  );
};
