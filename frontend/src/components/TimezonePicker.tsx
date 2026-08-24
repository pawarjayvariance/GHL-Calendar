import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Search, Globe, ChevronDown, Check } from 'lucide-react';

interface TimezonePickerProps {
  selectedTimezone: string;
  onTimezoneChange: (tz: string) => void;
  is24HourFormat: boolean;
}

// Group timezones by general region
const getRegion = (tz: string) => {
  const parts = tz.split('/');
  if (parts.length > 1) {
    let region = parts[0];
    if (region === 'America') return 'US/CANADA & LATIN AMERICA';
    if (region === 'Europe') return 'EUROPE';
    if (region === 'Asia') return 'ASIA';
    if (region === 'Africa') return 'AFRICA';
    if (region === 'Australia') return 'AUSTRALIA';
    if (region === 'Pacific') return 'PACIFIC';
    if (region === 'Indian') return 'INDIAN OCEAN';
    if (region === 'Antarctica') return 'ANTARCTICA';
    if (region === 'Atlantic') return 'ATLANTIC';
  }
  return 'OTHER';
};

// Format timezone name for display
const formatTzName = (tz: string) => {
  try {
    const formatter = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'long' });
    const parts = formatter.formatToParts(new Date());
    const longName = parts.find(p => p.type === 'timeZoneName')?.value;
    
    // Some browsers return GMT+XX for obscure timezones, fallback to raw IANA if so
    if (longName && !longName.startsWith('GMT')) {
      return longName;
    }
    return tz;
  } catch (e) {
    return tz;
  }
};

// Calculate current time in given timezone
const getCurrentTimeInTz = (tz: string, is24Hour: boolean) => {
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hour: 'numeric',
      minute: '2-digit',
      hour12: !is24Hour
    });
    const timeString = formatter.format(new Date());
    if (!is24Hour) {
      return timeString.replace(/^0/, '').replace(' AM', 'am').replace(' PM', 'pm');
    }
    return timeString;
  } catch (e) {
    return '';
  }
};

