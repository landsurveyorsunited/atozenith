import React, { useState, useEffect, useRef } from 'react';
import { ArrowUp, Activity, X, Database, Quote, Info, ArrowDown } from 'lucide-react';
import { AdminButton } from './admin/AdminButton.jsx';

// --- HUD Components ---

export function InfoCard({ info, className = "", internalLink, modalLink, onOpenModal }) {
    const [intelIndex, setIntelIndex] = React.useState(0);

    React.useEffect(() => {
        if (!info) return;
        const items = [
            info.fact,
            `${info.fact} This is how surveyors translate it into field decisions.`,
            `${info.fact} Knowledge that anchors vertical control at this level.`
        ];
        const id = setInterval(() => {
            setIntelIndex((prev) => (prev + 1) % items.length);
        }, 5000);
        return () => clearInterval(id);
    }, [info]);

    if (!info) return null;

    const intelItems = [
        info.fact,
        `${info.fact} This is how surveyors translate it into field decisions.`,
        `${info.fact} Knowledge that anchors vertical control at this level.`
    ];
    const currentIntel = intelItems[intelIndex];

    return (
        <div className={`tape-clear absolute left-3 right-3 sm:left-4 sm:right-4 md:left-auto md:right-10 top-1/2 -translate-y-1/2 md:w-[450px] max-h-[70vh] overflow-y-auto no-scrollbar bg-black/70 md:bg-black/60 backdrop-blur-md border border-gray-800 p-4 sm:p-6 md:p-8 rounded-lg text-left shadow-2xl z-30 transform transition-all duration-700 hover:bg-black/80 hover:border-tech-blue/50 group ${className}`}>
            <div className="flex items-start gap-3 sm:gap-4 mb-3 sm:mb-4">
                <div className="p-1.5 sm:p-2 bg-tech-blue/10 rounded-full text-tech-blue shrink-0">
                   <Quote size={18} className="sm:w-5 sm:h-5 fill-current" />
                </div>
                <p className="font-mono text-base sm:text-lg md:text-xl text-white font-bold leading-tight italic typewriter-target typewriter-fast" style={{ animationDelay: '0s' }}>
                    "{info.phrase}"
                </p>
            </div>
            
            <div className="space-y-3 sm:space-y-4 pl-3 sm:pl-4 border-l-2 border-gray-800 group-hover:border-tech-blue transition-colors">
                <div>
                    <h4 className="text-[9px] sm:text-[10px] uppercase tracking-widest text-gray-500 mb-1 font-mono">Context</h4>
                    <p className="text-xs sm:text-sm text-gray-300 leading-relaxed font-light typewriter-target typewriter-fast" style={{ animationDelay: '0.25s' }}>
                        {info.context}
                    </p>
                </div>
                
                <div>
                    <h4 className="text-[9px] sm:text-[10px] uppercase tracking-widest text-tech-blue mb-1 font-mono flex items-center gap-1.5 sm:gap-2">
                        <Info size={12} />
                        Intelligence
                    </h4>
                    <p className="text-xs sm:text-sm text-white font-medium leading-relaxed typewriter-target typewriter-fast" style={{ animationDelay: '0.5s' }}>
                        {currentIntel}
                    </p>
                </div>

                {(internalLink || modalLink) && (
                    <div className="pt-3 sm:pt-4 flex flex-wrap gap-2 sm:gap-3">
                        {internalLink && (
                            <a
                                href={internalLink.href}
                                className="inline-flex items-center px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-full border border-gray-700 bg-black/60 text-[10px] sm:text-xs font-mono uppercase tracking-widest text-gray-200 hover:border-tech-blue hover:text-tech-blue transition-all"
                            >
                                {internalLink.label}
                            </a>
                        )}
                        {modalLink && (
                            <button
                                type="button"
                                onClick={() => onOpenModal && onOpenModal(modalLink)}
                                className="inline-flex items-center px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-full border border-tech-blue/60 bg-tech-blue/10 text-[10px] sm:text-xs font-mono uppercase tracking-widest text-tech-blue hover:bg-tech-blue hover:text-black transition-all"
                            >
                                {modalLink.label}
                            </button>
                        )}
                    </div>
                )}
            </div>
        </div>
    )
}

