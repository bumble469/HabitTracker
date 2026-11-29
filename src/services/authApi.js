export const AUTH_SESSION_KEY = 'habitTracker.authSession';

function apiBaseUrl() {
  const configured = (
    import.meta.env.VITE_API_BASE_URL || ''
  ).trim().replace(/\/+$/, '');
  try {
    const url = new URL(configured);
    return ['http:', 'https:'].includes(url.protocol) &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash
      ? configured
      : '';
  } catch {
    return '';
  }
}

async function request(path, options = {}) {
  const baseUrl = apiBaseUrl();
  if (!baseUrl)
    throw new Error('Set VITE_API_BASE_URL to your backend URL and restart Vite.');

  let response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...options.headers,
      },
    });
  } catch {
    throw new Error(
      'Could not reach the backend. Check that it is running at the configured URL.'
    );
  }

  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error('The backend returned an invalid response.');
  }

  if (!response.ok) {
    const detail = Array.isArray(data.detail)
      ? data.detail.map((issue) => issue.msg).join(', ')
      : data.detail;
    const error = new Error(detail || `Request failed (HTTP ${response.status}).`);
    // Callers need the status to tell "token rejected" (401) from "backend unavailable".
    error.status = response.status;
    throw error;
  }
  return data;
}

export function login(credentials) {
  return request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(credentials),
  });
}

export function register(details) {
  return request('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(details),
  });
}

export function getCurrentUser(token) {
  return request('/api/auth/me', {
    headers: { Authorization: `Bearer ${token}` },
  });
}

function parseSession(raw) {
  try {
    const value = JSON.parse(raw);
    if (
      typeof value?.access_token === 'string' &&
      value.access_token.length > 0 &&
      value.user
    )
      return value;
  } catch {
    // An invalid session should require signing in again.
  }
  return null;
}

// The session lives in localStorage so it survives closing the browser.
// (It used to be sessionStorage, which the browser wipes on close.)
export function readAuthSession() {
  try {
    const stored = parseSession(window.localStorage.getItem(AUTH_SESSION_KEY));
    if (stored) return stored;
  } catch {
    // localStorage unavailable — fall through to the legacy location.
  }

  // Sessions saved by older builds are in sessionStorage; move them over once.
  try {
    const legacy = parseSession(window.sessionStorage.getItem(AUTH_SESSION_KEY));
    if (legacy) {
      try {
        window.localStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(legacy));
        window.sessionStorage.removeItem(AUTH_SESSION_KEY);
      } catch {
        // Keep the legacy copy so this tab stays signed in.
      }
      return legacy;
    }
  } catch {
    // Neither store is readable; the user signs in again.
  }
  return null;
}

export function saveAuthSession(session) {
  const value = JSON.stringify(session);
  try {
    window.localStorage.setItem(AUTH_SESSION_KEY, value);
    window.sessionStorage.removeItem(AUTH_SESSION_KEY);
  } catch {
    // localStorage blocked or full: keep at least this tab signed in.
    window.sessionStorage.setItem(AUTH_SESSION_KEY, value);
  }
}

export function clearAuthSession() {
  for (const store of ['localStorage', 'sessionStorage']) {
    try {
      window[store].removeItem(AUTH_SESSION_KEY);
    } catch {
      // Nothing more to clear if the store is unavailable.
    }
  }
}
