export interface ProviderCalendarMapping {
  pmsOperatorId: string;
  ghlCalendarId: string;
}

export interface LocationConfig {
  connectorId: string;
  ghlLocationId: string;
  subDomain: string;
  nexhealthLocationId: string;
  loctaionName: string;
  source: string;
  availabilityProvider: 'GHL' | 'NexHealth' | string;
  nexhealthToken: string;
  ghlToken?: string;
  providerCalendarMappings: ProviderCalendarMapping[];
  ghlCustomFormId: string;
  targetDoctorIds: string[];
  slot_length?: number;
  slotLength?: number;
}

export interface GHLResponse {
  statusCode: number;
  isSuccess: boolean;
  message: string;
  result: LocationConfig;
}
