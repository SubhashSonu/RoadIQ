import axios from 'axios';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:4000/api',
  timeout: 60_000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('roadiq_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      logout();
    }
    return Promise.reject(error);
  },
);

export function logout() {
  localStorage.removeItem('roadiq_token');
  localStorage.removeItem('roadiq_user');
  window.location.reload();
}
