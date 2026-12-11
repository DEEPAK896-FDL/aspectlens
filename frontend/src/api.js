import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000',
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && window.location.pathname !== '/login') {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      window.location.assign('/login');
    }
    return Promise.reject(error);
  }
);

export function getFriendlyErrorMessage(error, fallback = 'Something went wrong. Please try again.') {
  const status = error?.response?.status;
  const serverMessage = error?.response?.data?.error?.message;

  if (status === 429) {
    const retryAfter = error?.response?.headers?.['retry-after'];
    return retryAfter
      ? `Rate limit reached. Please wait ${retryAfter}s and try again.`
      : 'Rate limit reached (10 AI requests/min). Please wait a moment and try again.';
  }

  if (status === 503) {
    return 'AI service is temporarily unavailable. Please try again shortly.';
  }

  if (serverMessage) {
    return serverMessage;
  }

  if (error?.message === 'Network Error') {
    return 'Unable to reach the server. Please check your connection.';
  }

  return fallback;
}

export default api;
