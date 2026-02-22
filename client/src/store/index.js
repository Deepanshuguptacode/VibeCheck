import { create } from 'zustand';
import { authAPI } from '../services/api';
import { connectSocket, disconnectSocket } from '../services/socket';

export const useAuthStore = create((set) => ({
  admin: null,
  isAuthenticated: false,
  isLoading: true,

  login: async (email, password) => {
    try {
      const { data } = await authAPI.login(email, password);
      localStorage.setItem('accessToken', data.accessToken);
      set({ admin: data.admin, isAuthenticated: true });
      connectSocket();
      return { success: true };
    } catch (error) {
      return { success: false, error: error.response?.data?.error || 'Login failed' };
    }
  },

  logout: async () => {
    try {
      await authAPI.logout();
    } catch {
      // Proceed with local cleanup even if API call fails
    }
    localStorage.removeItem('accessToken');
    disconnectSocket();
    set({ admin: null, isAuthenticated: false });
  },

  checkAuth: async () => {
    try {
      const token = localStorage.getItem('accessToken');
      if (!token) {
        set({ isLoading: false });
        return;
      }
      const { data } = await authAPI.getMe();
      set({ admin: data.admin, isAuthenticated: true, isLoading: false });
      connectSocket();
    } catch {
      localStorage.removeItem('accessToken');
      set({ admin: null, isAuthenticated: false, isLoading: false });
    }
  },
}));

export const useAlertStore = create((set) => ({
  alerts: [],
  unreadCount: 0,

  addAlert: (alert) =>
    set((state) => ({
      alerts: [alert, ...state.alerts].slice(0, 50),
      unreadCount: state.unreadCount + 1,
    })),

  markRead: () => set({ unreadCount: 0 }),

  removeAlert: (id) =>
    set((state) => ({
      alerts: state.alerts.filter((a) => a.id !== id),
    })),
}));

export const useDashboardStore = create((set) => ({
  overview: null,
  isLoading: false,
  error: null,

  setOverview: (data) => set({ overview: data }),
  setLoading: (loading) => set({ isLoading: loading }),
  setError: (error) => set({ error }),
}));
