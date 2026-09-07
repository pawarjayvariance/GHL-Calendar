import axios from 'axios';
import type { LocationConfig, GHLResponse } from '../types/config';

// Fetches the location configuration (like GHL Token and target calendars).
// Implements a retry mechanism: if the initial fetch fails, it attempts to get a refresh token first.
let activeLocationId = '';
let activeAvailabilityProvider = '';

// Force refreshes the token and returns the new config data.
export const forceRefreshToken = async (locationId: string): Promise<LocationConfig> => {
  const baseUrl = 'https://dentalapi.varianceinfotech.com';
  try {
    const payload = {
      ghlLocationId: locationId,
      availabilityProvider: activeAvailabilityProvider || 'NexHealth'
    };
  
    const refreshResponse = await axios.post<GHLResponse>(`${baseUrl}/api/LocationConfiguration/refreshtoken`, payload);
    
    if (refreshResponse.data?.isSuccess && (refreshResponse.data?.result?.nexhealthToken || refreshResponse.data?.result?.ghlToken)) {
      return refreshResponse.data.result;
    }
    
    // If explicit refresh token fails, try fetching config again as a last resort
    const configRetry = await axios.get<GHLResponse>(`${baseUrl}/api/LocationConfiguration/locationconfig?locationId=${locationId}`);
    if (configRetry.data?.isSuccess && configRetry.data?.result) {
      return configRetry.data.result;
    }
    
    throw new Error('Failed to force refresh token');
  } catch (error) {
    console.error('[Force Refresh Token Failed]', error);
    throw error;
  }
};

export const fetchConfigWithRetry = async (locationId: string): Promise<LocationConfig> => {
  activeLocationId = locationId;
  const baseUrl = 'https://dentalapi.varianceinfotech.com';
  try {
    const response = await axios.get<GHLResponse>(`${baseUrl}/api/LocationConfiguration/locationconfig?locationId=${locationId}`);
    if (!response.data?.isSuccess || !response.data?.result) {
      throw new Error('Config API returned false success');
    }
    const config = response.data.result;
    if (config && config.availabilityProvider) {
      activeAvailabilityProvider = config.availabilityProvider;
    }
    return config;
  } catch (error) {
    console.warn("locationconfig API failed, attempting to refresh token...");
    try {
      const payload = {
        ghlLocationId: locationId,
        availabilityProvider: activeAvailabilityProvider || 'NexHealth'
      };
      const refreshResponse = await axios.post<GHLResponse>(`${baseUrl}/api/LocationConfiguration/refreshtoken`, payload);
      
      if (refreshResponse.data?.isSuccess && (refreshResponse.data?.result?.nexhealthToken || refreshResponse.data?.result?.ghlToken)) {
        return refreshResponse.data.result;
      }
      
      const configRetry = await axios.get<GHLResponse>(`${baseUrl}/api/LocationConfiguration/locationconfig?locationId=${locationId}`);
      if (!configRetry.data?.isSuccess || !configRetry.data?.result) {
        throw new Error('Failed to fetch location config even after refresh');
      }
      return configRetry.data.result;
    } catch (refreshError) {
      throw refreshError;
    }
  }
};

// --- GLOBAL AXIOS INTERCEPTORS ---
// Note: This still uses global state (activeLocationId) for retries, which should be refactored 
// in a future pass to attach context directly to the Axios request instance.
let isRefreshing = false;
let failedQueue: Array<{ resolve: (value?: unknown) => void, reject: (reason?: unknown) => void }> = [];

const processQueue = (error: unknown, token: string | null = null) => {
  failedQueue.forEach(prom => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(token);
    }
  });
  failedQueue = [];
};

// Response Interceptor: Catch 401s and refresh the token
axios.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    
    // We only care about 401s for specific domains that use the token
    const isTargetDomain = originalRequest?.url?.includes('leadconnectorhq.com') || originalRequest?.url?.includes('nexhealth.info');

    if (error.response?.status === 401 && !originalRequest._retry && isTargetDomain && activeLocationId) {
      if (isRefreshing) {
        // If already refreshing, put this request in a queue
        return new Promise(function(resolve, reject) {
          failedQueue.push({ resolve, reject });
        }).then(token => {
          originalRequest.headers.Authorization = 'Bearer ' + token;
          return axios(originalRequest);
        }).catch(err => Promise.reject(err));
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        console.warn('[Axios Interceptor] 401 detected. Refreshing token automatically...');
        const freshConfig = await forceRefreshToken(activeLocationId);
        
        if (freshConfig && (freshConfig.nexhealthToken || freshConfig.ghlToken)) {
          const isGhlTarget = originalRequest?.url?.includes('leadconnectorhq.com');
          const targetToken = isGhlTarget ? freshConfig.ghlToken : freshConfig.nexhealthToken;
          
          if (targetToken) {
            originalRequest.headers.Authorization = 'Bearer ' + targetToken;
          }
          
          processQueue(null, targetToken);
          return axios(originalRequest);
        } else {
          throw new Error('Refresh token did not return a new token');
        }
      } catch (err) {
        processQueue(err, null);
        return Promise.reject(err);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(error);
  }
);
