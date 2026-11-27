import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { Slot } from '../types';

interface SubmittedContact {
  name: string;
  email: string;
  phone: string;
}

// First non-empty string value among the given field names.
const pickField = (obj: Record<string, unknown>, keys: string[]) => {
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return '';
};

/**
 * Reads the patient's name, email and phone from a message the GHL form sends after a successful submit.
 * Returns null if the message is not a form submission, or has no email.
 *
 * GHL's own message (no custom script in the form needed):
 *   ["set-sticky-contacts", "_ud", "<the submitted contact as JSON>", locationId, fingerprint]
 * Older submit messages (e.g. from the custom script some forms still have) are still accepted.
 */
export const readGhlSubmittedContact = (data: unknown): SubmittedContact | null => {
  let source: Record<string, unknown> | null = null;

  if (Array.isArray(data)) {
    if (data[0] !== 'set-sticky-contacts') return null;
    // The contact is the item that parses to an object; "_ud", locationId etc. are skipped.
    for (const item of data.slice(1)) {
      try {
        const parsed = typeof item === 'string' ? JSON.parse(item) : item;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          source = parsed as Record<string, unknown>;
          break;
        }
      } catch {
        // Not JSON, e.g. "_ud" or the location ID.
      }
    }
    if (!source) {
      console.warn('[GHL FORM] Submission message has no email. Payload keys: []');
      return null;
    }
  } else if (data && typeof data === 'object') {
    const msg = data as Record<string, unknown>;
    const isSubmitEvent =
      msg.type === 'form-submission-successful' ||
      msg.event === 'form_submit' ||
      msg.type === 'ghl-form-submission' ||
      msg.message === 'go-high-level-form-submit' ||
      msg.message === 'leadconnector-form-submit' ||
      (typeof msg.message === 'string' && msg.message.includes('form-submit')) ||
      (typeof msg.type === 'string' && msg.type.includes('form'));
    if (!isSubmitEvent) return null;
    source = (msg.formData || msg.data || msg) as Record<string, unknown>;
  } else {
    return null;
  }

  const firstName = pickField(source, ['first_name', 'firstName', 'contact.first_name']);
  const lastName = pickField(source, ['last_name', 'lastName', 'contact.last_name']);
  const contact: SubmittedContact = {
    email: pickField(source, ['email', 'email_address', 'contact.email']),
    phone: pickField(source, ['phone', 'phone_number', 'contact.phone']),
    name:
      pickField(source, ['full_name', 'fullName', 'name', 'contact.name']) ||
      [firstName, lastName].filter(Boolean).join(' ') ||
      'Guest'
  };

  if (!contact.email && Array.isArray(source.formElements)) {
    const emailField = (source.formElements as Array<Record<string, unknown>>).find(
      (f) => f.name === 'email' || f.type === 'email'
    );
    if (typeof emailField?.value === 'string') contact.email = emailField.value;
  }

  if (!contact.email) {
    // Field names only, never values, so the log contains no patient data.
    console.warn('[GHL FORM] Submission message has no email. Payload keys:', Object.keys(source));
    return null;
  }
  return contact;
};

interface BookingFormProps {
  selectedSlot: Slot | null;
  formId: string;
  mappedGhlCalendarId?: string;
  submitting: boolean;
  errorMsg: string;
  submitBooking: (e?: React.FormEvent, overrideData?: { name: string; email: string; phone: string }) => void;
  onGoBack: () => void;
}

