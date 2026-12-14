// Primary API endpoint with dynamic fallback
const API_BASE = '/api';

export function getStoredToken() {
  return localStorage.getItem('signbridge_token');
}

export function setStoredToken(token) {
  if (token) {
    localStorage.setItem('signbridge_token', token);
  } else {
    localStorage.removeItem('signbridge_token');
  }
}

export function getStoredUser() {
  const user = localStorage.getItem('signbridge_user');
  try {
    return user ? JSON.parse(user) : null;
  } catch {
    return null;
  }
}

export function setStoredUser(user) {
  if (user) {
    localStorage.setItem('signbridge_user', JSON.stringify(user));
  } else {
    localStorage.removeItem('signbridge_user');
  }
}

export async function apiRequest(endpoint, options = {}) {
  const token = getStoredToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };

  const isHttps = typeof window !== 'undefined' && window.location.protocol === 'https:';
  const host = typeof window !== 'undefined' ? (window.location.hostname || 'localhost') : 'localhost';

  let response;
  try {
    response = await fetch(`${API_BASE}${endpoint}`, {
      ...options,
      headers,
    });

    const contentType = response.headers.get('content-type') || '';
    // If /api returned 404 or text/html (Vite fallback when proxy not restarted), retry direct backend
    if ((response.status === 404 || contentType.includes('text/html')) && !isHttps) {
      response = await fetch(`http://${host}:8000/api${endpoint}`, {
        ...options,
        headers,
      });
    }
  } catch (err) {
    if (!isHttps) {
      response = await fetch(`http://${host}:8000/api${endpoint}`, {
        ...options,
        headers,
      });
    } else {
      throw err;
    }
  }

  if (response.status === 204) {
    return null;
  }

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const errorMsg = data?.detail || `API request failed: ${response.statusText}`;
    throw new Error(errorMsg);
  }

  return data;
}

// Auth API
export const authApi = {
  login: (email, password) =>
    apiRequest('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  register: (payload) =>
    apiRequest('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  me: () => apiRequest('/auth/me'),
};

// Users & Candidates & Interviewers
export const usersApi = {
  list: (role) => apiRequest(role ? `/users?role=${role}` : '/users'),
  get: (id) => apiRequest(`/users/${id}`),
  delete: (id) =>
    apiRequest(`/users/${id}`, {
      method: 'DELETE',
    }),
  listCandidates: () => apiRequest('/candidates'),
  listInterviewers: () => apiRequest('/interviewers'),
};

// Interviews
export const interviewsApi = {
  list: (params = {}) => {
    const query = new URLSearchParams(params).toString();
    return apiRequest(query ? `/interviews?${query}` : '/interviews');
  },
  get: (id) => apiRequest(`/interviews/${id}`),
  create: (payload) =>
    apiRequest('/interviews', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  update: (id, payload) =>
    apiRequest(`/interviews/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  delete: (id) =>
    apiRequest(`/interviews/${id}`, {
      method: 'DELETE',
    }),
  listQuestions: (interviewId) => apiRequest(`/interviews/${interviewId}/questions`),
  addQuestion: (interviewId, payload) =>
    apiRequest(`/interviews/${interviewId}/questions`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};

// Transcripts
export const transcriptsApi = {
  listForInterview: (interviewId) =>
    apiRequest(`/interviews/${interviewId}/transcripts`),
  create: (payload) =>
    apiRequest('/transcripts', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};

// Waiting Lobby Admission API
export const lobbyApi = {
  getState: (roomId, userId) =>
    apiRequest(userId ? `/ws/rooms/${roomId}/lobby?user_id=${encodeURIComponent(userId)}` : `/ws/rooms/${roomId}/lobby`),
  requestJoin: (roomId, payload) =>
    apiRequest(`/ws/rooms/${roomId}/lobby/request`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  decide: (roomId, payload) =>
    apiRequest(`/ws/rooms/${roomId}/lobby/decision`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  leave: (roomId, userId) =>
    apiRequest(`/ws/rooms/${roomId}/lobby/leave`, {
      method: 'POST',
      body: JSON.stringify({ user_id: userId }),
    }),
};

// Sign Vocabulary, Server Clock & Health
export const systemApi = {
  health: () => apiRequest('/health'),
  time: () => apiRequest('/time'),
  dbStatus: () => apiRequest('/db/status'),
  signClasses: () => apiRequest('/sign-classes'),
  modelVersions: () => apiRequest('/model-versions'),
};

// Phase 7 & 9 AI ISL Recognition + Custom Studio API
export const aiApi = {
  status: () => apiRequest('/ai/status'),
  warmup: () => apiRequest('/ai/warmup', { method: 'POST' }),
  predict: (payload) =>
    apiRequest('/ai/predict', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  customCatalog: () => apiRequest('/ai/custom/catalog'),
  customSaveSample: (payload) =>
    apiRequest('/ai/custom/sample', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  customClearSamples: (label) =>
    apiRequest(`/ai/custom/sample/${encodeURIComponent(label)}`, {
      method: 'DELETE',
    }),
  customTrain: () =>
    apiRequest('/ai/custom/train', {
      method: 'POST',
    }),
  customTest: (payload) =>
    apiRequest('/ai/custom/test', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};

