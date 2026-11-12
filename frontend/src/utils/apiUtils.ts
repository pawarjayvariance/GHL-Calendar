import axios from 'axios';
import type { LocationConfig, GHLResponse } from '../types/config';

// Fetches the location configuration (like GHL Token and target calendars).
// Implements a retry mechanism: if the initial fetch fails, it attempts to get a refresh token first.

// Force refreshes the token and returns the new config data.
export const forceRefreshToken = async (locationId: string, availabilityProvider: string): Promise<LocationConfig> => {
  const baseUrl = 'https://dentalapi.varianceinfotech.com';
  try {
    const payload = {
      ghlLocationId: locationId,
      availabilityProvider: availabilityProvider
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
  const baseUrl = 'https://dentalapi.varianceinfotech.com';
  try {
    const response = await axios.get<GHLResponse>(`${baseUrl}/api/LocationConfiguration/locationconfig?locationId=${locationId}`);
    if (!response.data?.isSuccess || !response.data?.result) {
      throw new Error('Config API returned false success');
    }
    return response.data.result;
  } catch (error) {
    console.warn("locationconfig API failed, attempting to refresh token...");
    try {
      // In this specific flow, we don't know the provider yet since we are fetching it. We default to NexHealth as originally designed.
      const refreshResponse = await forceRefreshToken(locationId, 'NexHealth');
      return refreshResponse;
    } catch (refreshError) {
      throw refreshError;
    }
  }
};

// --- GLOBAL AXIOS INTERCEPTORS ---

// Latest tokens per location, saved whenever a refresh succeeds.
// The hooks build requests from the config loaded on page load, which keeps the old token
// after it expires. Without this, every request after expiry would fail with 401 and refresh again.
const latestTokens: Record<string, { ghlToken?: string; nexhealthToken?: string }> = {};

const getTargetProvider = (url?: string): 'GHL' | 'NexHealth' | null => {
  if (url?.includes('leadconnectorhq.com')) return 'GHL';
  if (url?.includes('nexhealth.info')) return 'NexHealth';
  return null;
};

// Request Interceptor: replace the token with the latest refreshed one, if we have it
axios.interceptors.request.use((requestConfig) => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const locationId = (requestConfig as any).locationContext?.locationId;
  const provider = getTargetProvider(requestConfig.url);
  const tokens = locationId ? latestTokens[locationId] : undefined;

  if (tokens && provider) {
    const token = provider === 'GHL' ? tokens.ghlToken : tokens.nexhealthToken;
    if (token) {
      requestConfig.headers.Authorization = `Bearer ${token}`;
    }
  }
  return requestConfig;
});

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
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const originalRequest = error.config as any;
    
    // Extract context that was injected at the request site
    const locationContext = originalRequest?.locationContext;
    const locationId = locationContext?.locationId;
    
    // We only care about 401s for specific domains that use the token
    const isGhlTarget = originalRequest?.url?.includes('leadconnectorhq.com');
    const isNexhealthTarget = originalRequest?.url?.includes('nexhealth.info');
    const isTargetDomain = isGhlTarget || isNexhealthTarget;

    // Determine which token expired based on the target domain, so we can tell the backend which one to refresh
    let availabilityProvider = locationContext?.provider || 'NexHealth';
    if (isGhlTarget) {
      availabilityProvider = 'GHL';
    } else if (isNexhealthTarget) {
      availabilityProvider = 'NexHealth';
    }

    if (error.response?.status === 401 && !originalRequest._retry && isTargetDomain && locationId) {
      if (isRefreshing) {
        // If already refreshing, put this request in a queue
        // The request interceptor adds the latest token for this request's own domain (GHL or NexHealth)
        return new Promise(function(resolve, reject) {
          failedQueue.push({ resolve, reject });
        }).then(() => axios(originalRequest)).catch(err => Promise.reject(err));
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        console.warn('[Axios Interceptor] 401 detected. Refreshing token automatically...');
        const freshConfig = await forceRefreshToken(locationId, availabilityProvider);
        
        if (freshConfig && (freshConfig.nexhealthToken || freshConfig.ghlToken)) {
          // Save the new tokens so later requests use them instead of the expired one
          const previousTokens = latestTokens[locationId] || {};
          latestTokens[locationId] = {
            ghlToken: freshConfig.ghlToken || previousTokens.ghlToken,
            nexhealthToken: freshConfig.nexhealthToken || previousTokens.nexhealthToken
          };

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
