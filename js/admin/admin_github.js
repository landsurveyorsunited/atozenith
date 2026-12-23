// Admin → GitHub: connect GitHub, choose a repository, and push the project's files (server.js: handleGithub).
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
import { drive } from './github_push.js';

const API = '/api/admin/github/';
const sleep = ms => new Promise(r => setTimeout(r, ms));
const when = t => t ? new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '';
const mb = n => n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

async function call(path, body) {
  const res = await fetch(API + path, body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `Request failed (${res.status})`), { data, status: res.status });
  return data;
}

let panel = null, st = null, plan = null, pushing = false, device = null, reconnecting = false, editRepo = false, note = '';
let versions = null, chosen = null, pinned = false, progress = {}, loadingVersions = false;   // pinned: an older version was picked on purpose   // Websim versions to push; live push progress (via, rate, wait)
const live = () => panel?.isConnected && !panel.hidden;

export async function mountGithub(el) {
  panel = el;
  panel.innerHTML = '<p class="empty">Loading…</p>';
  if (!await refresh() || !st.connected) return;
  try { await call('connection/check', {}); }
  catch (err) { if (err.data?.code === 'github_reconnect') await refresh(); }
}

async function refresh() {
  try { st = await call('status'); } catch (err) { panel.innerHTML = `<p class="empty">${esc(err.message)}</p>`; return false; }
  render();
  return true;
}

function render() {
  if (!live()) return;
  const s = st;
  panel.innerHTML = `
    <div class="db-head"><h1>GitHub</h1>${s.connected ? `<span class="db-stat">@${esc(s.login)} · ${s.tokenKind === 'device' ? 'GitHub sign-in' : 'token'}</span>` : ''}</div>
    <div class="gh">
      ${note ? `<p class="gh-note" role="status">${note}</p>` : ''}
      ${connection(s)}
      ${s.connected || (s.needsReconnect && s.repo) ? repository(s) : ''}
      ${s.connected && s.repo && !editRepo ? pushPanel(s) : ''}
      ${s.history.length ? history(s) : ''}
    </div>`;
}

// ---------------------------------------------------------------- connection
function connection(s) {
  if (s.connected && !reconnecting && !device) return `<section class="gh-card"><h2>Connection</h2>
    <p>Connected to GitHub as <a href="https://github.com/${esc(s.login)}" target="_blank" rel="noopener">@${esc(s.login)}</a>.</p>
    ${s.isOwner ? `<div class="gh-row"><button class="btn ghost" type="button" data-act="reconnect">Reconnect</button><button class="btn ghost" type="button" data-act="disconnect">Disconnect</button></div>` : ''}</section>`;
  if (!s.isOwner) return `<section class="gh-card"><h2>Connection</h2><p>${s.needsReconnect ? 'GitHub rejected the saved credential. Ask the project owner to reconnect.' : 'GitHub isn’t connected. Only the project owner can connect it.'}</p></section>`;
  if (device) return `<section class="gh-card"><h2>Sign in with GitHub</h2>
    <p>Enter this code on GitHub, then approve access:</p>
    <div class="gh-code"><b>${esc(device.userCode)}</b><button class="btn ghost" type="button" data-act="copy">Copy</button></div>
    <p><a class="btn" href="${esc(device.verificationUri)}" target="_blank" rel="noopener">Open GitHub ↗</a></p>
    <p class="gh-dim" role="status">Waiting for approval… <button class="linkish" type="button" data-act="device-cancel">Cancel</button></p></section>`;
  return `<section class="gh-card"><h2>${s.needsReconnect || reconnecting ? 'Reconnect GitHub' : 'Connect GitHub'}</h2>
    ${s.needsReconnect ? `<p class="gh-error">GitHub rejected the saved credential for @${esc(s.login)}.</p>` : ''}
    ${s.needsReconnect && s.job?.reconnectFailure && s.repo ? `<p>Websim v${s.job.version} stopped after ${s.job.total - s.job.left} of ${plural(s.job.total, 'file')}. Reconnect to review the push again.</p>` : ''}
    ${s.clientId ? `<p><button class="btn" type="button" data-act="device">Sign in with GitHub</button></p>` : ''}
    <details${s.clientId ? '' : ' open'}><summary>${s.clientId ? 'GitHub sign-in settings' : 'Set up “Sign in with GitHub”'}</summary>
      <ol class="gh-steps">
        <li>Create an OAuth App at <a href="https://github.com/settings/applications/new" target="_blank" rel="noopener">github.com/settings/applications/new</a>. Any homepage and callback URL will do. For its logo, upload <a href="/img/icon-512.png" download="a-to-zenith-logo.png">the A to Zenith icon</a>.</li>
        <li>In the app’s settings, tick <b>Enable Device Flow</b>.</li>
        <li>Paste its <b>Client ID</b> here. It isn’t secret.</li>
      </ol>
      <form class="gh-row" data-form="client"><input name="clientId" placeholder="Client ID, e.g. Ov23li…" value="${esc(s.clientId)}" aria-label="OAuth App client ID" autocomplete="off"><button class="btn" type="submit">Save</button></form>
      <p class="gh-dim">Sign-in asks for the <code>repo</code> permission, which covers all of your repositories. For access to one repository only, use a token.</p>
    </details>
    <details${s.tokenKind === 'token' && (s.needsReconnect || reconnecting) ? ' open' : ''}><summary>Use a token instead</summary>
      <ol class="gh-steps">
        <li>Create a <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">fine-grained token</a>.</li>
        <li>Under <b>Repository access</b>, pick only the repository to sync. To let this page create a new repository, choose <b>All repositories</b> and add <b>Administration: Read and write</b>.</li>
        <li>Under <b>Permissions</b>, set <b>Contents</b> to <b>Read and write</b>.</li>
      </ol>
      <form class="gh-row" data-form="token"><input name="token" type="password" placeholder="github_pat_…" aria-label="GitHub token" autocomplete="off"><button class="btn" type="submit">Connect</button></form>
      <p class="gh-dim">The token is kept in the project’s private database and is never sent back to a browser.</p>
    </details>${s.connected ? '<button class="btn ghost" type="button" data-act="cancel-reconnect">Cancel</button>' : ''}</section>`;
}

