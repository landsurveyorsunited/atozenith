// RINEX observation header reader + epoch counter (RINEX 2.x and 3.x/4.x).
// Pure and incremental: feed text with push(chunk), then call finish(). No DOM.

const label = (line) => line.slice(60, 80).trim();
const field = (line, a, b) => line.slice(a, b).trim();
const fnum = (s) => { const v = parseFloat(s); return Number.isFinite(v) ? v : null; };

function headerTime(line) {
  // 5I6,F13.7,5X,A3
  const y = parseInt(line.slice(0, 6)), mo = parseInt(line.slice(6, 12)), d = parseInt(line.slice(12, 18));
  const h = parseInt(line.slice(18, 24)), mi = parseInt(line.slice(24, 30)), s = parseFloat(line.slice(30, 43));
  if (![y, mo, d, h, mi, s].every(Number.isFinite)) return null;
  return { ms: Date.UTC(y, mo - 1, d, h, mi, 0) + s * 1000, sys: field(line, 48, 51) || null };
}

// RINEX 2 epoch line: 1X,I2.2,4(1X,I2),F11.7,2X,I1,I3
const RE_V2_EPOCH = /^ [ \d]\d [ \d]\d [ \d]\d [ \d]\d [ \d]\d[ \d]{2}\d\.\d{7}  [0-6][ \d]{2}\d/;
// RINEX 3/4 epoch line: '>',1X,I4,4(1X,I2.2),F11.7,2X,I1,I3 (allow loose spacing)
const RE_V3_EPOCH = /^>\s*(\d{4})\s+(\d{1,2})\s+(\d{1,2})\s+(\d{1,2})\s+(\d{1,2})\s+(\d+\.\d+)\s+(\d)\s*(\d+)?/;

export class RinexReader {
  constructor() {
    this.buf = "";
    this.inHeader = true;
    this.lineNo = 0;
    this.h = {
      version: null, fileType: null, satSystem: null, program: null, runBy: null, date: null,
      markerName: null, markerNumber: null, markerType: null, observer: null, agency: null,
      receiverNumber: null, receiverType: null, receiverVersion: null,
      antennaNumber: null, antennaType: null,
      approxXYZ: null, antennaDeltaHEN: null,
      obsTypes: {}, // system letter (or "ALL" for RINEX 2) -> array of codes
      interval: null, firstObs: null, lastObs: null, timeSystem: null, leapSeconds: null,
      comments: [],
    };
    this.epochs = 0;
    this.events = 0;
    this.firstEpoch = null;
    this.lastEpoch = null;
    this.prevEpoch = null;
    this.minStep = null;
    this.warnings = [];
    // RINEX 2 sequential state
    this.skip = 0; // lines to skip (obs records / special records)
    this.v2TypesPending = 0; // continuation count for "# / TYPES OF OBSERV"
    this.v3SysPending = null; // { sys, remaining }
    this.headerEnded = false;
  }

  get major() { return this.h.version ? Math.floor(this.h.version) : null; }

  push(text) {
    const lines = (this.buf + text).split("\n");
    this.buf = lines.pop();
    for (const l of lines) this.line(l.endsWith("\r") ? l.slice(0, -1) : l);
  }

  finish() {
    if (this.buf) { this.line(this.buf.replace(/\r$/, "")); this.buf = ""; }
    if (!this.headerEnded) this.warnings.push("No END OF HEADER found — file may be truncated or not RINEX.");
    return this.result();
  }

  line(line) {
    this.lineNo++;
    if (this.inHeader) return this.headerLine(line);
    if (this.major >= 3) return this.v3Body(line);
    return this.v2Body(line);
  }

