export interface Slot {
  iso: string;
  display: string;
  utcTime: string;
  count: number;
}

export interface BookingFormData {
  name: string;
  email: string;
  phone: string;
}

export type ViewState = 'calendar' | 'form' | 'success';

export interface LocationConfig {
  ghlToken: string;
  locationId: string;
  targetCalendarIds: string[];
}

export interface DebugInfo {
  selectedDate: string;
  utcOffset: string;
  startLocal: string;
  endLocal: string;
  startUTC: string;
  endUTC: string;
  startMs: number | string;
  endMs: number | string;
  apiUrl: string;
  responseReceived: boolean;
  apiSuccess: boolean;
  sampleSlot: Slot | null;
}
