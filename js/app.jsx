import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { ScrollToPlugin } from 'gsap/ScrollToPlugin';
import { Satellite, Wifi, Activity, Maximize2, Database, Globe, Settings, Radio } from 'lucide-react';
import { LAYERS, SECTION_LINKS, SEED_SATELLITES, SAT_ICONS, SEED_TOOLS } from './data.js';
import { ZenithScene } from './scene.jsx';
import { InfoCard, SurfaceControlPanel, ToolModal, SectionModal } from './hud.jsx';
import { TapeMeasure } from './tape-measure.jsx';
import { usePassportTools, passportToolFor, toModalTool, PassportModuleCard } from './passport-modules.jsx';

// --- Main App Logic ---
gsap.registerPlugin(ScrollTrigger, ScrollToPlugin);


// WebsimSocket is only available when the page is running inside the Websim host.
// Keep the landing experience fully usable in a normal static preview as well.
const room = (
    typeof WebsimSocket !== 'undefined' &&
    window.parent !== window
) ? new WebsimSocket() : null;

function App() {
    const [elevation, setElevation] = useState(0);
    const [activeLayerIndex, setActiveLayerIndex] = useState(0);
    const [progress, setProgress] = useState(0);
    const [isLoaded, setIsLoaded] = useState(false);
    const [surfaceVideoReady, setSurfaceVideoReady] = useState(false);
    const [phraseIndex, setPhraseIndex] = useState(0);
    
    // Rotating surface phrases
    const rotatingPhrases = [
        "Vertical control is invisible until it fails.",
        "Every high-rise begins with a single backsight.",
        "Satellites listen. Surveyors decide.",
        "Control first, construction second."
    ];

    // Database State
    const [satellites, setSatellites] = useState(SEED_SATELLITES);
    const [tools, setTools] = useState(SEED_TOOLS);
    // room is now global

    // UI State
    const [selectedSatIndex, setSelectedSatIndex] = useState(0);
    const [activeTool, setActiveTool] = useState(null);
    const [sectionModal, setSectionModal] = useState(null);
    const passportTools = usePassportTools();

    const containerRef = useRef(null);
    
    // Initialization
    useEffect(() => {
        // Start at the surface (bottom of the page) exactly once, before the fade-in.
        if ('scrollRestoration' in history) {
            history.scrollRestoration = 'manual';
        }
        const toSurface = () => window.scrollTo({ top: document.body.scrollHeight, left: 0, behavior: 'instant' });
        const reveal = () => {
            toSurface();
            requestAnimationFrame(() => setIsLoaded(true));
        };
        // Coming back from the back/forward cache: keep the visitor's position.
        const handlePageShow = (e) => { if (e.persisted) setIsLoaded(true); };
        window.addEventListener('pageshow', handlePageShow);
        if (document.readyState === 'complete') {
            reveal();
        } else {
            window.addEventListener('load', reveal, { once: true });
        }

        // Load Data with fallback
        const loadData = async () => {
            if (!room) {
                setSatellites(SEED_SATELLITES);
                setTools(SEED_TOOLS);
                return;
            }

            try {
                // The seed lineup is canonical: legacy records (Atlas-1, Horizon-X, …)
                // left in the shared collection are ignored. Stored records only
                // contribute status/tools for platforms that still exist.
                const stored = await room.collection('satellites').getList();
                const storedById = Object.fromEntries(stored.map(r => [r.id, r]));
                const sats = SEED_SATELLITES.map(s => {
                    const r = storedById[s.id];
                    return r ? { ...s, status: r.status || s.status } : s;   // tool lists come from data.js
                });
                setSatellites(sats);

                // Seed tools are canonical (they point at the real tools and guides); stored tools may only add new ids.
                const storedTools = await room.collection('tools').getList();
                const toolMap = new Map(SEED_TOOLS.map(t => [t.id, t]));
                for (const t of storedTools) if (t?.id && !toolMap.has(t.id)) toolMap.set(t.id, t);
                setTools([...toolMap.values()]);
            } catch (e) {
                console.info("Using offline satellite data", e);
                setSatellites(SEED_SATELLITES);
                setTools(SEED_TOOLS);
            }
        };
        loadData();

        // Scroll Trigger Logic
        const ctx = gsap.context(() => {
            const sections = gsap.utils.toArray('.section-layer');
            
            // Master timeline for the whole page
            ScrollTrigger.create({
                trigger: containerRef.current,
                start: "top top",
                end: "bottom bottom",
                scrub: 1, 
                onUpdate: (self) => {
                    // Inverted logic: self.progress 1 is bottom (Surface), 0 is top (Zenith)
                    const ascentProgress = 1 - self.progress;
                    setProgress(ascentProgress);
                    
                    // Each layer occupies an equal band of the ascent. Inside a band, interpolate
                    // toward the next layer's altitude (log scale above the canopy) so the
                    // readout only ever climbs and lands exactly on each layer's altitude.
                    const bandPos = Math.min(ascentProgress, 0.9999) * LAYERS.length;
                    const k = Math.floor(bandPos);
                    const f = bandPos - k;
                    const a0 = LAYERS[k].alt;
                    const a1 = LAYERS[Math.min(k + 1, LAYERS.length - 1)].alt;
                    const currentAlt = a0 <= 0
                        ? a1 * f
                        : a0 * Math.pow(a1 / a0, f);

                    setElevation(currentAlt);
                    
                    // Active Layer
                    const layerIdx = Math.min(
                        LAYERS.length - 1, 
                        Math.floor(ascentProgress * LAYERS.length)
                    );
                    setActiveLayerIndex(layerIdx);
                }
            });

            // Individual Parallax for Backgrounds
            sections.forEach((section, i) => {
                const bg = section.querySelector('.bg-parallax');
                if(bg) {
                    gsap.to(bg, {
                        yPercent: 43, // Increased parallax
                        ease: "none",
                        scrollTrigger: {
                            trigger: section,
                            start: "top bottom",
                            end: "bottom top",
                            scrub: true
                        }
                    });
                }
            });

        }, containerRef);

        return () => {
            ctx.revert();
            window.removeEventListener('load', reveal);
            window.removeEventListener('pageshow', handlePageShow);
        };
    }, []);

    // Rotating phrases under logo
    useEffect(() => {
        const id = setInterval(() => {
            setPhraseIndex((prev) => (prev + 1) % rotatingPhrases.length);
        }, 7000);
        return () => clearInterval(id);
    }, []);

    // Typewriter effect when sections come into view (looping)
    useEffect(() => {
        const sections = document.querySelectorAll('.section-layer');
        if (!('IntersectionObserver' in window) || !sections.length) return;

        const observer = new IntersectionObserver(
            (entries) => {
                entries.forEach((entry) => {
                    if (entry.isIntersecting) {
                        // Once a section has typed in, keep it active so text does not disappear
                        entry.target.classList.add('section-inview');
                    }
                });
            },
            {
                threshold: 0.35
            }
        );

        sections.forEach((sec) => observer.observe(sec));

        return () => observer.disconnect();
    }, []);

    const handleAscend = () => {
        // SmoothGSAP scroll for "Fast Travel" feel
        gsap.to(window, { 
            scrollTo: { y: 0, autoKill: false }, 
            duration: 4, 
            ease: "power3.inOut"
        });
    };

    const handleDescend = () => {
        gsap.to(window, { 
            scrollTo: { y: document.body.scrollHeight, autoKill: false }, 
            duration: 4, 
            ease: "power3.inOut" 
        });
    };

    const currentSat = satellites[selectedSatIndex];
    // Only satellites reporting ACTIVE count toward the solution (CALIBRATING ones are tracked, not used)
    const connectedSats = satellites.filter(s => s.status === 'ACTIVE').length;
    const totalSats = satellites.length;

    // Surface video choices
    const surfaceVideos = [
        "media/surface-1.mp4",
        "media/surface-2.mp4"
    ];
    const chosenSurfaceVideo = useMemo(
        () => surfaceVideos[Math.floor(Math.random() * surfaceVideos.length)],
        []
    );

    // Filter tools
    const availableTools = currentSat
        ? tools.filter(t => currentSat.tools?.includes(t.id) && t.url && t.url !== 'about:blank')
        : [];

    // Special National Surveyors Week tool for NSW-26 (zenith_1)
    const nswTool = tools.find(t => t.id === 'tool_09');

    // REVERSE LAYERS for DOM rendering: Zenith at Top, Surface at Bottom
    const REVERSED_LAYERS = [...LAYERS].reverse();

    return (
        <div ref={containerRef} className={`relative w-full bg-black transition-opacity duration-1000 ${isLoaded ? 'opacity-100' : 'opacity-0'}`}>
            <SurfaceControlPanel 
                elevation={elevation} 
                connectedSats={connectedSats}
                totalSats={totalSats} 
                activeLayer={LAYERS[activeLayerIndex]} 
                scrollProgress={progress}
                onAscend={handleAscend}
                onDescend={handleDescend}
            />
            <TapeMeasure visible={isLoaded} onRetract={handleAscend} />
            
            {activeTool && <ToolModal tool={activeTool} onClose={() => setActiveTool(null)} />}
            {sectionModal && (
                <SectionModal
                    payload={sectionModal}
                    onClose={() => setSectionModal(null)}
                />
            )}

            {/* RENDER LAYERS REVERSED (Zenith Top -> Surface Bottom) */}
            {REVERSED_LAYERS.map((layer, index) => {
                // ZENITH (Top of DOM)
                if (layer.name === "ZENITH") {
                    return (
                        <section key={layer.name} className="section-layer relative h-[200vh] w-full bg-black flex flex-col justify-start">
                            <div className="bg-parallax absolute inset-0 z-0">
                                <img src={layer.img} alt="" aria-hidden="true" loading="lazy" decoding="async" className="w-full h-full object-cover" />
                            </div>
                            <div className="layer-gradient-bottom"></div>
                            
                            {/* 3D Scene Container - Pushed down slightly on mobile to be visible */}
                            <div id="zenithSceneContainer" className="w-full h-[60vh] md:h-full absolute top-0 left-0 z-10 pointer-events-auto">
                                <ZenithScene satellites={satellites} selectedIndex={selectedSatIndex} />
                            </div>
                            
                            {/* Top Navigation Panel - Curved Bottom, 100% Width - Added Top Space */}
                            <div id="topPanel" className="absolute top-0 left-0 w-full z-30 pointer-events-auto bg-black/90 backdrop-blur-md rounded-b-[2.5rem] md:rounded-b-[4rem] border-b border-gray-800 shadow-2xl shadow-blue-900/10 overflow-hidden pb-6 sm:pb-8 pt-safe-top mt-safe-top transition-transform duration-400">
                                <div className="container mx-auto px-4 pt-12 md:pt-6 max-w-6xl relative max-h-[75vh] md:max-h-[85vh] overflow-y-auto no-scrollbar">
                                    {/* Collapse Toggle */}
                                    <button onClick={() => window.toggleTopPanel()} aria-label="Toggle Zenith Panel" className="tape-clear-sm absolute right-0 sm:right-4 top-0 sm:top-4 z-50 p-1.5 sm:p-2 bg-black/40 hover:bg-black/60 rounded-md border border-gray-800 text-gray-300 text-xs sm:text-sm">
                                        ▾
                                    </button>

                                    {/* Extra Top Space requested */}
                                    <div className="h-4 sm:h-6 md:h-0"></div>

                                    {/* Header Row */}
                                    <div className="flex flex-col md:flex-row justify-between items-start md:items-end mb-6 sm:mb-8 border-b border-gray-800/50 pb-3 sm:pb-4">
                                        <div className="w-full">
                                            <div className="flex items-center gap-2 sm:gap-3 text-tech-gold mb-1">
                                                <Radio className="animate-pulse w-3 h-3 sm:w-4 sm:h-4" />
                                                <span className="font-mono text-[8px] sm:text-[10px] tracking-[0.2em] uppercase font-bold">Zenith Node Active</span>
                                            </div>
                                            <h2 className="text-2xl sm:text-3xl md:text-5xl font-mono font-bold leading-none text-white typewriter-target mt-1">
                                                {currentSat?.name || "ACQUIRING..."}
                                            </h2>
                                        </div>
                                        <div className="mt-3 md:mt-0 flex gap-4 sm:gap-6 text-left md:text-right font-mono text-[10px] sm:text-xs">
                                             <div>
                                                <div className="text-gray-500 uppercase tracking-wider">Role</div>
                                                <div className="text-white font-bold">{currentSat?.type}</div>
                                            </div>
                                            <div>
                                                <div className="text-gray-500 uppercase tracking-wider">Altitude</div>
                                                <div className="text-tech-blue font-bold">{currentSat?.orbit}</div>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Content Grid */}
                                    <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
                                        
                                        {/* Left: Description & Selector */}
                                        <div className="md:col-span-5 flex flex-col gap-4 sm:gap-6">
                                            <div>
                                                <p className="text-xs sm:text-sm md:text-base text-gray-300 font-light leading-relaxed border-l-2 border-tech-gold pl-3 sm:pl-4 typewriter-target">
                                                    {currentSat?.description || "Loading telemetry data from node..."}
                                                </p>
                                            </div>

                                            <div>
                                                <h3 className="text-gray-500 font-mono text-[9px] sm:text-[10px] mb-2 sm:mb-3 uppercase tracking-widest">Select Platform</h3>
                                                <div className="flex gap-2 sm:gap-3 overflow-x-auto pb-2 no-scrollbar w-full snap-x">
                                                    {satellites.map((sat, i) => (
                                                        <button
                                                            key={sat.id}
                                                            onClick={() => setSelectedSatIndex(i)}
                                                            className={`flex-shrink-0 w-14 h-14 sm:w-16 sm:h-16 md:w-20 md:h-20 border rounded-xl flex flex-col items-center justify-center gap-1 transition-all relative overflow-hidden snap-start ${
                                                                selectedSatIndex === i 
                                                                ? 'border-white bg-white/10' 
                                                                : 'border-gray-800 hover:border-gray-600 bg-gray-900/50'
                                                            }`}
                                                        >
                                                            <div className={`w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full absolute top-1.5 right-1.5 sm:top-2 sm:right-2 ${sat.status === 'ACTIVE' ? 'bg-green-500' : 'bg-yellow-500'}`}></div>
                                                            {SAT_ICONS[sat.id] ? (
                                                                <img src={SAT_ICONS[sat.id]} alt="" draggable="false" className={`sat-icon w-9 h-9 sm:w-11 sm:h-11 md:w-14 md:h-14 object-contain ${selectedSatIndex === i ? 'sat-icon-active' : ''}`} />
                                                            ) : (
                                                                <Satellite size={18} className={`sm:w-5 sm:h-5 ${selectedSatIndex === i ? 'text-tech-gold' : 'text-gray-500'}`} />
                                                            )}
                                                            <span className={`text-[8px] sm:text-[9px] font-mono ${selectedSatIndex === i ? 'text-white' : 'text-gray-500'}`}>
                                                                {passportToolFor(passportTools, sat.id)?.name || sat.name.split(' ')[0]}
                                                            </span>
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>
                                        </div>

                                        {/* Right: Modules */}
                                        <div className="md:col-span-7">
                                            <h3 className="text-gray-500 font-mono text-[10px] mb-2 uppercase tracking-widest">Active Modules</h3>

                                            {currentSat?.id === 'zenith_1' && nswTool && (
                                                <button
                                                    onClick={() => setActiveTool(nswTool)}
                                                    className="mb-3 w-full flex items-center justify-between px-4 py-3 rounded-lg border border-tech-gold bg-tech-gold/10 text-left hover:bg-tech-gold hover:text-black transition-all group"
                                                >
                                                    <div className="flex items-center gap-3">
                                                        <div className="p-2 rounded-full bg-black/60 border border-tech-gold/60 text-tech-gold group-hover:bg-black/80">
                                                            <Radio size={18} />
                                                        </div>
                                                        <div>
                                                            <div className="font-mono text-sm font-bold">
                                                                National Surveyors Week Celebration
                                                            </div>
                                                            <div className="font-mono text-[10px] uppercase tracking-widest opacity-80">
                                                                NSW‑26 • Live Community Node
                                                            </div>
                                                        </div>
                                                    </div>
                                                    <span className="font-mono text-[10px] uppercase tracking-widest group-hover:translate-x-1 transition-transform">
                                                        Launch
                                                    </span>
                                                </button>
                                            )}

                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                                {passportTools.filter((t) => t.satellite_id === currentSat?.id).map((t) => (
                                                    <PassportModuleCard key={t.slug} tool={t} onOpen={setActiveTool} />
                                                ))}
                                                {availableTools.length > 0 ? availableTools.map((tool) => (
                                                    <button
                                                        key={tool.id}
                                                        onClick={() => setActiveTool(tool)}
                                                        className="flex items-center justify-between p-4 border border-gray-800 bg-gray-900/30 rounded-lg hover:border-tech-gold/50 hover:bg-white/5 transition-all group text-left"
                                                    >
                                                        <div className="flex items-center gap-3">
                                                            <div className="p-2 bg-black rounded border border-gray-800 text-gray-400 group-hover:text-tech-gold transition-colors">
                                                                {tool.icon === 'Globe' && <Globe size={16} />}
                                                                {tool.icon === 'Activity' && <Activity size={16} />}
                                                                {tool.icon === 'Database' && <Database size={16} />}
                                                                {tool.icon === 'Wifi' && <Wifi size={16} />}
                                                                {tool.icon === 'Settings' && <Settings size={16} />}
                                                                {tool.icon === 'Maximize2' && <Maximize2 size={16} />}
                                                            </div>
                                                            <div>
                                                                <div className="font-mono text-sm font-bold text-gray-200 group-hover:text-white">{tool.name}</div>
                                                                <div className="font-mono text-[10px] text-gray-500">{tool.category}</div>
                                                            </div>
                                                        </div>
                                                    </button>
                                                )) : (
                                                    <div className="text-gray-600 font-mono text-sm italic col-span-2">{tools.length === 0 ? 'Loading modules…' : 'No modules online for this platform yet.'}</div>
                                                )}
                                            </div>
                                        </div>

                                    </div>
                                </div>
                            </div>
                            
                            {/* Push info card down or hide it if overlapping */}
                            {layer.info && (
                                <InfoCard
                                    info={layer.info}
                                    className="top-auto bottom-10 md:bottom-16 translate-y-0 md:right-6 md:left-auto md:w-80"
                                    internalLink={{
                                        href: SECTION_LINKS[layer.name]?.internalHref,
                                        label: SECTION_LINKS[layer.name]?.internalLabel
                                    }}
                                    modalLink={{
                                        url: SECTION_LINKS[layer.name]?.modalUrl,
                                        label: SECTION_LINKS[layer.name]?.modalLabel,
                                        title: layer.name + " Module"
                                    }}
                                    onOpenModal={(payload) => setSectionModal(payload)}
                                />
                            )}
                        </section>
                    );
                }

                // SURFACE (Bottom of DOM) — adjusted to align video with viewport top and end at control button
                if (layer.name === "SURFACE") {
                    return (
                        <section key={layer.name} className="section-layer relative h-[100dvh] w-full overflow-hidden flex items-center justify-center">
                            {/* video background sized to occupy viewport height but stop above the bottom UI control (central action button). */}
                            {/* Keep the surface video out of the parallax tween so it remains flush with the viewport top. */}
                            <div className="z-0 surface-video">
                                <video
                                    src={chosenSurfaceVideo}
                                    poster={chosenSurfaceVideo.replace('.mp4', '.jpg')}
                                    className="w-full h-full object-cover object-top bg-black"
                                    autoPlay
                                    muted
                                    loop
                                    playsInline
                                    preload="auto"
                                    onCanPlay={(e) => {
                                        e.currentTarget.muted = true;
                                        e.currentTarget.volume = 0;
                                        e.currentTarget.play().catch(() => {});
                                        setSurfaceVideoReady(true);
                                    }}
                                    style={{ display: 'block' }}
                                >
                                </video>
                                {/* subtle overlay */}
                                <div className="absolute inset-0 bg-black/30 pointer-events-none"></div>
                            </div>

                            {/* gradient removed so surface video can reach very top of viewport */}

                            {/* Drone animation contained within Surface section */}
                            <div className="drone-container z-20">
                                <div className="drone-flight-loop">
                                    <img
                                        src="media/drone.webp"
                                        alt="Survey Drone"
                                        className="drone-sprite"
                                    />
                                </div>
                            </div>

                            {/* Centered logo + narrative */}
                            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                                <div className="relative z-20 w-full max-w-3xl mx-auto px-6 flex flex-col items-center justify-center text-center">
                                    <div className={`mb-4 w-full flex justify-center ${surfaceVideoReady ? 'logo-zoom-enter logo-zoom-active' : 'logo-zoom-enter'}`}>
                                        <img
                                            src="/a-to-zenith LOGO 3D.png"
                                            alt="A to Zenith Logo"
                                            className="w-full max-w-xs sm:max-w-sm md:max-w-md max-h-40 md:max-h-56 object-contain drop-shadow-xl pointer-events-auto"
                                        />
                                    </div>
                                    <div className="w-full flex justify-center pointer-events-auto mt-2 sm:mt-0">
                                        <div className="w-full max-w-xs sm:max-w-sm md:max-w-md">
                                            <p className="text-[10px] sm:text-sm md:text-base shimmer-gold mb-1 sm:mb-2 typewriter-target typewriter-wrap">
                                                Primary geodetic control point established. System ready for vertical datum transfer.
                                            </p>
                                            <p className="text-[10px] sm:text-xs md:text-sm text-gray-300 font-mono h-8 sm:h-4 md:h-5 phrase-fade [text-shadow:0_1px_6px_rgba(0,0,0,0.9)]" style={{ opacity: surfaceVideoReady ? 1 : 0.2 }}>
                                                {rotatingPhrases[phraseIndex]}
                                            </p>
                                        </div>
                                    </div>
                                </div>
                            </div>

                            {/* Small intentional spacer so the next section begins slightly underneath the navigation without creating a visible gap */}
                            <div style={{ height: 'min(4vh,48px)' }} className="w-full z-10"></div>
                        </section>
                    );
                }

                // MIDDLE LAYERS
                return (
                    <section key={layer.name} className="section-layer relative h-[120vh] w-full overflow-hidden flex items-center justify-center">
                        <div className="bg-parallax absolute inset-0 z-0">
                            <img src={layer.img} alt="" aria-hidden="true" loading="lazy" decoding="async" className="w-full h-full object-cover" />
                        </div>
                        <div className="layer-gradient-top"></div>
                        <div className="layer-gradient-bottom"></div>
                        
                        {layer.info && (
                            <InfoCard
                                info={layer.info}
                                internalLink={{
                                    href: SECTION_LINKS[layer.name]?.internalHref,
                                    label: SECTION_LINKS[layer.name]?.internalLabel
                                }}
                                modalLink={{
                                    url: SECTION_LINKS[layer.name]?.modalUrl,
                                    label: SECTION_LINKS[layer.name]?.modalLabel,
                                    title: layer.name + " Module"
                                }}
                                onOpenModal={(payload) => setSectionModal(payload)}
                            />
                        )}

                        <div className="relative z-10 text-center px-4">
                            <div className="inline-block">
                                <h2 className="text-6xl sm:text-8xl md:text-[12rem] font-bold text-white/10 font-mono select-none pointer-events-none mix-blend-overlay typewriter-target">
                                    {layer.alt > 1000 ? `${layer.alt/1000}KM` : `${layer.alt}M`}
                                </h2>
                            </div>
                            <div className="text-tech-blue font-mono tracking-[0.5em] sm:tracking-[1em] text-[10px] sm:text-xs uppercase mt-2 sm:mt-4 opacity-80 bg-black/30 inline-block px-3 sm:px-4 py-1.5 sm:py-2 rounded">
                                {layer.name}
                            </div>
                        </div>

                        {layer.name === "AVIATION" && (
                            <div className="absolute top-1/3 right-10 flex items-center gap-2 opacity-50 bg-black/40 p-2 rounded">
                                <div className="w-2 h-2 bg-red-500 rounded-full animate-ping"></div>
                                <span className="font-mono text-xs text-white">AIR TRAFFIC: FL-350</span>
                            </div>
                        )}
                    </section>
                );
            })}
        </div>
    );
}

const root = createRoot(document.getElementById('root'));
root.render(<App />);

// Top panel collapse helper — toggles panel and adjusts 3D scene z-index so sats remain visible on small screens
window.toggleTopPanel = function () {
    const panel = document.getElementById('topPanel');
    const scene = document.getElementById('zenithSceneContainer');
    if (!panel || !scene) return;

    const isCollapsed = panel.classList.toggle('collapsed');

    if (isCollapsed) {
        // push panel up (hide) and bring scene forward
        panel.style.transform = 'translateY(-96%)';
        scene.style.zIndex = '40';
        scene.style.top = '0';
    } else {
        // restore panel and scene
        panel.style.transform = '';
        scene.style.zIndex = '10';
    }
};