export const BookingForm: React.FC<BookingFormProps> = ({
  selectedSlot,
  formId,
  mappedGhlCalendarId,
  submitting,
  errorMsg,
  submitBooking,
  onGoBack
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const submitBookingRef = useRef(submitBooking);
  // GHL may send its submit message more than once: start the booking only once per form submit.
  // Resets on its own because this component remounts every time the form is shown again.
  const bookingStartedRef = useRef(false);

  useEffect(() => {
    submitBookingRef.current = submitBooking;
  }, [submitBooking]);

  useEffect(() => {
    // Dynamically inject the GoHighLevel widget script if it's not already on the page.
    // This script is required to render the GHL forms inside an iframe.
    const existingScript = document.querySelector('script[src="https://link.msgsndr.com/js/form_embed.js"]');
    if (!existingScript) {
      const script = document.createElement('script');
      script.src = "https://link.msgsndr.com/js/form_embed.js";
      script.async = true;
      document.body.appendChild(script);
    }

    // Listen for cross-origin messages from the embedded GHL iframe.
    // This tells us when the form has loaded, and when it was submitted: after a successful submit GHL sends
    // ["set-sticky-contacts", ...] with the contact, and we book from that, inside this iframe, with no redirect.
    const handleMessage = (e: MessageEvent) => {
      // SECURITY: Strictly validate the origin to prevent Cross-Site Scripting (XSS)
      const ALLOWED_ORIGINS = ['https://link.msgsndr.com', 'https://api.leadconnectorhq.com', 'https://backend.leadconnectorhq.com', 'https://www.leadconnectorhq.com'];
      if (!ALLOWED_ORIGINS.includes(e.origin)) {
        console.warn('[IFRAME MESSAGE] Blocked message from origin:', e.origin);
        return; 
      }

      try {
        let msgData = e.data;
        
        if (typeof msgData === 'string') {
           if (msgData.includes('[iFrameSizer]') && msgData.includes(':size')) {
             setIframeLoaded(true);
           }
           try { msgData = JSON.parse(msgData); } catch {}
        }
        
        // Debug: log which message GHL sent (message name only, never the contact data).
        if (Array.isArray(msgData)) {
          console.log('[GHL FORM MESSAGE]', msgData[0]);
        } else if (typeof msgData === 'object' && msgData !== null) {
          console.log('[GHL FORM MESSAGE]', msgData.type || msgData.event || msgData.message || 'object');
        }

        const contact = readGhlSubmittedContact(msgData);
        if (!contact) return;

        // GHL may send the message more than once: book only once per form submit.
        if (bookingStartedRef.current) return;
        bookingStartedRef.current = true;

        // No ghl_redirect_pending flag any more: with no redirect, a leftover flag would make the next
        // page load think it was returning from a redirect and show an error.
        localStorage.setItem('pending_ghl_contact', JSON.stringify(contact));
        submitBookingRef.current(undefined, contact);

      } catch (err) {
        console.error('Error parsing iframe message:', err);
      }
    };

    window.addEventListener('message', handleMessage);
    
    const fallbackTimer = setTimeout(() => {
      setIframeLoaded(true);
    }, 8000);

    return () => {
      window.removeEventListener('message', handleMessage);
      clearTimeout(fallbackTimer);
    };
  }, []);

  if (!formId && !submitting && !errorMsg) {
    return (
      <div className="flex flex-col items-center justify-center h-full min-h-[400px] text-center p-8 bg-white rounded-xl">
        <div className="text-4xl mb-4">⚠️</div>
        <h3 className="text-xl font-bold text-gray-900 mb-2">Unable to Load Booking Form</h3>
        <p className="text-gray-500 max-w-sm">
          We're having trouble loading the booking form right now. Please try again later or contact the clinic directly.
        </p>
      </div>
    );
  }

  // If we are submitting or have an error, we don't need the iframe anymore
  const shouldShowIframe = formId && !submitting && !errorMsg;

  return (
    <div className="animate-in fade-in slide-in-from-right-8 duration-300 w-full h-full relative min-h-[676px]" ref={containerRef}>
      {submitting && (
        <div className="absolute inset-0 z-50 bg-white flex flex-col items-center justify-center rounded-xl">
           <Loader2 className="animate-spin h-10 w-10 text-blue-600 mb-4" />
           <p className="text-gray-700 font-medium text-lg">Securing your appointment...</p>
        </div>
      )}

      {errorMsg && !submitting && (
        <div className="absolute inset-0 z-50 bg-white flex flex-col items-center justify-center rounded-xl p-8 text-center">
          <div className="w-16 h-16 bg-red-50 rounded-full flex items-center justify-center mb-4">
            <span className="text-2xl">😔</span>
          </div>
          <h3 className="text-lg font-bold text-gray-900 mb-2">We Couldn't Complete Your Booking</h3>
          <p className="text-gray-500 text-sm max-w-sm mb-6">{errorMsg}</p>
          <button
            onClick={onGoBack}
            className="px-6 py-3 bg-blue-600 text-white font-semibold rounded-xl hover:bg-blue-700 transition-colors shadow-md"
          >
            ← Go Back to Calendar
          </button>
        </div>
      )}

      {!iframeLoaded && shouldShowIframe && (
        <div className="absolute inset-0 z-40 bg-white flex flex-col items-center justify-center rounded-xl">
           <Loader2 className="animate-spin h-10 w-10 text-blue-300 mb-4" />
           <p className="text-gray-500 font-medium animate-pulse">Loading form...</p>
        </div>
      )}

      {formId && (
        <div style={{ display: shouldShowIframe ? 'block' : 'none', width: '100%', height: '100%' }}>
          <iframe
            src={`https://api.leadconnectorhq.com/widget/form/${formId}?calendar_id=${mappedGhlCalendarId || ''}&appointment_date=${selectedSlot ? encodeURIComponent(selectedSlot.iso) : ''}`}
            style={{ width: '100%', height: '100%', border: 'none', borderRadius: '8px', minHeight: '676px' }}
            id={`inline-${formId}`}
            data-layout="{'id':'INLINE'}"
            data-trigger-type="alwaysShow"
            data-trigger-value=""
            data-activation-type="alwaysActivated"
            data-activation-value=""
            data-deactivation-type="neverDeactivate"
            data-deactivation-value=""
            data-form-name="Form 2"
            data-height="676"
            data-layout-iframe-id={`inline-${formId}`}
            data-form-id={formId}
            title="Form 2"
            // No allow-top-navigation: this blocks GHL's "Redirect to URL" from replacing the client's whole page.
            // The browser logs "Unsafe attempt to initiate navigation" when GHL tries; that is expected.
            // The booking starts from GHL's set-sticky-contacts message instead (see handleMessage).
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
          />
        </div>
      )}
    </div>
  );
};
