import axios from 'axios';
// Fetches the location configuration (like GHL Token and target calendars).
// Implements a retry mechanism: if the initial fetch fails, it attempts to get a refresh token first.
export const fetchConfigWithRetry = async (locationId: string) => {
  try {
    const response = await axios.get(`https://dentalapi.varianceinfotech.com/api/LocationConfiguration/locationconfig?locationId=${locationId}`);
    if (!response.data?.isSuccess || !response.data?.result) {
      throw new Error('Config API returned false success');
    }
    return response.data.result;
  } catch (error) {
    console.warn("locationconfig API failed, attempting to refresh token...");
    try {
      const refreshResponse = await axios.get(`https://dentalapi.varianceinfotech.com/api/LocationConfiguration/refreshtoken?locationId=${locationId}`);
      
      if (refreshResponse.data?.isSuccess && refreshResponse.data?.result?.ghlToken) {
        return refreshResponse.data.result;
      }
      
      const configRetry = await axios.get(`https://dentalapi.varianceinfotech.com/api/LocationConfiguration/locationconfig?locationId=${locationId}`);
      if (!configRetry.data?.isSuccess || !configRetry.data?.result) {
        throw new Error('Failed to fetch location config even after refresh');
      }
      return configRetry.data.result;
    } catch (refreshError) {
      throw refreshError;
    }
  }
};