export const TimezonePicker: React.FC<TimezonePickerProps> = ({
  selectedTimezone,
  onTimezoneChange,
  is24HourFormat
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Update clock every minute by triggering a re-render
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!isOpen) return;
    const interval = setInterval(() => setTick(t => t + 1), 60000);
    return () => clearInterval(interval);
  }, [isOpen]);

  // Scroll to selected option when opened
  useEffect(() => {
    if (isOpen && dropdownRef.current) {
      setTimeout(() => {
        const selectedEl = dropdownRef.current?.querySelector('[data-selected="true"]');
        if (selectedEl) {
          selectedEl.scrollIntoView({ block: 'center' });
        }
      }, 10);
    }
  }, [isOpen]);

  // Handle outside click
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Generate grouped timezones
  const groupedTimezones = useMemo(() => {
    const allTzs = Intl.supportedValuesOf('timeZone');
    const seenNames = new Set<string>();
    const deduplicatedTzs: string[] = [];

    // Deduplicate by the exact string that will be displayed in the UI
    for (const tz of allTzs) {
      const displayName = formatTzName(tz);
      if (!seenNames.has(displayName)) {
        seenNames.add(displayName);
        deduplicatedTzs.push(tz);
      }
    }
    
    let filtered = deduplicatedTzs;
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      filtered = deduplicatedTzs.filter(tz => tz.toLowerCase().includes(query) || formatTzName(tz).toLowerCase().includes(query));
    }

    const groups: Record<string, string[]> = {};
    filtered.forEach(tz => {
      const region = getRegion(tz);
      if (!groups[region]) groups[region] = [];
      groups[region].push(tz);
    });

    return groups;
  }, [searchQuery]);

  // Determine label for button
  const buttonLabel = useMemo(() => {
    try {
      const formatter = new Intl.DateTimeFormat('en-US', { timeZone: selectedTimezone, timeZoneName: 'short' });
      const parts = formatter.formatToParts(new Date());
      const abbr = parts.find(p => p.type === 'timeZoneName')?.value || '';
      return `${formatTzName(selectedTimezone)} ${abbr ? `(${abbr})` : ''}`;
    } catch {
      return formatTzName(selectedTimezone);
    }
  }, [selectedTimezone]);

  return (
    <div className="mt-4 text-left relative z-20" ref={dropdownRef}>
      <label className="block text-[11px] font-bold text-gray-400 uppercase tracking-widest mb-3">Timezone</label>
      
      <div
        onClick={() => setIsOpen(true)}
        className={`w-full bg-white border rounded-xl px-4 py-3 text-[14px] font-medium text-gray-700 flex justify-between items-center transition-all duration-300 cursor-text ${isOpen ? 'border-[#1a56db] ring-4 ring-blue-500/10' : 'border-gray-200 hover:border-gray-300 shadow-sm hover:shadow'}`}
      >
        <div className="flex items-center gap-2 flex-1 min-w-0 mr-2">
          {isOpen ? (
            <Search className="w-4 h-4 text-[#1a56db] shrink-0" />
          ) : (
            <Globe className="w-4 h-4 text-gray-400 shrink-0" />
          )}
          {isOpen ? (
            <input
              type="text"
              placeholder="Search..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-transparent focus:outline-none text-[14px] placeholder:text-gray-400"
              autoFocus
            />
          ) : (
            <span className="truncate">{buttonLabel}</span>
          )}
        </div>
        {!isOpen && (
          <div className="flex items-center gap-3 shrink-0">
            <span className="text-gray-400 text-[13px]">{getCurrentTimeInTz(selectedTimezone, is24HourFormat)}</span>
            <ChevronDown className="w-4 h-4 text-gray-400 transition-transform duration-300" />
          </div>
        )}
      </div>

      {isOpen && (
        <div className="absolute bottom-[100%] left-0 mb-2 w-full sm:w-[400px] sm:-left-4 bg-white border border-gray-100 rounded-xl shadow-[0_-20px_60px_-15px_rgba(0,0,0,0.1)] z-50 overflow-hidden animate-slide-up origin-bottom">

          {/* List */}
          <div className="max-h-[320px] overflow-y-auto scroller p-2">
            {Object.keys(groupedTimezones).length === 0 ? (
              <div className="text-center py-8 text-gray-500 text-[14px]">No timezones found</div>
            ) : (
              Object.keys(groupedTimezones).sort().map(region => (
                <div key={region} className="mb-4 last:mb-0">
                  <div className="px-3 py-2 text-[11px] font-bold text-gray-400 uppercase tracking-widest sticky top-0 bg-white/95 backdrop-blur z-10">
                    {region}
                  </div>
                  <div className="space-y-0.5">
                    {groupedTimezones[region].map(tz => {
                      const isSelected = selectedTimezone === tz || formatTzName(selectedTimezone) === formatTzName(tz);
                      return (
                        <button
                          key={tz}
                          data-selected={isSelected}
                          onClick={() => {
                            onTimezoneChange(tz);
                            setIsOpen(false);
                          }}
                          className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-[14px] transition-colors ${
                            isSelected 
                              ? 'bg-[#eff6ff] text-[#1a56db]' 
                              : 'text-gray-700 hover:bg-gray-50'
                          }`}
                        >
                          <span className={`truncate pr-4 ${isSelected ? 'font-semibold' : ''}`}>
                            {formatTzName(tz)}
                          </span>
                          <div className="flex items-center gap-3 shrink-0">
                            <span className={`text-[13px] ${isSelected ? 'text-[#1a56db]' : 'text-gray-500'}`}>
                              {getCurrentTimeInTz(tz, is24HourFormat)}
                            </span>
                            {isSelected ? (
                              <Check className="w-4 h-4 text-[#1a56db]" />
                            ) : (
                              <div className="w-4 h-4" /> // spacer
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};