// ---------------------------------------------------------------- repository
function repository(s) {
  if (s.repo && (!editRepo || !s.connected)) return `<section class="gh-card"><h2>Repository</h2>
    <p><a href="https://github.com/${esc(s.repo)}/tree/${esc(s.branch)}" target="_blank" rel="noopener"><b>${esc(s.repo)}</b></a> · branch <code>${esc(s.branch)}</code>${s.folder ? ` · folder <code>${esc(s.folder)}/</code>` : ''}</p>
    ${s.isOwner && s.connected ? `<button class="btn ghost" type="button" data-act="edit-repo">Change</button>` : ''}</section>`;
  if (!s.isOwner) return `<section class="gh-card"><h2>Repository</h2><p>No repository chosen yet. Only the project owner can choose one.</p></section>`;
  return `<section class="gh-card"><h2>Repository</h2>
    <form class="gh-form" data-form="repo">
      <fieldset class="gh-choice"><legend class="sr-only">Repository</legend>
        <label><input type="radio" name="create" value="1" ${s.repo ? '' : 'checked'}> Create a new repository</label>
        <label><input type="radio" name="create" value="" ${s.repo ? 'checked' : ''}> Use an existing one</label>
      </fieldset>
      <div class="gh-when-create">
        <label>Name <input name="name" value="a-to-zenith" autocomplete="off"></label>
        <label class="gh-check"><input type="checkbox" name="private" checked> Private</label>
      </div>
      <div class="gh-when-existing">
        <label>Repository <input name="repo" list="ghRepos" placeholder="owner/name" value="${esc(s.repo)}" autocomplete="off"></label>
        <datalist id="ghRepos"></datalist>
      </div>
      <label>Branch <input name="branch" placeholder="the repository’s default" value="${esc(s.branch)}" autocomplete="off"></label>
      <label>Folder <input name="folder" placeholder="optional, e.g. site" value="${esc(s.folder)}" autocomplete="off"></label>
      <label>Files to leave out <textarea name="excludes" rows="4" spellcheck="false">${esc(s.excludes)}</textarea>
        <small>One per line: a folder (<code>uploads/</code>), a file type (<code>*.mp4</code>) or a path.</small></label>
      ${s.repo ? '<p class="gh-dim">Changing the repository, branch or folder makes the next push compare every file again.</p>' : ''}
      <div class="gh-row"><button class="btn" type="submit">Save</button>${s.repo ? '<button class="btn ghost" type="button" data-act="cancel-repo">Cancel</button>' : ''}</div>
    </form></section>`;
}

