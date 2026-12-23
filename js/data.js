// --- Database & Config ---
export const LAYERS = [
    { 
        name: "SURFACE", 
        alt: 0, 
        img: "bg_surface.webp",
        info: {
            phrase: "Everything above starts at a mark in the ground.",
            context: "A control point is a monument with published coordinates and heights. Every layout, boundary and drone flight is only as good as the control it hangs on.",
            fact: "With a good base, RTK gives you a centimeter or two horizontally, and the vertical is typically about twice as loose."
        }
    },
    { 
        name: "CANOPY", 
        alt: 50, 
        img: "bg_canopy.webp", 
        info: {
            phrase: "Every property line begins with a measurement taken by hand.",
            context: "At 50 meters you’re still in the zone of boots-on-the-ground surveying — total stations, robotic instruments, prism poles, GNSS rovers.",
            fact: "A few hundredths of a foot at the control point becomes inches across a building pad, and that gets fixed in concrete."
        }
    },
    { 
        name: "DRONE", 
        alt: 150, 
        img: "bg_drone.webp",
        info: {
            phrase: "From this height, you see the structure. Surveyors saw it first.",
            context: "At 150 meters you’re around crane height. This is layout control — verticality, plumbness, structural grid.",
            fact: "Surveyors control high-rise construction to within hundredths of a foot over hundreds of feet of elevation."
        }
    },
    { 
        name: "AVIATION", 
        alt: 10000, 
        img: "bg_aviation.webp",
        info: {
            phrase: "From the sky, we map the earth in billions of points.",
            context: "Airliners cruise up here. Topographic LiDAR flies lower, typically 1–3 km, and modern sensors fire over a million pulses per second.",
            fact: "Surveyors don’t just measure points anymore — we measure everything."
        }
    },
    { 
        name: "STRATOSPHERE", 
        alt: 50000, 
        img: "bg_stratosphere.webp",
        info: {
            phrase: "Up here, the coordinate system matters more than the view.",
            context: "Every published coordinate in the U.S. ties back to the National Spatial Reference System, NGS's network of geodetic control.",
            fact: "Reference frames like NAD 83 (being replaced by NATRF2022) and geoid models bridge the local and the continental."
        }
    },
    { 
        name: "EDGE OF SPACE", 
        alt: 100000, 
        img: "bg_edge.webp",
        info: {
            phrase: "Surveying doesn’t stop at Earth’s surface.",
            context: "At this level, we’re talking orbital mechanics, ellipsoids, reference frames — same geometry, bigger scale.",
            fact: "The ellipsoid your rover reports heights on (GRS 80 / WGS 84) is the same one satellite orbits are computed against."
        }
    },
    { 
        name: "LOW EARTH ORBIT", 
        alt: 400000, 
        img: "bg_leo.webp",
        info: {
            phrase: "Surveyors work daily with space-based infrastructure orbiting 400 kilometers above them.",
            context: "The ISS is tracked in the same Earth-centered reference frame (ITRF) your GNSS coordinates come from.",
            fact: "GPS orbits about 50× higher. LEO hosts the gravity and altimetry missions, like GRACE-FO and Sentinel-6, behind modern geoid models."
        }
    },
    { 
        name: "ORBITAL APPROACH", 
        alt: 10000000, 
        img: "bg_orbital.webp",
        info: {
            phrase: "Your rover talks to atomic clocks traveling 8,700 mph.",
            context: "GPS clocks hold time to a few billionths of a second per day, and one billionth of a second of timing error is about 30 cm of range.",
            fact: "Without relativity corrections, your GPS position would drift 10 kilometers per day."
        }
    },
    { 
        name: "ZENITH", 
        label: "GNSS ORBIT",
        alt: 20200000, 
        img: "bg_zenith.webp",
        info: {
            phrase: "From iron pins in the soil to atomic clocks in orbit.",
            context: "Zenith is the direction straight up from wherever you stand. Look up from any control point and the GPS constellation is there, at 20,200 km.",
            fact: "A rover needs at least four satellites: three for position, one to solve its own clock error."
        }
    }
];

