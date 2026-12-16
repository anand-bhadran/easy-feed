/**
 * Standalone Supabase Auth & PostgREST client for EasyFeed Admin Panel.
 * Uses a dedicated localStorage key ('easyfeed:admin-auth') separate from extension sessions.
 */
(function initAdminSupa(globalScope) {
  'use strict';

  function createAdminSupa({ url, publishableKey, storageKey = 'easyfeed:admin-auth' } = {}) {
    const baseUrl = String(url || '').replace(/\/+$/, '');
    const apiKey = String(publishableKey || '').trim();

    function isConfigured() {
      return Boolean(baseUrl && apiKey);
    }

    function readStored() {
      try {
        const raw = localStorage.getItem(storageKey);
        return raw ? JSON.parse(raw) : null;
      } catch (_err) {
        return null;
      }
    }

    function writeStored(session) {
      try {
        if (session) localStorage.setItem(storageKey, JSON.stringify(session));
        else localStorage.removeItem(storageKey);
      } catch (_err) {
        // Ignore
      }
    }

    function normalizeSession(raw) {
      if (!raw || !raw.access_token) return null;
      const expiresAt =
        raw.expires_at ||
        (raw.expires_in ? Math.floor(Date.now() / 1000) + Number(raw.expires_in) : 0);
      return {
        access_token: raw.access_token,
        refresh_token: raw.refresh_token || '',
        expires_at: expiresAt,
        user: raw.user || null
      };
    }

    async function request(path, { method = 'GET', body = null, token = null, headers = {} } = {}) {
      if (!isConfigured()) throw new Error('Supabase is not configured in admin/config.js');
      const reqHeaders = {
        apikey: apiKey,
        ...headers
      };
      if (token || apiKey.startsWith('eyJ')) {
        reqHeaders.Authorization = `Bearer ${token || apiKey}`;
      }
      if (body !== null && !reqHeaders['Content-Type']) {
        reqHeaders['Content-Type'] = 'application/json';
      }
      const resp = await fetch(`${baseUrl}${path}`, {
        method,
        headers: reqHeaders,
        body: body !== null ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined
      });
      const text = await resp.text();
      let data = null;
      if (text) {
        try {
          data = JSON.parse(text);
        } catch (_err) {
          data = text;
        }
      }
      if (!resp.ok) {
        const msg =
          (data && (data.msg || data.message || data.error_description || data.error)) ||
          `Request failed (${resp.status})`;
        const err = new Error(msg);
        err.status = resp.status;
        throw err;
      }
      return data;
    }

    async function getSession() {
      const current = readStored();
      if (!current || !current.access_token) return null;
      const nowSec = Math.floor(Date.now() / 1000);
      if (current.expires_at && current.expires_at - 45 <= nowSec) {
        if (!current.refresh_token) {
          writeStored(null);
          return null;
        }
        try {
          const refreshed = await request('/auth/v1/token?grant_type=refresh_token', {
            method: 'POST',
            body: { refresh_token: current.refresh_token }
          });
          const next = normalizeSession(refreshed);
          writeStored(next);
          return next;
        } catch (_err) {
          writeStored(null);
          return null;
        }
      }
      return current;
    }

    async function sendCode(email) {
      await request('/auth/v1/otp', {
        method: 'POST',
        body: { email: String(email || '').trim().toLowerCase(), create_user: false }
      });
    }

    async function verifyCode(email, code) {
      const token = String(code || '').replace(/\D/g, '');
      const res = await request('/auth/v1/verify', {
        method: 'POST',
        body: { email: String(email || '').trim().toLowerCase(), token, type: 'email' }
      });
      const session = normalizeSession(res);
      if (!session) throw new Error('Invalid code');
      writeStored(session);
      return session;
    }

    async function signOut() {
      const s = readStored();
      if (s && s.access_token && isConfigured()) {
        await request('/auth/v1/logout', { method: 'POST', token: s.access_token }).catch(() => {});
      }
      writeStored(null);
    }

    async function rpc(fnName, params = {}) {
      const session = await getSession();
      return request(`/rest/v1/rpc/${fnName}`, {
        method: 'POST',
        token: session ? session.access_token : null,
        body: params
      });
    }

    async function rest(table, { method = 'GET', query = '', body = null, prefer = '' } = {}) {
      const session = await getSession();
      const headers = {};
      if (prefer) headers.Prefer = prefer;
      const suffix = query ? `?${query}` : '';
      return request(`/rest/v1/${table}${suffix}`, {
        method,
        token: session ? session.access_token : null,
        body,
        headers
      });
    }

    function getGoogleAuthUrl(redirectTo) {
      if (!isConfigured()) throw new Error('Supabase is not configured in admin/config.js');
      return `${baseUrl}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(redirectTo)}&prompt=select_account`;
    }

    async function completeOAuthFromUrl() {
      const hash = window.location.hash ? window.location.hash.replace(/^#/, '') : '';
      const query = window.location.search ? window.location.search.replace(/^\?/, '') : '';
      if (!hash && !query) return null;
      const hp = new URLSearchParams(hash);
      const qp = new URLSearchParams(query);
      const errMsg = hp.get('error_description') || qp.get('error_description') || hp.get('error') || qp.get('error');
      const accessToken = hp.get('access_token');
      if (errMsg || accessToken) {
        try {
          history.replaceState(null, '', window.location.pathname);
        } catch (_err) {
          // Ignore URL cleanup errors
        }
      }
      if (errMsg) throw new Error(errMsg);
      if (!accessToken) return null;
      const user = await request('/auth/v1/user', { token: accessToken });
      const session = normalizeSession({
        access_token: accessToken,
        refresh_token: hp.get('refresh_token') || '',
        expires_in: Number(hp.get('expires_in')) || 3600,
        user
      });
      if (!session) throw new Error('Could not complete Google sign-in.');
      writeStored(session);
      return session;
    }

    return { isConfigured, getSession, sendCode, verifyCode, getGoogleAuthUrl, completeOAuthFromUrl, signOut, rpc, rest };
  }

  globalScope.EASYFEED_ADMIN_SUPA = { createAdminSupa };
})(window);
