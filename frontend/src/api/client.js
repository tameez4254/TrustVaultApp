import axios from 'axios';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

const api = axios.create({
  baseURL: `${API_BASE_URL}/api`,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

let csrfTokenCache = null;

export function setCsrfToken(token) {
  csrfTokenCache = token || null;
}

export async function ensureCsrfToken() {
  if (csrfTokenCache) return csrfTokenCache;
  const res = await api.get('/auth/csrf-token');
  csrfTokenCache = res.data.csrfToken;
  return csrfTokenCache;
}

// Automatically attach CSRF token to all state-changing requests
api.interceptors.request.use(async (config) => {
  const method = (config.method || 'get').toUpperCase();
  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    const token = await ensureCsrfToken();
    config.headers['X-CSRF-Token'] = token;
  }
  return config;
});

export default api;
