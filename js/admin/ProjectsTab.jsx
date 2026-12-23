import React, { useEffect, useMemo, useState } from 'react';
import { adminFetch } from './api.js';
import { SEED_SATELLITES } from '../data.js';

// Mirrors the server's reserved list; the server stays the final check.
const RESERVED = new Set(['admin', 'api', 'passport', 'assets', 'img', 'js', 'css', 'sdk', 'media', 'uploads', 'tool', 'tools', 'new', 'login', 'logout', 'signin', 'signout', 'www', 'static', 'p', 'r', 'c', 'index', 'about', 'community', 'education', 'surveyors', 'team', 'events', 'jobs', 'directory', 'sitemap', 'robots', 'manifest']);
const slugify = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
const slugProblem = (s) => {
    if (!s) return 'empty';
    if (s.length < 3) return 'at least 3 characters';
    if (s.length > 40 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s)) return 'use a-z, 0-9 and single dashes';
    if (RESERVED.has(s)) return 'reserved name';
    return null;
};
const SRC = (id, v, path) => `https://api.websim.com/content/projects/${id}/revisions/${v}/${path.split('/').map(encodeURIComponent).join('/')}?raw=true`;

// Copies one project into the server under slug. Used by new ingests and re-syncs.
async function copyProject(info, slug, name, opts, onProgress) {
    const errors = [];
    await adminFetch('/projects/ingest', { method: 'POST', body: { step: 'start', slug, name, source_id: info.id, version: info.version, satellite_id: opts.satellite_id, mode: opts.mode, embed_url: opts.embed_url } });
    if (opts.mode === 'copy') {
        const paths = info.files.map((f) => f.path);
        for (let i = 0; i < paths.length; i++) {
            try {
                const r = await fetch(SRC(info.id, info.version, paths[i]));
                if (!r.ok) throw new Error('fetch ' + r.status);
                const blob = await r.blob();
                const up = await fetch(`/api/admin/projects/file?slug=${encodeURIComponent(slug)}&path=${encodeURIComponent(paths[i])}`, { method: 'PUT', headers: { 'content-type': blob.type || 'application/octet-stream' }, body: blob });
                if (!up.ok) throw new Error((await up.json().catch(() => ({}))).error || 'upload ' + up.status);
            } catch (e) { errors.push({ path: paths[i], error: e.message }); }
            onProgress?.({ done: i + 1, total: paths.length });
        }
    }
    if (info.thumbnail_url) {
        try {
            const r = await fetch(info.thumbnail_url);
            if (r.ok) await fetch(`/api/admin/projects/file?slug=${encodeURIComponent(slug)}&path=_thumb`, { method: 'PUT', headers: { 'content-type': r.headers.get('content-type') || 'image/jpeg' }, body: await r.blob() });
        } catch { /* thumbnail is optional */ }
    }
    const f = await adminFetch('/projects/ingest', { method: 'POST', body: { step: 'finish', slug } });
    return { files: f.files, errors };
}

