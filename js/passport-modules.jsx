import React, { useEffect, useState } from 'react';
import { Radio } from 'lucide-react';
import { getConfig, readSignedIn, signInWithPassport } from './passport-session.js';

// Live Passport tools from the server (public list). Empty until loaded or if the API is down.
export function usePassportTools() {
    const [tools, setTools] = useState([]);
    useEffect(() => {
        let alive = true;
        fetch('/api/passport-tools')
            .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
            .then((d) => { if (alive) setTools(Array.isArray(d.tools) ? d.tools : []); })
            .catch(() => {});
        return () => { alive = false; };
    }, []);
    return tools;
}

// The first Passport tool assigned to a satellite (the list is already in sort order).
export function passportToolFor(tools, satId) {
    return tools.find((t) => t.satellite_id === satId) || null;
}

// Shape a Passport tool like the other modules, so ToolModal can open it.
export function toModalTool(t) {
    return {
        id: 'passport-' + t.slug,
        name: t.name,
        category: 'Passport',
        url: t.mode === 'embed' && t.embed_url ? t.embed_url : '/api/passport-tools/' + t.slug + '/',
        href: '/passport/tool.html?t=' + t.slug,
    };
}

// Thumbnail-filled module card: the site thumbnail, the tool name and a Passport badge.
export function PassportModuleCard({ tool, onOpen }) {
    const thumb = tool.thumb ? '/api/passport-tools/' + tool.slug + '/_thumb' : null;
    const [gated, setGated] = useState(false);
    useEffect(() => { getConfig().then((c) => setGated(!!c.requirePassportForTools)); }, []);
    // When Passport is required, a signed-out click starts sign-in instead of opening the tool.
    const open = () => {
        if (gated && !readSignedIn()) return signInWithPassport();
        onOpen(toModalTool(tool));
    };
    return (
        <button
            onClick={open}
            className="relative h-24 rounded-lg overflow-hidden border border-tech-gold/50 bg-black text-left group hover:border-tech-gold transition-colors"
        >
            {thumb ? (
                <img src={thumb} alt="" className="absolute inset-0 w-full h-full object-cover opacity-80 group-hover:opacity-100 transition-opacity" />
            ) : (
                <div className="absolute inset-0 flex items-center justify-center text-tech-gold/40 bg-gradient-to-br from-tech-gold/10 to-black">
                    <Radio size={28} />
                </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black via-black/40 to-transparent" />
            <span className="absolute top-2 right-2 font-mono text-[9px] uppercase tracking-widest px-1.5 py-0.5 rounded bg-black/70 border border-tech-gold/60 text-tech-gold">Passport</span>
            <div className="absolute bottom-0 left-0 right-0 p-3">
                <div className="font-mono text-sm font-bold text-white truncate">{tool.name}</div>
                <div className="font-mono text-[10px] uppercase tracking-widest text-tech-gold/80 group-hover:translate-x-0.5 transition-transform">Open module</div>
            </div>
        </button>
    );
}
