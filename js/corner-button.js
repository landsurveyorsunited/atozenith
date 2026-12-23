// Corner button: the lower-right control on every page.
// Mode comes from /config.json "cornerButtonMode" (see CONFIG.md):
//   "passport" (default): the Zenith Passport mini badge (sign-in); Websim button hidden
//   "websim": the standard Websim button
//   "hidden": Websim button hidden, corner left empty
// Until the Passport SDK loads, the page shows the Websim button.
// The sign-in callback page (/passport) always mounts the badge, since it completes sign-in.

const CONFIG_URL = '/config.json';
const CONFIG_API = '/api/config';
const MODES = ['passport', 'websim', 'hidden'];
const DEFAULT_MODE = 'passport';
const CALLBACK_PATHS = ['/passport', '/passport.html'];
// The Websim button lives in an open shadow root; this id marks its wrapper.
const WRAPPER_SELECTOR = '#websim-logo-container';
const SCAN_MS = 1000;
const CONFIG_MS = 15000;
const RETRY_MS = 30000;
const GAP_PX = 16;

const PASSPORT = {
    sdkUrl: 'https://pw78a4iw00bqrlgw5pry.c.websim.com/sdk/passport.js',
    readyMs: 8000,
    attrs: {
        mode: 'mini',
        'client-id': 'azp_surface_control',
        'redirect-uri': 'https://landsurveyors.on.websim.com/passport',
        scopes: 'openid profile.basic credentials.read education.read education.write fieldbook.read fieldbook.write membership.read organizations.read portfolio.read profile.read stamps.read',
        'app-name': 'A to Zenith · Surface Control',
        theme: 'auto',
        position: 'bottom-right',
        'exchange-url': '/api/passport/session',
    },
};

// Wrapper -> the inline display value it had before we hid it, so we only undo our own change.
const hiddenWrappers = new Map();
const styleWatch = new MutationObserver(() => scheduleSync());
let config = { mode: DEFAULT_MODE };
let badgeEl = null;
let passportState = 'idle'; // idle | loading | ready | failed
let retryAt = 0;
let scheduled = 0;
let safePx = 0;

function resolveConfig(raw) {
    return { mode: MODES.includes(raw && raw.cornerButtonMode) ? raw.cornerButtonMode : DEFAULT_MODE };
}

async function fetchJson(url) {
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) throw new Error(url + ' HTTP ' + res.status);
    return res.json();
}

// The admin's setting (/api/config) wins; config.json is the fallback.
async function readConfig() {
    try {
        const server = await fetchJson(CONFIG_API).catch(() => null);
        if (server && server.cornerButtonMode) return resolveConfig(server);
        return resolveConfig(await fetchJson(CONFIG_URL));
    } catch (err) {
        console.warn('[corner-button] config unavailable:', err.message);
        return null;
    }
}

function isCallbackPage() {
    return CALLBACK_PATHS.indexOf(location.pathname.replace(/\/+$/, '')) !== -1;
}

// Loads the Passport SDK once. True when its badge element is defined.
async function ensurePassport() {
    if (passportState === 'ready') return true;
    if (passportState === 'loading') return false;
    if (passportState === 'failed' && Date.now() < retryAt) return false;
    passportState = 'loading';
    try {
        await import(PASSPORT.sdkUrl);
        const ok = await Promise.race([
            customElements.whenDefined('passport-badge').then(() => true),
            new Promise((resolve) => setTimeout(() => resolve(false), PASSPORT.readyMs)),
        ]);
        passportState = ok ? 'ready' : 'failed';
    } catch (err) {
        console.warn('[corner-button] Passport SDK unavailable:', err.message);
        passportState = 'failed';
    }
    if (passportState === 'failed') retryAt = Date.now() + RETRY_MS;
    scheduleSync();
    return passportState === 'ready';
}

// Every open shadow root holding a confirmed Websim wrapper. Unknown layouts match nothing,
// so the page DOM is left alone.
function findWebsimWrappers() {
    const found = [];
    for (const host of document.querySelectorAll('*')) {
        const root = host.shadowRoot;
        if (!root) continue;
        const wrapper = root.querySelector(WRAPPER_SELECTOR);
        if (wrapper) found.push(wrapper);
    }
    return found;
}