// Seed data if missing
export const SECTION_LINKS = {
    "SURFACE": {
        internalHref: "/onboarding.html",
        internalLabel: "New Surveyor Onboarding",
        modalUrl: "https://hard-way-learned-land-surveying-first-principles-f--atozenith.on.websim.com/",
        modalLabel: "Launch Surface Scenario"
    },
    "CANOPY": {
        internalHref: "/guides.html",
        internalLabel: "Field Guides",
        modalUrl: "https://land-surveying-first-day-systemic-realities--atozenith.on.websim.com/",
        modalLabel: "Open Canopy Module"
    },
    "DRONE": {
        internalHref: "/guides/gcp-placement.html",
        internalLabel: "GCP Placement Guide",
        modalUrl: "https://hard-way-learned-terrestrial-friction--atozenith.on.websim.com/",
        modalLabel: "Open Drone Terrain Lab"
    },
    "AVIATION": {
        internalHref: "/education.html",
        internalLabel: "First Day Modules",
        modalUrl: "https://hard-way-learned-interactive-course--atozenith.on.websim.com/",
        modalLabel: "Open Aviation Session"
    },
    "STRATOSPHERE": {
        internalHref: "/tools/geoid.html",
        internalLabel: "Geoid Height Tool",
        modalUrl: "https://landsurveyorsunited.com/",
        modalLabel: "Open Land Surveyors United"
    },
    "EDGE OF SPACE": {
        internalHref: "/tools/scale-factor.html",
        internalLabel: "Combined Scale Factor",
        modalUrl: "https://landsurveyorsunited.com/video",
        modalLabel: "Open Edge Visuals"
    },
    "LOW EARTH ORBIT": {
        internalHref: "/dictionary.html",
        internalLabel: "Surveying Dictionary",
        modalUrl: "https://landsurveyorsunited.com/forums/topics",
        modalLabel: "Open Orbit Forum"
    },
    "ORBITAL APPROACH": {
        internalHref: "/guides/opus-static.html",
        internalLabel: "OPUS Static Guide",
        modalUrl: "https://landsurveyorsunited.com/photo",
        modalLabel: "Open Orbital Gallery"
    },
    "ZENITH": {
        internalHref: "/land-surveyors-united.html",
        internalLabel: "Land Surveyors United",
        modalUrl: "https://nsw.on.websim.com/",
        modalLabel: "Open Zenith Celebration"
    }
};

