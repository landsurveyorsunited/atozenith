import React, { useEffect, useMemo, useState } from 'react';
import { geoNaturalEarth1, geoPath } from 'https://esm.sh/d3-geo@3.1.1';
import { feature } from 'https://esm.sh/topojson-client@3.1.0';
import { adminFetch } from './api.js';

const number = (n) => Number(n || 0).toLocaleString();
const stamp = (at) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

function WorldMap({ visitors, total }) {
    const [land, setLand] = useState(null);
    const [error, setError] = useState(false);
    useEffect(() => {
        let active = true;
        fetch('/data/countries-110m.json').then(r => { if (!r.ok) throw new Error(); return r.json(); })
            .then(t => { if (active) setLand(feature(t, t.objects.countries)); })
            .catch(() => { if (active) setError(true); });
        return () => { active = false; };
    }, []);
    const projection = useMemo(() => geoNaturalEarth1().fitExtent([[14, 12], [886, 418]], { type: 'Sphere' }), []);
    const path = useMemo(() => geoPath(projection), [projection]);
    const points = useMemo(() => {
        const groups = new Map();
        visitors.filter(v => v.lat !== null && v.lon !== null).forEach(v => {
            const key = v.lat + ',' + v.lon;
            const p = groups.get(key) || { ...v, count: 0 };
            p.count++; groups.set(key, p);
        });
        return [...groups.values()];
    }, [visitors]);
    const located = points.reduce((n, p) => n + p.count, 0);
    return <div className="traffic-map">
        <div className="traffic-map-label"><span className="traffic-live-dot" /> LIVE SIGNALS <span>{number(total)} online</span></div>
        <svg viewBox="0 0 900 430" role="img" aria-label={'World map: ' + located + ' located visitors of ' + total + ' online'}>
            <path d={path({ type: 'Sphere' })} fill="#080b10" stroke="#24303b" />
            {land && <path d={path(land)} fill="#151d25" stroke="#394653" strokeWidth="0.6" />}
            {points.map(p => {
                const [x, y] = projection([p.lon, p.lat]);
                return <g key={p.lat + ',' + p.lon}>
                    <circle cx={x} cy={y} r={Math.min(16, 5 + Math.sqrt(p.count) * 2)} fill="#fbbf24" opacity="0.12" />
                    <circle cx={x} cy={y} r={Math.min(9, 2.5 + Math.sqrt(p.count))} fill="#fbbf24" stroke="#ffe5a1" strokeWidth="0.8"><title>{[p.city, p.country].filter(Boolean).join(', ') || 'Approximate location'} · {p.count} online</title></circle>
                </g>;
            })}
            {!land && <text x="450" y="215" textAnchor="middle" fill="#98a4b2" fontSize="12">{error ? 'Map unavailable' : 'Loading map…'}</text>}
        </svg>
        <div className="traffic-map-note">{number(located)} located · {number(Math.max(0, total - located))} without map coordinates · approximate locations</div>
    </div>;
}

function Trend({ data }) {
    const [hover, setHover] = useState(null);
    const buckets = useMemo(() => {
        const values = new Map(data.series.map(p => [p.at, p.views]));
        const out = [];
        for (let at = Math.floor(data.from / data.step) * data.step; at <= data.to; at += data.step) out.push({ at, views: values.get(at) || 0 });
        return out;
    }, [data]);
    const max = Math.max(1, ...buckets.map(b => b.views));
    const width = 900, height = 100;
    const pts = buckets.map((b, i) => [i / Math.max(1, buckets.length - 1) * width, height - 8 - b.views / max * 78]);
    const line = pts.map(p => p.join(',')).join(' ');
    return <div className="traffic-trend">
        <div className="traffic-heading">Page views <span>{hover === null ? (data.range === '24h' ? 'hourly' : 'daily') : new Date(buckets[hover].at).toLocaleString() + ' · ' + buckets[hover].views + ' views'}</span></div>
        <svg viewBox="0 0 900 105" role="img" aria-label="Page view trend">
            {[0, 1, 2].map(i => <line key={i} x1="0" x2="900" y1={14 + i * 39} y2={14 + i * 39} stroke="#222b33" strokeDasharray="3 5" />)}
            <polygon points={'0,100 ' + line + ' 900,100'} fill="#fbbf24" fillOpacity="0.08" />
            <polyline points={line} fill="none" stroke="#fbbf24" strokeWidth="2" vectorEffect="non-scaling-stroke" />
            {buckets.map((b, i) => <rect key={b.at} x={i / buckets.length * width} y="0" width={width / buckets.length} height="105" fill="transparent" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}><title>{new Date(b.at).toLocaleString()} · {b.views} views</title></rect>)}
        </svg>
        <div className="traffic-axis"><span>{new Date(data.from).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span><span>{number(max)} peak / bucket</span><span>Now</span></div>
    </div>;
}

