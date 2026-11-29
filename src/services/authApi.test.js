// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AUTH_SESSION_KEY,
  clearAuthSession,
  getCurrentUser,
  readAuthSession,
  saveAuthSession,
} from './authApi';

const session = {
  access_token: 'test-token',
  user: { id: 'user-1', email: 'person@example.com' },
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.stubEnv('VITE_API_BASE_URL', 'http://localhost:8000');
});

afterEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('auth session storage', () => {
  it('saves the session to localStorage so it survives closing the browser', () => {
    saveAuthSession(session);
    expect(JSON.parse(localStorage.getItem(AUTH_SESSION_KEY))).toEqual(session);
    expect(sessionStorage.getItem(AUTH_SESSION_KEY)).toBeNull();
    expect(readAuthSession()).toEqual(session);
  });

  it('moves a session saved by an older build from sessionStorage to localStorage', () => {
    sessionStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
    expect(readAuthSession()).toEqual(session);
    expect(JSON.parse(localStorage.getItem(AUTH_SESSION_KEY))).toEqual(session);
    expect(sessionStorage.getItem(AUTH_SESSION_KEY)).toBeNull();
  });

  it('ignores a corrupt or incomplete saved session', () => {
    localStorage.setItem(AUTH_SESSION_KEY, '{not json');
    expect(readAuthSession()).toBeNull();
    localStorage.setItem(AUTH_SESSION_KEY, JSON.stringify({ access_token: 'x' }));
    expect(readAuthSession()).toBeNull();
  });

  it('clears the session from both stores', () => {
    localStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
    sessionStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
    clearAuthSession();
    expect(localStorage.getItem(AUTH_SESSION_KEY)).toBeNull();
    expect(sessionStorage.getItem(AUTH_SESSION_KEY)).toBeNull();
  });
});

describe('getCurrentUser errors', () => {
  it('exposes the HTTP status so a 401 can be told apart from an outage', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({ detail: 'Not authenticated' }),
      })
    );
    await expect(getCurrentUser('bad-token')).rejects.toMatchObject({
      status: 401,
      message: 'Not authenticated',
    });
  });

  it('has no status when the backend is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const error = await getCurrentUser('token').catch((e) => e);
    expect(error.status).toBeUndefined();
    expect(error.message).toMatch(/could not reach the backend/i);
  });
});
