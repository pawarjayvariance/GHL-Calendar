import { Loader2 } from 'lucide-react';
import type { BookingFormData } from '../types';

interface BookingFormProps {
  formData: BookingFormData;
  setFormData: (data: BookingFormData) => void;
  submitting: boolean;
  errorMsg: string;
  submitBooking: (e: React.FormEvent) => void;
}

export const BookingForm: React.FC<BookingFormProps> = ({
  formData,
  setFormData,
  submitting,
  errorMsg,
  submitBooking
}) => {
  return (
    <div className="animate-in fade-in slide-in-from-right-8 duration-300">
      <h2 className="text-2xl font-bold text-gray-900 mb-8">Enter Your Details</h2>

      <form onSubmit={submitBooking} className="max-w-md space-y-6">
        <div>
          <label className="block text-sm font-bold text-gray-700 mb-2">Name *</label>
          <input 
            type="text" 
            value={formData.name}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
            required 
            placeholder="John Doe"
            className="w-full border border-gray-300 rounded-xl px-4 py-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-shadow shadow-sm"
          />
        </div>
        
        <div>
          <label className="block text-sm font-bold text-gray-700 mb-2">Email *</label>
          <input 
            type="email" 
            value={formData.email}
            onChange={(e) => setFormData({ ...formData, email: e.target.value })}
            required 
            placeholder="john@example.com"
            className="w-full border border-gray-300 rounded-xl px-4 py-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-shadow shadow-sm"
          />
        </div>
        
        <div>
          <label className="block text-sm font-bold text-gray-700 mb-2">Phone *</label>
          <input 
            type="tel" 
            value={formData.phone}
            onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
            required 
            placeholder="+1 (555) 000-0000"
            className="w-full border border-gray-300 rounded-xl px-4 py-3.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-shadow shadow-sm"
          />
        </div>

        <div className="pt-6">
          <button 
            type="submit" 
            disabled={submitting}
            className="w-full bg-blue-600 text-white font-bold rounded-xl px-6 py-4 hover:bg-blue-700 transition-all disabled:opacity-70 disabled:cursor-not-allowed flex items-center justify-center shadow-md hover:shadow-lg transform hover:-translate-y-0.5 active:translate-y-0"
          >
            {submitting ? (
              <>
                <Loader2 className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" />
                Booking...
              </>
            ) : (
              'Schedule Event'
            )}
          </button>
        </div>

        {errorMsg && (
          <div className="mt-4 p-4 bg-red-50 rounded-lg border border-red-100 animate-in shake duration-300">
            <p className="text-red-600 text-sm text-center font-medium">{errorMsg}</p>
          </div>
        )}
      </form>
    </div>
  );
};