// ---------------------------------------------------------------- push
function pushPanel(s) {
  if (!versions && !loadingVersions) { loadingVersions = true; queueMicrotask(loadVersions); }
  const j = s.job;
  if (pushing || j?.status === 'running') {
    const done = j ? j.total - j.left : 0, pct = j?.total ? Math.round(done / j.total * 100) : 0;
    return `<section class="gh-card"><h2>Push</h2>
      <p>${pushing ? 'Pushing' : 'A push was interrupted'}: Websim v${j?.version} → <code>${esc(j?.target || '')}</code></p>
      <div class="gh-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${j?.total || 0}" aria-valuenow="${done}" aria-label="Files pushed"><span style="width:${pct}%"></span></div>
      <p class="gh-dim" role="status">${done} of ${plural(j?.total || 0, 'file')}${eta(j)}${progress.wait ? ` · GitHub or Websim asked us to slow down, continuing in ${progress.wait}s` : ''}</p>
      ${pushing ? `<p class="gh-dim">${progress.via === 'server' ? 'Reading files on the server (slower)' : 'Reading files in this browser'}</p>` : ''}
      <div class="gh-row">${pushing ? '' : '<button class="btn" type="button" data-act="resume">Continue</button>'}<button class="btn ghost" type="button" data-act="cancel-push">Cancel push</button></div>
      ${pushing ? '<p class="gh-dim">Keep this tab open. If it closes, come back and press Continue.</p>' : ''}</section>`;
  }
  const failed = j?.reconnectFailure ? `<p>Websim v${j.version} stopped when GitHub rejected the previous credential.</p>
    ${plan?.loading || plan?.version === j.version ? '' : `<p><button class="btn ghost" type="button" data-act="retry-version">Review v${j.version} again</button></p>`}`
    : j?.status === 'failed' ? `<p class="gh-error">The last push stopped: ${esc(j.error || 'unknown error')}</p>` : '';
  const p = plan;
  return `<section class="gh-card"><h2>Push</h2>${failed}
    ${s.lastVersion ? `<p class="gh-dim">Last pushed: Websim v${s.lastVersion} · <a href="https://github.com/${esc(s.repo)}/commit/${esc(s.lastCommit)}" target="_blank" rel="noopener"><code>${esc(s.lastCommit.slice(0, 7))}</code></a></p>` : ''}
    ${versionPicker(s)}
    ${!p ? `<button class="btn" type="button" data-act="plan">Check changes</button>` : p.loading ? '<p class="gh-dim" role="status">Comparing Websim with GitHub…</p>' : summary(p, s)}
  </section>`;
}

function summary(p, s) {
  const nothing = !p.added && !p.changed && !p.removed;
  const c = p.conflicts.length;
  return `<div class="gh-plan">
    <p><b>Websim v${p.version}</b> → <code>${esc(s.repo)}</code> <code>${esc(s.branch)}</code></p>
    ${p.olderThanLast ? `<p class="gh-warn">v${p.version} is older than the last push (v${s.lastVersion}). Pushing it rolls GitHub back to that version.</p>` : ''}
    ${nothing ? '<p>GitHub already has everything. Nothing to push.</p>' : `<ul class="gh-counts">
      <li><b>${p.added}</b> added</li><li><b>${p.changed}</b> changed</li><li><b>${p.removed}</b> removed</li><li class="gh-dim">${p.unchanged} unchanged</li><li class="gh-dim">${mb(p.bytes)} to read</li></ul>`}
    ${p.githubAhead && !c ? '<p class="gh-dim">GitHub has commits that aren’t from this page. They are kept; the push builds on top of them.</p>' : ''}
    ${p.existing ? `<p class="gh-dim">${plural(p.existing, 'file')} already in the repository share a path with this project. Identical ones are left alone, the rest are replaced.</p>` : ''}
    ${c ? `<div class="gh-conflict"><p><b>${plural(c, 'file')} also changed on GitHub</b> since the last push:</p>
      <ul>${p.conflicts.slice(0, 8).map(x => `<li><code>${esc(x)}</code></li>`).join('')}${c > 8 ? `<li>and ${c - 8} more</li>` : ''}</ul>
      <fieldset class="gh-choice"><legend class="sr-only">How to push</legend>
        <label><input type="radio" name="ghmode" value="review" checked> Push to a new branch and open a pull request to review</label>
        <label><input type="radio" name="ghmode" value="overwrite"> Overwrite them on <code>${esc(s.branch)}</code></label></fieldset></div>` : ''}
    ${nothing ? '<button class="btn ghost" type="button" data-act="plan">Check again</button>' : `
    <label class="gh-msg">Commit message <input name="ghmsg" placeholder="${esc(subject(p))}" maxlength="500" autocomplete="off">
      <small>Leave empty to use this. The version’s full request is added below it.</small></label>
    <div class="gh-opts">
      <label class="gh-check"><input type="checkbox" name="ghtag" checked> Tag it on GitHub as <code>websim-v${p.version}</code></label>
      <label class="gh-check"><input type="checkbox" name="ghrelease"> Also create a GitHub Release</label>
    </div>
    <div class="gh-row"><button class="btn" type="button" data-act="push">Push to GitHub</button><button class="btn ghost" type="button" data-act="plan">Check again</button></div>`}
  </div>`;
}

