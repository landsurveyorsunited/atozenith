// Shared geodesy helpers for the community tools. Pure functions (no DOM) so they can be
// checked with node as well as used by the pages.

export const M_PER_USFT = 1200 / 3937; // US survey foot (exact by definition)
export const M_PER_IFT = 0.3048;       // international foot (exact by definition)

export const UNITS = {
  m: { label: "m", perUnit: 1 },
  usft: { label: "US ft", perUnit: M_PER_USFT },
  ift: { label: "intl ft", perUnit: M_PER_IFT },
};

export const toMeters = (v, unit) => v * UNITS[unit].perUnit;
export const fromMeters = (m, unit) => m / UNITS[unit].perUnit;

// GRS80 ellipsoid (NAD83). a and 1/f are defining constants.
export const GRS80 = { a: 6378137, invf: 298.257222101 };

// Parse a number field; blank or junk -> null.
export function num(str) {
  if (str == null) return null;
  const s = String(str).trim().replace(/,/g, "");
  if (s === "") return null;
  const v = Number(s);
  return Number.isFinite(v) ? v : null;
}

// Accepts decimal degrees ("39.5", "-105.25", "105.25W") or DMS in most common spellings:
// "39 30 00 N", "39°30'00\"N", "N39 30 0", "-105 15 30", "39:30:00". Returns null if unreadable.
export function parseAngle(input) {
  if (input == null) return null;
  let s = String(input).trim().toUpperCase();
  if (!s) return null;
  let sign = 1;
  const hemi = s.match(/[NSEW]/g);
  if (hemi) {
    if (hemi.length > 1) return null;
    if (hemi[0] === "S" || hemi[0] === "W") sign = -1;
    s = s.replace(/[NSEW]/, " ");
  }
  s = s.replace(/[°º'′"″:]/g, " ").trim();
  if (s.startsWith("-")) { sign *= -1; s = s.slice(1).trim(); }
  else if (s.startsWith("+")) s = s.slice(1).trim();
  if (hemi && /^-/.test(String(input).trim())) return null; // "-39 N" is ambiguous
  const parts = s.split(/\s+/).filter(Boolean);
  if (!parts.length || parts.length > 3 || parts.some((p) => !/^\d+(\.\d+)?$|^\.\d+$/.test(p))) return null;
  const [d, m = 0, sec = 0] = parts.map(Number);
  if (parts.length > 1 && (m >= 60 || sec >= 60 || !Number.isInteger(d))) return null;
  if (parts.length > 2 && !Number.isInteger(m)) return null;
  return sign * (d + m / 60 + sec / 3600);
}

export function toDMS(deg, pos, neg, secDecimals = 5) {
  const h = deg < 0 ? neg : pos;
  let a = Math.abs(deg);
  let d = Math.floor(a);
  let m = Math.floor((a - d) * 60);
  let s = ((a - d) * 60 - m) * 60;
  if (Number(s.toFixed(secDecimals)) >= 60) { s = 0; m += 1; }
  if (m >= 60) { m = 0; d += 1; }
  return `${d}° ${String(m).padStart(2, "0")}' ${s.toFixed(secDecimals).padStart(3 + secDecimals, "0")}" ${h}`;
}

// ECEF (X,Y,Z metres) -> geodetic latitude/longitude (degrees) and ellipsoid height (m).
// Fixed-point iteration on latitude; converges to < 1e-12 rad in a few steps anywhere
// outside the immediate Earth's centre. Handles the polar axis (p = 0) explicitly.
export function ecefToGeodetic(X, Y, Z, ell = GRS80) {
  const a = ell.a, f = 1 / ell.invf, e2 = f * (2 - f);
  const p = Math.hypot(X, Y);
  const lon = Math.atan2(Y, X);
  if (p < 1e-9) {
    const b = a * (1 - f);
    return { lat: Z >= 0 ? 90 : -90, lon: 0, h: Math.abs(Z) - b };
  }
  let lat = Math.atan2(Z, p * (1 - e2));
  let h = 0;
  for (let i = 0; i < 20; i++) {
    const sin = Math.sin(lat);
    const Nrad = a / Math.sqrt(1 - e2 * sin * sin);
    h = p / Math.cos(lat) - Nrad;
    const next = Math.atan2(Z, p * (1 - e2 * Nrad / (Nrad + h)));
    if (Math.abs(next - lat) < 1e-14) { lat = next; break; }
    lat = next;
  }
  // Final height from the converged latitude, using the form that is stable near the poles.
  const sin = Math.sin(lat), cos = Math.cos(lat);
  const Nrad = a / Math.sqrt(1 - e2 * sin * sin);
  h = p * cos + Z * sin - (a * a) / Nrad;
  return { lat: (lat * 180) / Math.PI, lon: (lon * 180) / Math.PI, h };
}

export function geodeticToEcef(latDeg, lonDeg, h, ell = GRS80) {
  const a = ell.a, f = 1 / ell.invf, e2 = f * (2 - f);
  const lat = (latDeg * Math.PI) / 180, lon = (lonDeg * Math.PI) / 180;
  const sin = Math.sin(lat);
  const Nrad = a / Math.sqrt(1 - e2 * sin * sin);
  return {
    X: (Nrad + h) * Math.cos(lat) * Math.cos(lon),
    Y: (Nrad + h) * Math.cos(lat) * Math.sin(lon),
    Z: (Nrad * (1 - e2) + h) * sin,
  };
}

// Elevation (height) factor and combined factor.
export function elevationFactor(hMeters, R = 6371000) {
  return R / (R + hMeters);
}

export const ppm = (factor) => (factor - 1) * 1e6;

export function fmt(v, d) {
  return v == null || !Number.isFinite(v) ? "—" : v.toFixed(d);
}
