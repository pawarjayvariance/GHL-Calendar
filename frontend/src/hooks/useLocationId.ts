import { useState, useEffect } from 'react';

export function useLocationId() {
  const [locationId, setLocationId] = useState<string>('');
  const [isInitialized, setIsInitialized] = useState(false);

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

  return { locationId, isInitialized };
}
