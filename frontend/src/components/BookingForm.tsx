import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { Slot } from '../types';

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
    // This allows us to know when the form has fully loaded or when a user successfully submits it.
    const handleMessage = (e: MessageEvent) => {
      // Log all messages to see what GHL is sending when the form submits
      console.log('[IFRAME MESSAGE RECEIVED]', { origin: e.origin, data: e.data });
      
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
        
        const isGhlMessage = typeof msgData === 'object' && msgData !== null;
        
        if (isGhlMessage) {
          console.log('[IFRAME MESSAGE] Parsed object data:', msgData);
          
          const isSubmitEvent = 
            msgData.type === 'form-submission-successful' || 
            msgData.event === 'form_submit' || 
            msgData.type === 'ghl-form-submission' ||
            msgData.message === 'go-high-level-form-submit' ||
            msgData.message === 'leadconnector-form-submit' ||
            (typeof msgData.message === 'string' && msgData.message.includes('form-submit')) ||
            (typeof msgData.type === 'string' && msgData.type.includes('form')); // broader net

          if (isSubmitEvent) {

            
            // Extract the user details from the form payload payload to use in the custom booking flow.
            const formData = msgData.formData || msgData.data || msgData || {};
            
            let email = formData.email || formData.email_address || formData['contact.email'] || '';
            let phone = formData.phone || formData.phone_number || formData['contact.phone'] || '';
            let name = formData.name || formData.first_name || formData.fullName || formData['contact.name'] || formData['contact.first_name'] || 'Guest';

            if (!email && Array.isArray(formData.formElements)) {
               // eslint-disable-next-line @typescript-eslint/no-explicit-any
               const emailField = formData.formElements.find((f: any) => f.name === 'email' || f.type === 'email');
               if (emailField) email = emailField.value;
            }

            // PRODUCTION FIX: Store everything in localStorage (NOT sessionStorage!)
            // We are handling it locally via API, so we DO NOT want a redirect fallback to trigger
            localStorage.setItem('pending_ghl_contact', JSON.stringify({ name, email, phone }));
            // REMOVED: localStorage.setItem('ghl_redirect_pending', 'true');

            // Also attempt immediate booking
            submitBookingRef.current(undefined, { name, email, phone });
          }
        } else if (typeof msgData === 'string' && msgData.toLowerCase().includes('form')) {
            // Only set pending if it's the generic fallback string message
            localStorage.setItem('ghl_redirect_pending', 'true');
            submitBookingRef.current(undefined, { name: 'Guest', email: '', phone: '' });
        }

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
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups"
          />
        </div>
      )}
    </div>
  );
};
