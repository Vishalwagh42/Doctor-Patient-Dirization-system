import axios from 'axios';
import { getToken, clearAuth } from './auth';

const backendHost = process.env.REACT_APP_BACKEND_URL || 'http://localhost:8000';
const api = axios.create({
  baseURL: `${backendHost}/api`,
});

api.interceptors.request.use((config) => {
  const token = getToken();
  const headers = config.headers || {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  config.headers = headers;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const response = error?.response;
    if (response && (response.status === 401 || response.status === 403)) {
      clearAuth();
      if (window.location.pathname !== '/login' && window.location.pathname !== '/register') {
        window.location.assign('/login');
      }
    }
    return Promise.reject(error);
  }
);

// Authentication & Profile Services
export const login = (payload) => api.post('/auth/login', payload);
export const register = (payload) => api.post('/auth/register', payload);
export const fetchProfile = () => api.get('/auth/profile');
export const updateProfile = (formData) => api.put('/auth/profile', formData);

// Patient Services
export const fetchPatients = () => api.get('/patients');
export const createPatient = (payload) => api.post('/patients', payload);
export const fetchPatientDetails = (patientId) => api.get(`/patients/${patientId}`);
export const fetchPatientSessions = (patientId) => api.get(`/patients/${patientId}/sessions`);

// Queueing & Serving Services
export const fetchQueue = () => api.get('/patients/queue');
export const servePatient = (patientId) => api.post(`/patients/serve/${patientId}`);

// Clinical Report Uploads & Follow Ups
export const uploadReport = (patientId, formData) => api.post(`/patients/${patientId}/reports`, formData);
export const saveFollowUp = (patientId, payload) => api.post(`/patients/${patientId}/followup`, payload);

// Secure Patient Dashboard Queries
export const fetchMyRecord = () => api.get('/patients/my-record');
export const fetchMySessions = () => api.get('/patients/my-sessions');

// Session Operations
export const startSession = (payload) => api.post('/conversations/start', payload);
export const postSegment = (sessionId, payload) => api.post(`/conversations/${sessionId}/segment`, payload);
export const uploadAudio = (sessionId, formData) => api.post(`/conversations/${sessionId}/upload-audio`, formData);
export const completeSession = (sessionId) => api.post(`/conversations/${sessionId}/complete`);
export const updateSession = (sessionId, payload) => api.put(`/conversations/${sessionId}`, payload);
export const regenerateSoap = (sessionId) => api.post(`/conversations/${sessionId}/regenerate`);
export const fetchHistory = (params) => api.get('/conversations/history', { params });
export const fetchSession = (sessionId) => api.get(`/conversations/${sessionId}`);

export default api;