export function ProjectsTab() {
    const [input, setInput] = useState('');
    const [info, setInfo] = useState(null);       // resolved project preview
    const [slug, setSlug] = useState('');
    const [name, setName] = useState('');
    const [satId, setSatId] = useState('');
    const [mode, setMode] = useState('copy');
    const [embedUrl, setEmbedUrl] = useState('');
    const [resync, setResync] = useState(null);   // existing tool being re-synced
    const [busy, setBusy] = useState(false);
    const [progress, setProgress] = useState(null);
    const [message, setMessage] = useState('');
    const [error, setError] = useState('');
    const [list, setList] = useState([]);
    const [browse, setBrowse] = useState([]);

    const refresh = () => adminFetch('/projects').then((d) => setList(d.tools)).catch((e) => setError(e.message));
    useEffect(() => {
        refresh();
        adminFetch('/projects/browse').then((d) => setBrowse(d.projects)).catch(() => {});
    }, []);

    const taken = useMemo(() => list.some((t) => t.slug === slug && (!resync || t.slug !== resync.slug) && t.source_id !== info?.id), [list, slug, info, resync]);
    const problem = slugProblem(slug) || (taken ? 'already taken' : null);

    const pick = async (value, keepResync = false) => {
        setError(''); setMessage(''); if (!keepResync) setResync(null); setBusy(true);
        try {
            const d = await adminFetch('/projects/resolve', { method: 'POST', body: { input: value } });
            setInfo(d); setSlug(d.suggested_slug); setName(d.title); setMode('copy'); setSatId(''); setEmbedUrl('');
            setInput(value);
        } catch (e) { setInfo(null); setError(e.message); }
        setBusy(false);
    };

    const resolve = () => pick(input.trim());

    const ingest = async () => {
        setError(''); setMessage(''); setBusy(true);
        try {
            const old = resync;
            const res = await copyProject(info, slug, name, { satellite_id: satId || null, mode, embed_url: embedUrl.trim() || null }, setProgress);
            if (old && old.slug !== slug) await adminFetch('/projects/' + old.slug, { method: 'DELETE' });
            setMessage(res.errors.length ? `Live, ${res.errors.length} file(s) skipped: ${res.errors.map((e) => e.path + ' (' + e.error + ')').join(', ')}` : `Live with ${res.files} files.`);
            setInfo(null); setInput(''); setResync(null);
            refresh();
        } catch (e) { setError(e.message); }
        setProgress(null); setBusy(false);
    };

    const startResync = async (t) => {
        setResync(t); setError(''); setMessage('');
        await pick('https://websim.com/p/' + t.source_id, true);
        setSlug(t.slug); setName(t.name); setSatId(t.satellite_id || ''); setMode(t.mode || 'copy'); setEmbedUrl(t.embed_url || '');
    };

    const edit = async (t, body) => {
        try { await adminFetch('/projects/' + t.slug, { method: 'PATCH', body }); refresh(); } catch (e) { setError(e.message); }
    };
    const move = async (i, dir) => {
        const a = list[i], b = list[i + dir];
        if (!b) return;
        await edit(a, { sort: b.sort ?? i + dir });
        await edit(b, { sort: a.sort ?? i });
    };
    const remove = async (t) => {
        if (!window.confirm(`Delete ${t.slug}?`)) return;
        try { await adminFetch('/projects/' + t.slug, { method: 'DELETE' }); refresh(); } catch (e) { setError(e.message); }
    };

    const inputCls = 'bg-black border border-tech-gold/40 rounded px-2 py-1.5 text-sm text-gray-200 focus:outline-none focus:border-tech-gold w-full';
    const btn = 'uppercase tracking-widest text-[11px] px-3 py-1.5 rounded border border-tech-gold text-tech-gold hover:bg-tech-gold hover:text-black transition-colors disabled:opacity-40 disabled:pointer-events-none whitespace-nowrap';
    const label = 'text-[10px] uppercase tracking-widest text-tech-gold/80';

    return (
        <div className="space-y-6 text-sm">
            <section className="space-y-3">
                <div className="flex gap-2">
                    <input className={inputCls} placeholder="websim.com/p/… or project id" value={input} onChange={(e) => setInput(e.target.value)} />
                    <button className={btn} disabled={busy || !input.trim()} onClick={resolve}>Resolve</button>
                </div>
                {browse.length > 0 && !info && (
                    <div className="flex flex-wrap gap-1.5">
                        {browse.map((p) => (
                            <button key={p.id} className="text-[11px] px-2 py-1 rounded border border-gray-800 text-gray-400 hover:border-tech-gold hover:text-tech-gold" disabled={busy} onClick={() => pick(p.id)}>{p.title}</button>
                        ))}
                    </div>
                )}
                {info && (
                    <div className="border border-tech-gold/30 rounded p-3 space-y-3">
                        <div className="flex gap-3">
                            {info.thumbnail_url && <img src={info.thumbnail_url} alt="" className="w-28 h-20 object-cover rounded border border-tech-gold/30 shrink-0" />}
                            <div className="min-w-0 space-y-1">
                                <div className="text-tech-gold truncate">{info.title}</div>
                                <div className="text-gray-400 text-xs">version {info.version} · {info.files.length} files</div>
                                {info.has_backend && <div className="text-yellow-400 text-xs">This project has a server.js backend. Only its front-end files are copied; the backend will not run.</div>}
                                {resync && <div className="text-gray-400 text-xs">Re-syncing {resync.slug}. Changing the slug moves the tool and removes the old one.</div>}
                            </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            <label className="space-y-1"><span className={label}>Name</span>
                                <input className={inputCls} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} /></label>
                            <label className="space-y-1"><span className={label}>/passport/ slug</span>
                                <input className={inputCls} value={slug} onChange={(e) => setSlug(slugify(e.target.value))} />
                                {slug && problem && <span className="text-red-400 text-[11px]">{problem}</span>}</label>
                            <label className="space-y-1"><span className={label}>Satellite</span>
                                <select className={inputCls} value={satId} onChange={(e) => setSatId(e.target.value)}>
                                    <option value="">Not on a satellite</option>
                                    {SEED_SATELLITES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                                </select></label>
                        </div>
                        <div className="flex flex-wrap gap-4 text-xs text-gray-300 items-center">
                            {['copy', 'embed'].map((m) => (
                                <label key={m} className="flex items-center gap-1.5 cursor-pointer">
                                    <input type="radio" name="mode" checked={mode === m} onChange={() => setMode(m)} />
                                    {m === 'copy' ? 'Copy (stored with the admin)' : 'Embed live (iframe of the live URL)'}
                                </label>
                            ))}
                        </div>
                        {mode === 'embed' && (
                            <label className="space-y-1 block"><span className={label}>Live URL (https)</span>
                                <input className={inputCls} placeholder="https://…" value={embedUrl} onChange={(e) => setEmbedUrl(e.target.value)} /></label>
                        )}
                        <button className={btn} disabled={busy || !slug || !name || !!problem || (mode === 'embed' && !/^https:\/\//.test(embedUrl.trim()))} onClick={ingest}>
                            {progress ? `Copying ${progress.done}/${progress.total}` : busy ? 'Working…' : resync ? 'Re-sync' : 'Ingest'}
                        </button>
                    </div>
                )}
                {message && <div className="text-tech-gold text-xs break-words">{message}</div>}
                {error && <div className="text-red-400 text-xs break-words">{error}</div>}
            </section>

            <section className="space-y-2">
                <div className={label}>Tools</div>
                {list.length === 0 && <div className="text-gray-500">No tools yet.</div>}
                {list.map((t, i) => (
                    <div key={t.slug} className="border border-gray-800 rounded px-3 py-2 space-y-2">
                        <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0">
                                <div className="text-gray-200 truncate">{t.name}</div>
                                <div className="text-[11px] text-gray-500 truncate">/passport/{t.slug} · v{t.source_version} · {t.mode || 'copy'} · {t.files} files · {t.status}</div>
                            </div>
                            <div className="flex gap-1.5 shrink-0">
                                <button className={btn} disabled={i === 0} onClick={() => move(i, -1)}>Up</button>
                                <button className={btn} disabled={i === list.length - 1} onClick={() => move(i, 1)}>Down</button>
                            </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                            <select className="bg-black border border-tech-gold/40 rounded px-2 py-1 text-xs text-gray-200" value={t.satellite_id || ''} onChange={(e) => edit(t, { satellite_id: e.target.value || null })}>
                                <option value="">Not on a satellite</option>
                                {SEED_SATELLITES.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                            </select>
                            {t.status === 'live' && <a className={btn} href={'/passport/tool.html?t=' + t.slug} target="_blank" rel="noreferrer">Open</a>}
                            <button className={btn} onClick={() => startResync(t)}>Re-sync</button>
                            {t.satellite_id && <button className={btn} onClick={() => edit(t, { satellite_id: null })}>Unlink</button>}
                            <button className={btn} onClick={() => remove(t)}>Delete</button>
                        </div>
                    </div>
                ))}
            </section>
        </div>
    );
}
