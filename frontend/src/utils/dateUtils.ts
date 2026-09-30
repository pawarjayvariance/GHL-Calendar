export const formatSlotTime = (iso: string, timezone: string, is24Hour: boolean = false) => {
  const date = new Date(iso);
  const formatted = date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: !is24Hour,
    timeZone: timezone
  });
  
  if (!is24Hour) {
    return formatted.replace(/^0/, '').replace(' AM', 'am').replace(' PM', 'pm');
  }
  
  return formatted;
};

export const formatUTCTime = (iso: string) => {
  const date = new Date(iso);
  return date.toISOString().substring(11, 19) + 'Z';
};

export const getTimezoneAbbr = (timezone: string) => {
  try {
    const date = new Date();
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      timeZoneName: 'short'
    });
    const parts = formatter.formatToParts(date);
    const tzPart = parts.find(part => part.type === 'timeZoneName');
    return tzPart ? tzPart.value : '';
  } catch (e) {
    return timezone;
  }
};

export const convertLocalToUTC = (dateStr: string, timeStr: string, timezone: string) => {
  const [m, d, y] = dateStr.split('/');
  const [h, min, s] = timeStr.split(':');
  
  let utcDate = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d), Number(h), Number(min), Number(s)));
  
  const tzFormatter = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
  });
  
  let guess = utcDate;
  for (let i = 0; i < 5; i++) {
      const tzString = tzFormatter.format(guess);
      const [tzDate, tzTime] = tzString.split(', ');
      const targetString = `${dateStr}, ${timeStr}`;
      const actualString = `${tzDate}, ${tzTime}`;
      
      if (targetString === actualString) {
          break;
      }
      
      const [tzM, tzD, tzY] = tzDate.split('/');
      const [tzH, tzMin, tzS] = tzTime.split(':');
      const actualUTC = new Date(Date.UTC(Number(tzY), Number(tzM) - 1, Number(tzD), Number(tzH), Number(tzMin), Number(tzS)));
      
      const diff = actualUTC.getTime() - utcDate.getTime();
      guess = new Date(guess.getTime() - diff);
  }
  
  return guess;
};

export interface TimeWindow {
  start: number; // epoch ms
  end: number;   // epoch ms
}

/**
 * Merges contiguous or overlapping discrete slots (e.g. 10:15, 10:30) into
 * continuous available time intervals (e.g. [10:15, 10:45]).
 */
export const buildContinuousWindows = (
  slotIsoList: string[],
  defaultSlotDurationMinutes: number = 15
): TimeWindow[] => {
  if (!slotIsoList || slotIsoList.length === 0) return [];

  // Convert to timestamps, filter invalid, and sort chronologically
  const timestamps = slotIsoList
    .map((iso) => new Date(iso).getTime())
    .filter((t) => !isNaN(t))
    .sort((a, b) => a - b);

  if (timestamps.length === 0) return [];

  // Deduplicate timestamps
  const uniqueTimestamps = Array.from(new Set(timestamps));

  // Determine slot step (e.g. 15 minutes = 900,000 ms) based on the smallest gap between consecutive slots
  let slotStepMs = Infinity;
  for (let i = 1; i < uniqueTimestamps.length; i++) {
    const diff = uniqueTimestamps[i] - uniqueTimestamps[i - 1];
    if (diff > 0 && diff < slotStepMs) {
      slotStepMs = diff;
    }
  }
  
  // Fallback to default if only 1 slot exists or the minimum gap is unreasonably large (> 60 mins)
  if (slotStepMs === Infinity || slotStepMs > 60 * 60 * 1000) {
    slotStepMs = defaultSlotDurationMinutes * 60 * 1000;
  }

  // Merge contiguous slots into intervals
  const windows: TimeWindow[] = [];
  let currentWindow: TimeWindow = {
    start: uniqueTimestamps[0],
    end: uniqueTimestamps[0] + slotStepMs
  };

  for (let i = 1; i < uniqueTimestamps.length; i++) {
    const time = uniqueTimestamps[i];
    if (time <= currentWindow.end) {
      // Contiguous or overlapping slot -> extend current window
      currentWindow.end = Math.max(currentWindow.end, time + slotStepMs);
    } else {
      // Gap detected -> finalize previous window and start a new one
      windows.push(currentWindow);
      currentWindow = { start: time, end: time + slotStepMs };
    }
  }
  windows.push(currentWindow);

  return windows;
};

/**
 * Checks whether a given slot [slotStartMs, slotStartMs + durationMs]
 * is fully contained within at least one continuous free time window,
 * OR starts inside a continuous free window with sufficient remaining availability
 * (e.g. off-grid slot 10:20 within a 10:15-10:45 block).
 */
export const isSlotAvailableInWindows = (
  slotStartMs: number,
  durationMinutes: number,
  windows: TimeWindow[],
  minRequiredMinutes: number = 15
): boolean => {
  if (!windows || windows.length === 0) return false;
  const toleranceMs = 60 * 1000; // 1-minute tolerance for boundary and clock variance

  // Check 1: Does the full requested duration fit inside any continuous window?
  const slotEndMs = slotStartMs + durationMinutes * 60 * 1000;
  const fullFit = windows.some(
    (w) => (w.start - toleranceMs) <= slotStartMs && (slotEndMs - toleranceMs) <= w.end
  );
  if (fullFit) return true;

  // Check 2: Does the slot start inside an available window and have at least
  // minRequiredMinutes (e.g. 15 or 20 mins) of remaining availability before the window ends?
  // This allows off-grid slots (e.g. 10:20 - 10:40) to be booked inside combined GHL slots (10:15 - 10:45).
  const minRequiredMs = Math.min(durationMinutes, minRequiredMinutes) * 60 * 1000;
  return windows.some(
    (w) => (w.start - toleranceMs) <= slotStartMs && (w.end - slotStartMs + toleranceMs) >= minRequiredMs
  );
};
