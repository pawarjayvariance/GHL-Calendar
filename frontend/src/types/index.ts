export interface Slot {
  iso: string;
  display: string;
  utcTime: string;
  count: number;
  providerIds?: string[];
  operatoryIds?: string[];
  providerId?: string; // Kept for backwards compatibility
}

export type ViewState = 'calendar' | 'form' | 'success';