export function NavigationBar() {
    const [activeMenu, setActiveMenu] = useState(null); // currently visible submenu owner (link name) or null
    const leaveTimeoutRef = useRef(null);
    const switchTimeoutRef = useRef(null);

    const navLinks = [
        { name: "A to Zenith", href: "/", active: true, sub: [
            { name: "About", href: "/about.html" },
            { name: "Team", href: "/team.html" },
            { name: "Connect", href: "/connect.html" },
            { name: "Sitemap", href: "/sitemap.html" },
        ] },
        { name: "Community", href: "/community.html", active: false, sub: [
            { name: "Land Surveyors United", href: "/land-surveyors-united.html" },
            { name: "Mentorship", href: "/mentorship.html" },
            { name: "Tools", href: "/community-tools.html" },
        ] },
        { name: "Education", href: "/education.html", active: false, sub: [
            { name: "Onboarding", href: "/onboarding.html" },
            { name: "Guides", href: "/guides.html" },
            { name: "Courses", href: "/courses.html" },
        ] },
        { name: "Surveyors", href: "/surveyors.html", active: false, sub: [
            { name: "Directory", href: "/directory.html" },
            { name: "Jobs", href: "/jobs.html" },
            { name: "Events", href: "/events.html" },
        ] },
    ];

    // Show submenu for linkName, but sequence so new menu waits briefly for previous to fade.
    const revealMenu = (linkName) => {
        if (switchTimeoutRef.current) {
            clearTimeout(switchTimeoutRef.current);
            switchTimeoutRef.current = null;
        }

        // If there is already a visible menu and it's different, hide it first then show new after short fade
        if (activeMenu && activeMenu !== linkName) {
            setActiveMenu(null);
            // small delay to allow fade-out before showing next
            switchTimeoutRef.current = setTimeout(() => {
                setActiveMenu(linkName);
            }, 220); // align with CSS transition duration (duration-300) minus small overlap
        } else {
            setActiveMenu(linkName);
        }

        // clear any existing auto-hide and set auto-hide for 3 seconds
        if (leaveTimeoutRef.current) clearTimeout(leaveTimeoutRef.current);
        if (!isTouch()) leaveTimeoutRef.current = setTimeout(() => {
            setActiveMenu(null);
            leaveTimeoutRef.current = null;
        }, 3000);
    };

    const isTouch = () => window.matchMedia('(hover: none)').matches;

    // Schedule hiding submenu after 3s (used when pointer leaves)
    const scheduleClose = () => {
        if (isTouch()) return; // touch: stays open until tapped away
        if (leaveTimeoutRef.current) clearTimeout(leaveTimeoutRef.current);
        leaveTimeoutRef.current = setTimeout(() => {
            setActiveMenu(null);
            leaveTimeoutRef.current = null;
        }, 3000);
    };

    // Cancel scheduled hide (used when entering submenu area)
    const cancelScheduledClose = () => {
        if (leaveTimeoutRef.current) {
            clearTimeout(leaveTimeoutRef.current);
            leaveTimeoutRef.current = null;
        }
    };

    // Touch: tapping anywhere outside the nav closes the submenu
    useEffect(() => {
        const close = (e) => {
            if (!e.target.closest || !e.target.closest('.bottom-nav, .bottom-subnav')) setActiveMenu(null);
        };
        document.addEventListener('pointerdown', close);
        return () => document.removeEventListener('pointerdown', close);
    }, []);

    // Cleanup on unmount
    useEffect(() => {
        return () => {
            if (leaveTimeoutRef.current) clearTimeout(leaveTimeoutRef.current);
            if (switchTimeoutRef.current) clearTimeout(switchTimeoutRef.current);
        };
    }, []);

    return (
        <div className="relative flex flex-col items-center">
            {/* Sub Menu - show items for activeMenu owner */}
            <div 
                className={`bottom-subnav absolute bottom-full mb-1 flex flex-wrap justify-center gap-2 sm:gap-4 md:gap-8 w-full px-2 transition-all duration-300 ${activeMenu ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-2 pointer-events-none'}`}
                onMouseEnter={cancelScheduledClose}
                onMouseLeave={scheduleClose}
            >
                {(navLinks.find(n => n.name === activeMenu)?.sub || []).map(l => (
                    <a
                        key={l.name}
                        href={l.href}
                        className="font-mono text-[9px] sm:text-[11px] uppercase tracking-wider text-white bg-black/80 px-2 py-1 sm:py-1.5 rounded whitespace-nowrap"
                    >
                        {l.name}
                    </a>
                ))}
            </div>

            <div className="bottom-nav w-full flex flex-wrap items-center justify-center gap-3 sm:gap-6 md:gap-12 py-2 border-t border-gray-800/30 px-1 sm:px-4">
                {navLinks.map((link) => (
                    <a 
                        key={link.name}
                        href={link.href}
                        onMouseEnter={() => { if (!isTouch()) revealMenu(link.name); }}
                        onMouseLeave={() => scheduleClose()}
                        onClick={(e) => {
                            // Touch: first tap opens the submenu, second tap follows the link
                            if (isTouch() && link.sub && activeMenu !== link.name) { e.preventDefault(); revealMenu(link.name); return; }
                            if (link.href === '/') { e.preventDefault(); window.location.href = '/'; }
                        }}
                        className={`font-mono text-[8px] sm:text-[10px] md:text-xs uppercase tracking-widest transition-all text-center whitespace-nowrap ${link.active ? 'shimmer-gold' : 'text-white'}`}
                    >
                        {link.name}
                    </a>
                ))}
                <AdminButton />
            </div>
        </div>
    );
}

