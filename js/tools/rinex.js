import { RinexReader, formatTime, formatDuration } from "./rinex-parse.js";
import { ecefToGeodetic, toDMS, M_PER_USFT } from "./geodesy.js";

const $ = (id) => document.getElementById(id);
const drop = $("drop"), input = $("file"), err = $("err"), out = $("out"), rows = $("rows"), fname = $("fname"), csvBtn = $("csv"), dropText = $("dropText");
const dropHTML = dropText.innerHTML;
let csvRows = [];
let currentName = "rinex";
let busy = false;
const fx = (v) => (v == null ? "?" : v.toFixed(4));

const SYS_NAMES = { G: "GPS", R: "GLONASS", E: "Galileo", C: "BeiDou", J: "QZSS", I: "NavIC", S: "SBAS", ALL: "All" };

async function readFile(file) {
  if (busy) return;
  busy = true;
  err.textContent = "";
  out.classList.add("tool-hidden");
  dropText.textContent = `Reading ${file.name}…`;
  try {
    const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
    let stream = file.stream();
    if (head[0] === 0x1f && head[1] === 0x8b) {
      if (typeof DecompressionStream === "undefined") throw new Error("This browser can't unzip .gz files. Decompress it first.");
      stream = stream.pipeThrough(new DecompressionStream("gzip"));
    } else if (head[0] === 0x1f && head[1] === 0x9d) {
      throw new Error("This is a Unix-compressed (.Z) file. Decompress it first.");
    } else if (head[0] === 0x50 && head[1] === 0x4b) {
      throw new Error("This is a .zip archive. Extract the RINEX file first.");
    }
    const reader = stream.pipeThrough(new TextDecoderStream("latin1")).getReader();
    const r = new RinexReader();
    let lastPaint = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      r.push(value);
      const now = performance.now();
      if (now - lastPaint > 150) {
        lastPaint = now;
        dropText.textContent = `Reading ${file.name}… ${r.epochs.toLocaleString("en-US")} epochs`;
      }
    }
    const res = r.finish();
    currentName = file.name.replace(/\.(gz)$/i, "").replace(/\.[^.]+$/, "") || "rinex";
    render(file.name, res);
  } catch (e) {
    err.textContent = e?.message || "Couldn't read that file.";
  } finally {
    dropText.innerHTML = dropHTML;
    input.value = "";
    busy = false;
  }
}

function render(name, res) {
  const h = res.header;
  const list = [];
  const add = (k, v, cls) => list.push([k, v == null || v === "" ? "—" : String(v), cls]);

  add("Version", `${h.version != null ? h.version.toFixed(2) : "—"}${h.fileType ? ` · type ${h.fileType}` : ""}${h.satSystem ? ` · system ${h.satSystem}` : ""}`);
  add("Marker name", h.markerName);
  add("Marker number", h.markerNumber);
  if (h.observer || h.agency) add("Observer / agency", [h.observer, h.agency].filter(Boolean).join(" / "));
  add("Receiver type", h.receiverType);
  add("Receiver # / firmware", [h.receiverNumber, h.receiverVersion].filter(Boolean).join(" / "));
  add("Antenna type", h.antennaType);
  add("Antenna #", h.antennaNumber);
  if (h.antennaDeltaHEN) {
    const [dh, de, dn] = h.antennaDeltaHEN;
    add("Antenna delta H/E/N (m)", `${fx(dh)} / ${fx(de)} / ${fx(dn)}`);
  } else add("Antenna delta H/E/N (m)", null);

  const xyz = h.approxXYZ;
  if (xyz && xyz.every((v) => v != null) && Math.hypot(...xyz) > 1e6) {
    add("Approx X / Y / Z (m)", xyz.map((v) => v.toFixed(4)).join(" / "));
    const g = ecefToGeodetic(...xyz);
    add("Latitude (GRS80)", `${g.lat.toFixed(9)}° · ${toDMS(g.lat, "N", "S")}`);
    add("Longitude (GRS80)", `${g.lon.toFixed(9)}° · ${toDMS(g.lon, "E", "W")}`);
    add("Ellipsoid height", `${g.h.toFixed(4)} m · ${(g.h / M_PER_USFT).toFixed(4)} US ft`);
  } else {
    add("Approx X / Y / Z (m)", xyz ? xyz.map((v) => (v == null ? "?" : v.toFixed(4))).join(" / ") + " (no usable position)" : null);
  }

  const sysKeys = Object.keys(h.obsTypes);
  if (!sysKeys.length) add("Observation types", null);
  for (const s of sysKeys) {
    const types = h.obsTypes[s];
    add(`Obs types · ${SYS_NAMES[s] || s}`, `${types.length}: ${types.join(" ")}`);
  }

  const interval = h.interval ?? null;
  add("Interval", interval != null ? `${interval} s` : res.dataInterval != null ? `${res.dataInterval} s (from data; not in header)` : null);
  const sys = h.timeSystem || (h.version < 3 ? "GPS" : "");
  add("Time of first obs", h.firstObs ? formatTime(h.firstObs.ms, h.firstObs.sys || sys) : res.firstEpoch != null ? `${formatTime(res.firstEpoch, sys)} (from data)` : null);
  add("Time of last obs", h.lastObs ? formatTime(h.lastObs.ms, h.lastObs.sys || sys) : res.lastEpoch != null ? `${formatTime(res.lastEpoch, sys)} (from data)` : null);
  add("Epochs", res.epochs.toLocaleString("en-US") + (res.events ? ` · ${res.events} event record${res.events === 1 ? "" : "s"}` : ""));
  const first = res.firstEpoch ?? h.firstObs?.ms, last = res.lastEpoch ?? h.lastObs?.ms;
  add("Duration", first != null && last != null ? formatDuration((last - first) / 1000) : null);
  if (interval && first != null && last != null && res.epochs) {
    const expected = Math.round((last - first) / 1000 / interval) + 1;
    add("Completeness", `${((100 * res.epochs) / expected).toFixed(1)}% (${res.epochs.toLocaleString("en-US")} of ${expected.toLocaleString("en-US")} at ${interval} s)`);
  }
  if (h.program) add("Program / run by / date", [h.program, h.runBy, h.date].filter(Boolean).join(" / "));
  for (const w of res.warnings) add("Warning", w, "warn");

  rows.replaceChildren(...list.map(([k, v, cls]) => {
    const tr = document.createElement("tr");
    const th = document.createElement("th"); th.textContent = k;
    const td = document.createElement("td"); td.textContent = v;
    if (cls === "warn") td.className = "text-red-400";
    tr.append(th, td);
    return tr;
  }));
  csvRows = [["field", "value"], ["file", name], ...list.map(([k, v]) => [k, v])];
  fname.textContent = name;
  out.classList.remove("tool-hidden");
}


function csvCell(v) {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

csvBtn.addEventListener("click", () => {
  const text = csvRows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${currentName}-header.csv`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

input.addEventListener("change", () => input.files[0] && readFile(input.files[0]));
["dragenter", "dragover"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("over"); }));
["dragleave", "drop"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
drop.addEventListener("drop", (e) => { const f = e.dataTransfer?.files?.[0]; if (f) readFile(f); });
// A file dropped outside the box shouldn't navigate away from the page.
window.addEventListener("dragover", (e) => e.preventDefault());
window.addEventListener("drop", (e) => { e.preventDefault(); const f = e.dataTransfer?.files?.[0]; if (f && !drop.contains(e.target)) readFile(f); });
