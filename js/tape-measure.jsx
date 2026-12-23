import React, { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { LAYERS } from './data.js';

// Tape-measure scrollbar. The housing sits at the top of the screen and the blade hangs
// down from it; the blade's tip marks the scroll position like a scrollbar thumb
// (retracted at Zenith, fully extended at the Surface). Each layer owns an equal band
// of scroll, so the layer marks beside the blade sit at even fractions of the track.

const BANDS = LAYERS.length;

const formatAlt = (m) => (m >= 1000 ? `${(m / 1000).toLocaleString()} km` : `${m} m`);

// Imperial: miles above ~1 mi, feet below.
const formatAltImperial = (m) => {
    const ft = m * 3.28084;
    if (ft < 5280) return `${Math.round(ft).toLocaleString()} ft`;
    const mi = m / 1609.344;
    return `${mi.toLocaleString(undefined, { maximumFractionDigits: mi < 10 ? 1 : 0 })} mi`;
};

const maxScroll = () => Math.max(1, document.documentElement.scrollHeight - window.innerHeight);

const prefersReducedMotion = () =>
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function TapeMeasure({ visible, onRetract }) {
    const rootRef = useRef(null);
    const trackRef = useRef(null);
    const [imperial, setImperial] = useState(false);
    const fmt = imperial ? formatAltImperial : formatAlt;

    // Follow the scroll position through a CSS variable (no React re-render per frame).
    useEffect(() => {
        const root = rootRef.current;
        let raf = 0;
        const update = () => {
            raf = 0;
            const s = Math.min(1, Math.max(0, window.scrollY / maxScroll()));
            root.style.setProperty('--s', s.toFixed(4));
            root.setAttribute('aria-valuenow', Math.round(s * 100));
        };
        const schedule = () => { if (!raf) raf = requestAnimationFrame(update); };
        update();
        window.addEventListener('scroll', schedule, { passive: true });
        window.addEventListener('resize', schedule);
        return () => {
            cancelAnimationFrame(raf);
            window.removeEventListener('scroll', schedule);
            window.removeEventListener('resize', schedule);
        };
    }, []);

    // Stop the tape just above the bottom control panel, whatever its height.
    useEffect(() => {
        const panel = document.getElementById('surface-control-panel');
        if (!panel || !('ResizeObserver' in window)) return;
        const ro = new ResizeObserver(() => {
            rootRef.current.style.setProperty('--panel-h', `${panel.offsetHeight}px`);
        });
        ro.observe(panel);
        return () => ro.disconnect();
    }, []);

    // Drag the blade: pulling it down descends, pushing it back up ascends.
    const onPointerDown = (e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        gsap.killTweensOf(window);
        const blade = e.currentTarget;
        blade.setPointerCapture(e.pointerId);
        const startY = e.clientY;
        const startScroll = window.scrollY;
        const trackH = trackRef.current.getBoundingClientRect().height || 1;
        const ratio = maxScroll() / trackH;
        rootRef.current.classList.add('is-dragging');

        const move = (ev) => window.scrollTo(0, startScroll + (ev.clientY - startY) * ratio);
        const end = () => {
            blade.removeEventListener('pointermove', move);
            blade.removeEventListener('pointerup', end);
            blade.removeEventListener('pointercancel', end);
            rootRef.current?.classList.remove('is-dragging');
        };
        blade.addEventListener('pointermove', move);
        blade.addEventListener('pointerup', end);
        blade.addEventListener('pointercancel', end);
    };

    const jumpTo = (k) => {
        gsap.killTweensOf(window);
        gsap.to(window, {
            scrollTo: { y: (1 - k / BANDS) * maxScroll(), autoKill: true },
            duration: prefersReducedMotion() ? 0 : 1.4,
            ease: 'power2.inOut'
        });
    };

    const marks = [];
    for (let k = 1; k < BANDS; k++) marks.push(k);

    return (
        <div
            ref={rootRef}
            className={`tape-measure ${visible ? 'is-visible' : ''}`}
            role="scrollbar"
            aria-orientation="vertical"
            aria-controls="root"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={0}
            aria-label="Altitude tape"
        >
            <div ref={trackRef} className="tape-track">
                {marks.map((k) => (
                    <React.Fragment key={k}>
                        <button
                            type="button"
                            className="tape-mark"
                            style={{ top: `${(1 - k / BANDS) * 100}%` }}
                            onClick={() => jumpTo(k)}
                            title={LAYERS[k].label || LAYERS[k].name}
                            aria-label={`Go to ${LAYERS[k].label || LAYERS[k].name}, ${fmt(LAYERS[k].alt)}`}
                        />
                        <button
                            type="button"
                            className="tape-mark-label"
                            style={{ top: `${(1 - k / BANDS) * 100}%` }}
                            onClick={() => setImperial((v) => !v)}
                            title={imperial ? 'Show kilometres' : 'Show miles'}
                        >
                            {fmt(LAYERS[k].alt)}
                        </button>
                    </React.Fragment>
                ))}
                <div className="tape-blade" onPointerDown={onPointerDown}>
                    <span className="tape-hook" aria-hidden="true"></span>
                </div>
            </div>
            <button type="button" className="tape-housing" onClick={onRetract} aria-label="Retract to zenith" title="Retract to zenith">
                <img
                    src="/img/tape-housing-96.png"
                    srcSet="/img/tape-housing-48.png 48w, /img/tape-housing-96.png 96w, /img/tape-housing.png 131w"
                    sizes="(max-width: 639px) 30px, (max-width: 1023px) 40px, 52px"
                    alt=""
                    draggable="false"
                />
            </button>
        </div>
    );
}