function history(s) {
  return `<section class="gh-card"><h2>History</h2><ul class="gh-history">${s.history.map(h => `<li>
    <a href="${esc(h.url)}" target="_blank" rel="noopener">Websim v${h.version} → <code>${esc(h.target)}</code>${h.mode === 'review' ? ' (review branch)' : ''}</a>
    <span class="gh-dim">${h.commit ? `<code>${esc(h.commit.slice(0, 7))}</code> · ` : ''}${h.startedBy ? `@${esc(h.startedBy)} · ` : ''}${when(h.at)}</span>
    <span class="gh-dim gh-sub">${totals(h)}${h.tag ? ` · tag <code>${esc(h.tag)}</code>` : ''}${h.release ? ` · <a href="${esc(h.release)}" target="_blank" rel="noopener">release</a>` : ''}</span>
    ${h.notes.length ? `<span class="gh-warn gh-sub">${h.notes.map(esc).join(' · ')}</span>` : ''}</li>`).join('')}</ul>
    ${stepLog(s.job)}</section>`;
}

function versionPicker(s) {
  if (!versions) return '<p class="gh-dim">Loading versions…</p>';
  const list = [...versions.versions];
  if (s.job?.reconnectFailure && !list.some(v => v.version === s.job.version)) list.push({ version: s.job.version, prompt: 'Interrupted push' });
  if (!list.length) return '';
  const opt = v => `<option value="${v.version}"${v.version === chosen ? ' selected' : ''}>v${v.version}${v.version === versions.newest ? ' · newest' : ''}${v.version === versions.current ? ' · current' : ''}${v.draft ? ' · draft' : ''}${v.version === s.lastVersion ? ' · last pushed' : ''} — ${esc(firstLine(v.prompt, 70) || when(v.at))}</option>`;
  return `<label class="gh-msg">Websim version <select name="ghversion">${list.map(opt).join('')}</select></label>`;
}
const firstLine = (t, n) => { const l = String(t || '').trim().split('\n')[0]; return l.length > n ? l.slice(0, n - 1) + '…' : l; };
function subject(p) { const l = firstLine(p.prompt, 60); return `Websim v${p.version}${l ? ': ' + l : ''}`; }
function eta(j) {
  if (!pushing || !progress.rate || !j?.leftBytes) return '';
  const s = j.leftBytes / progress.rate;
  return ` · ${s < 60 ? 'less than a minute' : `about ${Math.round(s / 60)} min`} left`;
}
function totals(h) {
  const via = Object.entries(h.via || {}).filter(([, n]) => n);
  const how = { browser: 'read in the browser', server: 'read on the server', reused: 'reused from an earlier attempt' };
  const t = h.ms >= 60000 ? `${Math.floor(h.ms / 60000)} min ${Math.round(h.ms % 60000 / 1000)} s` : h.ms ? `${Math.max(1, Math.round(h.ms / 1000))} s` : '';
  return [plural(h.total, 'file'), h.bytesTotal ? mb(h.bytesTotal) : '', t, via.length ? via.map(([k, n]) => `${n} ${how[k] || k}`).join(', ') : ''].filter(Boolean).join(' · ');
}
function stepLog(j) {
  if (!j?.log?.length) return '';
  return `<details class="gh-log"><summary>Step log of the latest push</summary><table class="db"><thead><tr><th>Step</th><th>How</th><th>Files</th><th>Uploaded</th><th>Size</th><th>Time</th><th title="One file per batch re-read by the server and compared">Spot check</th></tr></thead><tbody>
    ${j.log.map(l => `<tr><td class="num">${l.n}</td><td>${esc(l.how)}</td><td class="num">${l.files}</td><td class="num">${l.sent}</td><td class="num">${mb(l.bytes || 0)}</td><td class="num">${(l.ms / 1000).toFixed(1)} s</td><td>${l.how !== 'browser' ? '' : l.checked ? 'matched' : 'not possible here'}</td></tr>`).join('')}</tbody></table></details>`;
}
async function loadVersions() {
  try {
    versions = await call('versions');
    const isInterrupted = st.job?.reconnectFailure && chosen === st.job.version;
    if (!pinned || (!isInterrupted && !versions.versions.some(v => v.version === chosen))) {
      chosen = versions.newest;
      pinned = false;
    }
  }
  catch { versions = { versions: [] }; }
  loadingVersions = false;
  render();
}

