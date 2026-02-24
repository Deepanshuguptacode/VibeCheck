import axios from 'axios';

const API_BASE = import.meta.env.VITE_API_URL || '/api/v1';

const api = axios.create({
  baseURL: API_BASE,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

// Request interceptor — attach token
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('accessToken');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Response interceptor — handle token refresh
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    if (error.response?.status === 401 && error.response?.data?.code === 'TOKEN_EXPIRED' && !originalRequest._retry) {
      originalRequest._retry = true;

      try {
        const refreshResp = await axios.post(`${API_BASE}/admin/refresh`, {}, { withCredentials: true });
        const newToken = refreshResp.data.accessToken;
        localStorage.setItem('accessToken', newToken);
        originalRequest.headers.Authorization = `Bearer ${newToken}`;
        return api(originalRequest);
      } catch (refreshError) {
        localStorage.removeItem('accessToken');
        window.location.href = '/login';
        return Promise.reject(refreshError);
      }
    }

    return Promise.reject(error);
  }
);

// ── API Functions ──

export const authAPI = {
  login: (email, password) => api.post('/admin/login', { email, password }),
  register: (data) => api.post('/admin/register', data),
  logout: () => api.post('/admin/logout'),
  getMe: () => api.get('/admin/me'),
  refresh: () => api.post('/admin/refresh'),
};

export const dashboardAPI = {
  getOverview: () => api.get('/dashboard/overview'),
  getUserProfile: (id) => api.get(`/dashboard/users/${id}/profile`),
  getUserMoodHistory: (id, days = 30) => api.get(`/dashboard/users/${id}/mood-history?days=${days}`),
  getCrisisAlerts: (params = {}) => api.get('/dashboard/crisis-alerts', { params }),
  acknowledgeCrisis: (id) => api.patch(`/dashboard/crisis/${id}/acknowledge`),
  resolveCrisis: (id, notes) => api.patch(`/dashboard/crisis/${id}/resolve`, { resolutionNotes: notes }),
  getInsights: (weeks = 4) => api.get(`/dashboard/insights?weeks=${weeks}`),
  getMoodTrends: (days = 30) => api.get(`/dashboard/analytics/mood-trends?days=${days}`),
  getFlowAnalytics: (days = 30) => api.get(`/dashboard/analytics/flows?days=${days}`),
  getRiskScores: () => api.get('/dashboard/risk-scores'),
};

export const insightsAPI = {
  getUsers: () => api.get('/insights/users'),
  getUserInsights: (userId) => api.get(`/insights/users/${userId}`),
  deleteUser: (userId) => api.delete(`/insights/users/${userId}`),
  getUserMemories: (userId) => api.get(`/insights/users/${userId}/memories`),
  getUserPatterns: (userId) => api.get(`/insights/users/${userId}/patterns`),
  getUserTriggers: (userId) => api.get(`/insights/users/${userId}/triggers`),
  getUserSchedule: (userId) => api.get(`/insights/users/${userId}/schedule`),
  cancelTrigger: (triggerId) => api.delete(`/insights/triggers/${triggerId}`),
  toggleAutoTrigger: (patternId, enabled, message) =>
    api.patch(`/insights/patterns/${patternId}/auto-trigger`, { enabled, message }),
  getStats: () => api.get('/insights/stats'),
};

export const ruleEngineAPI = {
  // Time override
  getTimeOverride: () => api.get('/dashboard/time-override'),
  setTimeOverride: (time) => api.post('/dashboard/time-override', { time }),
  clearTimeOverride: () => api.delete('/dashboard/time-override'),

  // Rule engine
  getStatus: () => api.get('/dashboard/rule-engine/status'),
  getRules: () => api.get('/dashboard/rule-engine/rules'),
  evaluateUser: (userId) => api.post(`/dashboard/rule-engine/evaluate/${userId}`),
  evaluateAll: () => api.post('/dashboard/rule-engine/evaluate-all'),

  // Per-user rules
  getUserRules: (userId) => api.get(`/dashboard/rule-engine/user-rules/${userId}`),
  createUserRule: (userId, rule) => api.post(`/dashboard/rule-engine/user-rules/${userId}`, rule),
  updateUserRule: (userId, ruleId, rule) => api.put(`/dashboard/rule-engine/user-rules/${userId}/${ruleId}`, rule),
  toggleUserRule: (userId, ruleId) => api.patch(`/dashboard/rule-engine/user-rules/${userId}/${ruleId}/toggle`),
  deleteUserRule: (userId, ruleId) => api.delete(`/dashboard/rule-engine/user-rules/${userId}/${ruleId}`),

  // AI rule generation
  generateUserRules: (userId) => api.post(`/dashboard/rule-engine/generate/${userId}`),
  generateAllRules: () => api.post('/dashboard/rule-engine/generate-all'),
};

export default api;
