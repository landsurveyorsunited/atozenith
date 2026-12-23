import React, { useEffect, useState } from 'react';
import { adminFetch } from './api.js';

// Admin → Inbox: everything visitors sent through the site's forms (server.js: /api/admin/submissions).
// Listed kinds (directory, job, mentor, event) appear publicly only after Approve.
const KINDS = { contact: 'Message', directory: 'Directory', job: 'Job', mentor: 'Mentor', mentee: 'Mentor request', event: 'Event' };
const STATUS_STYLE = { pending: 'text-tech-gold', approved: 'text-green-400', rejected: 'text-red-400', done: 'text-gray-500' };

export function InboxTab() {
    const [items, setItems] = useState(null);
    const [error, setError] = useState('');
    const [kind, setKind] = useState('all');

    const load = () => adminFetch('/submissions').then((d) => { setItems(d.items); setError(''); }).catch((e) => setError(e.message));
    useEffect(() => { load(); }, []);

    const act = async (id, status) => {
        try {
            if (status === 'delete') {
                if (!confirm('Delete this submission for good?')) return;
                await adminFetch(`/submissions/${id}`, { method: 'DELETE' });
            } else {
                await adminFetch(`/submissions/${id}`, { method: 'POST', body: { status } });
            }
            load();
        } catch (e) { setError(e.message); }
    };

    if (error) return <p className="text-red-400 text-sm">{error}</p>;
    if (!items) return <p className="text-gray-500 text-sm">Loading…</p>;
    const shown = items.filter((i) => kind === 'all' || i.kind === kind);
    const pending = items.filter((i) => i.status === 'pending').length;

    return (
        <div className="space-y-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
                <span className="text-gray-400 mr-2">{pending} waiting</span>
                {['all', ...Object.keys(KINDS)].map((k) => (
                    <button key={k} type="button" onClick={() => setKind(k)} aria-pressed={kind === k}
                        className={`px-2 py-1 rounded border text-xs uppercase tracking-wider ${kind === k ? 'border-tech-gold text-tech-gold' : 'border-gray-700 text-gray-400 hover:text-white'}`}>
                        {k === 'all' ? 'All' : KINDS[k]}
                    </button>
                ))}
            </div>
            {!shown.length && <p className="text-gray-500">Nothing here yet.</p>}
            {shown.map((i) => (
                <div key={i.id} className="border border-gray-800 rounded p-4 bg-gray-900/40">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                        <span className="text-tech-gold uppercase tracking-wider text-xs">{KINDS[i.kind] || i.kind}</span>
                        <span className="text-xs text-gray-500">{new Date(i.created_at).toLocaleString()} · <span className={STATUS_STYLE[i.status] || ''}>{i.status}</span></span>
                    </div>
                    <dl className="grid gap-1">
                        {Object.entries(i.data).map(([k, v]) => (
                            <div key={k} className="flex gap-2">
                                <dt className="text-gray-500 w-24 shrink-0">{k}</dt>
                                <dd className="text-gray-200 whitespace-pre-wrap break-words min-w-0">{k === 'email' ? <a className="text-tech-gold underline" href={`mailto:${v}`}>{v}</a> : v}</dd>
                            </div>
                        ))}
                    </dl>
                    <div className="flex flex-wrap gap-2 mt-3">
                        {i.listed
                            ? <>
                                {i.status !== 'approved' && <button type="button" onClick={() => act(i.id, 'approved')} className="px-3 py-1 rounded bg-tech-gold text-black text-xs uppercase">Approve</button>}
                                {i.status !== 'rejected' && <button type="button" onClick={() => act(i.id, 'rejected')} className="px-3 py-1 rounded border border-gray-700 text-xs uppercase">{i.status === 'approved' ? 'Unlist' : 'Reject'}</button>}
                            </>
                            : i.status !== 'done' && <button type="button" onClick={() => act(i.id, 'done')} className="px-3 py-1 rounded bg-tech-gold text-black text-xs uppercase">Mark handled</button>}
                        <button type="button" onClick={() => act(i.id, 'delete')} className="px-3 py-1 rounded border border-gray-800 text-gray-500 text-xs uppercase hover:text-red-400">Delete</button>
                    </div>
                </div>
            ))}
        </div>
    );
}
