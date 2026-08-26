export interface Slot {
  iso: string;
  display: string;
  utcTime: string;
  count: number;
}

export type ViewState = 'calendar' | 'form' | 'success';
