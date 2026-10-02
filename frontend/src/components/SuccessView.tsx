import { Check } from 'lucide-react';
import type { Slot } from '../types';

interface SuccessViewProps {
  selectedSlot: Slot | null;
  timezoneAbbr: string;
  selectedTimezone: string;
  email: string;
  duration?: number;
  resetBooking: () => void;
}

export const SuccessView: React.FC<SuccessViewProps> = ({
  selectedSlot,
  timezoneAbbr,
  selectedTimezone,
  email,
  duration,
  resetBooking
}) => {
  return (
    <div className="flex items-center justify-center h-full animate-in zoom-in-95 duration-500">
      <div className="text-center max-w-md w-full">
        <div className="w-24 h-24 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-8 shadow-sm">
          <Check className="w-12 h-12 text-green-600" strokeWidth={3} />
        </div>
        
        <h2 className="text-3xl font-extrabold text-gray-900 mb-3 tracking-tight">Booking Confirmed!</h2>
        <p className="text-gray-600 mb-8 text-lg">Your meeting has been successfully scheduled.</p>
        
        <div className="bg-gray-50 rounded-xl p-6 mb-8 text-left border border-gray-100 shadow-sm">
          <div className="space-y-4 text-sm">
            <div className="flex justify-between items-center border-b border-gray-200 pb-3">
              <span className="text-gray-500 font-medium">Date:</span>
              <span className="font-bold text-gray-900">
                {selectedSlot ? new Date(selectedSlot.iso).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: selectedTimezone }) : ''}
              </span>
            </div>
            <div className="flex justify-between items-center border-b border-gray-200 pb-3">
              <span className="text-gray-500 font-medium">Time:</span>
              <span className="font-bold text-gray-900">{selectedSlot?.display}</span>
            </div>
            <div className="flex justify-between items-center border-b border-gray-200 pb-3">
              <span className="text-gray-500 font-medium">Duration:</span>
              <span className="font-bold text-gray-900">{selectedSlot?.duration || duration} Minutes</span>
            </div>
            <div className="flex justify-between items-center border-b border-gray-200 pb-3">
              <span className="text-gray-500 font-medium">Timezone:</span>
              <span className="font-bold text-gray-900">{timezoneAbbr}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-gray-500 font-medium">Email:</span>
              <span className="font-bold text-gray-900">{email}</span>
            </div>
          </div>
        </div>
        
        <p className="text-sm text-gray-500 mb-8 font-medium bg-blue-50 p-4 rounded-lg text-blue-800">
          A calendar invitation has been sent to your email address.
        </p>
        
        <button 
          onClick={() => {
            resetBooking();
          }} 
          className="text-blue-600 hover:text-blue-800 font-bold text-sm px-6 py-3 rounded-lg hover:bg-blue-50 transition-colors"
        >
          Book Another Appointment
        </button>
      </div>
    </div>
  );
};
