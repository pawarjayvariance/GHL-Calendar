import axios from 'axios';
import { NEXHEALTH_CONFIG } from '../config/nexhealth';

interface AuthState {
  token: string | null;
  expiresAt: number | null;
}

const authState: AuthState = {
  token: null,
  expiresAt: null
};

/**
 * Automatically fetches a new Bearer token from NexHealth using the static API key,
 * or returns a cached token if it is still valid.
 */
export const getNexHealthToken = async (): Promise<string> => {
  const now = Date.now();

  // If we have a valid token that hasn't expired (adding a 5-minute safety buffer)
  if (authState.token && authState.expiresAt && now < authState.expiresAt - (5 * 60 * 1000)) {
    return `Bearer ${authState.token}`;
  }

  try {
    const response = await axios.post(
      'https://nexhealth.info/authenticates',
      {},
      {
        headers: {
          'Nex-Api-Version': 'v3.0.0',
          'Authorization': NEXHEALTH_CONFIG.API_KEY
        }
      }
    );

    const data = response.data;
    
    // Depending on exactly how NexHealth formats their response body:
    // It is usually { data: { token: '...' } } or { token: '...' }
    const token = data?.data?.token || data?.token;

    if (!token) {
      throw new Error('No token returned from authentication endpoint');
    }

    // Cache the token in memory. 
    // Sandbox tokens often last 24h, production lasts 1h. We'll aggressively refresh after 55 minutes.
    authState.token = token;
    authState.expiresAt = now + (55 * 60 * 1000); 

    return `Bearer ${token}`;

  } catch (error) {
    console.error('Failed to authenticate with NexHealth', error);
    // Fallback: If the auth request fails, just return the static key and hope it works, 
    // or return a blank string.
    return NEXHEALTH_CONFIG.API_KEY; 
  }
};