  headerLine(line) {
    const L = label(line);
    const h = this.h;
    if (this.lineNo === 1 && /^CRINEX/.test(L)) {
      throw new Error("This is a Hatanaka-compressed (CRINEX) file. Decompress it with CRX2RNX first.");
    }
    if (this.lineNo === 1 && L !== "RINEX VERSION / TYPE") {
      throw new Error("Not a RINEX file: first line has no “RINEX VERSION / TYPE” label.");
    }
    switch (L) {
      case "RINEX VERSION / TYPE":
        h.version = fnum(line.slice(0, 9));
        h.fileType = field(line, 20, 21);
        h.satSystem = field(line, 40, 41) || (h.version < 3 ? "G" : null);
        if (h.fileType && h.fileType !== "O") this.warnings.push(`File type is “${h.fileType}”, not an observation file (O).`);
        break;
      case "PGM / RUN BY / DATE":
        h.program = field(line, 0, 20); h.runBy = field(line, 20, 40); h.date = field(line, 40, 60); break;
      case "MARKER NAME": h.markerName = field(line, 0, 60); break;
      case "MARKER NUMBER": h.markerNumber = field(line, 0, 20); break;
      case "MARKER TYPE": h.markerType = field(line, 0, 20); break;
      case "OBSERVER / AGENCY": h.observer = field(line, 0, 20); h.agency = field(line, 20, 60); break;
      case "REC # / TYPE / VERS":
        h.receiverNumber = field(line, 0, 20); h.receiverType = field(line, 20, 40); h.receiverVersion = field(line, 40, 60); break;
      case "ANT # / TYPE": h.antennaNumber = field(line, 0, 20); h.antennaType = field(line, 20, 40); break;
      case "APPROX POSITION XYZ":
        h.approxXYZ = [fnum(line.slice(0, 14)), fnum(line.slice(14, 28)), fnum(line.slice(28, 42))]; break;
      case "ANTENNA: DELTA H/E/N":
        h.antennaDeltaHEN = [fnum(line.slice(0, 14)), fnum(line.slice(14, 28)), fnum(line.slice(28, 42))]; break;
      case "# / TYPES OF OBSERV": {
        // I6, 9(4X,A2); continuation lines have blank count
        const n = parseInt(line.slice(0, 6));
        if (Number.isFinite(n)) { h.obsTypes.ALL = []; this.v2Expected = n; }
        const list = h.obsTypes.ALL || (h.obsTypes.ALL = []);
        for (let k = 0; k < 9 && list.length < (this.v2Expected || 0); k++) {
          const code = line.slice(6 + k * 6 + 4, 6 + k * 6 + 6).trim();
          if (code) list.push(code);
        }
        break;
      }
      case "SYS / # / OBS TYPES": {
        // A1,2X,I3,13(1X,A3); continuation lines have blank system/count
        const sys = line[0].trim();
        if (sys) {
          const n = parseInt(line.slice(3, 6));
          h.obsTypes[sys] = [];
          this.v3SysPending = { sys, n: Number.isFinite(n) ? n : 0 };
        }
        const cur = this.v3SysPending;
        if (!cur) break;
        const list = h.obsTypes[cur.sys];
        for (let k = 0; k < 13 && list.length < cur.n; k++) {
          const code = line.slice(7 + k * 4, 10 + k * 4).trim();
          if (code) list.push(code);
        }
        break;
      }
      case "INTERVAL": h.interval = fnum(line.slice(0, 10)); break;
      case "TIME OF FIRST OBS": h.firstObs = headerTime(line); if (h.firstObs?.sys) h.timeSystem = h.firstObs.sys; break;
      case "TIME OF LAST OBS": h.lastObs = headerTime(line); break;
      case "LEAP SECONDS": h.leapSeconds = parseInt(line.slice(0, 6)); break;
      case "COMMENT": if (h.comments.length < 20) h.comments.push(field(line, 0, 60)); break;
      case "END OF HEADER":
        this.inHeader = false; this.headerEnded = true;
        if (h.version == null) throw new Error("Missing RINEX version.");
        break;
    }
  }

  epochAt(ms) {
    this.epochs++;
    if (this.firstEpoch == null) this.firstEpoch = ms;
    if (this.prevEpoch != null) {
      const step = (ms - this.prevEpoch) / 1000;
      if (step > 0 && (this.minStep == null || step < this.minStep)) this.minStep = step;
    }
    this.prevEpoch = ms;
    this.lastEpoch = ms;
  }

