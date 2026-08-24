export const formatSlotTime = (iso: string, timezone: string, is24Hour: boolean = false) => {
  const date = new Date(iso);
  const formatted = date.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: !is24Hour,
    timeZone: timezone
  });
  
  // Make 12h format look cleaner (e.g. "9:00am" instead of "09:00 AM") like Calendly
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
