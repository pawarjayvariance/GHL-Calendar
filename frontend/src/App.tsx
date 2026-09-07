import { useState, useEffect } from 'react';
import { useLocationConfig } from './hooks/useLocationConfig';
import { GHLBookingFlow } from './flows/GHLBookingFlow';
import { NexHealthBookingFlow } from './flows/NexHealthBookingFlow';

function App() {
  const [locationId, setLocationId] = useState<string>('');
  const [isInitialized, setIsInitialized] = useState(false);

  // Initialize the location ID from either the URL path, URL parameters, or local storage.
  useEffect(() => {
    const path = window.location.pathname.replace(/^\/+|\/+$/g, '');
    let foundId = path;
    if (!foundId) {
      const urlParams = new URLSearchParams(window.location.search);
      foundId = urlParams.get('locationId') || '';
      
      if (!foundId && urlParams.get('booking_completed') === 'true') {
         foundId = localStorage.getItem('ghl_location_id') || '';
      }

      if (foundId) {
        setLocationId(foundId);
        localStorage.setItem('ghl_location_id', foundId); 
        
        if (!urlParams.get('booking_completed')) {
          window.history.replaceState({}, '', `/${foundId}`);
        }
      }
    } else {
       setLocationId(foundId);
       localStorage.setItem('ghl_location_id', foundId);
    }
    setIsInitialized(true);
  }, []);

  const { config, loading: configLoading, error: configError } = useLocationConfig(locationId);

  if (!isInitialized) return null;

  if (!locationId) {
    return (
      <div className="bg-[#f9fafb] min-h-screen p-4 md:p-8 flex items-center justify-center font-sans">
         <div className="bg-white p-8 rounded-[24px] shadow-2xl text-center max-w-md w-full">
           <div className="text-4xl mb-4">📅</div>
           <h2 className="text-xl font-bold text-gray-900 mb-2">Booking Page Not Found</h2>
           <p className="text-gray-600 mb-4">It looks like this booking link is incomplete. Please use the link provided by your clinic to schedule an appointment.</p>
           <div className="bg-gray-50 rounded-lg p-4 text-sm text-gray-500 break-all text-left border border-gray-100">
             <span className="font-semibold text-gray-700 block mb-1">Example Format:</span>
             {window.location.origin}/{"{LocationId}"}
           </div>
         </div>
      </div>
    );
  }

  if (configLoading) {
    return (
      <div className="bg-[#f9fafb] min-h-screen p-4 md:p-8 flex items-center justify-center font-sans">
        <div className="animate-pulse flex flex-col items-center">
          <div className="h-12 w-12 bg-gray-200 rounded-full mb-4"></div>
          <div className="h-4 w-32 bg-gray-200 rounded"></div>
        </div>
      </div>
    );
  }

  if (configError || !config) {
    return (
      <div className="bg-[#f9fafb] min-h-screen p-4 md:p-8 flex items-center justify-center font-sans">
         <div className="bg-white p-8 rounded-[24px] shadow-2xl text-center max-w-md w-full">
           <div className="text-4xl mb-4">⚠️</div>
           <h2 className="text-xl font-bold text-gray-900 mb-2">Configuration Error</h2>
           <p className="text-gray-600 mb-4">{configError || 'Failed to load configuration.'}</p>
         </div>
      </div>
    );
  }

  return (
    <div className="bg-[#f9fafb] min-h-screen p-4 md:p-8 font-sans flex items-center justify-center overflow-hidden">
      <div className="w-full transition-all duration-700 ease-[cubic-bezier(0.4,0,0.2,1)] max-w-[780px]">
        <div className="glass-panel bg-white sm:rounded-[24px] shadow-2xl overflow-hidden animate-fade-in relative z-10">
          
          {config.availabilityProvider?.toLowerCase() === 'nexhealth' ? (
            <NexHealthBookingFlow locationId={locationId} config={config} />
          ) : (
            <GHLBookingFlow locationId={locationId} config={config} />
          )}

        </div>
        
        <div className="fixed top-[-10%] left-[-10%] w-[40%] h-[40%] rounded-full bg-blue-100 blur-[100px] opacity-60 z-0 pointer-events-none"></div>
        <div className="fixed bottom-[-10%] right-[-10%] w-[30%] h-[30%] rounded-full bg-blue-50 blur-[80px] opacity-60 z-0 pointer-events-none"></div>
      </div>
    </div>
  );
}

export default App;


