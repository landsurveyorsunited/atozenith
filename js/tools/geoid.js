import { M_PER_USFT, M_PER_IFT, num, parseAngle, toDMS, toMeters, fromMeters } from "./geodesy.js";

const $ = (id) => document.getElementById(id);
const els = {
  form: $("form"), lat: $("lat"), lon: $("lon"), latp: $("latp"), lonp: $("lonp"), model: $("model"), go: $("go"),
  err: $("err"), out: $("out"), nm: $("nm"), nus: $("nus"), nif: $("nif"), nsig: $("nsig"), src: $("src"),
  hunit: $("hunit"), eh: $("eh"), oh: $("oh"), hnote: $("hnote"),
};

let N = null; // metres
let lastEdited = "eh";
let seq = 0;

const ERRORS = {
  bad_request: "Latitude/longitude out of range.",
  ngs_unavailable: "NGS geoid service is unavailable right now. Try again in a minute.",
};

function readAngle(input, out, max, pos, neg) {
  const raw = input.value.trim();
  if (!raw) { out.textContent = ""; input.classList.remove("bad"); return null; }
  const v = parseAngle(raw);
  const bad = v == null || Math.abs(v) > max;
  input.classList.toggle("bad", bad);
  out.textContent = bad ? "Can't read that" : `${v.toFixed(8)}° · ${toDMS(v, pos, neg)}`;
  return bad ? null : v;
}

const readLat = () => readAngle(els.lat, els.latp, 90, "N", "S");
const readLon = () => readAngle(els.lon, els.lonp, 180, "E", "W");
els.lat.addEventListener("input", readLat);
els.lon.addEventListener("input", readLon);

function showError(msg) {
  els.err.textContent = msg;
  els.out.classList.add("tool-hidden");
  els.src.classList.add("tool-hidden");
  N = null;
  updateHeights();
}

els.form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const lat = readLat(), lon = readLon();
  if (lat == null || lon == null) return showError("Enter a valid latitude and longitude.");
  const model = els.model.value;
  const modelName = els.model.selectedOptions[0].textContent.split(" ")[0];
  const id = ++seq;
  els.err.textContent = "";
  els.go.disabled = true;
  els.go.textContent = "Computing…";
  try {
    const res = await fetch(`/api/tools/geoid?lat=${lat}&lon=${lon}&model=${model}`, { headers: { accept: "application/json" } });
    const d = await res.json().catch(() => null);
    if (id !== seq) return;
    if (!res.ok || !d || typeof d.error === "string") {
      const code = d && typeof d.error === "string" ? d.error : `HTTP ${res.status}`;
      return showError(ERRORS[code] || `NGS: ${code}`);
    }
    const n = Number(d.geoidHeight);
    // NGS returns {} or -999 when the point is outside the model grid.
    if (!("geoidHeight" in d) || !Number.isFinite(n) || n <= -999) {
      return showError(`Outside ${modelName} coverage. NGS models cover the US and territories only — GEOID18 is CONUS, Puerto Rico & USVI.`);
    }
    N = n;
    els.nm.textContent = `${n.toFixed(3)} m`;
    els.nus.textContent = `${(n / M_PER_USFT).toFixed(4)}`;
    els.nif.textContent = `${(n / M_PER_IFT).toFixed(4)}`;
    const sig = Number(d.error);
    els.nsig.textContent = Number.isFinite(sig) && sig > 0 ? `± ${sig.toFixed(3)} m (NGS model uncertainty)` : "";
    els.src.textContent = `${d.geoidModel || modelName} at ${d.latDms || lat.toFixed(6)}, ${d.lonDms || lon.toFixed(6)} · NGS`;
    els.out.classList.remove("tool-hidden");
    els.src.classList.remove("tool-hidden");
    updateHeights();
  } catch {
    if (id === seq) showError("Couldn't reach the geoid service. Check your connection and try again.");
  } finally {
    if (id === seq) { els.go.disabled = false; els.go.textContent = "Compute N"; }
  }
});

function updateHeights() {
  const unit = els.hunit.value;
  const src = lastEdited === "eh" ? els.eh : els.oh;
  const dst = lastEdited === "eh" ? els.oh : els.eh;
  const v = num(src.value);
  src.classList.toggle("bad", src.value.trim() !== "" && v == null);
  if (N == null) {
    els.hnote.textContent = "Compute N first. H = h − N.";
    dst.value = "";
    return;
  }
  const nU = fromMeters(N, unit);
  const label = unit === "m" ? "m" : unit === "usft" ? "US ft" : "intl ft";
  els.hnote.textContent = `H = h − N, with N = ${nU.toFixed(3)} ${label}.`;
  if (v == null) { dst.value = ""; return; }
  dst.value = (lastEdited === "eh" ? v - nU : v + nU).toFixed(3);
}

els.eh.addEventListener("input", () => { lastEdited = "eh"; updateHeights(); });
els.oh.addEventListener("input", () => { lastEdited = "oh"; updateHeights(); });

// Keep entered heights physically the same when switching units.
let prevUnit = els.hunit.value;
els.hunit.addEventListener("change", () => {
  const next = els.hunit.value;
  for (const el of [els.eh, els.oh]) {
    const v = num(el.value);
    if (v != null) el.value = fromMeters(toMeters(v, prevUnit), next).toFixed(3);
  }
  prevUnit = next;
  updateHeights();
});
