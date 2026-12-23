import { UNITS, GRS80, num, parseAngle, toMeters, fromMeters, elevationFactor, ppm, fmt } from "./geodesy.js";

const $ = (id) => document.getElementById(id);
const els = {
  k: $("k"), h: $("h"), H: $("H"), N: $("N"), R: $("R"), latR: $("latR"), unit: $("unit"),
  ef: $("ef"), cf: $("cf"), efppm: $("efppm"), cfppm: $("cfppm"), hused: $("hused"),
  Rnote: $("Rnote"), latRnote: $("latRnote"), ground: $("ground"), grid: $("grid"),
};
let mode = "h";
let lastEdited = "ground";
let CF = null;

const ppmText = (f) => {
  const p = ppm(f);
  return `${p >= 0 ? "+" : ""}${p.toFixed(2)} ppm from 1`;
};

function gaussianRadius(latDeg) {
  const a = GRS80.a, f = 1 / GRS80.invf, e2 = f * (2 - f);
  const s = Math.sin((latDeg * Math.PI) / 180);
  const w = 1 - e2 * s * s;
  const M = (a * (1 - e2)) / Math.pow(w, 1.5);
  const N = a / Math.sqrt(w);
  return Math.sqrt(M * N);
}

function mark(el, bad) { el.classList.toggle("bad", bad); }

function computeFactors() {
  const unit = els.unit.value;
  const k = num(els.k.value);
  mark(els.k, els.k.value.trim() !== "" && (k == null || k <= 0));

  let hU = null;
  if (mode === "h") {
    hU = num(els.h.value);
    mark(els.h, els.h.value.trim() !== "" && hU == null);
  } else {
    const H = num(els.H.value), N = num(els.N.value);
    mark(els.H, els.H.value.trim() !== "" && H == null);
    mark(els.N, els.N.value.trim() !== "" && N == null);
    hU = H != null && N != null ? H + N : null;
  }

  const R = num(els.R.value);
  mark(els.R, R == null || R < 6e6 || R > 6.5e6);

  const hm = hU == null ? null : toMeters(hU, unit);
  const ok = hm != null && R != null && R > 0;
  const EF = ok ? elevationFactor(hm, R) : null;
  CF = EF != null && k != null && k > 0 ? k * EF : null;

  els.ef.textContent = fmt(EF, 8);
  els.efppm.textContent = EF != null ? ppmText(EF) : "";
  els.cf.textContent = fmt(CF, 8);
  els.cfppm.textContent = CF != null ? ppmText(CF) : "";

  if (hm != null) {
    const u = UNITS[unit].label;
    els.hused.textContent = unit === "m"
      ? `h used: ${hm.toFixed(3)} m · R = ${R != null ? R.toFixed(1) : "—"} m`
      : `h used: ${hU.toFixed(3)} ${u} = ${hm.toFixed(4)} m · R = ${R != null ? R.toFixed(1) : "—"} m`;
  } else els.hused.textContent = "";
  convert();
}

function convert() {
  const src = lastEdited === "ground" ? els.ground : els.grid;
  const dst = lastEdited === "ground" ? els.grid : els.ground;
  const v = num(src.value);
  mark(src, src.value.trim() !== "" && v == null);
  if (v == null || CF == null) { dst.value = ""; return; }
  dst.value = (lastEdited === "ground" ? v * CF : v / CF).toFixed(4);
}

function setRFromLat() {
  const raw = els.latR.value.trim();
  if (!raw) { els.latRnote.textContent = "Sets R = √(MN) on GRS80, as NGS NCAT does"; mark(els.latR, false); return; }
  const lat = parseAngle(raw);
  const bad = lat == null || Math.abs(lat) > 90;
  mark(els.latR, bad);
  if (bad) { els.latRnote.textContent = "Can't read that latitude"; return; }
  const R = gaussianRadius(lat);
  els.R.value = R.toFixed(1);
  els.Rnote.textContent = `Gaussian mean radius at ${lat.toFixed(6)}°`;
  els.latRnote.textContent = "Sets R = √(MN) on GRS80, as NGS NCAT does";
  computeFactors();
}

document.querySelectorAll("#hmode button").forEach((b) => {
  b.addEventListener("click", () => {
    mode = b.dataset.mode;
    document.querySelectorAll("#hmode button").forEach((x) => x.classList.toggle("on", x === b));
    document.querySelectorAll("[data-for]").forEach((el) => el.classList.toggle("tool-hidden", el.dataset.for !== mode));
    computeFactors();
  });
});

// Re-express entered heights when switching units so the physical height stays the same.
let prevUnit = els.unit.value;
els.unit.addEventListener("change", () => {
  const next = els.unit.value;
  for (const el of [els.h, els.H, els.N]) {
    const v = num(el.value);
    if (v != null) el.value = String(+fromMeters(toMeters(v, prevUnit), next).toFixed(4));
  }
  prevUnit = next;
  computeFactors();
});

for (const el of [els.k, els.h, els.H, els.N]) el.addEventListener("input", computeFactors);
els.R.addEventListener("input", () => { els.Rnote.textContent = "Mean radius"; if (els.latR.value) els.latR.value = ""; computeFactors(); });
els.latR.addEventListener("input", setRFromLat);
els.ground.addEventListener("input", () => { lastEdited = "ground"; convert(); });
els.grid.addEventListener("input", () => { lastEdited = "grid"; convert(); });

computeFactors();
