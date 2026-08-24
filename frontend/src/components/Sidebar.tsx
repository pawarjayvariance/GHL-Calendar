import { ArrowLeft, Clock, Video, Calendar, Globe } from 'lucide-react';
import type { Slot, ViewState } from '../types';

interface SidebarProps {
  view: ViewState;
  setView: (view: ViewState) => void;
  selectedSlot: Slot | null;
  selectedTimezone: string;
}

export const Sidebar: React.FC<SidebarProps> = ({
  view,
  setView,
  selectedSlot,
  selectedTimezone,
}) => {
  const formatSlotTime = (slot: Slot) => {
    const date = new Date(slot.iso);
    const endDate = new Date(date.getTime() + 30 * 60000);
    
    const formatTime = (d: Date) => {
      let hours = d.getHours();
      const minutes = d.getMinutes();
      const ampm = hours >= 12 ? 'pm' : 'am';
      hours = hours % 12;
      hours = hours ? hours : 12;
      const mins = minutes < 10 ? '0' + minutes : minutes;
      return `${hours}:${mins}${ampm}`;
    };

    const options: Intl.DateTimeFormatOptions = { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' };
    const dateStr = date.toLocaleDateString('en-US', options);

    return `${formatTime(date)} - ${formatTime(endDate)}, ${dateStr}`;
  };

  return (
    <div className="p-8 lg:p-10 border-b lg:border-b-0 lg:border-r border-gray-100 bg-white lg:h-full flex flex-col min-h-0 relative">
      {view !== 'calendar' && (
        <button 
          onClick={() => setView('calendar')}
          className="mb-8 flex items-center w-10 h-10 justify-center rounded-full border border-gray-200 text-[#1a56db] hover:bg-[#eff6ff] hover:border-[#1a56db] transition-all duration-300"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
      )}

      <div className="overflow-y-auto flex-1 scroller pr-4 -mr-4">
        <div className="mb-8">
          <div className="text-gray-500 font-semibold mb-1 text-[15px]">Smart Sync</div>
          <h1 className="text-[32px] font-bold text-gray-900 tracking-tight leading-tight">Discovery Call</h1>
        </div>

        <div className="space-y-5 mb-8">
          <div className="flex items-center text-gray-600 font-semibold text-[15px]">
            <Clock className="w-[20px] h-[20px] mr-3 text-gray-400 flex-shrink-0" />
            <span>30 min</span>
          </div>
          <div className="flex items-start text-gray-600 font-medium text-[15px]">
            <Video className="w-[20px] h-[20px] mr-3 mt-[2px] text-gray-400 flex-shrink-0" />
            <span className="leading-snug">Web conferencing details provided upon confirmation.</span>
          </div>
          
          {selectedSlot && view !== 'calendar' && (
            <div className="animate-slide-up space-y-5 mt-5 pt-5 border-t border-gray-100">
              <div className="flex items-start text-gray-700 font-semibold text-[15px]">
                <Calendar className="w-[20px] h-[20px] mr-3 mt-[2px] text-[#1a56db] flex-shrink-0" />
                <span className="leading-snug text-gray-900">{formatSlotTime(selectedSlot)}</span>
              </div>
              <div className="flex items-start text-gray-700 font-semibold text-[15px]">
                <Globe className="w-[20px] h-[20px] mr-3 mt-[2px] text-[#1a56db] flex-shrink-0" />
                <span className="leading-snug">{selectedTimezone}</span>
              </div>
            </div>
          )}
        </div>

        <div className="text-[15px] text-gray-600 leading-[1.6]">
          <p className="font-bold text-gray-900 mb-2">SmartSync Product Consultation</p>
          <p className="mb-6">
            <a href="#" className="text-[#1a56db] hover:underline font-medium">SmartSync</a> bridges the gap between Dental PMS platforms and CRM systems through secure real-time synchronization.
          </p>
          <p className="font-bold text-gray-900 mb-3">During this session, we'll discuss:</p>
          <ul className="list-disc pl-5 space-y-2 marker:text-gray-400">
            <li>PMS to CRM integration</li>
            <li>Workflow automation</li>
            <li>Revenue analytics</li>
            <li>Patient activity synchronization</li>
          </ul>
        </div>
      </div>
    </div>
  );
};
