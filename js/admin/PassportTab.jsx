import React, { useCallback, useEffect, useState } from 'react';
import { adminFetch } from './api.js';

// Passport admin: integration health, page settings, and the people who used the app.
const CORNER_MODES = [
    { value: '', label: 'From config.json' },
    { value: 'passport', label: 'Passport badge' },
    { value: 'websim', label: 'Websim button' },
    { value: 'hidden', label: 'Hidden' },
];

function ago(ms) {
    if (!ms) return '—';
    const s = Math.max(0, Math.round((Date.now() - ms) / 1000));
    if (s < 60) return s + 's ago';
    if (s < 3600) return Math.round(s / 60) + 'm ago';
    if (s < 86400) return Math.round(s / 3600) + 'h ago';
    return Math.round(s / 86400) + 'd ago';
}

const label = 'text-[10px] uppercase tracking-widest text-tech-gold/70';
const btn = 'text-[11px] uppercase tracking-widest px-2 py-1 rounded border border-tech-gold/40 text-tech-gold hover:bg-tech-gold/10 disabled:opacity-40 disabled:cursor-not-allowed transition-colors';

export function PassportTab() {
    const [status, setStatus] = useState(null);
    const [users, setUsers] = useState([]);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState('');

    const load = useCallback(async () => {
        try {
            const [s, u] = await Promise.all([adminFetch('/passport/status'), adminFetch('/passport/users')]);
            setStatus(s);
            setUsers(u.users);
            setError('');
        } catch (e) {
            setError(e.message);
        }
    }, []);

    useEffect(() => { load(); }, [load]);

    const run = async (key, fn) => {
        setBusy(key);
        setError('');
        try {
            await fn();
            await load();
        } catch (e) {
            setError(e.message);
        } finally {
            setBusy('');
        }
    };

    const saveSettings = (body) => run('settings', () => adminFetch('/settings', { method: 'PATCH', body }));
    const act = (u, action, value) => run(u.passport_id + action, () =>
        adminFetch('/passport/users/' + encodeURIComponent(u.passport_id) + '/' + action, { method: 'POST', body: value === undefined ? {} : { value } }));

    if (!status) {
        return <div className="text-gray-500 text-sm">{error || 'Loading Passport…'}</div>;
    }

    const s = status.settings;
    const check = (ok) => (ok ? 'text-signal-green' : 'text-red-400');

    return (
        <div className="space-y-6 text-sm">
            {error && <div className="text-red-400 text-xs border border-red-400/40 rounded p-2">{error}</div>}

            <section className="space-y-2">
                <h3 className="text-tech-gold uppercase tracking-widest text-xs">Integration</h3>
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
                    <dt className={label}>Client ID</dt><dd className="break-all">{status.client_id}</dd>
                    <dt className={label}>Redirect URI</dt><dd className="break-all">{status.redirect_uri}</dd>
                    <dt className={label}>Issuer</dt><dd className="break-all">{status.issuer}</dd>
                    <dt className={label}>SDK</dt><dd className={check(status.sdk.ok)}>{status.sdk.ok ? 'loads' : 'unreachable (HTTP ' + status.sdk.status + ')'}</dd>
                    <dt className={label}>JWKS</dt><dd className={check(status.jwks.ok)}>{status.jwks.ok ? status.jwks.keys + ' signing key(s)' : 'unreachable'}</dd>
                </dl>
            </section>

            <section className="space-y-3">
                <h3 className="text-tech-gold uppercase tracking-widest text-xs">Settings</h3>
                <label className="flex items-center gap-3 text-xs">
                    <span className={label + ' w-36'}>Corner button</span>
                    <select
                        value={s.cornerButtonMode || ''}
                        disabled={!!busy}
                        onChange={(e) => saveSettings({ cornerButtonMode: e.target.value || null })}
                        className="bg-black border border-tech-gold/40 rounded px-2 py-1 text-gray-200"
                    >
                        {CORNER_MODES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
                    </select>
                </label>
                <label className="flex items-start gap-3 text-xs">
                    <input
                        type="checkbox"
                        className="mt-0.5 accent-[#f59e0b]"
                        checked={s.requirePassportForTools}
                        disabled={!!busy}
                        onChange={(e) => saveSettings({ requirePassportForTools: e.target.checked })}
                    />
                    <span>
                        <span className={label + ' block'}>Require Passport for tools</span>
                        <span className="text-gray-500">Front-end gate only: the tool page and module cards ask for sign-in, but tool files stay publicly reachable.</span>
                    </span>
                </label>
            </section>

            <section className="space-y-2">
                <h3 className="text-tech-gold uppercase tracking-widest text-xs">Holders ({users.length})</h3>
                {users.length === 0 && <div className="text-gray-500 text-xs">No one has signed in with Passport yet.</div>}
                <ul className="divide-y divide-tech-gold/15">
                    {users.map((u) => (
                        <li key={u.passport_id} className="py-2 flex flex-wrap items-center gap-3">
                            {u.avatar_url
                                ? <img src={u.avatar_url} alt="" className="w-8 h-8 rounded-full border border-tech-gold/40" />
                                : <div className="w-8 h-8 rounded-full border border-tech-gold/40 bg-tech-gold/10" />}
                            <div className="flex-1 min-w-[10rem]">
                                <div className="text-white truncate">{u.display_name || u.passport_id.slice(0, 8)}</div>
                                <div className="text-[11px] text-gray-500">
                                    last seen {ago(u.last_seen)} · {u.sign_ins} sign-in{u.sign_ins === 1 ? '' : 's'} · {u.sessions} active
                                    {u.blocked ? <span className="text-red-400"> · blocked</span> : null}
                                    {u.app_admin ? <span className="text-tech-gold"> · admin</span> : null}
                                </div>
                            </div>
                            <div className="flex gap-1.5">
                                <button className={btn} disabled={!!busy || !u.sessions} onClick={() => act(u, 'revoke')}>Revoke</button>
                                <button className={btn} disabled={!!busy} onClick={() => act(u, 'block', !u.blocked)}>{u.blocked ? 'Unblock' : 'Block'}</button>
                                <button className={btn} disabled={!!busy} onClick={() => act(u, 'admin', !u.app_admin)}>{u.app_admin ? 'Remove admin' : 'Make admin'}</button>
                            </div>
                        </li>
                    ))}
                </ul>
            </section>
        </div>
    );
}