  // ---- RINEX 3/4: every epoch starts with '>' and every satellite record is one line.
  v3Body(line) {
    if (this.skip > 0) { this.skip--; return; }
    if (line[0] !== ">") return;
    // Flag (col 32) and count (cols 33-35) are read by column: event epochs may leave the time blank.
    const flag = parseInt(line.slice(31, 32)), n = parseInt(line.slice(32, 35)) || 0;
    if (flag >= 2 && flag <= 5) { this.events++; this.skip = n; return; }
    const m = RE_V3_EPOCH.exec(line);
    if (!m || +m[7] > 1) return; // flag 6 = cycle-slip records; obs lines never start with '>'
    this.epochAt(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], 0) + parseFloat(m[6]) * 1000);
  }

  // ---- RINEX 2: sequential, because obs records can look like anything.
  v2Body(line) {
    if (this.skip > 0) {
      this.skip--;
      // Event records (flags 2-5) may redefine the observation types mid-file.
      if (this.specialRecords && label(line) === "# / TYPES OF OBSERV") this.headerLine(line);
      return;
    }
    this.specialRecords = false;
    if (!line.trim()) return;
    // Event epochs (flags 2-5) may leave the time fields blank, so check the flag by column first.
    const evFlag = line.slice(28, 29);
    if (/^[2-5]$/.test(evFlag) && /^[\s\d.]*$/.test(line.slice(0, 26)) && /^[ \d]{3}$/.test(line.slice(29, 32))) {
      this.events++;
      this.skip = parseInt(line.slice(29, 32)) || 0;
      this.specialRecords = true;
      return;
    }
    if (!RE_V2_EPOCH.test(line)) {
      if (!this.resyncWarned) { this.warnings.push(`Unexpected data at line ${this.lineNo}; resynchronised on the next epoch line.`); this.resyncWarned = true; }
      return;
    }
    const yy = parseInt(line.slice(1, 3)), mo = parseInt(line.slice(4, 6)), d = parseInt(line.slice(7, 9));
    const hh = parseInt(line.slice(10, 12)), mi = parseInt(line.slice(13, 15)), ss = parseFloat(line.slice(15, 26));
    const flag = parseInt(line.slice(28, 29));
    const n = parseInt(line.slice(29, 32)) || 0;
    const nTypes = (this.h.obsTypes.ALL || []).length;
    const linesPerSat = Math.max(1, Math.ceil(nTypes / 5));
    const satContinuation = Math.max(0, Math.ceil(n / 12) - 1);
    this.skip = satContinuation + n * linesPerSat;
    if (flag === 6) return; // cycle-slip records, not a new epoch
    // A blank time field can only occur for event flags; here all are present.
    const year = yy < 80 ? 2000 + yy : 1900 + yy;
    this.epochAt(Date.UTC(year, mo - 1, d, hh, mi, 0) + ss * 1000);
  }

  result() {
    return {
      header: this.h,
      epochs: this.epochs,
      events: this.events,
      firstEpoch: this.firstEpoch,
      lastEpoch: this.lastEpoch,
      dataInterval: this.minStep,
      warnings: this.warnings,
    };
  }
}

export function parseRinex(text) {
  const r = new RinexReader();
  r.push(text);
  return r.finish();
}

export function formatTime(ms, sys) {
  if (ms == null) return "—";
  const d = new Date(Math.round(ms));
  const iso = d.toISOString().replace("T", " ").replace("Z", "");
  return sys ? `${iso} ${sys}` : iso;
}

export function formatDuration(sec) {
  if (sec == null || !Number.isFinite(sec)) return "—";
  const s = Math.round(sec);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return `${h}h ${String(m).padStart(2, "0")}m ${String(r).padStart(2, "0")}s (${s.toLocaleString("en-US")} s)`;
}
