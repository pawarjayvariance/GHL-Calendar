import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { BookingFormData, Slot } from '../types';

interface BookingFormProps {
  selectedSlot: Slot | null;
  formId: string;
  formData: BookingFormData;
  setFormData: (data: BookingFormData) => void;
  submitting: boolean;
  errorMsg: string;
  submitBooking: (e?: React.FormEvent, overrideData?: { name: string; email: string; phone: string }) => void;
}

export const BookingForm: React.FC<BookingFormProps> = ({
  selectedSlot,
  formId,
  formData,
  setFormData,
  submitting,
  errorMsg,
  submitBooking
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [debugMsg, setDebugMsg] = useState<string>('Waiting for messages...');
  const [msgCount, setMsgCount] = useState(0);

  useEffect(() => {
    // Inject the GHL form embed script if it hasn't been injected yet
    const existingScript = document.querySelector('script[src="https://link.msgsndr.com/js/form_embed.js"]');
    if (!existingScript) {
      const script = document.createElement('script');
      script.src = "https://link.msgsndr.com/js/form_embed.js";
      script.async = true;
      document.body.appendChild(script);
    }

    // Listen for messages from the iframe
    const handleMessage = (e: MessageEvent) => {
      setMsgCount(prev => prev + 1);
      try {
        let rawData = e.data;
        let msgData = e.data;
        
        if (typeof msgData === 'string') {
           try { msgData = JSON.parse(msgData); } catch {}
        }
        
        console.log('📬 [Iframe Message Received]:', msgData);
        
        // DEBUG: explicitly update screen with whatever we got
        setDebugMsg(prev => `[#${msgCount + 1}] Received from ${e.origin}: ${typeof rawData === 'object' ? JSON.stringify(rawData).substring(0, 100) : rawData}`);

        const isGhlMessage = typeof msgData === 'object' && msgData !== null;
        
        if (isGhlMessage) {
          // Detect form submission success across various known GHL message formats
          const isSubmitEvent = 
            msgData.type === 'form-submission-successful' || 
            msgData.event === 'form_submit' || 
            msgData.type === 'ghl-form-submission' ||
            msgData.message === 'go-high-level-form-submit' ||
            msgData.message === 'leadconnector-form-submit' ||
            (typeof msgData.message === 'string' && msgData.message.includes('form-submit')) ||
            (typeof msgData.type === 'string' && msgData.type.includes('form')); // broader net

          if (isSubmitEvent) {
            console.log('✅ [Form Submission Detected]:', msgData);
            
            // Aggressively extract data, checking nested objects if needed
            const formData = msgData.formData || msgData.data || msgData || {};
            
            let email = formData.email || formData.email_address || formData['contact.email'] || '';
            let phone = formData.phone || formData.phone_number || formData['contact.phone'] || '';
            let name = formData.name || formData.first_name || formData.fullName || formData['contact.name'] || formData['contact.first_name'] || 'Guest';

            // If we still can't find email, check if it's deeply nested inside an array of fields
            if (!email && Array.isArray(formData.formElements)) {
               const emailField = formData.formElements.find((f: any) => f.name === 'email' || f.type === 'email');
               if (emailField) email = emailField.value;
            }

            // Always attempt to submit if we caught the event, to ensure the UI block engages
            console.log('🚀 [Triggering Backend Booking] for email:', email);
            submitBooking(undefined, { name, email, phone });
          }
        } else if (typeof msgData === 'string' && msgData.toLowerCase().includes('form')) {
            // Failsafe for pure string messages
            submitBooking(undefined, { name: 'Guest', email: '', phone: '' });
        }

      } catch (err) {
        console.error('Error parsing iframe message:', err);
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [submitBooking]);

  return (
    <div className="animate-in fade-in slide-in-from-right-8 duration-300 w-full h-full relative min-h-[676px]" ref={containerRef}>
      
      {/* DEBUGGER UI */}
      {debugMsg && (
        <div className="absolute top-0 left-0 z-50 bg-black/80 text-green-400 text-xs p-2 max-w-full overflow-hidden break-all rounded-md m-2">
          DEBUG: {debugMsg}
        </div>
      )}

      {submitting && (
        <div className="absolute inset-0 z-50 bg-white/80 flex flex-col items-center justify-center rounded-xl backdrop-blur-sm">
           <Loader2 className="animate-spin h-10 w-10 text-blue-600 mb-4" />
           <p className="text-gray-700 font-medium">Securing your appointment...</p>
        </div>
      )}

      {errorMsg && (
        <div className="mb-4 p-4 bg-red-50 rounded-lg border border-red-100 animate-in shake duration-300">
          <p className="text-red-600 text-sm text-center font-medium">{errorMsg}</p>
        </div>
      )}

      <iframe
        src={`https://api.leadconnectorhq.com/widget/form/${formId}?appointment_date=${selectedSlot ? encodeURIComponent(selectedSlot.iso) : ''}`}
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
      />
    </div>
  );
};