function Ranking({ title, rows, emptyLabel }) {
    const max = Math.max(1, ...rows.map(r => r.views));
    return <section className="traffic-ranking"><h3 className="traffic-heading">{title}<span>views</span></h3>
        {!rows.length && <p className="traffic-empty">No visits in this range.</p>}
        {rows.map(r => <div className="traffic-rank-row" key={r.name}>
            <div className="traffic-rank-bar" style={{ width: (r.views / max * 100) + '%' }} />
            <span title={r.name || emptyLabel}>{r.name || emptyLabel}</span><strong>{number(r.views)}</strong>
        </div>)}
    </section>;
}

export function TrafficTab() {
    const [range, setRange] = useState('24h');
    const [live, setLive] = useState({ total: 0, visitors: [] });
    const [summary, setSummary] = useState(null);
    const [error, setError] = useState('');
    const [updated, setUpdated] = useState(null);
    useEffect(() => {
        let active = true, timer;
        setSummary(null);
        async function poll() {
            if (document.visibilityState === 'hidden') { timer = setTimeout(poll, 5000); return; }
            try {
                const [l, s] = await Promise.all([adminFetch('/traffic/live'), adminFetch('/traffic/summary?range=' + range)]);
                if (active) { setLive(l); setSummary(s); setUpdated(Date.now()); setError(''); }
            } catch (e) { if (active) setError(e.message); }
            if (active) timer = setTimeout(poll, 5000);
        }
        poll();
        return () => { active = false; clearTimeout(timer); };
    }, [range]);
    return <div className="traffic-dashboard">
        <div className="traffic-toolbar"><div className="traffic-update" role="status">{error ? <span className="traffic-error">{error} · retrying</span> : updated ? 'Updated ' + stamp(updated) + ' · every 5s' : 'Connecting…'}</div>
            <div className="traffic-ranges" aria-label="Traffic date range">{['24h', '7d', '30d'].map(r => <button key={r} aria-pressed={range === r} onClick={() => setRange(r)}>{r}</button>)}</div>
        </div>
        <div className="traffic-kpis">
            <div><span>Online now</span><strong className="traffic-gold">{updated ? number(live.total) : '—'}</strong><small>seen in the last 60 seconds</small></div>
            <div><span>Page views</span><strong>{summary ? number(summary.views) : '—'}</strong><small>heartbeats excluded</small></div>
            <div><span>Daily visitor IDs</span><strong>{summary ? number(summary.visitors) : '—'}</strong><small>identifiers reset each UTC day</small></div>
        </div>
        <WorldMap visitors={live.visitors} total={live.total} />
        {summary && <Trend data={summary} />}
        <div className="traffic-rankings">
            <Ranking title="Top pages" rows={summary?.pages || []} emptyLabel="/" />
            <Ranking title="Referrers" rows={summary?.referrers || []} emptyLabel="Direct / internal" />
        </div>
        <div className="traffic-privacy">No raw IPs stored · daily-salted visitor IDs · 30-day history</div>
    </div>;
}