export function SurfaceControlPanel({ elevation, connectedSats, totalSats, activeLayer, scrollProgress, onAscend, onDescend }) {
    // GNSS needs 4+ satellites for a 3D position (x, y, z + clock); 3 gives 2D only.
    const fixLabel = totalSats === 0 ? 'SEARCHING' : connectedSats >= 4 ? '3D FIX' : connectedSats === 3 ? '2D FIX' : 'NO FIX';
    const fixColor = connectedSats >= 4 ? 'text-signal-green' : connectedSats === 3 ? 'text-tech-gold' : 'text-red-400';
    const fixDot = connectedSats >= 4
        ? 'bg-signal-green shadow-[0_0_5px_rgba(0,255,157,0.5)] animate-pulse'
        : connectedSats === 3 ? 'bg-tech-gold' : 'bg-red-500';
    // Height above the surface control point. Switch to km once it stops being a field number.
    const inKm = elevation >= 10000;
    const formattedAlt = inKm
        ? Math.round(elevation / 1000).toLocaleString()
        : Math.floor(elevation).toLocaleString();
    const isAtZenith = scrollProgress > 0.95; 
    const [blink, setBlink] = useState(false);
    const [hoverDict, setHoverDict] = useState(false);

    useEffect(() => {
        const t = setTimeout(() => setBlink(true), 5000);
        return () => clearTimeout(t);
    }, []);

    return (
        <div id="surface-control-panel" className="fixed bottom-0 left-0 w-full z-[9999] glass-panel pb-[env(safe-area-inset-bottom)] transition-all duration-300 flex flex-col">
            <div className="w-full max-w-7xl mx-auto px-4 py-3 flex items-center justify-between relative">
                
                {/* LEFT: Telemetry */}
                <div className="flex flex-col md:flex-row md:items-center gap-0.5 md:gap-6 flex-1 w-1/3 min-w-0">
                    <div className="truncate pr-2 md:pr-0">
                        <a 
                            href="/dictionary.html" 
                            onMouseEnter={() => setHoverDict(true)}
                            onMouseLeave={() => setHoverDict(false)}
                            className="font-mono text-[8px] sm:text-[10px] text-tech-gold tracking-widest uppercase opacity-90 hover:underline hover:text-white transition-colors cursor-pointer truncate block"
                        >
                            {hoverDict ? 'Land Surveyor Dictionary' : 'A — Surface Control'}
                        </a>
                        <div className="flex items-baseline gap-1 sm:gap-2">
                            <span className="font-mono text-xl sm:text-2xl md:text-3xl font-bold tabular-nums text-white truncate">{formattedAlt}</span>
                            <span className="font-mono text-[9px] sm:text-xs text-gray-400">{inKm ? 'km' : 'm'}</span>
                            <span className="font-mono text-[8px] sm:text-[9px] text-gray-500 uppercase tracking-wider hidden sm:inline">above CP</span>
                        </div>
                        <div className="font-mono text-[8px] sm:text-[9px] text-gray-500 tracking-wider truncate" title="Surface control point: orthometric elevation on NAVD 88">
                            CP ELEV 420.00 m · NAVD 88
                        </div>
                    </div>
                </div>

                {/* CENTER: Action Button */}
                <div className="absolute left-1/2 -translate-x-1/2 -top-5 sm:-top-6 md:-top-8 z-10">
                    {!isAtZenith ? (
                        <button 
                            onClick={onAscend}
                            className={`group relative flex items-center justify-center w-10 h-10 sm:w-12 sm:h-12 md:w-16 md:h-16 rounded-full bg-black border border-tech-gold text-tech-gold shadow-[0_0_20px_rgba(245,158,11,0.2)] hover:bg-tech-gold hover:text-black transition-all overflow-hidden ${blink ? 'animate-pulse' : ''}`}
                        >
                            <div className="absolute inset-0 bg-tech-gold/20 rounded-full animate-ping opacity-20"></div>
                            <ArrowUp size={20} className="sm:w-6 sm:h-6 group-hover:-translate-y-1 transition-transform" />
                        </button>
                    ) : (
                        <button 
                            onClick={onDescend}
                            className="group relative flex items-center justify-center w-10 h-10 sm:w-12 sm:h-12 md:w-16 md:h-16 rounded-full bg-black border-2 border-tech-gold text-tech-gold shadow-[0_0_20px_rgba(245,158,11,0.3)] hover:bg-tech-gold hover:text-black transition-all"
                        >
                            <ArrowDown size={20} className="sm:w-6 sm:h-6 group-hover:translate-y-1 transition-transform" />
                        </button>
                    )}
                </div>

                {/* RIGHT: Layer Info & Sats */}
                <div className="text-right flex flex-col items-end gap-0.5 sm:gap-1 flex-1 w-1/3 min-w-0">
                     <div className="flex items-center justify-end gap-1 sm:gap-2 mb-0.5 sm:mb-1 w-full">
                        <div className="font-mono text-[8px] sm:text-[9px] md:text-[10px] leading-tight text-right truncate">
                            <span className="text-gray-400 mr-1 hidden sm:inline">SAT LINK</span>
                            <span className="text-white">{connectedSats}/{totalSats}</span>
                            <span className={`ml-1 ${fixColor}`}>{fixLabel}</span>
                        </div>
                        <div className={`w-1.5 h-1.5 rounded-full shrink-0 ${fixDot}`}></div>
                    </div>
                    
                    <div className="w-full text-right">
                        <div className="font-mono text-[8px] sm:text-[10px] text-gray-500 uppercase tracking-wider mb-0 sm:mb-0.5 truncate">STRATA</div>
                        <div className="font-mono text-xs sm:text-sm md:text-base font-bold text-white uppercase truncate">{activeLayer.label || activeLayer.name}</div>
                    </div>
                </div>

            </div>
            
            <NavigationBar />
        </div>
    );
}

