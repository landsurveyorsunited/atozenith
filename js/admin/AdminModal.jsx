import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { TrafficTab } from './TrafficTab.jsx';
import { PassportTab } from './PassportTab.jsx';
import { ProjectsTab } from './ProjectsTab.jsx';
import { GithubTab } from './GithubTab.jsx';
import { InboxTab } from './InboxTab.jsx';

const TABS = [
    { id: 'traffic', label: 'Traffic', Component: TrafficTab },
    { id: 'passport', label: 'Passport', Component: PassportTab },
    { id: 'projects', label: 'Projects', Component: ProjectsTab },
    { id: 'inbox', label: 'Inbox', Component: InboxTab },
    { id: 'github', label: 'GitHub', Component: GithubTab },
];

// The open tab lives in the URL hash (#admin=traffic) so it survives a reload.
function tabFromHash() {
    const m = /(?:^#|&)admin=(\w+)/.exec(location.hash);
    return TABS.some((t) => t.id === m?.[1]) ? m[1] : 'traffic';
}

function setHashTab(id) {
    const rest = location.hash.replace(/^#/, '').split('&').filter((p) => p && !p.startsWith('admin='));
    const next = ['admin=' + id, ...rest].join('&');
    history.replaceState(null, '', location.pathname + location.search + '#' + next);
}

export function AdminModal({ onClose }) {
    const [tab, setTab] = useState(tabFromHash);

    useEffect(() => { setHashTab(tab); }, [tab]);

    // Escape closes; the admin hash is removed so a reload does not reopen it.
    useEffect(() => {
        const onKey = (e) => { if (e.key === 'Escape') close(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, []);

    const close = () => {
        const rest = location.hash.replace(/^#/, '').split('&').filter((p) => p && !p.startsWith('admin='));
        history.replaceState(null, '', location.pathname + location.search + (rest.length ? '#' + rest.join('&') : ''));
        onClose();
    };

    const Active = TABS.find((t) => t.id === tab).Component;

    return (
        <div className="fixed inset-0 bg-black/90 backdrop-blur-md flex items-center justify-center p-2 sm:p-4" style={{ zIndex: 10000 }} onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
            <div className="w-full max-w-5xl h-[92dvh] sm:h-[85vh] bg-black border border-tech-gold/50 flex flex-col shadow-2xl rounded-lg overflow-hidden font-mono text-gray-200">
                <div className="flex items-center justify-between gap-3 p-3 sm:p-4 border-b border-tech-gold/30">
                    <nav className="flex gap-1 sm:gap-2 overflow-x-auto min-w-0" role="tablist">
                        {TABS.map((t) => (
                            <button
                                key={t.id}
                                role="tab"
                                aria-selected={tab === t.id}
                                onClick={() => setTab(t.id)}
                                className={`uppercase tracking-widest text-[11px] sm:text-xs px-2 sm:px-3 py-1.5 rounded border transition-colors ${tab === t.id ? 'border-tech-gold text-black bg-tech-gold' : 'border-transparent text-tech-gold/80 hover:text-tech-gold hover:border-tech-gold/40'}`}
                            >
                                {t.label}
                            </button>
                        ))}
                    </nav>
                    <button onClick={close} aria-label="Close" className="p-1.5 text-tech-gold hover:bg-tech-gold/10 rounded-full transition-colors">
                        <X size={20} />
                    </button>
                </div>
                <div className="flex-1 overflow-auto p-3 sm:p-5">
                    <Active />
                </div>
            </div>
        </div>
    );
}
