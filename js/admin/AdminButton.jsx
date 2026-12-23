import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Shield } from 'lucide-react';
import { isAdminUser } from './api.js';
import { AdminModal } from './AdminModal.jsx';

// Shield button for the admin. Renders nothing for anyone else.
export function AdminButton() {
    const [isAdmin, setIsAdmin] = useState(false);
    const [open, setOpen] = useState(false);

    useEffect(() => {
        let alive = true;
        isAdminUser().then((v) => { if (alive) setIsAdmin(v); });
        return () => { alive = false; };
    }, []);

    // Reopen the modal on the tab named in the URL hash (#admin=traffic).
    useEffect(() => {
        const sync = () => { if (/(^#|&)admin=/.test(location.hash)) setOpen(true); };
        sync();
        window.addEventListener('hashchange', sync);
        return () => window.removeEventListener('hashchange', sync);
    }, []);

    if (!isAdmin) return null;

    return (
        <>
            <button
                type="button"
                onClick={() => setOpen(true)}
                aria-label="Admin"
                title="Admin"
                className="font-mono text-tech-gold border border-tech-gold/60 rounded px-1.5 py-0.5 hover:bg-tech-gold hover:text-black transition-colors"
            >
                <Shield size={12} className="inline" />
            </button>
            {open && createPortal(<AdminModal onClose={() => setOpen(false)} />, document.body)}
        </>
    );
}
