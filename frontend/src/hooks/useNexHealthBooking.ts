import { useState } from 'react';
import axios from 'axios';
import type { Slot, GHLContactResponse } from '../types';
import type { LocationConfig } from '../types/config';

export function useNexHealthBooking(selectedSlot: Slot | null, config: LocationConfig, onSuccess: () => void) {
  const [submitting, setSubmitting] = useState(false);
  const [bookedEmail, setBookedEmail] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [view, setView] = useState<'calendar' | 'form' | 'success'>('calendar');
  const [formId, setFormId] = useState<string>('');

  const goToForm = () => {
    if (!selectedSlot) return;
    
    setErrorMsg('');
    
    try {
      if (config && config.ghlCustomFormId) {
        setFormId(config.ghlCustomFormId);
      } else {
        setFormId('');
      }
    } catch (e) {
      setFormId('');
    }

    setView('form');
  };

  const resetBooking = () => {
    setView('calendar');
    setErrorMsg('');
  };

  const submitBooking = async (
    e?: React.FormEvent,
    overrideData?: { name: string; email: string; phone: string; dateOfBirth?: string },
    overrideSlot?: Slot | null
  ) => {
    if (e && e.preventDefault) {
      e.preventDefault();
    }
    
    let activeSlot = overrideSlot || selectedSlot;
    
    // Fallback to localStorage if state was lost (e.g., page refresh)
    if (!activeSlot) {
      const stored = localStorage.getItem('pending_ghl_slot');
      if (stored) {
        try {
          activeSlot = JSON.parse(stored);
        } catch (e) {}
      }
    }

    if (!activeSlot) return;

    setSubmitting(true);
    setErrorMsg('');

    const finalName = overrideData?.name?.trim() || '';
    const finalEmail = overrideData?.email?.trim() || '';
    const finalPhone = overrideData?.phone?.trim() || '';
    const finalDob = overrideData?.dateOfBirth?.trim() || '';
    setBookedEmail(finalEmail);

    try {
      let startTimeUTC = activeSlot.iso;
      if (startTimeUTC.includes('.')) {
        startTimeUTC = startTimeUTC.replace(/\.\d{3}Z$/, 'Z');
      }
      if (!startTimeUTC.endsWith('Z')) {
        startTimeUTC = new Date(startTimeUTC).toISOString().replace(/\.\d{3}Z$/, 'Z');
      }

      const baseUrl = 'https://services.leadconnectorhq.com';

      let fName = finalName;
      let lName = "";
      if (finalName) {
        const nameParts = finalName.trim().split(/\s+/);
        if (nameParts.length > 1) {
          fName = nameParts[0];
          lName = nameParts.slice(1).join(" ");
        }
      }

      let createdNexHealthApptId: string | null = null;

      if (config.availabilityProvider === 'NexHealth') {
        try {
          // A. Create/Upsert Patient in NexHealth
          const nhPatientPayload = {
            provider: { provider_id: Number(activeSlot.providerId) },
            patient: {
              first_name: fName,
              last_name: lName,
              email: finalEmail,
              date_of_birth: finalDob || '', // Explicitly defining the key
              cell_phone_number: finalPhone
            },
            // return_existing_if_match: false
          };

          const nhPatientRes = await axios.post('https://nexhealth.info/patients', nhPatientPayload, {
            params: {
              subdomain: config.subDomain,
              location_id: config.nexhealthLocationId
            },
            headers: {
              Authorization: `Bearer ${config.nexhealthToken}`,
              'Content-Type': 'application/json',
              'Accept': 'application/json',
              'Nex-Api-Version': 'v3.1.0'
            }
          });

          // Extract patient ID depending on standard NexHealth response structure
          const patientId = nhPatientRes.data?.data?.id || nhPatientRes.data?.id;
          
          if (!patientId) {
             throw new Error("Could not create patient in NexHealth.");
          }

          // B. Book Appointment in NexHealth
          // Format start_time to YYYY-MM-DDThh:mm:ss+0000
          let nhStartTime = activeSlot.iso;
          if (nhStartTime.includes('.')) {
             nhStartTime = nhStartTime.split('.')[0] + '+0000';
          } else if (nhStartTime.endsWith('Z')) {
             nhStartTime = nhStartTime.replace('Z', '+0000');
          }

          const opId = activeSlot.operatoryIds && activeSlot.operatoryIds.length > 0 ? activeSlot.operatoryIds[0] : undefined;

          const nhApptPayload = {
            appointments_per_timeslot: 1,
            appt: {
              patient_id: Number(patientId),
              provider_id: Number(activeSlot.providerId),
              ...(opId && { operatory_id: Number(opId) }),
              start_time: nhStartTime
            }
          };

          const nhApptRes = await axios.post('https://nexhealth.info/appointments', nhApptPayload, {
            params: {
              subdomain: config.subDomain,
              location_id: config.nexhealthLocationId
            },
            headers: {
              Authorization: `Bearer ${config.nexhealthToken}`,
              'Content-Type': 'application/json',
              'Accept': 'application/json',
              'Nex-Api-Version': 'v3.1.0'
            }
          });

          // Save appointment ID for potential rollback
          createdNexHealthApptId = nhApptRes.data?.data?.id || nhApptRes.data?.id || nhApptRes.data?.appt?.id;
          
        } catch (nhError) {
          console.error('[NexHealth Phase Error]', nhError);
          throw new Error("Failed to book appointment in NexHealth. Please try again.");
        }
      }

      try {
        // 1. Upsert Contact in GHL before booking an appointment
        const contactRes = await axios.post<GHLContactResponse>(
          `${baseUrl}/contacts/upsert`,
          {
            locationId: config?.ghlLocationId,
            email: finalEmail,
            phone: finalPhone,
            firstName: fName,
            ...(lName && { lastName: lName }),
            source: "Direct Booking Widget"
          },
          {
            headers: {
              Authorization: `Bearer ${config?.ghlToken}`,
              Version: '2021-07-28',
              'Content-Type': 'application/json'
            },
            // @ts-ignore
            locationContext: { locationId: config?.ghlLocationId, provider: config?.availabilityProvider }
          }
        );
        
        const contactId = contactRes.data?.contact?.id;
        if (!contactId) {
          console.error('[Contact Upsert Error] No contactId returned:', contactRes.data);
          throw new Error("We couldn't process your information. Please try again or contact the clinic directly.");
        }

        const startUTCISO = startTimeUTC;
        const endUTCISO = new Date(new Date(startUTCISO).getTime() + 30 * 60 * 1000).toISOString();

        // Determine all possible IDs (providers + operatories) to iterate over (waterfall)
        const possibleIds = [...(activeSlot.providerIds || []), ...(activeSlot.operatoryIds || [])];
        if (possibleIds.length === 0 && activeSlot.providerId) {
          possibleIds.push(activeSlot.providerId);
        }
        if (possibleIds.length === 0 && config?.providerCalendarMappings?.length > 0) {
          possibleIds.push(config.providerCalendarMappings[0].pmsOperatorId);
        }

        const ghlToken = config?.ghlToken;
        const targetTimestamp = new Date(startUTCISO).getTime();
        let booked = false;

        // 2. Book the Appointment in GHL natively (Waterfall)
        let checkedCalendars = 0;
        for (const pmsOperatorId of possibleIds) {
          // Using loose equality (==) in case pmsOperatorId is a number from the API but a string in config
          // eslint-disable-next-line eqeqeq
          const matchedCalendarMapping = config?.providerCalendarMappings?.find((mappingObj) => mappingObj.pmsOperatorId == pmsOperatorId);
          const targetGhlCalendarId = matchedCalendarMapping?.ghlCalendarId;
          
          if (!targetGhlCalendarId) {
            console.warn(`[Mapping Missing] No GHL Calendar ID mapped for NexHealth provider: ${pmsOperatorId}`);
            continue;
          }
          
          checkedCalendars++;

          try {
            // Check availability first.
            // Widen the search window to start of day to ensure the API doesn't exclude boundary slots.
            const queryStart = targetTimestamp - 24 * 60 * 60 * 1000;
            const queryEnd = targetTimestamp + 24 * 60 * 60 * 1000;

            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const freeSlotsRes = await axios.get<any>(
              `${baseUrl}/calendars/${targetGhlCalendarId}/free-slots`,
              {
                params: {
                  startDate: queryStart,
                  endDate: queryEnd,
                  timezone: "UTC"
                },
                headers: {
                  Authorization: `Bearer ${ghlToken}`,
                  Version: '2021-07-28'
                },
                // @ts-ignore
                locationContext: { locationId: config?.ghlLocationId, provider: config?.availabilityProvider }
              }
            );

            let isAvailable = false;
            
            // GHL returns slots keyed by date, or sometimes in a nested object. Let's recursively search for the slot string to be extremely safe.
            const checkSlots = (obj: any) => {
               if (!obj) return;
               if (Array.isArray(obj)) {
                  obj.forEach(slot => {
                     if (typeof slot === 'string') {
                        const slotTime = new Date(slot).getTime();
                        // Compare up to the minute (allow up to 60 seconds of variance for safety)
                        if (Math.abs(slotTime - targetTimestamp) < 60000) {
                           isAvailable = true;
                        }
                     } else if (typeof slot === 'object') {
                        checkSlots(slot);
                     }
                  });
               } else if (typeof obj === 'object') {
                  Object.values(obj).forEach(val => checkSlots(val));
               }
            };

            checkSlots(freeSlotsRes.data);

            if (!isAvailable) continue; // Try next provider

            // Book the appointment
            await axios.post(
              `${baseUrl}/calendars/events/appointments`,
              {
                calendarId: targetGhlCalendarId,
                locationId: config?.ghlLocationId,
                contactId: contactId,
                startTime: startUTCISO,
                endTime: endUTCISO,
                title: finalName || "Direct Booking",
                appointmentStatus: "confirmed"
              },
              {
                headers: {
                  Authorization: `Bearer ${config?.ghlToken}`,
                  Version: '2021-07-28',
                  'Content-Type': 'application/json'
                },
                // @ts-ignore
                locationContext: { locationId: config?.ghlLocationId, provider: config?.availabilityProvider }
              }
            );

            booked = true;
            break; // Stop once booked
          } catch (err) {
            console.error(`Error booking on calendar ${targetGhlCalendarId}`, err);
          }
        }

        if (!booked) {
          if (checkedCalendars === 0) {
             throw new Error("Configuration Error: No GoHighLevel Calendars are mapped to this NexHealth provider. Please check your backend configuration.");
          }
          throw new Error("Unfortunately, this time slot was just booked by someone else. Please go back and choose a different time.");
        }

        setView('success');
        onSuccess();
      } catch (ghlError: any) {
        // Rollback mechanism
        if (createdNexHealthApptId) {
          try {
            await axios.delete(`https://nexhealth.info/appointments/${createdNexHealthApptId}`, {
              headers: { Authorization: `Bearer ${config.nexhealthToken}` }
            });
            console.log('[Rollback] Successfully removed NexHealth appointment', createdNexHealthApptId);
          } catch (rollbackError) {
            console.error("[CRITICAL] Rollback failed. Orphaned appointment in NexHealth.", rollbackError);
          }
        }
        throw ghlError; // Rethrow so the outer catch can set the errorMsg
      }
    } catch (error: unknown) {
      if (axios.isAxiosError(error)) {
        console.error('[Booking Error]', error);
        setErrorMsg(error.message || 'We couldn\'t complete your booking right now. Please try again.');
      } else if (error instanceof Error) {
        setErrorMsg(error.message);
      } else {
        setErrorMsg('An unexpected error occurred. Please try again in a moment.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const mappedGhlCalendarId = '';

  return {
    view,
    setView,
    submitting,
    errorMsg,
    setErrorMsg,
    goToForm,
    resetBooking,
    submitBooking,
    formId,
    bookedEmail,
    mappedGhlCalendarId
  };
}
