import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { apiClient } from '../api/client';
import { User } from '../types';

interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  tokenType: string;
  csrfToken?: string | null;
  user: User;
}

interface AuthState {
  user: User | null;
  accessToken: string | null;
  refreshToken: string | null;
  csrfToken: string | null;
  isAuthenticated: boolean;
  login: (username: string, password: string) => Promise<User>;
  setSession: (payload: LoginResponse) => void;
  refreshSession: () => Promise<User | null>;
  logout: () => Promise<void>;
  clearSession: () => void;
}

let loggingOut = false;

export const useAuthStore = create<AuthState>()(
  persist(
    (set): AuthState => ({
      user: null,
      accessToken: null,
      refreshToken: null,
      csrfToken: null,
      isAuthenticated: false,
      login: async (username, password) => {
        const { data } = await apiClient.post<LoginResponse>('/auth/login', {
          username,
          password
        });
        set({
          user: data.user,
          accessToken: data.accessToken,
          refreshToken: data.refreshToken,
          csrfToken: data.csrfToken ?? null,
          isAuthenticated: true
        });
        return data.user;
      },
      setSession: (payload) =>
        set({
          user: payload.user,
          accessToken: payload.accessToken,
          refreshToken: payload.refreshToken,
          csrfToken: payload.csrfToken ?? null,
          isAuthenticated: true
        }),
      clearSession: () =>
        set({
          user: null,
          accessToken: null,
          refreshToken: null,
          csrfToken: null,
          isAuthenticated: false,
        }),
      refreshSession: async () => {
        const { refreshToken } = useAuthStore.getState();
        if (!refreshToken) {
          return null;
        }
        const { data } = await apiClient.post<LoginResponse>('/auth/refresh', {
          refreshToken,
        });
        set({
          user: data.user,
          accessToken: data.accessToken,
          refreshToken: data.refreshToken,
          csrfToken: data.csrfToken ?? null,
          isAuthenticated: true,
        });
        return data.user;
      },
      logout: async () => {
        if (loggingOut) {
          return;
        }
        loggingOut = true;
        const token = useAuthStore.getState().accessToken;
        // Clear local session first so the logout request does not re-trigger 401 loops.
        set({
          user: null,
          accessToken: null,
          refreshToken: null,
          csrfToken: null,
          isAuthenticated: false,
        });
        if (token) {
          try {
            await apiClient.post(
              '/auth/logout',
              {},
              { headers: { Authorization: `Bearer ${token}` } }
            );
          } catch {
            // Ignore expired/invalid token during local session clear.
          }
        }
        loggingOut = false;
      }
    }),
    {
      name: 'nexusops_auth'
    }
  )
);

apiClient.interceptors.request.use((config) => {
  const { accessToken, csrfToken } = useAuthStore.getState();
  if (accessToken) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  if (csrfToken) {
    config.headers['X-CSRF-Token'] = csrfToken;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const url = String(error.config?.url ?? '');
    const isAuthRoute =
      url.includes('/auth/logout') ||
      url.includes('/auth/login') ||
      url.includes('/auth/refresh');

    if (status === 401 && !isAuthRoute && !loggingOut) {
      const { isAuthenticated, accessToken } = useAuthStore.getState();
      if (isAuthenticated || accessToken) {
        void useAuthStore.getState().logout();
      }
    }
    return Promise.reject(error);
  }
);
