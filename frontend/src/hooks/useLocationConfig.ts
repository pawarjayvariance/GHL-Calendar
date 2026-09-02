import { useState, useEffect } from 'react';
import type { LocationConfig } from '../types/config';
import { fetchConfigWithRetry } from '../utils/apiUtils';

export function useLocationConfig(locationIdParam: string) {
  const [config, setConfig] = useState<LocationConfig | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');

  useEffect(() => {
    let isMounted = true;

    const fetchConfig = async () => {
      setLoading(true);
      setError('');
      try {
        try {
          const result = await fetchConfigWithRetry(locationIdParam);
          if (isMounted && result) {
            setConfig(result);
            return; // Exit early if successful
          }
        } catch (apiError) {
          console.warn('[Location Config API Failed]', apiError);
          throw apiError;
        }
      } catch (err: any) {
        if (isMounted) {
          setError('Failed to load location configuration.');
          console.error('[Location Config Error]', err);
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    if (locationIdParam) {
      fetchConfig();
    }
    
    return () => {
      isMounted = false;
    };
  }, [locationIdParam]);

  return {
    config,
    loading,
    error
  };
}