function hideWebsim() {
    for (const wrapper of findWebsimWrappers()) {
        if (!hiddenWrappers.has(wrapper)) {
            hiddenWrappers.set(wrapper, {
                display: wrapper.style.getPropertyValue('display'),
                priority: wrapper.style.getPropertyPriority('display'),
            });
        }
        styleWatch.observe(wrapper, { attributes: true, attributeFilter: ['style', 'class'] });
        if (wrapper.style.getPropertyValue('display') !== 'none' || wrapper.style.getPropertyPriority('display') !== 'important') {
            wrapper.style.setProperty('display', 'none', 'important');
        }
    }
    for (const wrapper of hiddenWrappers.keys()) {
        if (!wrapper.isConnected) hiddenWrappers.delete(wrapper);
    }
}

function restoreWebsim() {
    for (const [wrapper, prev] of hiddenWrappers) {
        const ours = wrapper.style.getPropertyValue('display') === 'none'
            && wrapper.style.getPropertyPriority('display') === 'important';
        if (ours) {
            if (prev.display) wrapper.style.setProperty('display', prev.display, prev.priority);
            else wrapper.style.removeProperty('display');
        }
    }
    hiddenWrappers.clear();
    styleWatch.disconnect();
}

function showBadge() {
    if (badgeEl && badgeEl.isConnected) return;
    badgeEl = document.createElement('passport-badge');
    for (const name of Object.keys(PASSPORT.attrs)) badgeEl.setAttribute(name, PASSPORT.attrs[name]);
    document.body.append(badgeEl);
}

function removeBadge() {
    if (badgeEl) badgeEl.remove();
    badgeEl = null;
}

// Height of any fixed bar along the bottom (surface panel or bottom nav).
function bottomBarPx() {
    let bar = 0;
    for (const el of document.querySelectorAll('.fixed.bottom-0')) {
        const r = el.getBoundingClientRect();
        if (r.height > 0 && r.bottom >= innerHeight - 1 && r.width >= innerWidth * 0.5) {
            bar = Math.max(bar, innerHeight - r.top);
        }
    }
    return Math.round(bar);
}

function measureSafeBottom() {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;left:0;bottom:0;width:0;height:0;padding-bottom:env(safe-area-inset-bottom,0px);visibility:hidden;pointer-events:none';
    document.body.append(probe);
    safePx = parseFloat(getComputedStyle(probe).paddingBottom) || 0;
    probe.remove();
}

// Sit the badge above the bottom bar and the device's safe area.
function layoutBadge() {
    if (!badgeEl) return;
    const offset = String(bottomBarPx() + Math.round(safePx) + GAP_PX);
    if (badgeEl.getAttribute('offset-bottom') !== offset) badgeEl.setAttribute('offset-bottom', offset);
}

// Passport sign-in only works on websim; on other hosts (www.atozenith.co) skip the badge.
const PASSPORT_HOST = /(^|\.)websim\.(com|ai)$/.test(location.hostname)
    || location.hostname === 'localhost' || location.hostname === '127.0.0.1';

async function sync() {
    scheduled = 0;
    const wantsBadge = PASSPORT_HOST && (config.mode === 'passport' || isCallbackPage());
    const passportOk = wantsBadge ? await ensurePassport() : false;
    // Passport needs the SDK; until it loads, keep the Websim button.
    const mode = config.mode === 'passport' && !passportOk ? 'websim' : config.mode;
    if (mode === 'websim') restoreWebsim();
    else hideWebsim();
    if (passportOk && wantsBadge) showBadge();
    else removeBadge();
    layoutBadge();
}

function scheduleSync() {
    if (!scheduled) scheduled = setTimeout(sync, 60);
}

async function refresh() {
    const next = await readConfig();
    if (next) config = next;   // keep the last good config if a read fails
    scheduleSync();
}

export async function initCornerButton() {
    config = (await readConfig()) || resolveConfig({});
    measureSafeBottom();
    sync();
    // Websim may inject its button later: react to DOM changes, with a slow poll as backstop.
    new MutationObserver(scheduleSync).observe(document.body, { childList: true, subtree: true });
    setInterval(sync, SCAN_MS);
    setInterval(refresh, CONFIG_MS);
    addEventListener('resize', () => { measureSafeBottom(); scheduleSync(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
}

initCornerButton();