// ---------------------------------------------------------------- actions
function say(html) { note = html; render(); }
function fail(err) { say(`<span class="gh-error">${esc(err.message)}</span>`); }

async function connected({ login, repositoryWarning }) {
  reconnecting = false; editRepo = false; plan = null; versions = null; pinned = false;
  await refresh();
  say(`Connected as @${esc(login)}.${repositoryWarning ? ` <span class="gh-warn">${esc(repositoryWarning)}</span>` : ''}`);
}

async function runPush(start) {
  pushing = true; note = ''; progress = {};
  addEventListener('beforeunload', guard);
  try {
    if (start) {
      const r = await call('push/start', start);
      if (r.upToDate) { pushing = false; plan = { ...r.summary }; say('GitHub already has everything. Nothing to push.'); return; }
      if (r.done) return finished(r.job);   // everything was reused from an earlier attempt
      st.job = r.job;
    }
    render();
    const r = await drive({
      call, projectId: st.projectId, alive: live,
      report: x => { if (x.job) st.job = x.job; Object.assign(progress, x); render(); },
    });
    if (r?.done) return finished(r.job);
  } catch (err) {
    pushing = false; plan = null;
    await refresh();
    if (err.data?.conflicts) { plan = { ...err.data.summary }; render(); }
    if (!st?.needsReconnect) fail(err);
  } finally { pushing = false; removeEventListener('beforeunload', guard); }
}
async function finished(j) {
  plan = null; pushing = false; versions = null; await refresh();
  say(`Pushed Websim v${j.version}. <a href="${esc(j.url)}" target="_blank" rel="noopener">${j.mode === 'review' ? 'Open the pull request' : 'View the commit'} ↗</a>${j.tag ? ` Tagged <code>${esc(j.tag)}</code>.` : ''}${j.release ? ` <a href="${esc(j.release)}" target="_blank" rel="noopener">Release</a>.` : ''}${j.notes?.length ? `<br><span class="gh-warn">${j.notes.map(esc).join(' · ')}</span>` : ''}`);
}
const guard = e => { e.preventDefault(); e.returnValue = ''; };

async function startDevice() {
  try {
    device = await call('device/start', {}); render();
    let interval = device.interval || 5;
    const until = Date.now() + device.expiresIn * 1000;
    while (device && Date.now() < until) {
      await sleep(interval * 1000);
      if (!device) return;
      const r = await call('device/poll', {});
      if (r.interval) interval = r.interval;
      if (r.connected) { device = null; await connected(r); return; }
    }
    if (device) { device = null; say('The sign-in code expired. Try again.'); }
  } catch (err) { device = null; fail(err); }
}

async function loadRepos(form) {
  try {
    const { repos } = await call('repos');
    const list = form.querySelector('#ghRepos');
    if (list) list.innerHTML = repos.map(r => `<option value="${esc(r.name)}">${r.private ? 'private' : 'public'}</option>`).join('');
  } catch {}
}

function syncChoice(form) {
  const create = form.querySelector('[name=create]:checked')?.value === '1';
  form.querySelector('.gh-when-create').hidden = !create;
  form.querySelector('.gh-when-existing').hidden = create;
}

