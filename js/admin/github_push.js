// Drives a running GitHub push (server.js: /api/admin/github/push/*).
// The browser reads each changed file's exact source straight from Websim's file API (allowed from this project's own
// site), hashes it, and sends batches to /push/upload. Batch size adapts to how long each step takes. If this browser
// can't read Websim's files (e.g. the local preview), the backend reads them instead via /push/step.
const MIN = 256e3, MAX = 8e6, START = 1.5e6, PARALLEL = 4, MAX_FILES = 150;
// Each binary file costs the server one GitHub request, and the server may make only so many per request
// (it holds back the rest), so a batch carries at most this many files that look binary.
const MAX_BINARY = 24, TEXT_RE = /\.(html?|css|m?js|jsx|tsx?|json|md|txt|svg|xml|csv|ya?ml|py|sh|toml|ini|map|webmanifest)$/i;
const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function gitSha(bytes) {
  const head = new TextEncoder().encode(`blob ${bytes.length}\0`);
  const buf = new Uint8Array(head.length + bytes.length);
  buf.set(head); buf.set(bytes, head.length);
  return [...new Uint8Array(await crypto.subtle.digest('SHA-1', buf))].map(b => b.toString(16).padStart(2, '0')).join('');
}
const base64 = bytes => new Promise((ok, no) => {
  const fr = new FileReader();
  fr.onload = () => ok(String(fr.result).slice(String(fr.result).indexOf(',') + 1));
  fr.onerror = () => no(fr.error);
  fr.readAsDataURL(new Blob([bytes]));
});

class FileProblem extends Error { constructor(msg, path) { super(msg); this.path = path; } }

async function read(projectId, version, item) {
  const url = `https://api.websim.com/content/projects/${projectId}/revisions/${version}/${item.path.split('/').map(encodeURIComponent).join('/')}?raw=true`;
  const r = await fetch(url, { cache: 'no-store' });   // throws TypeError when this origin isn't allowed (or offline)
  if (!r.ok) throw new FileProblem(`Couldn’t read ${item.path} (${r.status}).`, item.path);
  const bytes = new Uint8Array(await r.arrayBuffer());
  if (item.size && bytes.length !== item.size) throw new FileProblem(`${item.path} came back at the wrong size.`, item.path);
  return bytes;
}

async function pack(item, bytes) {
  const sha = await gitSha(bytes);
  if (sha === item.remote) return { path: item.path, sha, same: true };
  let text = null;
  try { text = utf8.decode(bytes); } catch {}
  return text !== null ? { path: item.path, sha, text } : { path: item.path, sha, b64: await base64(bytes) };
}

async function pool(items, n, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k]); }
  }));
  return out;
}

// call(path, body?) → JSON or throws { status, data }. report({ job, via, wait, rate }) updates the page.
// alive() → false stops the loop (the job stays resumable). Resolves with the final { done, job } response.
export async function drive({ call, projectId, report, alive }) {
  let via = 'browser', batch = START, shrinks = 0, netFails = 0, todo = null, steps = 0, version = 0;
  const pace = { bytes: 0, ms: 0 };
  const wait = async s => { for (let i = Math.ceil(s); i > 0 && alive(); i--) { report({ wait: i }); await sleep(1000); } report({ wait: 0 }); };
  const serverStep = async only => {
    const t0 = performance.now(), before = todo ? todo.reduce((n, t) => n + t.size, 0) : 0;
    const r = await call('push/step', only ? { only } : {});
    todo = null;   // re-read the queue after the server has worked on it
    if (r.job && before) { pace.bytes += Math.max(0, before - r.job.leftBytes); pace.ms += performance.now() - t0; }
    return r;
  };
  for (;;) {
    if (!alive()) return null;
    let r;
    if (via === 'server') {
      r = await serverStep();
    } else {
      if (!todo) ({ todo, steps, version } = await call('push/todo'));
      if (!todo.length) r = await serverStep();   // nothing left to read: this finishes the push
      else {
        const pick = [];
        let size = 0;
        let bin = 0;
        for (const t of todo) {
          const isBin = !TEXT_RE.test(t.path);
          if (pick.length && (size + t.size > batch || pick.length >= MAX_FILES || (isBin && bin >= MAX_BINARY))) break;
          pick.push(t); size += t.size; bin += isBin;
        }
        const t0 = performance.now();
        let files;
        try { files = await pool(pick, PARALLEL, async t => pack(t, await read(projectId, version, t))); netFails = 0; }
        catch (e) {
          if (e instanceof FileProblem) { report({ via: 'server' }); r = await serverStep(e.path); }   // let the backend try this one file
          else if (++netFails < 2) { await sleep(2000); continue; }
          else { via = 'server'; report({ via }); continue; }   // this browser can't read Websim's files
        }
        if (files) {
          const tUp = performance.now();
          try { r = await call('push/upload', { steps, files }); shrinks = 0; }
          catch (err) {
            const retryable = err.status === 413 || !err.status || (err.status >= 500 && err.status !== 502);
            if (!retryable || ++shrinks > 6) throw err;
            if (pick.length === 1) { r = await serverStep(pick[0].path); }
            else { batch = Math.max(MIN, batch / 2); await sleep(1000); continue; }   // too big, or the step ran out of time
          }
          if (r && !r.busy && !r.retryAfter) {
            const upMs = performance.now() - tUp;
            batch = upMs < 3000 ? Math.min(MAX, batch * 1.5) : upMs > 8000 ? Math.max(MIN, batch * 0.6) : batch;
            pace.bytes += size; pace.ms += performance.now() - t0;
            const sent = new Set(pick.map(t => t.path));
            if (todo) todo = todo.filter(t => !sent.has(t.path));
            if (r.job) steps = r.job.steps;
            if (todo && r.job && r.job.left !== todo.length) todo = null;   // the server held some back: re-read the queue
          }
          if (r?.busy) todo = null;   // another tab moved the job on: re-read the queue
        }
      }
    }
    if (r?.job) report({ job: r.job, via, rate: pace.ms > 1500 ? pace.bytes / pace.ms * 1000 : 0 });
    if (r?.done) return r;
    if (r?.retryAfter) await wait(r.retryAfter);
    else if (r?.busy) await sleep(1000);
  }
}