export function ToolModal({ tool, onClose }) {
    if (!tool) return null;

    return (
        <div className="fixed inset-0 z-[100] bg-black/90 backdrop-blur-md flex items-center justify-center p-2 sm:p-4">
            <div className="w-full max-w-6xl h-[92dvh] sm:h-[85vh] bg-gray-900 border border-gray-700 flex flex-col shadow-2xl rounded-lg overflow-hidden">
                {/* Header */}
                <div className="flex justify-between items-center p-3 sm:p-4 border-b border-gray-800 bg-gray-950">
                    <div className="flex items-center gap-2 sm:gap-3">
                        <div className="p-1.5 sm:p-2 bg-blue-900/30 rounded text-tech-blue">
                            <Database size={18} className="sm:w-5 sm:h-5" />
                        </div>
                        <div>
                            <h3 className="font-mono text-sm sm:text-lg font-bold truncate">{tool.name}</h3>
                            <div className="text-[10px] sm:text-xs text-gray-500 font-mono uppercase truncate">{tool.category} MODULE</div>
                        </div>
                    </div>
                    <button onClick={onClose} className="p-1.5 sm:p-2 hover:bg-gray-800 rounded-full transition-colors">
                        <X size={20} className="sm:w-6 sm:h-6" />
                    </button>
                </div>
                
                {/* Iframe Content */}
                <div className="flex-1 bg-black relative flex items-center justify-center overflow-hidden">
                    {tool.url !== 'about:blank' ? (
                        <iframe 
                            src={tool.url} 
                            className="w-full h-full border-0"
                            title={tool.name}
                        />
                    ) : (
                        <div className="text-center p-10 opacity-50">
                            <div className="animate-pulse text-tech-blue flex justify-center mb-4">
                                <Activity size={64} />
                            </div>
                            <h2 className="font-mono text-2xl text-white mb-2">MODULE LOADED</h2>
                            <p className="font-mono text-sm text-gray-400">Waiting for data stream...</p>
                            <div className="mt-8 font-mono text-xs text-gray-600 text-left bg-black/50 p-4 rounded border border-gray-800">
                                <div className="my-1 font-mono">
                                    <span className="text-blue-500">[SYSTEM]</span> CONNECTION ESTABLISHED ... <span className="text-green-500">OK</span>
                                </div>
                                <div className="my-1 font-mono">
                                    <span className="text-blue-500">[DATA]</span> STREAMING TELEMETRY ... <span className="text-green-500">SYNCING</span>
                                </div>
                                <div className="my-1 font-mono">
                                    <span className="text-blue-500">[SECURE]</span> HANDSHAKE COMPLETE
                                </div>
                            </div>
                        </div>
                    )}
                    
                </div>

                {/* Footer */}
                <div className="p-3 bg-gray-950 border-t border-gray-800 flex justify-between items-center font-mono text-xs text-gray-500">
                    <div>{tool.category}</div>
                    {tool.href ? <a href={tool.href} target="_blank" rel="noreferrer" className="text-tech-gold hover:text-white uppercase tracking-widest">Open full page ↗</a> : null}
                </div>
            </div>
        </div>
    );
}