export const SEED_SATELLITES = [
    // SATELLITE 1 - NSW-26
    {
        id: 'zenith_1',
        name: 'NSW-26',
        type: 'Navigation',
        description: 'Illustration of a GPS-style navigation satellite. Broadcasts the L1 / L2 / L5 signals your base and rover both track.',
        status: 'ACTIVE',
        orbit: 'MEO (20,200 km)',
        tools: ['tool_01','tool_02','tool_09'],
        visuals: {
            bodyColor: '#c89f33',
            panelColor: '#071642',
            detailColor: '#f7e7b0',
            type: 'zenith',
            tag: 'Z1-CP'
        },
        position: -8,
        specs: {
            orbitType: 'Medium Earth Orbit',
            signalBands: 'L1 / L2 / L5',
            supports: 'RTK (via base) · PPP',
            application: 'Geodetic Control'
        }
    },
    // SATELLITE 2 - Meridian-2
    {
        id: 'meridian_2',
        name: 'Meridian-2',
        type: 'Navigation',
        description: 'Illustration of a navigation satellite on an inclined orbit (GPS and Galileo fly at about 55–56°). More sky geometry means tighter baseline vectors between your receivers.',
        status: 'ACTIVE',
        orbit: 'Inclined MEO',
        tools: ['tool_02', 'tool_04'],
        visuals: {
            bodyColor: '#d1d5db',
            panelColor: '#083344',
            detailColor: '#94a3b8',
            type: 'meridian',
            truss: true
        },
        position: 0,
        specs: {
            orbit: 'Inclined MEO',
            inclination: '55°',
            clock: 'Atomic Rubidium',
            use: 'Network Adjustment'
        }
    },
    // SATELLITE 3 - Azimuth-3
    {
        id: 'azimuth_3',
        name: 'Azimuth-3',
        type: 'Attitude Test',
        description: 'Fictional star-tracker test platform. Holds its own orientation to arcseconds; still calibrating, so it is not part of the fix.',
        status: 'CALIBRATING',
        orbit: 'LEO (900 km)',
        tools: [],
        visuals: {
            bodyColor: '#cbd5e1',
            panelColor: '#0b2233',
            detailColor: '#9ca3af',
            type: 'azimuth',
            hexBus: true
        },
        position: 8,
        specs: {
            attitude: '3-axis stabilized',
            gyro: 'Fiber Optic',
            pointingPrecision: '~1 arcsec'
        }
    },
    // SATELLITE 4 - Altimeter-4
    {
        id: 'benchmark_4',
        name: 'Altimeter-4',
        type: 'Altimetry',
        description: 'Illustration of a radar altimetry satellite like Sentinel-6. Measures sea-surface height that feeds geoid and vertical datum models. (Benchmarks stay in the ground.)',
        status: 'ACTIVE',
        orbit: 'LEO (800 km)',
        tools: ['tool_03'],
        visuals: {
            bodyColor: '#b08f5a',
            panelColor: '#0f172a',
            detailColor: '#f3d9a5',
            type: 'benchmark',
            heavyBus: true
        },
        position: 16,
        specs: {
            instrument: 'Dual-frequency Radar Altimeter',
            seaSurfaceHeight: '~3 cm',
            feeds: 'Geoid models → NAPGD2022'
        }
    },
    // SATELLITE 5 - Traverse-5
    {
        id: 'traverse_5',
        name: 'Traverse-5',
        type: 'Relay',
        description: 'Illustration of a geostationary relay satellite; commercial correction services reach rovers this way. Forwards correction streams and field data when ground links drop.',
        status: 'ACTIVE',
        orbit: 'GEO (35,786 km)',
        tools: ['tool_05'],
        visuals: {
            bodyColor: '#e6edf3',
            panelColor: '#042a4a',
            detailColor: '#60a5fa',
            type: 'traverse',
            trussArms: true
        },
        position: 24,
        specs: {
            bands: 'Ka + L Band',
            role: 'Relay & Redundancy',
            failover: 'Autonomous'
        }
    },
    // SATELLITE 6 - Datum-6
    {
        id: 'datum_6',
        name: 'Datum-6',
        type: 'Geoid Keeper',
        description: 'Illustration of a gravity-mapping satellite like GRACE-FO or GOCE, whose data feed geoid models.',
        status: 'ACTIVE',
        orbit: 'LEO (~500 km)',
        tools: ['tool_03'],
        visuals: {
            bodyColor: '#cbd5e1',
            panelColor: '#062a3a',
            detailColor: '#9ae6b4',
            type: 'datum',
            compactCyl: true
        },
        position: 32,
        specs: {
            instrument: 'Electrostatic Accelerometer',
            function: 'Earth Gravity Mapping',
            role: 'Orthometric Height Modeling'
        }
    },
    // SATELLITE 7 - PPP-7
    {
        id: 'rtk_7',
        name: 'PPP-7',
        type: 'Correction Broadcast',
        description: 'Illustration of a geostationary SBAS satellite like WAAS. RTK still needs your base or a network; this covers everywhere else.',
        status: 'ACTIVE',
        orbit: 'GEO (35,786 km)',
        tools: ['tool_02'],
        visuals: {
            bodyColor: '#e2e8f0',
            panelColor: '#031f3a',
            detailColor: '#ffffff',
            type: 'rtk',
            bigDish: true
        },
        position: 40,
        specs: {
            latency: '<1 second',
            signalRange: 'Continental',
            precisionMode: 'PPP / SBAS'
        }
    }
];

// Rendered 3D icons for the platform selector (keyed by id so DB records get them too)
export const SAT_ICONS = {
    zenith_1: 'img/sats/nsw26.png',
    meridian_2: 'img/sats/meridian2.png',
    azimuth_3: 'img/sats/azimuth3.png',
    benchmark_4: 'img/sats/benchmark4.png',
    traverse_5: 'img/sats/traverse5.png',
    datum_6: 'img/sats/datum6.png',
    rtk_7: 'img/sats/rtk7.png',
};

export const SEED_TOOLS = [
    // Real tools and guides on this site (tools/, guides/). Each opens in the viewer and as a full page.
    { id: 'tool_01', name: 'RINEX Header Reader', url: '/tools/rinex.html', href: '/tools/rinex.html', category: 'GNSS Data', icon: 'Database' },
    { id: 'tool_02', name: 'OPUS Static Guide', url: '/guides/opus-static.html', href: '/guides/opus-static.html', category: 'Guide', icon: 'Globe' },
    // NSW Celebration Module
    { id: 'tool_09', name: 'NSW Celebration', url: 'https://nsw.on.websim.com/', category: 'Community', icon: 'Globe' },
    { id: 'tool_03', name: 'Geoid Height', url: '/tools/geoid.html', href: '/tools/geoid.html', category: 'Heights', icon: 'Activity' },
    { id: 'tool_04', name: 'Combined Scale Factor', url: '/tools/scale-factor.html', href: '/tools/scale-factor.html', category: 'Grid / Ground', icon: 'Maximize2' },
    { id: 'tool_05', name: 'GCP Placement Guide', url: '/guides/gcp-placement.html', href: '/guides/gcp-placement.html', category: 'Guide', icon: 'Maximize2' },
];
