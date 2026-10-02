export interface Slot {
  iso: string;
  display: string;
  utcTime: string;
  count: number;
  duration?: number;
  providerIds?: string[];
  operatoryIds?: string[];
  providerId?: string; // Kept for backwards compatibility
}

export type ViewState = 'calendar' | 'form' | 'success';

// GHL API Types
export interface GHLFreeSlotsResponse {
  [date: string]: {
    slots?: string[];
  };
}

export interface GHLContactResponse {
  contact?: {
    id: string;
    [key: string]: unknown;
  };
}

export interface GHLBookingResponse {
  id?: string;
  [key: string]: unknown;
}

export interface ApiErrorResponse {
  message?: string;
  [key: string]: unknown;
}