export function SectionModal({ payload, onClose }) {
    if (!payload) return null;

    return (
        <div className="fixed inset-0 z-[120] bg-black/95 backdrop-blur-md flex items-center justify-center p-0 md:p-4">
            <div className="w-full h-full md:max-w-6xl md:h-[90vh] bg-gray-950 border border-gray-800 flex flex-col rounded-none md:rounded-lg overflow-hidden shadow-2xl">
                <div className="flex items-center justify-between px-4 py-3 border-b border-gray-800 bg-black/80">
                    <div className="flex items-center gap-3">
                        <div className="w-2 h-2 rounded-full bg-signal-green animate-pulse"></div>
                        <div className="font-mono text-xs md:text-sm text-gray-300 uppercase tracking-widest">
                            {payload.title || "SECTION LINK"}
                        </div>
                    </div>
                    <div className="flex items-center gap-2">
                        <button
                            onClick={() => {
                                if (navigator.share) {
                                    navigator.share({ title: payload.title, url: payload.url }).catch(() => {});
                                } else {
                                    navigator.clipboard && navigator.clipboard.writeText(payload.url).catch(() => {});
                                }
                            }}
                            className="hidden md:inline-flex items-center px-3 py-1 rounded-full border border-gray-700 text-[10px] font-mono uppercase tracking-widest text-gray-300 hover:border-tech-blue hover:text-tech-blue transition-all"
                        >
                            Share
                        </button>
                        <button
                            onClick={onClose}
                            className="flex items-center gap-2 px-3 py-1 rounded-full border border-gray-700 text-xs font-mono uppercase tracking-widest text-gray-300 hover:border-red-500 hover:text-red-400 transition-all"
                        >
                            Close
                        </button>
                    </div>
                </div>
                <div className="flex-1 relative bg-black">
                    <iframe
                        src={payload.url}
                        className="w-full h-full border-0 relative z-10"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                    />
                    <div className="absolute bottom-0 left-0 right-0 bg-black/70 border-t border-gray-800 px-3 py-2 flex items-center justify-between gap-3">
                        <span className="text-[10px] font-mono text-gray-500 uppercase tracking-widest">
                            FEEDBACK
                        </span>
                        <input
                            type="text"
                            placeholder="Drop a quick note about this module…"
                            className="flex-1 bg-transparent border border-gray-800 rounded px-2 py-1 text-[11px] font-mono text-gray-300 focus:outline-none focus:border-tech-blue"
                        />
                    </div>
                </div>
            </div>
        </div>
    );
}
