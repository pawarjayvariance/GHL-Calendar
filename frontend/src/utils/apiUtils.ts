import axios from 'axios';

export const fetchConfigWithRetry = async (locationId: string) => {
  try {
    const response = await axios.get(`https://dentalapi.varianceinfotech.com/api/GhlAuth/locationconfig?locationId=${locationId}`);
    if (!response.data?.isSuccess || !response.data?.result) {
      throw new Error('Config API returned false success');
    }
    return response.data.result;
  } catch (error) {
    console.warn("locationconfig API failed, attempting to refresh token...");
    try {
      // Call refresh token API as a fallback
      const refreshResponse = await axios.get(`https://dentalapi.varianceinfotech.com/api/GhlAuth/refreshtoken?locationId=${locationId}`);
      
      // If refresh token API directly returns the config result
      if (refreshResponse.data?.isSuccess && refreshResponse.data?.result?.ghlToken) {
        return refreshResponse.data.result;
      }
      
      // Otherwise, assume refresh succeeded in backend and fetch config again
      const configRetry = await axios.get(`https://dentalapi.varianceinfotech.com/api/GhlAuth/locationconfig?locationId=${locationId}`);
      if (!configRetry.data?.isSuccess || !configRetry.data?.result) {
        throw new Error('Failed to fetch location config even after refresh');
      }
      return configRetry.data.result;
    } catch (refreshError) {
      // If both fail, throw the original or refresh error
      throw refreshError;
    }
  }
};