document.addEventListener('click', async e => {
  if (!panel?.contains(e.target)) return;
  const act = e.target.closest('[data-act]')?.dataset.act;
  if (!act) return;
  note = '';
  try {
    if (act === 'device') startDevice();
    if (act === 'reconnect') { reconnecting = true; render(); }
    if (act === 'cancel-reconnect') { reconnecting = false; render(); }
    if (act === 'device-cancel') { device = null; render(); }
    if (act === 'copy') { await navigator.clipboard?.writeText(device.userCode); e.target.textContent = 'Copied'; }
    if (act === 'disconnect') {
      if (!confirm('Disconnect GitHub? The stored token is deleted from this project.')) return;
      const settings = st.tokenKind === 'device' ? 'applications' : 'personal-access-tokens';
      await call('disconnect', {}); await refresh();
      say(`Disconnected. To revoke access completely, remove it in <a href="https://github.com/settings/${settings}" target="_blank" rel="noopener">GitHub settings</a>.`);
    }
    if (act === 'edit-repo') { editRepo = true; render(); }
    if (act === 'cancel-repo') { editRepo = false; render(); }
    if (act === 'plan' || act === 'retry-version') {
      if (act === 'retry-version') { chosen = st.job.version; pinned = true; }
      plan = { loading: true }; render();
      await loadVersions();   // a builder may have saved a new version since the page opened
      plan = { loading: true }; render();
      try { plan = await call('plan', { version: chosen }); } catch (err) { plan = null; throw err; }
      render();
    }
    if (act === 'push') {
      const mode = panel.querySelector('[name=ghmode]:checked')?.value;
      const message = panel.querySelector('[name=ghmsg]')?.value.trim();
      const tag = !!panel.querySelector('[name=ghtag]')?.checked, release = !!panel.querySelector('[name=ghrelease]')?.checked;
      runPush({ version: plan.version, message, mode: mode === 'review' ? 'review' : 'main', overwrite: mode === 'overwrite', tag, release });
    }
    if (act === 'resume') runPush(null);
    if (act === 'cancel-push') {
      if (!confirm('Cancel this push? Nothing is changed on GitHub until a push finishes.')) return;
      await call('push/cancel', {}); pushing = false; plan = null; await refresh();
    }
  } catch (err) {
    if (err.data?.code === 'github_reconnect') await refresh();
    else fail(err);
  }
});

document.addEventListener('change', e => {
  if (e.target.name === 'ghversion' && panel?.contains(e.target)) { chosen = +e.target.value; pinned = chosen !== versions?.newest; plan = null; render(); return; }
  const f = e.target.closest('[data-form=repo]');
  if (f && panel?.contains(f) && e.target.name === 'create') syncChoice(f);
});

document.addEventListener('submit', async e => {
  const form = e.target.closest('[data-form]');
  if (!form || !panel?.contains(form)) return;
  e.preventDefault();
  const btn = form.querySelector('[type=submit]');
  btn.disabled = true; note = '';
  try {
    if (form.dataset.form === 'client') { await call('client', { clientId: form.querySelector('[name=clientId]').value.trim() }); await refresh(); say('Saved. You can now sign in with GitHub.'); }
    if (form.dataset.form === 'token') { const r = await call('token', { token: form.querySelector('[name=token]').value.trim() }); await connected(r); }
    if (form.dataset.form === 'repo') {
      const f = n => form.querySelector(`[name="${n}"]`);
      const create = form.querySelector('[name=create]:checked')?.value === '1';
      const r = await call('repo', { create, name: f('name').value.trim(), private: f('private').checked, repo: f('repo').value.trim(), branch: f('branch').value.trim(), folder: f('folder').value.trim(), excludes: f('excludes').value });
      editRepo = false; plan = null; await refresh(); say(`Using <b>${esc(r.repo)}</b>, branch <code>${esc(r.branch)}</code>.`);
    }
  } catch (err) { btn.disabled = false; fail(err); }
});

// First render of the repo form (no repository yet) needs its toggle and repo list.
new MutationObserver(() => {
  const f = panel?.querySelector('[data-form=repo]:not([data-ready])');
  if (f) { f.dataset.ready = '1'; syncChoice(f); loadRepos(f); }
}).observe(document.body, { childList: true, subtree: true });
