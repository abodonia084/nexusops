import axios from 'axios';

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? 'http://127.0.0.1:8000/api/v1';
const useHttpOnlyCookies = import.meta.env.VITE_USE_HTTPONLY_COOKIES === 'true';

export const apiClient = axios.create({
  baseURL: apiBaseUrl,
  withCredentials: useHttpOnlyCookies,
  headers: {
    'Content-Type': 'application/json'
  }
});
