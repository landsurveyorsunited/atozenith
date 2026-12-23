// Shared Passport helpers: the session the SDK keeps, sign-in, and the public settings.
// The SDK keeps the session in sessionStorage; the server-side bearer handle is inside it.

export const CLIENT_ID = 'azp_surface_control';
export const SESSION_KEY = 'azp:' + CLIENT_ID + ':session';
const SDK_URL = 'https://pw78a4iw00bqrlgw5pry.c.websim.com/sdk/passport.js';
const REDIRECT_URI = 'https://landsurveyors.on.websim.com/passport';
const SCOPES = 'openid profile.basic credentials.read education.read education.write fieldbook.read fieldbook.write membership.read organizations.read portfolio.read profile.read stamps.read'.split(' ');

// Passport sign-in only completes on the websim copy (its redirect URI and session exchange
// live there). Elsewhere, e.g. on www.atozenith.co, sign-in sends the visitor to that copy.
export const WEBSIM_ORIGIN = 'https://landsurveyors.on.websim.com';
export const PASSPORT_AVAILABLE = /(^|\.)websim\.(com|ai)$/.test(location.hostname)
    || location.hostname === 'localhost' || location.hostname === '127.0.0.1';

export function readSignedIn() {
    try { return !!JSON.parse(sessionStorage.getItem(SESSION_KEY)); } catch { return false; }
}

export async function signInWithPassport() {
    if (!PASSPORT_AVAILABLE) {
        location.href = WEBSIM_ORIGIN + location.pathname + location.search + location.hash;
        return;
    }
    try {
        const { createPassport } = await import(SDK_URL);
        const passport = createPassport({ clientId: CLIENT_ID, redirectUri: REDIRECT_URI, scopes: SCOPES, exchangeUrl: '/api/passport/session' });
        await passport.login();
    } catch (err) {
        console.warn('[passport] sign-in unavailable:', err && err.message);
    }
}

let configRequest = null;
// Public settings from /api/config, fetched once per page.
export function getConfig() {
    if (!configRequest) {
        configRequest = fetch('/api/config', { cache: 'no-cache' })
            .then((r) => (r.ok ? r.json() : {}))
            .catch(() => ({}));
    }
    return configRequest;
}
