const TOKEN_KEY = 'token';
const LEGACY_TOKEN_KEY = 'doctor_diarization_token';
const USER_KEY = 'user';
const LEGACY_USER_KEY = 'doctor_diarization_user';

export const saveAuth = ({ token, user }) => {
  const safeToken = token || '';
  localStorage.setItem(TOKEN_KEY, safeToken);
  localStorage.setItem(LEGACY_TOKEN_KEY, safeToken);
  localStorage.setItem(USER_KEY, JSON.stringify(user || null));
  localStorage.setItem(LEGACY_USER_KEY, JSON.stringify(user || null));
};

export const getToken = () => localStorage.getItem(TOKEN_KEY) || localStorage.getItem(LEGACY_TOKEN_KEY) || '';

export const isAuthenticated = () => Boolean(getToken());

export const getUser = () => {
  const raw = localStorage.getItem(USER_KEY) || localStorage.getItem(LEGACY_USER_KEY);
  if (!raw || raw === 'null') return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

export const updateUser = (user) => {
  localStorage.setItem(USER_KEY, JSON.stringify(user));
  localStorage.setItem(LEGACY_USER_KEY, JSON.stringify(user));
};

export const clearAuth = () => {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(LEGACY_TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  localStorage.removeItem(LEGACY_USER_KEY);
};
