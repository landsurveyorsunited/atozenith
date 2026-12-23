// server.js: A to Zenith · Surface Control backend (Websim Workers runtime).
// Passport sign-in: POST/DELETE /api/passport/session. Other /api routes answer 404.
// Websim strips Set-Cookie, so the session is a random handle the SDK keeps in
// sessionStorage; pages send it as "Authorization: Bearer <handle>".

export const schema = [
  "CREATE TABLE IF NOT EXISTS traffic_salts (day TEXT PRIMARY KEY, salt TEXT NOT NULL);",
  "CREATE TABLE IF NOT EXISTS traffic_hits (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, visitor TEXT NOT NULL, path TEXT NOT NULL, referrer TEXT NOT NULL, country TEXT);",
  "CREATE INDEX IF NOT EXISTS traffic_hits_at ON traffic_hits (at);",
  "CREATE TABLE IF NOT EXISTS traffic_live (visitor TEXT PRIMARY KEY, last_seen INTEGER NOT NULL, path TEXT NOT NULL, country TEXT, city TEXT, lat REAL, lon REAL);",
  "CREATE INDEX IF NOT EXISTS traffic_live_seen ON traffic_live (last_seen);",
  "CREATE TABLE IF NOT EXISTS passport_sessions (handle_hash TEXT PRIMARY KEY, passport_id TEXT NOT NULL, holder TEXT NOT NULL, expires_at INTEGER NOT NULL);",
  "CREATE TABLE IF NOT EXISTS passport_tools (slug TEXT PRIMARY KEY, name TEXT NOT NULL, source_id TEXT NOT NULL, source_version INTEGER NOT NULL, status TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);",
  "CREATE TABLE IF NOT EXISTS passport_tool_files (slug TEXT NOT NULL, path TEXT NOT NULL, blob_url TEXT NOT NULL, content_type TEXT NOT NULL, size INTEGER NOT NULL, PRIMARY KEY (slug, path));",
  "CREATE TABLE IF NOT EXISTS passport_tool_links (slug TEXT PRIMARY KEY, satellite_id TEXT, mode TEXT NOT NULL DEFAULT 'copy', embed_url TEXT, sort INTEGER NOT NULL DEFAULT 0);",
  "CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);",
  "CREATE TABLE IF NOT EXISTS passport_holders (passport_id TEXT PRIMARY KEY, display_name TEXT NOT NULL DEFAULT '', avatar_url TEXT, first_seen INTEGER NOT NULL, last_seen INTEGER NOT NULL, sign_ins INTEGER NOT NULL DEFAULT 0, blocked INTEGER NOT NULL DEFAULT 0, app_admin INTEGER NOT NULL DEFAULT 0);",
  "CREATE INDEX IF NOT EXISTS passport_holders_seen ON passport_holders (last_seen);",
  "CREATE INDEX IF NOT EXISTS passport_sessions_holder ON passport_sessions (passport_id);",
  // ---- GitHub sync (Admin → GitHub). One connection row; the token never leaves the backend. ----
  "CREATE TABLE IF NOT EXISTS github_sync (id INTEGER PRIMARY KEY CHECK (id = 1), token TEXT, token_kind TEXT, login TEXT, scopes TEXT, connected_by TEXT, client_id TEXT, device_code TEXT, device_expires INTEGER, repo TEXT, branch TEXT, folder TEXT, excludes TEXT, last_commit TEXT, last_version INTEGER, updated_at INTEGER);",
  "CREATE TABLE IF NOT EXISTS github_job_extra (job_id INTEGER PRIMARY KEY, opts TEXT NOT NULL);",
  "CREATE TABLE IF NOT EXISTS github_files (path TEXT PRIMARY KEY, bucket_key TEXT NOT NULL, sha TEXT NOT NULL);",
  "CREATE TABLE IF NOT EXISTS github_jobs (id INTEGER PRIMARY KEY AUTOINCREMENT, version INTEGER NOT NULL, mode TEXT NOT NULL, target TEXT NOT NULL, repo TEXT NOT NULL, base_commit TEXT NOT NULL, base_tree TEXT NOT NULL, tree TEXT NOT NULL, todo TEXT NOT NULL, done TEXT NOT NULL, drops TEXT NOT NULL, files_total INTEGER NOT NULL, bytes_total INTEGER NOT NULL, steps INTEGER NOT NULL DEFAULT 0, message TEXT NOT NULL, status TEXT NOT NULL, error TEXT, commit_sha TEXT, url TEXT, started_by TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL);",
  // Visitor submissions (contact, directory, jobs, mentorship, events). Listed publicly only after the admin approves.
  "CREATE TABLE IF NOT EXISTS submissions (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, data TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', who TEXT NOT NULL, created_at INTEGER NOT NULL, reviewed_at INTEGER);",
  "CREATE INDEX IF NOT EXISTS submissions_kind ON submissions (kind, status, created_at);",
].join("\n");

const PASSPORT = {
  issuer: "https://pw78a4iw00bqrlgw5pry.c.websim.com",
  token: "https://pw78a4iw00bqrlgw5pry.c.websim.com/api/azp/v1/token",
  jwks: "https://pw78a4iw00bqrlgw5pry.c.websim.com/api/azp/v1/jwks",
  clientId: "azp_surface_control",
  redirectUri: "https://landsurveyors.on.websim.com/passport",
  sessionMs: 14 * 86400e3,
};
const SECURE_HEADERS = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "cache-control": "no-store",
};
const enc = new TextEncoder(), dec = new TextDecoder();
const b64u = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const sha256 = async (s) => b64u(await crypto.subtle.digest("SHA-256", enc.encode(s)));
const json = (body, status = 200) => Response.json(body, { status, headers: SECURE_HEADERS });

async function verifyIdToken(idToken, nonce) {
  const [h, p, sig] = String(idToken).split(".");
  const header = JSON.parse(dec.decode(unb64u(h)));
  const { keys } = await (await fetch(PASSPORT.jwks)).json();
  const jwk = keys.find((k) => k.kid === header.kid);
  if (!jwk || header.alg !== "ES256") throw new Error("unknown signing key");
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, unb64u(sig), enc.encode(h + "." + p));
  if (!ok) throw new Error("bad signature");
  const c = JSON.parse(dec.decode(unb64u(p)));
  if (c.iss !== PASSPORT.issuer || c.aud !== PASSPORT.clientId || c.exp * 1000 < Date.now() || c.nonce !== nonce) throw new Error("bad claims");
  return c;
}

// The signed-in holder for a request, or null. Use in protected routes.
// The handle comes in "x-passport-handle": the platform reads Authorization as a JWT and
// rejects a random handle before this code runs, so pages send the handle in this header.
export function passportHandle(request) {
  const raw = request.headers.get("x-passport-handle") || (request.headers.get("authorization") || "").replace(/^Bearer /, "");
  const m = /^([\w-]{20,})$/.exec(raw);
  return m ? m[1] : null;
}

export async function passportUser(request, env) {
  const handle = passportHandle(request);
  if (!handle) return null;
  const row = await env.DB.prepare("SELECT s.holder, s.expires_at, h.blocked FROM passport_sessions s LEFT JOIN passport_holders h ON h.passport_id = s.passport_id WHERE s.handle_hash = ?").bind(await sha256(handle)).first();
  return row && row.expires_at > Date.now() && !row.blocked ? JSON.parse(row.holder) : null;
}

export async function handlePassport(request, env) {
  if (new URL(request.url).pathname !== "/api/passport/session") return null;
  if (request.method === "DELETE") { // sign out of A to Zenith · Surface Control only
    const handle = passportHandle(request);
    if (handle) await env.DB.prepare("DELETE FROM passport_sessions WHERE handle_hash = ?").bind(await sha256(handle)).run();
    return new Response(null, { status: 204, headers: SECURE_HEADERS });
  }
  if (request.method !== "POST" || !(request.headers.get("content-type") || "").includes("application/json")) return json({ error: "invalid_request" }, 400);
  const { code, code_verifier, redirect_uri, nonce } = await request.json().catch(() => ({}));
  if (!code || !code_verifier || !nonce || redirect_uri !== PASSPORT.redirectUri) return json({ error: "invalid_request" }, 400);
  let tok;
  try {
    const r = await fetch(PASSPORT.token, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "authorization_code", code, code_verifier, client_id: PASSPORT.clientId, redirect_uri }),
    });
    tok = await r.json();
    if (!r.ok) return json({ error: tok.error || "invalid_grant" }, 401);
  } catch {
    return json({ error: "passport_unavailable" }, 502);
  }
  let c;
  try { c = await verifyIdToken(tok.id_token, nonce); } catch { return json({ error: "invalid_token" }, 401); }
  const holder = { passport_id: c.passport_id, display_name: c.display_name, avatar_url: c.avatar_url ?? null, roles: c.roles ?? [], app_roles: c.app_roles ?? [], scope: String(tok.scope || "").split(" ").filter(Boolean) };
  const blocked = await env.DB.prepare("SELECT blocked FROM passport_holders WHERE passport_id = ?").bind(holder.passport_id).first("blocked");
  if (blocked) return json({ error: "blocked" }, 403);
  const now = Date.now();
  await env.DB.prepare("INSERT INTO passport_holders (passport_id, display_name, avatar_url, first_seen, last_seen, sign_ins) VALUES (?,?,?,?,?,1) ON CONFLICT(passport_id) DO UPDATE SET display_name = excluded.display_name, avatar_url = excluded.avatar_url, last_seen = excluded.last_seen, sign_ins = sign_ins + 1")
    .bind(holder.passport_id, String(holder.display_name || "").slice(0, 80), holder.avatar_url, now, now).run();
  const handle = b64u(crypto.getRandomValues(new Uint8Array(32)));
  const expires = Date.now() + PASSPORT.sessionMs;
  await env.DB.prepare("INSERT INTO passport_sessions (handle_hash, passport_id, holder, expires_at) VALUES (?,?,?,?)").bind(await sha256(handle), holder.passport_id, JSON.stringify(holder), expires).run();
  await env.DB.prepare("DELETE FROM passport_sessions WHERE expires_at < ?").bind(Date.now()).run();
  return json({ claims: holder, handle, expires_at: Math.floor(expires / 1000) });
}

// --- Admin section -------------------------------------------------------
// Every /api/admin/* route is checked here, on the server. The page hides the
// admin button for other people, but that alone protects nothing.
const ADMIN_USERNAME = "atozenith";

export function isAdmin(request) {
  return request.headers.get("x-websim-username") === ADMIN_USERNAME &&
    request.headers.get("x-websim-user-is-anonymous") !== "true";
}

export async function handleAdmin(request, env) {
  const path = new URL(request.url).pathname;
  if (!path.startsWith("/api/admin/")) return null;
  if (!(await adminAccess(request, env))) return json({ error: "forbidden" }, 403);
  if (path === "/api/admin/traffic/live" && request.method === "GET") return trafficLive(env);
  if (path === "/api/admin/traffic/summary" && request.method === "GET") return trafficSummary(env, new URL(request.url).searchParams.get("range"));
  if (path.startsWith("/api/admin/submissions")) { const r = await adminSubmissions(request, env, path); if (r) return r; }
  if (path === "/api/admin/whoami" && request.method === "GET") return json({ username: ADMIN_USERNAME });
  if (path === "/api/admin/projects" && request.method === "GET") return listProjects(env);
  if (path === "/api/admin/projects/browse" && request.method === "GET") return browseProjects();
  if (path === "/api/admin/projects/resolve" && request.method === "POST") return resolveProject(await readJson(request));
  if (path === "/api/admin/projects/ingest" && request.method === "POST") return ingestStep(env, await readJson(request));
  if (path === "/api/admin/projects/file" && request.method === "PUT") return ingestFile(env, request);
  if (path === "/api/admin/passport/status" && request.method === "GET") return passportStatus(env);
  if (path === "/api/admin/passport/users" && request.method === "GET") return listHolders(env);
  if (path === "/api/admin/settings" && request.method === "PATCH") return saveSettings(env, await readJson(request));
  const holderRoute = /^\/api\/admin\/passport\/users\/([\w-]{4,80})\/(revoke|block|admin)$/.exec(path);
  if (holderRoute && request.method === "POST") return holderAction(env, holderRoute[1], holderRoute[2], await readJson(request));
  const one = /^\/api\/admin\/projects\/([a-z0-9-]{3,40})$/.exec(path);
  if (one && request.method === "DELETE") return deleteProject(env, one[1]);
  if (one && request.method === "PATCH") return patchProject(env, one[1], await readJson(request));
  return json({ error: "not_found" }, 404);
}

// --- Passport tools: copy a Websim project's files into blobs, serve them under /api/passport-tools/ ---
const WEBSIM_API = "https://api.websim.com";
const WEBSIM_REFERER = { Referer: "https://websim.com/" };
const TOOL_RESERVED = new Set(["admin", "api", "passport", "assets", "img", "js", "css", "sdk", "media", "uploads", "tool", "tools", "new", "login", "logout", "signin", "signout", "www", "static", "p", "r", "c", "index", "about", "community", "education", "surveyors", "team", "events", "jobs", "directory", "sitemap", "robots", "manifest"]);
const TOOL_MAX_FILE = 8 * 1024 * 1024;
const TOOL_BATCH = 10;
const TOOL_SKIP = new Set(["server.js"]);
const MIME = { html: "text/html; charset=utf-8", htm: "text/html; charset=utf-8", css: "text/css; charset=utf-8", js: "text/javascript; charset=utf-8", mjs: "text/javascript; charset=utf-8", jsx: "text/javascript; charset=utf-8", json: "application/json", webmanifest: "application/manifest+json", svg: "image/svg+xml", xml: "application/xml", txt: "text/plain; charset=utf-8", md: "text/markdown; charset=utf-8", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", avif: "image/avif", ico: "image/x-icon", mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", mp4: "video/mp4", webm: "video/webm", woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf" };
const mimeFor = (path, fallback) => MIME[(path.split(".").pop() || "").toLowerCase()] || fallback || "application/octet-stream";
const readJson = async (request) => (await request.json().catch(() => null)) || {};
const slugify = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40).replace(/-+$/, "");

function slugProblem(slug) {
  if (typeof slug !== "string" || slug.length < 3 || slug.length > 40 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) return "invalid";
  return TOOL_RESERVED.has(slug) ? "reserved" : null;
}

// Root-relative links would escape the tool's folder, so point them back into it.
function rewriteRoots(text, slug) {
  const base = "/api/passport-tools/" + slug + "/";
  return text
    .replace(/((?:href|src|action|poster)\s*=\s*["'])\/(?!\/)/gi, "$1" + base)
    .replace(/(url\(\s*["']?)\/(?!\/)/gi, "$1" + base);
}

async function listProjects(env) {
  const { results } = await env.DB.prepare("SELECT t.slug, t.name, t.source_id, t.source_version, t.status, t.updated_at, l.satellite_id, l.mode, l.embed_url, l.sort, (SELECT COUNT(*) FROM passport_tool_files f WHERE f.slug = t.slug) AS files FROM passport_tools t LEFT JOIN passport_tool_links l ON l.slug = t.slug ORDER BY l.sort, t.updated_at DESC").all();
  return json({ tools: results });
}

// Projects of the admin's own account, for the Browse list. Read from the Worker (JSON works here).
async function browseProjects() {
  const r = await fetch(WEBSIM_API + "/api/v1/users/" + ADMIN_USERNAME + "/projects?first=60", { headers: WEBSIM_REFERER });
  if (!r.ok) return json({ error: "browse_unavailable" }, 502);
  const body = await r.json();
  const projects = (body.projects?.data || []).map(({ project, site }) => ({
    id: project.id, title: project.title, slug: project.slug, version: project.current_version,
    visibility: project.visibility, site_id: site?.id || null,
  }));
  return json({ projects });
}

// Edit a tool's slot, mode, order or name. A new slug is made by re-syncing under that slug.
async function patchProject(env, slug, b) {
  const row = await env.DB.prepare("SELECT slug FROM passport_tools WHERE slug = ?").bind(slug).first();
  if (!row) return json({ error: "not_found" }, 404);
  if ("name" in b) {
    const name = String(b.name || "").trim().slice(0, 80);
    if (!name) return json({ error: "bad_request" }, 400);
    await env.DB.prepare("UPDATE passport_tools SET name = ?, updated_at = ? WHERE slug = ?").bind(name, Date.now(), slug).run();
  }
  const link = await env.DB.prepare("SELECT slug FROM passport_tool_links WHERE slug = ?").bind(slug).first();
  if (!link) await env.DB.prepare("INSERT INTO passport_tool_links (slug) VALUES (?)").bind(slug).run();
  if ("satellite_id" in b) {
    const sat = b.satellite_id == null || b.satellite_id === "" ? null : String(b.satellite_id).slice(0, 40);
    await env.DB.prepare("UPDATE passport_tool_links SET satellite_id = ? WHERE slug = ?").bind(sat, slug).run();
  }
  if ("mode" in b) {
    if (b.mode !== "copy" && b.mode !== "embed") return json({ error: "bad_mode" }, 400);
    await env.DB.prepare("UPDATE passport_tool_links SET mode = ? WHERE slug = ?").bind(b.mode, slug).run();
  }
  if ("sort" in b) await env.DB.prepare("UPDATE passport_tool_links SET sort = ? WHERE slug = ?").bind(Math.trunc(Number(b.sort) || 0), slug).run();
  return json({ ok: true });
}

async function resolveProject(body) {
  const input = String(body.input || "").trim();
  const m = /\/p\/([A-Za-z0-9]{8,})/.exec(input);
  const id = m ? m[1] : /^[A-Za-z0-9]{8,}$/.test(input) ? input : null;
  if (!id) return json({ error: "bad_input" }, 400);
  const p = await fetch(WEBSIM_API + "/api/v1/projects/" + id, { headers: WEBSIM_REFERER });
  if (!p.ok) return json({ error: "project_not_found" }, 404);
  const { project, site } = await p.json();
  const a = await fetch(WEBSIM_API + "/api/v1/projects/" + id + "/revisions/" + project.current_version + "/assets", { headers: WEBSIM_REFERER });
  if (!a.ok) return json({ error: "assets_unavailable" }, 502);
  const { assets } = await a.json();
  const files = assets
    .filter((x) => x.state === "done" && !TOOL_SKIP.has(x.path) && !x.path.startsWith("tmp/") && !/(^|\/)\.[^/]*$/.test(x.path))
    .map((x) => ({ path: x.path, size: x.size, content_type: x.content_type }));
  const has_backend = assets.some((x) => x.path === "server.js");
  return json({
    id: project.id, title: project.title, version: project.current_version,
    suggested_slug: slugify(project.slug || project.title), files, has_backend,
    thumbnail_url: site.id ? "https://images.websim.com/v1/site/" + site.id + "/600" : null,
    embed_url: site.link_url || site.url || null,
  });
}

async function ingestStep(env, b) {
  if (b.step === "start") return ingestStart(env, b);
  if (b.step === "finish") {
    const slug = String(b.slug || "");
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM passport_tool_files WHERE slug = ?").bind(slug).first("n");
    const mode = await env.DB.prepare("SELECT mode FROM passport_tool_links WHERE slug = ?").bind(slug).first("mode");
    if (!n && mode !== "embed") return json({ error: "no_files" }, 409);
    await env.DB.prepare("UPDATE passport_tools SET status = 'live', updated_at = ? WHERE slug = ? AND status = 'ingesting'").bind(Date.now(), slug).run();
    return json({ ok: true, files: n });
  }
  return json({ error: "bad_step" }, 400);
}

async function ingestStart(env, b) {
  const slug = String(b.slug || "");
  const bad = slugProblem(slug);
  if (bad) return json({ error: "bad_slug", reason: bad }, 400);
  const name = String(b.name || "").trim().slice(0, 80);
  const sourceId = String(b.source_id || "");
  const version = Number(b.version);
  if (!name || !/^[A-Za-z0-9]{8,}$/.test(sourceId) || !Number.isInteger(version)) return json({ error: "bad_request" }, 400);
  const row = await env.DB.prepare("SELECT source_id FROM passport_tools WHERE slug = ?").bind(slug).first();
  if (row && row.source_id !== sourceId) return json({ error: "slug_taken" }, 409);
  const now = Date.now();
  const mode = b.mode === "embed" ? "embed" : "copy";
  const satellite = b.satellite_id ? String(b.satellite_id).slice(0, 40) : null;
  const embedUrl = mode === "embed" && /^https:\/\//.test(String(b.embed_url || "")) ? String(b.embed_url).slice(0, 300) : null;
  if (mode === "embed" && !embedUrl) return json({ error: "bad_request" }, 400);
  await env.DB.prepare("INSERT INTO passport_tool_links (slug, satellite_id, mode, embed_url) VALUES (?,?,?,?) ON CONFLICT(slug) DO UPDATE SET satellite_id = excluded.satellite_id, mode = excluded.mode, embed_url = excluded.embed_url")
    .bind(slug, satellite, mode, embedUrl).run();
  await env.DB.prepare("DELETE FROM passport_tool_files WHERE slug = ?").bind(slug).run();
  await env.DB.prepare("INSERT INTO passport_tools (slug, name, source_id, source_version, status, created_at, updated_at) VALUES (?,?,?,?,'ingesting',?,?) ON CONFLICT(slug) DO UPDATE SET name = excluded.name, source_version = excluded.source_version, status = 'ingesting', updated_at = excluded.updated_at")
    .bind(slug, name, sourceId, version, now, now).run();
  return json({ ok: true });
}

// The browser downloads each file from Websim and PUTs its bytes here (one file per request).
async function ingestFile(env, request) {
  const q = new URL(request.url).searchParams;
  const slug = q.get("slug") || "";
  const path = q.get("path") || "";
  if (!path || path.length > 300 || path.startsWith("/") || path.split("/").includes("..") || TOOL_SKIP.has(path)) return json({ error: "bad_path" }, 400);
  const row = await env.DB.prepare("SELECT slug FROM passport_tools WHERE slug = ? AND status = 'ingesting'").bind(slug).first();
  if (!row) return json({ error: "not_started" }, 409);
  let bytes = await request.arrayBuffer();
  if (bytes.byteLength > TOOL_MAX_FILE) return json({ error: "too_big" }, 413);
  const type = mimeFor(path, (request.headers.get("content-type") || "").split(";")[0]);
  if (/\.(html?|css)$/i.test(path)) bytes = new TextEncoder().encode(rewriteRoots(new TextDecoder().decode(bytes), slug));
  const { url } = await env.BLOB.put("passport-tools/" + slug + "/" + path, bytes, { contentType: type });
  await env.DB.prepare("INSERT OR REPLACE INTO passport_tool_files (slug, path, blob_url, content_type, size) VALUES (?,?,?,?,?)")
    .bind(slug, path, url, type, bytes.byteLength).run();
  return json({ ok: true, size: bytes.byteLength });
}

async function deleteProject(env, slug) {
  await env.DB.prepare("DELETE FROM passport_tool_files WHERE slug = ?").bind(slug).run();
  await env.DB.prepare("DELETE FROM passport_tool_links WHERE slug = ?").bind(slug).run();
  await env.DB.prepare("DELETE FROM passport_tools WHERE slug = ?").bind(slug).run();
  return new Response(null, { status: 204, headers: SECURE_HEADERS });
}

// --- Passport admin: integration status, holders, settings ---------------
// The admin's Passport tab reads these. /api/config is the public part.
const PASSPORT_SDK = "https://pw78a4iw00bqrlgw5pry.c.websim.com/sdk/passport.js";
const CORNER_MODES = ["passport", "websim", "hidden"];

async function getSettings(env) {
  const { results } = await env.DB.prepare("SELECT key, value FROM settings").all();
  const s = {};
  for (const r of results) s[r.key] = r.value;
  return {
    cornerButtonMode: CORNER_MODES.includes(s.cornerButtonMode) ? s.cornerButtonMode : null,
    requirePassportForTools: s.requirePassportForTools === "1",
  };
}

// Public: the settings every visitor's page reads.
async function handleConfig(request, env) {
  if (new URL(request.url).pathname !== "/api/config") return null;
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  return json(await getSettings(env));
}

async function passportStatus(env) {
  const sdk = await fetch(PASSPORT_SDK, { method: "HEAD" }).then((r) => ({ ok: r.ok, status: r.status })).catch(() => ({ ok: false, status: 0 }));
  const jwks = await fetch(PASSPORT.jwks).then((r) => r.json().then((b) => ({ ok: r.ok && Array.isArray(b.keys), keys: Array.isArray(b.keys) ? b.keys.length : 0 }))).catch(() => ({ ok: false, keys: 0 }));
  return json({ client_id: PASSPORT.clientId, redirect_uri: PASSPORT.redirectUri, issuer: PASSPORT.issuer, sdk, jwks, settings: await getSettings(env) });
}

async function listHolders(env) {
  const { results } = await env.DB.prepare("SELECT h.passport_id, h.display_name, h.avatar_url, h.first_seen, h.last_seen, h.sign_ins, h.blocked, h.app_admin, (SELECT COUNT(*) FROM passport_sessions s WHERE s.passport_id = h.passport_id AND s.expires_at > ?) AS sessions FROM passport_holders h ORDER BY h.last_seen DESC LIMIT 200").bind(Date.now()).all();
  return json({ users: results.map((u) => ({ ...u, blocked: !!u.blocked, app_admin: !!u.app_admin })) });
}

// revoke: sign the holder out of this app everywhere. block: also refuse future sign-ins.
// admin: let the holder use /api/admin/* with their Passport session.
async function holderAction(env, id, action, b) {
  const row = await env.DB.prepare("SELECT passport_id FROM passport_holders WHERE passport_id = ?").bind(id).first();
  if (!row) return json({ error: "not_found" }, 404);
  if (action === "revoke") {
    await env.DB.prepare("DELETE FROM passport_sessions WHERE passport_id = ?").bind(id).run();
    return json({ ok: true });
  }
  if (typeof b.value !== "boolean") return json({ error: "bad_request" }, 400);
  const column = action === "block" ? "blocked" : "app_admin";
  await env.DB.prepare("UPDATE passport_holders SET " + column + " = ? WHERE passport_id = ?").bind(b.value ? 1 : 0, id).run();
  if (action === "block" && b.value) await env.DB.prepare("DELETE FROM passport_sessions WHERE passport_id = ?").bind(id).run();
  return json({ ok: true });
}

async function saveSettings(env, b) {
  if ("cornerButtonMode" in b) {
    const mode = b.cornerButtonMode;
    if (mode !== null && !CORNER_MODES.includes(mode)) return json({ error: "bad_request" }, 400);
    await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('cornerButtonMode', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(mode || "").run();
  }
  if ("requirePassportForTools" in b) {
    if (typeof b.requirePassportForTools !== "boolean") return json({ error: "bad_request" }, 400);
    await env.DB.prepare("INSERT INTO settings (key, value) VALUES ('requirePassportForTools', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(b.requirePassportForTools ? "1" : "0").run();
  }
  return json(await getSettings(env));
}

// Who may use /api/admin/*: the websim account, or a Passport holder granted admin.
async function adminAccess(request, env) {
  if (isAdmin(request)) return true;
  const holder = await passportUser(request, env);
  if (!holder) return false;
  return !!(await env.DB.prepare("SELECT app_admin FROM passport_holders WHERE passport_id = ?").bind(holder.passport_id).first("app_admin"));
}

// Public: the live tool list, tool metadata, and the tools' own files.
export async function handleTools(request, env) {
  const url = new URL(request.url);
  if (url.pathname !== "/api/passport-tools" && !url.pathname.startsWith("/api/passport-tools/")) return null;
  if (request.method !== "GET") return json({ error: "method_not_allowed" }, 405);
  const rest = url.pathname.slice("/api/passport-tools".length).replace(/^\//, "");
  if (rest === "") {
    const { results } = await env.DB.prepare("SELECT t.slug, t.name, t.source_version, l.satellite_id, l.mode, l.embed_url, l.sort, (SELECT COUNT(*) FROM passport_tool_files f WHERE f.slug = t.slug AND f.path = '_thumb') AS thumb FROM passport_tools t LEFT JOIN passport_tool_links l ON l.slug = t.slug WHERE t.status = 'live' ORDER BY l.sort, t.name").all();
    return json({ tools: results.map((t) => ({ ...t, thumb: t.thumb > 0 })) });
  }
  const cut = rest.indexOf("/");
  const slug = cut < 0 ? rest : rest.slice(0, cut);
  if (slugProblem(slug)) return json({ error: "not_found" }, 404);
  const tool = await env.DB.prepare("SELECT t.slug, t.name, l.mode, l.embed_url, l.satellite_id FROM passport_tools t LEFT JOIN passport_tool_links l ON l.slug = t.slug WHERE t.slug = ? AND t.status = 'live'").bind(slug).first();
  if (!tool) return json({ error: "not_found" }, 404);
  if (cut < 0) return json(tool);
  if (tool.mode === "embed") return json({ error: "not_found" }, 404);
  let file;
  try { file = decodeURIComponent(rest.slice(cut + 1)); } catch { return json({ error: "not_found" }, 404); }
  if (file === "" || file.endsWith("/")) file += "index.html";
  const row = await env.DB.prepare("SELECT blob_url, content_type FROM passport_tool_files WHERE slug = ? AND path = ?").bind(slug, file).first();
  if (!row) return json({ error: "not_found" }, 404);
  const blob = await fetch(row.blob_url);
  if (!blob.ok) return json({ error: "not_found" }, 404);
  return new Response(blob.body, { headers: { "content-type": row.content_type, "cache-control": "public, max-age=300", "x-content-type-options": "nosniff" } });
}

// --- Traffic: daily-salted identifiers, no raw IPs or user agents stored ---
async function trafficHit(request, env) {
  if (request.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return json({ error: "forbidden" }, 403);
  if (Number(request.headers.get("content-length") || 0) > 2048) return json({ error: "too_big" }, 413);
  const text = await request.text();
  if (text.length > 2048) return json({ error: "too_big" }, 413);
  let b;
  try { b = JSON.parse(text); } catch { return json({ error: "bad_request" }, 400); }
  if (!b || typeof b.path !== "string" || !b.path.startsWith("/") || !["view", "heartbeat"].includes(b.kind)) return json({ error: "bad_request" }, 400);
  const path = b.path.split("?")[0].split("#")[0].slice(0, 240);
  if (path.startsWith("/api/")) return json({ error: "bad_path" }, 400);
  const now = Date.now(), day = new Date(now).toISOString().slice(0, 10);
  let salt = await env.DB.prepare("SELECT salt FROM traffic_salts WHERE day = ?").bind(day).first("salt");
  if (!salt) {
    await env.DB.prepare("INSERT OR IGNORE INTO traffic_salts (day, salt) VALUES (?,?)").bind(day, b64u(crypto.getRandomValues(new Uint8Array(32)))).run();
    salt = await env.DB.prepare("SELECT salt FROM traffic_salts WHERE day = ?").bind(day).first("salt");
    await env.DB.prepare("DELETE FROM traffic_salts WHERE day < ?").bind(day).run();
  }
  const ip = request.headers.get("cf-connecting-ip") || "";
  const fallback = typeof b.tab === "string" ? b.tab.slice(0, 80) : "unknown";
  const visitor = await sha256(salt + "|" + (ip || fallback) + "|" + (request.headers.get("user-agent") || "").slice(0, 512));
  const cf = request.cf || {};
  const code = String(cf.country || request.headers.get("cf-ipcountry") || "").toUpperCase();
  const country = /^[A-Z]{2}$/.test(code) && code !== "XX" ? code : null;
  const coord = (v, max) => v != null && v !== "" && Number.isFinite(Number(v)) && Math.abs(Number(v)) <= max ? Number(Number(v).toFixed(1)) : null;
  const lat = coord(cf.latitude, 90), lon = coord(cf.longitude, 180);
  const city = typeof cf.city === "string" ? cf.city.slice(0, 80) : null;
  let referrer = "";
  try { const u = new URL(b.referrer); if (["https:", "http:"].includes(u.protocol) && u.host !== new URL(request.url).host) referrer = u.hostname.slice(0, 160); } catch {}
  const statements = [
    env.DB.prepare("DELETE FROM traffic_live WHERE last_seen <= ?").bind(now - 60000),
    env.DB.prepare("INSERT INTO traffic_live (visitor, last_seen, path, country, city, lat, lon) VALUES (?,?,?,?,?,?,?) ON CONFLICT(visitor) DO UPDATE SET last_seen=excluded.last_seen, path=excluded.path, country=excluded.country, city=excluded.city, lat=excluded.lat, lon=excluded.lon").bind(visitor, now, path, country, city, lat, lon),
  ];
  if (b.kind === "view") statements.push(env.DB.prepare("INSERT INTO traffic_hits (at, visitor, path, referrer, country) VALUES (?,?,?,?,?)").bind(now, visitor, path, referrer, country));
  // Indexed, bounded retention work: old hit data is removed in small batches.
  statements.push(env.DB.prepare("DELETE FROM traffic_hits WHERE id IN (SELECT id FROM traffic_hits WHERE at < ? ORDER BY at LIMIT 100)").bind(now - 30 * 86400000));
  await env.DB.batch(statements);
  return new Response(null, { status: 204, headers: SECURE_HEADERS });
}

async function trafficLive(env) {
  const cutoff = Date.now() - 60000;
  await env.DB.prepare("DELETE FROM traffic_live WHERE last_seen <= ?").bind(cutoff).run();
  const total = await env.DB.prepare("SELECT COUNT(*) AS n FROM traffic_live WHERE last_seen > ?").bind(cutoff).first("n");
  const { results } = await env.DB.prepare("SELECT path, country, city, lat, lon, last_seen FROM traffic_live WHERE last_seen > ? ORDER BY last_seen DESC LIMIT 500").bind(cutoff).all();
  return json({ total, visitors: results, as_of: Date.now() });
}

async function trafficSummary(env, range) {
  if (!["24h", "7d", "30d"].includes(range || "24h")) return json({ error: "bad_range" }, 400);
  range = range || "24h";
  const now = Date.now(), duration = ({ "24h": 86400000, "7d": 7 * 86400000, "30d": 30 * 86400000 })[range];
  const from = now - duration, step = range === "24h" ? 3600000 : 86400000;
  const totals = await env.DB.prepare("SELECT COUNT(*) AS views, COUNT(DISTINCT visitor) AS visitors FROM traffic_hits WHERE at >= ?").bind(from).first();
  const series = await env.DB.prepare("SELECT CAST(at / ? AS INTEGER) * ? AS at, COUNT(*) AS views FROM traffic_hits WHERE at >= ? GROUP BY CAST(at / ? AS INTEGER) ORDER BY at").bind(step, step, from, step).all();
  const pages = await env.DB.prepare("SELECT path AS name, COUNT(*) AS views FROM traffic_hits WHERE at >= ? GROUP BY path ORDER BY views DESC, path LIMIT 8").bind(from).all();
  const referrers = await env.DB.prepare("SELECT referrer AS name, COUNT(*) AS views FROM traffic_hits WHERE at >= ? GROUP BY referrer ORDER BY views DESC, referrer LIMIT 8").bind(from).all();
  return json({ range, from, to: now, step, ...totals, series: series.results, pages: pages.results, referrers: referrers.results });
}

// ---- GitHub sync (Admin → GitHub) -------------------------------------------------------------
// Pushes this project's files (as saved in a Websim version) to a GitHub repository, like AI Studio's GitHub export.
// - The token lives only in github_sync (private DB). It is never returned to the browser.
// - Connect / disconnect / choose repository: project owner only. Check and push: owner or admins.
// - A push is a resumable job. The Admin page reads changed files straight from Websim's file API (fast; it allows
//   this project's own origin) and sends them in batches to /push/upload, which checks each file's hash and uploads
//   what differs. Where the browser can't read them (e.g. the local preview), /push/step reads them here instead.
// - Text files go inline in tree requests; binaries use the blob API. Unchanged files are never re-uploaded, and a
//   new push reuses what a failed or cancelled push already uploaded.
// - Never force-pushes. Files edited on GitHub since the last push count as conflicts; those pushes go to a
//   review branch (websim/v<version>) with a pull-request link unless the owner chooses to overwrite.
const GH_PROJECT = 'kkvir5x9xahvzoi2zupg';
const GH_API = 'https://api.github.com';
const GH_UA = 'a-to-zenith-github-sync';
const GH_RECONNECT = 'GitHub rejected the token. Reconnect GitHub in Admin.';
const GH_DEFAULT_EXCLUDES = '.memory/\n.websim.json\n.websim-manifest.json';
const GH_STEP_FILES = 12, GH_STEP_BYTES = 4e6, GH_STEP_MS = 20000, GH_UPLOAD_MAX = 12e6;
// Cloudflare caps outbound requests per invocation (50 on the free plan). Each binary file is one GitHub blob upload,
// so one request uploads at most this many; the rest stay queued, and the final commit always gets a request of its own.
const GH_BLOBS_PER_CALL = 30;
const GH_REPO_RE = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;
const GH_BRANCH_RE = /^(?!\/|.*\/\/|.*\.\.|.*\/$|.*\.lock$)[A-Za-z0-9._\/-]{1,100}$/;
const ghUtf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

class GhError extends Error {
  constructor(msg, status = 400, extra = {}) { super(msg); this.status = status; this.extra = extra; }
}
const ghRef = b => b.split('/').map(encodeURIComponent).join('/');

async function gh(token, path, { method = 'GET', body } = {}) {
  const res = await fetch(path.startsWith('https://') ? path : GH_API + path, {
    method, body: body ? JSON.stringify(body) : undefined,
    headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': GH_UA, ...(body ? { 'content-type': 'application/json' } : {}) },
  });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (res.ok) return { data, headers: res.headers };
  const msg = String(data?.message || res.statusText || res.status);
  if ((res.status === 403 || res.status === 429) && (res.headers.get('retry-after') || res.headers.get('x-ratelimit-remaining') === '0' || /rate limit/i.test(msg))) {
    const reset = +res.headers.get('x-ratelimit-reset') || 0;
    const wait = +res.headers.get('retry-after') || (reset ? Math.ceil(reset - Date.now() / 1000) : 60);
    throw new GhError('GitHub asked us to slow down.', 429, { retryAfter: Math.min(Math.max(wait, 1), 900) });
  }
  if (res.status === 401) throw new GhError(GH_RECONNECT, 401, { code: 'github_reconnect' });
  throw new GhError(`GitHub: ${msg}`, 502, { ghStatus: res.status });
}

async function ghRow(env) { return (await env.DB.prepare('SELECT * FROM github_sync WHERE id = 1').first()) || { id: 1 }; }
async function ghSave(env, fields) {
  const keys = Object.keys({ ...fields, updated_at: 0 });
  const vals = keys.map(k => k === 'updated_at' ? Date.now() : fields[k] ?? null);
  await env.DB.prepare(`INSERT INTO github_sync (id, ${keys.join(',')}) VALUES (1, ${keys.map(() => '?').join(',')})
    ON CONFLICT(id) DO UPDATE SET ${keys.map(k => `${k}=excluded.${k}`).join(',')}`).bind(...vals).run();
}
// Per-job extras (tag/release choices, totals, step log) — a side table, so github_jobs never needs an ALTER.
async function ghOpts(env, id) { return JSON.parse((await env.DB.prepare('SELECT opts FROM github_job_extra WHERE job_id = ?').bind(id).first('opts')) || '{}'); }
async function ghSetOpts(env, id, opts) {
  await env.DB.prepare('INSERT INTO github_job_extra (job_id, opts) VALUES (?, ?) ON CONFLICT(job_id) DO UPDATE SET opts = excluded.opts').bind(id, JSON.stringify(opts)).run();
}

// Exclusion list: one pattern per line. "dir/" = folder, "*.png" = any file of that type, "a/b.js" = exact path.
function ghExcluder(text) {
  const rules = String(text ?? '').split('\n').map(s => s.trim()).filter(s => s && !s.startsWith('#')).map(p => {
    const dir = p.endsWith('/'), core = p.replace(/^\/+|\/+$/g, '');
    const re = core.split('**').map(part => part.split('*').map(x => x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*')).join('.*');
    return new RegExp(`${core.includes('/') ? '^' : '(^|/)'}${re}${dir ? '/' : '$'}`);
  });
  return path => rules.some(r => r.test(path));
}

// Recent saved versions, newest first, with the request that made each one.
async function websimVersions() {
  const [pr, vr] = await Promise.all([
    fetch(`https://api.websim.com/api/v1/projects/${GH_PROJECT}`),
    fetch(`https://api.websim.com/api/v1/projects/${GH_PROJECT}/revisions?first=20`),
  ]);
  const current = pr.ok ? (await pr.json())?.project?.current_version : null;
  const list = vr.ok ? ((await vr.json())?.revisions?.data || []) : [];
  const versions = list.map(x => ({ version: x.project_revision?.version, at: x.project_revision?.created_at, draft: !!x.project_revision?.draft,
    deleted: !!x.project_revision?.deleted_at, prompt: String(x.site?.prompt?.text || '').slice(0, 2000) }))
    .filter(v => Number.isInteger(v.version) && !v.deleted).sort((a, b) => b.version - a.version);
  if (!versions.length && !Number.isInteger(current)) throw new GhError(`Couldn't read the project's Websim versions (${pr.status}/${vr.status}).`, 502);
  return { current: Number.isInteger(current) ? current : null, versions };
}
const ghNewest = v => v.versions.find(x => !x.draft)?.version ?? v.current;
async function websimFiles(version) {
  const r = await fetch(`https://api.websim.com/api/v1/projects/${GH_PROJECT}/revisions/${version}/assets`);
  if (r.status === 404) throw new GhError(`Websim version ${version} doesn't exist.`, 404);
  if (!r.ok) throw new GhError(`Couldn't list the project's files (${r.status}).`, 502);
  const { assets } = await r.json();
  return (assets || []).filter(a => a.path && (!a.state || a.state === 'done')).map(a => ({ path: a.path, key: String(a.bucket_key || a.id), size: +a.size || 0 }));
}
// Reading a file's exact source for a version. The Admin page normally does this in the browser (fast, and it is the
// only place HTML reliably comes back as source). Here on the server it is the fallback: Websim's file API first, then
// the project's own host with ?raw=true. Every read is size-checked against the file list, so a "view on Websim"
// wrapper page or a partial download can never be pushed in place of the real file.
async function websimFile(version, path, size) {
  const enc = path.split('/').map(encodeURIComponent).join('/');
  const sources = [
    [`https://api.websim.com/content/projects/${GH_PROJECT}/revisions/${version}/${enc}?raw=true`, { referer: 'https://websim.com/' }],
    [`https://${GH_PROJECT}.c.websim.com/${enc}?v=${version}&raw=true`, {}],
  ];
  let last = '';
  for (const [u, headers] of sources) {
    const r = await fetch(u, { headers }).catch(e => ({ ok: false, status: 'network: ' + e.message }));
    if (r.status === 429) throw new GhError('Websim asked us to slow down.', 429, { retryAfter: 2 });
    if (!r.ok) { last = `${r.status}`; continue; }
    const bytes = new Uint8Array(await r.arrayBuffer());
    if (Number.isInteger(size) && size > 0 && bytes.length !== size) { last = `wrong size, ${bytes.length} bytes instead of ${size}`; continue; }
    return bytes;
  }
  throw new GhError(`This server couldn’t read ${path} from Websim (${last}). Push from the project’s own site, where the browser reads the files.`, 502);
}
async function gitSha(bytes) {
  const head = new TextEncoder().encode(`blob ${bytes.length}\0`);
  const buf = new Uint8Array(head.length + bytes.length);
  buf.set(head); buf.set(bytes, head.length);
  return [...new Uint8Array(await crypto.subtle.digest('SHA-1', buf))].map(b => b.toString(16).padStart(2, '0')).join('');
}
function ghBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function ghUnbase64(b64) {
  const s = atob(b64), out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

// Head commit of the sync branch; creates the branch (from the default branch) or a first commit (empty repo) if needed.
async function ghHead(token, repo, branch) {
  try { return (await gh(token, `/repos/${repo}/git/ref/heads/${ghRef(branch)}`)).data.object.sha; }
  catch (e) { if (![404, 409].includes(e.extra?.ghStatus)) throw e; }
  let { data: info } = await gh(token, `/repos/${repo}`);
  let base = null;
  try { base = (await gh(token, `/repos/${repo}/git/ref/heads/${ghRef(info.default_branch)}`)).data.object.sha; }
  catch (e) { if (![404, 409].includes(e.extra?.ghStatus)) throw e; }
  if (!base) {   // empty repository: the Git Data API needs one commit to build on
    base = (await gh(token, `/repos/${repo}/contents/README.md`, { method: 'PUT', body: { message: 'Start repository', content: btoa(`# ${repo.split('/')[1]}\n\nSynced from Websim.\n`) } })).data.commit.sha;
    info = (await gh(token, `/repos/${repo}`)).data;
    if (info.default_branch === branch) return base;
  }
  await gh(token, `/repos/${repo}/git/refs`, { method: 'POST', body: { ref: `refs/heads/${branch}`, sha: base } });
  return base;
}

// What a push of `version` would do now. Pure comparison; nothing is written.
async function ghPlan(env, row, wanted) {
  const vs = await websimVersions();
  const version = Number.isInteger(wanted) ? wanted : ghNewest(vs);
  const skip = ghExcluder(row.excludes ?? GH_DEFAULT_EXCLUDES);
  const files = (await websimFiles(version)).filter(f => !skip(f.path));
  const head = await ghHead(row.token, row.repo, row.branch);
  const { data: commit } = await gh(row.token, `/repos/${row.repo}/git/commits/${head}`);
  const { data: tree } = await gh(row.token, `/repos/${row.repo}/git/trees/${commit.tree.sha}?recursive=1`);
  if (tree.truncated) throw new GhError('This repository is too large to compare file by file. Use an empty repository or a subfolder.', 422);
  const folder = row.folder ? row.folder + '/' : '';
  const remote = new Map(tree.tree.filter(e => e.type === 'blob' && e.path.startsWith(folder)).map(e => [e.path.slice(folder.length), e.sha]));
  const state = new Map((await env.DB.prepare('SELECT path, bucket_key, sha FROM github_files').all()).results.map(r => [r.path, r]));
  const todo = [], conflicts = [], drops = [], live = new Set();
  let unchanged = 0, existing = 0;
  for (const f of files) {
    live.add(f.path);
    const s = state.get(f.path), g = remote.get(f.path);
    if (s && s.bucket_key === f.key) { unchanged++; continue; }   // not changed in Websim since the last push
    if (s && g && g !== s.sha) conflicts.push(f.path);              // changed in Websim AND edited on GitHub
    if (!s && g) existing++;                                         // first push over a file already in the repo
    todo.push({ path: f.path, key: f.key, size: f.size, remote: g || null });
  }
  for (const [p, s] of state) if (!live.has(p)) {
    const g = remote.get(p);
    drops.push({ path: p, remote: !!g });
    if (g && g !== s.sha) conflicts.push(p);
  }
  const meta = vs.versions.find(v => v.version === version);
  return {
    version, head, tree: commit.tree.sha, todo, drops, conflicts, unchanged, existing, prompt: meta?.prompt || '',
    summary: {
      version, current: vs.current, prompt: meta?.prompt || '', files: files.length, unchanged, existing, conflicts,
      added: todo.filter(t => !t.remote).length, changed: todo.filter(t => t.remote).length,
      removed: drops.filter(d => d.remote).length, bytes: todo.reduce((n, t) => n + t.size, 0),
      githubAhead: !!row.last_commit && row.last_commit !== head, olderThanLast: !!row.last_version && version < row.last_version,
    },
  };
}

const ghJobView = (j, o = {}) => {
  if (!j) return null;
  const todo = JSON.parse(j.todo);
  return {
    id: j.id, version: j.version, mode: j.mode, target: j.target, status: j.status, error: j.error, url: j.url, commit: j.commit_sha,
    reconnectFailure: j.status === 'failed' && j.error === GH_RECONNECT,
    total: j.files_total, left: todo.length, leftBytes: todo.reduce((n, t) => n + (t.size || 0), 0), bytesTotal: j.bytes_total,
    message: j.message, startedBy: j.started_by, at: j.updated_at, startedAt: j.created_at, steps: j.steps,
    tag: o.tagName || '', release: o.releaseUrl || '', notes: o.notes || [], ms: o.ms || 0, via: o.via || {}, reused: o.reused || 0,
    log: (o.log || []).slice(-20),
  };
};

// Add a batch of files to the running job: upload what differs from GitHub, grow the tree, save progress.
// got: [{ item, sha, bytes?, b64?, text? }]. Returns false when another tab moved the job on first.
async function ghApply(env, row, job, all, how, t0, extra = {}) {
  const folder = row.folder ? row.folder + '/' : '';
  const entries = [], got = [];
  let blobs = 0;
  for (const g of all) {
    if (g.sha === g.item.remote) { got.push(g); continue; }   // GitHub already has exactly this file
    const entry = { path: folder + g.item.path, mode: '100644', type: 'blob' };
    if (g.text != null) entry.content = g.text;
    else if (g.b64 != null || g.bytes) {
      if (blobs >= GH_BLOBS_PER_CALL) continue;   // over this request's budget: stays queued for the next one
      blobs++;
      entry.sha = (await gh(row.token, `/repos/${job.repo}/git/blobs`, { method: 'POST', body: { content: g.b64 ?? ghBase64(g.bytes), encoding: 'base64' } })).data.sha;
    }
    else entry.sha = g.sha;   // reused from an earlier push attempt; the blob is already on GitHub
    entries.push(entry);
    got.push(g);
  }
  if (!got.length) return job;
  let tree = job.tree;
  if (entries.length) tree = (await gh(row.token, `/repos/${job.repo}/git/trees`, { method: 'POST', body: { base_tree: tree, tree: entries } })).data.sha;
  const paths = new Set(got.map(g => g.item.path));
  const todo = JSON.parse(job.todo).filter(t => !paths.has(t.path)), done = JSON.parse(job.done);
  for (const g of got) done[g.item.path] = [g.item.key, g.sha];
  const saved = await env.DB.prepare('UPDATE github_jobs SET tree=?, todo=?, done=?, steps=steps+1, updated_at=? WHERE id=? AND steps=? AND status=?')
    .bind(tree, JSON.stringify(todo), JSON.stringify(done), Date.now(), job.id, job.steps, 'running').run();
  if (!saved.meta.changes) return null;
  const o = await ghOpts(env, job.id), ms = Date.now() - t0, bytes = got.reduce((n, g) => n + (g.item.size || 0), 0);
  o.ms = (o.ms || 0) + ms;
  o.via = { ...o.via, [how]: (o.via?.[how] || 0) + got.length };
  o.log = [...(o.log || []), { n: job.steps + 1, how, files: got.length, sent: entries.length, bytes, ms, ...extra }].slice(-300);
  await ghSetOpts(env, job.id, o);
  return { ...job, tree, todo: JSON.stringify(todo), done: JSON.stringify(done), steps: job.steps + 1 };
}

// Server-side reading (fallback when the browser can't read Websim's files).
async function ghStep(env, row, job, only) {
  const t0 = Date.now(), got = [];
  let bytes = 0, retryAfter = 0, failure = null;
  const queue = JSON.parse(job.todo).filter(t => !only || t.path === only);
  for (const item of queue) {
    if (got.length >= GH_STEP_FILES || bytes >= GH_STEP_BYTES || Date.now() - t0 >= GH_STEP_MS) break;
    try {
      const data = await websimFile(job.version, item.path, item.size);
      const sha = await gitSha(data);
      let text = null;
      try { text = ghUtf8.decode(data); } catch {}
      got.push(text !== null ? { item, sha, text } : { item, sha, bytes: data });
      bytes += data.length;
    } catch (e) {
      if (e.status === 429) retryAfter = e.extra.retryAfter || 5; else failure = e;
      break;
    }
  }
  const next = got.length ? await ghApply(env, row, job, got, 'server', t0) : job;
  if (!next) return { busy: true };
  if (failure) throw failure;
  if (JSON.parse(next.todo).length || got.length) return { retryAfter };   // the commit gets a request of its own
  return ghFinish(env, row, next);
}

async function ghFinish(env, row, job) {
  const done = JSON.parse(job.done), drops = JSON.parse(job.drops), o = await ghOpts(env, job.id);
  const folder = row.folder ? row.folder + '/' : '';
  let tree = job.tree;
  const gone = drops.filter(d => d.remote).map(d => ({ path: folder + d.path, mode: '100644', type: 'blob', sha: null }));
  if (gone.length) tree = (await gh(row.token, `/repos/${job.repo}/git/trees`, { method: 'POST', body: { base_tree: tree, tree: gone } })).data.sha;
  let commit = job.base_commit, url = `https://github.com/${job.repo}/tree/${ghRef(job.target)}`, target = job.target;
  if (tree !== job.base_tree) {
    commit = (await gh(row.token, `/repos/${job.repo}/git/commits`, { method: 'POST', body: { message: job.message, tree, parents: [job.base_commit] } })).data.sha;
    if (job.mode === 'review') {
      for (let i = 0; ; i++) {
        try { await gh(row.token, `/repos/${job.repo}/git/refs`, { method: 'POST', body: { ref: `refs/heads/${target}`, sha: commit } }); break; }
        catch (e) { if (e.extra?.ghStatus !== 422 || i > 3) throw e; target = `${job.target}-${job.id}${i ? '-' + i : ''}`; }
      }
      url = `https://github.com/${job.repo}/compare/${ghRef(row.branch)}...${ghRef(target)}?expand=1`;
    } else {
      try { await gh(row.token, `/repos/${job.repo}/git/refs/heads/${ghRef(job.target)}`, { method: 'PATCH', body: { sha: commit, force: false } }); }
      catch (e) {
        if (e.extra?.ghStatus === 422) throw new GhError('Someone pushed to GitHub while this push was running. Nothing was changed on the branch. Check again and push.', 409);
        throw e;
      }
      url = `https://github.com/${job.repo}/commit/${commit}`;
    }
  }
  const put = env.DB.prepare('INSERT INTO github_files (path, bucket_key, sha) VALUES (?,?,?) ON CONFLICT(path) DO UPDATE SET bucket_key=excluded.bucket_key, sha=excluded.sha');
  const del = env.DB.prepare('DELETE FROM github_files WHERE path = ?');
  const stmts = [...Object.entries(done).map(([p, [k, s]]) => put.bind(p, k, s)), ...drops.map(d => del.bind(d.path))];
  for (let i = 0; i < stmts.length; i += 100) await env.DB.batch(stmts.slice(i, i + 100));
  await env.DB.prepare('UPDATE github_jobs SET status=?, commit_sha=?, url=?, target=?, updated_at=? WHERE id=?').bind('done', commit, url, target, Date.now(), job.id).run();
  if (job.mode === 'main') await ghSave(env, { last_commit: commit, last_version: job.version });
  // Tag and Release are extras: if GitHub refuses them, the push still counts and the reason is shown.
  const notes = [];
  if (job.mode === 'main' && o.tag) {
    for (let i = 0; i < 5 && !o.tagName; i++) {
      const name = `websim-v${job.version}${i ? '-' + (i + 1) : ''}`;
      try { await gh(row.token, `/repos/${job.repo}/git/refs`, { method: 'POST', body: { ref: `refs/tags/${name}`, sha: commit } }); o.tagName = name; }
      catch (e) { if (e.extra?.ghStatus !== 422) { notes.push(`Tag not created: ${e.message}`); break; } }
    }
    if (o.tagName && o.release) {
      try {
        const { data } = await gh(row.token, `/repos/${job.repo}/releases`, { method: 'POST', body: { tag_name: o.tagName, name: `Websim v${job.version}`, body: job.message } });
        o.releaseUrl = data.html_url;
      } catch (e) { notes.push(`Release not created: ${e.message}`); }
    }
  }
  o.notes = notes;
  await ghSetOpts(env, job.id, o);
  return { done: true, job: ghJobView({ ...job, status: 'done', commit_sha: commit, url, target, todo: '[]', updated_at: Date.now() }, o) };
}

async function ghUser(token) {
  const { data, headers } = await gh(token, '/user');
  return { login: data.login, scopes: headers.get('x-oauth-scopes') || '', expires: headers.get('github-authentication-token-expiration') || '' };
}

async function ghConnect(env, row, token, kind, username) {
  let user, repositoryWarning = '';
  try {
    user = await ghUser(token);
    if (row.repo) {
      try {
        const { data } = await gh(token, `/repos/${row.repo}`);
        if (!data?.permissions?.push) repositoryWarning = `@${user.login} needs push access to ${row.repo}.`;
      } catch (e) {
        if (![403, 404].includes(e.extra?.ghStatus)) throw e;
        repositoryWarning = `GitHub would not allow this credential to access ${row.repo}. Check repository access and any organization approval, or choose another repository.`;
      }
    }
  } catch (e) {
    if (e.extra?.code === 'github_reconnect') throw new GhError('GitHub rejected the new credential. Sign in again or use a fresh token.', 401);
    throw e;
  }
  await ghSave(env, { token, token_kind: kind, login: user.login, scopes: user.scopes, connected_by: username, device_code: null });
  return json({ connected: true, login: user.login, repositoryWarning });
}

// Default commit message: "Websim v78: <first line of the request>", with the full request as the body.
function ghMessage(given, version, prompt) {
  const text = String(given || '').trim().slice(0, 4000);
  if (text.includes('\n')) return text;
  const req = String(prompt || '').trim();
  const subject = text || `Websim v${version}${req ? ': ' + req.split('\n')[0].slice(0, 60) + (req.split('\n')[0].length > 60 ? '…' : '') : ''}`;
  return req ? `${subject}\n\n${req.slice(0, 1500)}\n\nWebsim-Version: ${version}` : `${subject}\n\nWebsim-Version: ${version}`;
}

async function handleGithub(request, env, url, userId) {
  const h = k => request.headers.get(k);
  const signedIn = !!userId && h('x-websim-user-is-anonymous') !== 'true';
  const isOwner = signedIn && userId === h('x-websim-project-owner-id');
  if (!(await adminAccess(request, env))) return json({ error: 'Only the admin can open the backend' }, 403);
  // State-changing calls must be JSON: a plain cross-site form can't send that without a CORS preflight.
  if (request.method !== 'GET' && !/^application\/json/.test(h('content-type') || '')) return json({ error: 'Send JSON.' }, 415);
  const route = url.pathname.slice('/api/admin/github/'.length).replace(/\/$/, '');
  if (route === 'push/upload' && +h('content-length') > GH_UPLOAD_MAX) return json({ error: 'Batch too large.', tooLarge: true }, 413);
  const body = request.method === 'GET' ? {} : await request.json().catch(() => ({}));
  const ownerOnly = () => { if (!isOwner) throw new GhError('Only the project owner can change the GitHub connection.', 403); };
  const row = await ghRow(env);
  const needToken = () => {
    if (!row.token && row.login) throw new GhError(GH_RECONNECT, 401, { code: 'github_reconnect' });
    if (!row.token) throw new GhError('Connect GitHub first.', 409);
  };
  const needRepo = () => { needToken(); if (!row.repo) throw new GhError('Choose a repository first.', 409); };
  const running = () => env.DB.prepare("SELECT * FROM github_jobs WHERE status='running' ORDER BY id DESC LIMIT 1").first();
  const failJob = async (job, e) => {
    await env.DB.prepare("UPDATE github_jobs SET status='failed', error=?, updated_at=? WHERE id=? AND status='running'").bind(String(e.message).slice(0, 500), Date.now(), job.id).run();
  };
  try {
    if (route === 'status' && request.method === 'GET') {
      const job = await env.DB.prepare('SELECT * FROM github_jobs ORDER BY id DESC LIMIT 1').first();
      const { results: history } = await env.DB.prepare("SELECT * FROM github_jobs WHERE status = 'done' ORDER BY id DESC LIMIT 10").all();
      const opts = {};
      for (const j of [job, ...history].filter(Boolean)) opts[j.id] ??= await ghOpts(env, j.id);
      return json({
        projectId: GH_PROJECT, isOwner, connected: !!row.token, needsReconnect: !row.token && !!row.login, login: row.login || '', tokenKind: row.token_kind || '', scopes: row.scopes || '',
        clientId: row.client_id || '', devicePending: !!row.device_code && row.device_expires > Date.now(),
        repo: row.repo || '', branch: row.branch || '', folder: row.folder || '', excludes: row.excludes ?? GH_DEFAULT_EXCLUDES,
        lastCommit: row.last_commit || '', lastVersion: row.last_version || null,
        job: job && ghJobView(job, opts[job.id]), history: history.map(j => ghJobView(j, opts[j.id])),
      });
    }
    if (route === 'connection/check' && request.method === 'POST') {
      needToken();
      const user = await ghUser(row.token);
      return json({ connected: true, login: user.login, expires: user.expires });
    }
    if (route === 'versions' && request.method === 'GET') {
      needRepo();
      const vs = await websimVersions();
      return json({ ...vs, newest: ghNewest(vs), lastVersion: row.last_version || null });
    }
    if (route === 'selftest' && request.method === 'GET') {   // can this backend read real source files from Websim?
      const vs = await websimVersions(), v = ghNewest(vs), files = await websimFiles(v);
      const out = [];
      for (const re of [/^index\.html$/, /\.tsx$/, /\.png$/]) {
        const f = files.find(x => re.test(x.path));
        if (!f) continue;
        try { await websimFile(v, f.path, f.size); out.push({ path: f.path, ok: true }); }
        catch (e) { out.push({ path: f.path, ok: false, error: e.message }); }
      }
      return json({ version: v, current: vs.current, files: files.length, checks: out, ok: out.every(c => c.ok) });
    }
    if (route === 'client' && request.method === 'POST') {
      ownerOnly();
      const id = String(body.clientId || '').trim();
      if (id && !/^[A-Za-z0-9._-]{8,64}$/.test(id)) throw new GhError('That doesn’t look like a GitHub OAuth App client ID.');
      await ghSave(env, { client_id: id || null, device_code: null });
      return json({ ok: true });
    }
    if (route === 'device/start' && request.method === 'POST') {
      ownerOnly();
      if (!row.client_id) throw new GhError('Add your GitHub OAuth App client ID first.', 409);
      const r = await fetch('https://github.com/login/device/code', { method: 'POST', headers: { accept: 'application/json', 'content-type': 'application/json', 'user-agent': GH_UA }, body: JSON.stringify({ client_id: row.client_id, scope: 'repo' }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.device_code) throw new GhError(`GitHub didn’t accept that client ID${d.error_description ? ` (${d.error_description})` : ''}. Check the ID, and that “Enable Device Flow” is ticked in the OAuth App’s settings.`, 502);
      await ghSave(env, { device_code: d.device_code, device_expires: Date.now() + d.expires_in * 1000 });
      return json({ userCode: d.user_code, verificationUri: d.verification_uri, interval: d.interval || 5, expiresIn: d.expires_in });
    }
    if (route === 'device/poll' && request.method === 'POST') {
      ownerOnly();
      if (!row.device_code || row.device_expires < Date.now()) throw new GhError('The sign-in code expired. Start again.', 410);
      const r = await fetch('https://github.com/login/oauth/access_token', { method: 'POST', headers: { accept: 'application/json', 'content-type': 'application/json', 'user-agent': GH_UA }, body: JSON.stringify({ client_id: row.client_id, device_code: row.device_code, grant_type: 'urn:ietf:params:oauth:grant-type:device_code' }) });
      const d = await r.json().catch(() => ({}));
      if (d.error === 'authorization_pending') return json({ pending: true });
      if (d.error === 'slow_down') return json({ pending: true, interval: d.interval });
      if (!d.access_token) { await ghSave(env, { device_code: null }); throw new GhError(d.error === 'access_denied' ? 'Sign-in was cancelled on GitHub.' : (d.error_description || 'GitHub sign-in failed. Start again.'), 400); }
      await ghSave(env, { device_code: null });
      return await ghConnect(env, row, d.access_token, 'device', h('x-websim-username'));
    }
    if (route === 'token' && request.method === 'POST') {
      ownerOnly();
      const token = String(body.token || '').trim();
      if (!/^[A-Za-z0-9_]{20,255}$/.test(token)) throw new GhError('Paste a GitHub token (it starts with github_pat_ or ghp_).');
      return await ghConnect(env, row, token, 'token', h('x-websim-username'));
    }
    if (route === 'disconnect' && request.method === 'POST') {
      ownerOnly();
      await ghSave(env, { token: null, token_kind: null, login: null, scopes: null, device_code: null });
      await env.DB.prepare("UPDATE github_jobs SET status='cancelled', updated_at=? WHERE status='running'").bind(Date.now()).run();
      return json({ ok: true });
    }
    if (route === 'repos' && request.method === 'GET') {
      ownerOnly(); needToken();
      const { data } = await gh(row.token, '/user/repos?per_page=100&sort=updated&affiliation=owner,collaborator,organization_member');
      return json({ repos: (data || []).filter(r => r.permissions?.push).map(r => ({ name: r.full_name, private: r.private, branch: r.default_branch })) });
    }
    if (route === 'repo' && request.method === 'POST') {
      ownerOnly(); needToken();
      const folder = String(body.folder ?? '').trim().replace(/^\/+|\/+$/g, '');
      if (folder && (!/^[A-Za-z0-9._\/ -]{1,200}$/.test(folder) || folder.split('/').some(s => !s || s === '.' || s === '..'))) throw new GhError('The folder must be a plain path like site or apps/academy.');
      const excludes = String(body.excludes ?? GH_DEFAULT_EXCLUDES).slice(0, 4000);
      let repo, branch = String(body.branch || '').trim();
      if (branch && !GH_BRANCH_RE.test(branch)) throw new GhError('That branch name isn’t valid.');   // before anything is created on GitHub
      if (body.create) {
        const name = String(body.name || '').trim();
        if (!/^[A-Za-z0-9_.-]{1,100}$/.test(name)) throw new GhError('Repository names can use letters, numbers, - _ and .');
        const { data } = await gh(row.token, '/user/repos', { method: 'POST', body: { name, private: body.private !== false, auto_init: true, description: 'Synced from Websim' } });
        repo = data.full_name; branch ||= data.default_branch || 'main';
      } else {
        repo = String(body.repo || '').trim();
        if (!GH_REPO_RE.test(repo)) throw new GhError('Choose a repository (owner/name).');
        const { data } = await gh(row.token, `/repos/${repo}`);
        if (!data.permissions?.push) throw new GhError(`@${row.login} can’t push to ${data.full_name}.`, 403);
        repo = data.full_name; branch ||= data.default_branch || 'main';
      }
      if (!GH_BRANCH_RE.test(branch)) throw new GhError('That branch name isn’t valid.');
      const moved = repo !== row.repo || folder !== (row.folder || '') || branch !== row.branch;
      if (moved) {
        if (await running()) throw new GhError('Finish or cancel the running push first.', 409);
        await env.DB.prepare('DELETE FROM github_files').run();   // a new destination starts from a full comparison
      }
      await ghSave(env, { repo, branch, folder, excludes, ...(moved ? { last_commit: null, last_version: null } : {}) });
      return json({ repo, branch, folder });
    }
    const version = body.version == null ? undefined : +body.version;
    if (version !== undefined && (!Number.isInteger(version) || version < 1)) throw new GhError('Choose a Websim version.');
    if (route === 'plan' && request.method === 'POST') {
      needRepo();
      const { summary } = await ghPlan(env, row, version);
      return json(summary);
    }
    if (route === 'push/start' && request.method === 'POST') {
      needRepo();
      const live = await running();
      if (live) return json({ job: ghJobView(live, await ghOpts(env, live.id)), resumed: true });
      const mode = body.mode === 'review' ? 'review' : 'main';
      const plan = await ghPlan(env, row, version);
      if (!plan.todo.length && !plan.drops.length) return json({ upToDate: true, summary: plan.summary });
      if (mode === 'main' && plan.conflicts.length && body.overwrite !== true) return json({ error: 'Some files were also edited on GitHub.', conflicts: plan.conflicts, summary: plan.summary }, 409);
      // Reuse what the last failed/cancelled push to this destination already uploaded (same Websim file → same hash).
      const interrupted = await env.DB.prepare("SELECT done FROM github_jobs WHERE status='failed' AND repo=? AND version=? AND error=? ORDER BY id DESC LIMIT 1").bind(row.repo, plan.version, GH_RECONNECT).first();
      const prev = interrupted || await env.DB.prepare("SELECT done FROM github_jobs WHERE status IN ('failed','cancelled') AND repo=? AND created_at > ? ORDER BY id DESC LIMIT 1").bind(row.repo, Date.now() - 7 * 864e5).first();
      const known = prev ? JSON.parse(prev.done) : {};
      const message = ghMessage(body.message, plan.version, plan.prompt);
      const now = Date.now();
      const r = await env.DB.prepare(`INSERT INTO github_jobs (version, mode, target, repo, base_commit, base_tree, tree, todo, done, drops, files_total, bytes_total, message, status, started_by, created_at, updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(plan.version, mode, mode === 'review' ? `websim/v${plan.version}` : row.branch, row.repo,
        plan.head, plan.tree, plan.tree, JSON.stringify(plan.todo), '{}', JSON.stringify(plan.drops), plan.todo.length, plan.summary.bytes,
        message, 'running', h('x-websim-username') || '', now, now).run();
      let job = await env.DB.prepare('SELECT * FROM github_jobs WHERE id = ?').bind(r.meta.last_row_id).first();
      const opts = { tag: mode === 'main' && body.tag !== false, release: mode === 'main' && body.release === true };
      await ghSetOpts(env, job.id, opts);
      const reuse = plan.todo.filter(t => known[t.path]?.[0] === t.key).map(t => ({ item: t, sha: known[t.path][1] }));
      try {
        if (reuse.length) {
          try { job = await ghApply(env, row, job, reuse, 'reused', Date.now()) || job; await ghSetOpts(env, job.id, { ...await ghOpts(env, job.id), reused: reuse.length }); }
          catch (e) { if (!(e instanceof GhError) || e.status === 401) throw e; }   // GitHub no longer has those blobs: read them again
        }
        if (!JSON.parse(job.todo).length) return json(await ghFinish(env, row, job));
      } catch (e) {
        if (e.status === 401) await failJob(job, e);
        throw e;
      }
      return json({ job: ghJobView(job, await ghOpts(env, job.id)), summary: plan.summary });
    }
    if (route === 'push/todo' && request.method === 'GET') {
      const job = await running();
      if (!job) return json({ error: 'No push is running.' }, 404);
      return json({ version: job.version, steps: job.steps, todo: JSON.parse(job.todo).map(({ path, key, size, remote }) => ({ path, key, size, remote })) });
    }
    if (route === 'push/upload' && request.method === 'POST') {
      needRepo();
      const job = await running();
      if (!job) return json({ error: 'No push is running.' }, 404);
      if (body.steps !== job.steps) return json({ busy: true, job: ghJobView(job, await ghOpts(env, job.id)) });
      const t0 = Date.now(), todo = new Map(JSON.parse(job.todo).map(t => [t.path, t]));
      const files = Array.isArray(body.files) ? body.files.slice(0, 200) : [];
      if (!files.length) throw new GhError('Nothing to upload.');
      const got = [];
      for (const f of files) {
        const item = todo.get(f?.path);
        if (!item) continue;   // already done (e.g. by another tab)
        if (!/^[0-9a-f]{40}$/.test(f.sha || '')) throw new GhError(`Bad hash for ${f.path}.`);
        if (f.same) {
          if (f.sha !== item.remote) throw new GhError(`${f.path} isn’t the same as GitHub’s copy.`);
          got.push({ item, sha: f.sha });
          continue;
        }
        let bytes;
        if (typeof f.text === 'string') bytes = new TextEncoder().encode(f.text);
        else if (typeof f.b64 === 'string') { try { bytes = ghUnbase64(f.b64); } catch { throw new GhError(`${f.path} arrived damaged. Try again.`); } }
        else throw new GhError(`No content for ${f.path}.`);
        if (bytes.length !== item.size && item.size) throw new GhError(`${f.path} arrived with the wrong size. Try again.`);
        if (await gitSha(bytes) !== f.sha) throw new GhError(`${f.path} arrived damaged. Try again.`);
        got.push(typeof f.text === 'string' ? { item, sha: f.sha, text: f.text } : { item, sha: f.sha, b64: f.b64 });
      }
      if (!got.length) return json({ busy: true, job: ghJobView(job, await ghOpts(env, job.id)) });
      // Spot check: one non-HTML file per batch is read here from Websim and must match what the browser sent.
      // If this server can't read it (some runtimes can't reach Websim's file API), the batch is just unverified.
      const small = got.filter(g => g.item.size < 1e6 && !/\.html?$/i.test(g.item.path)), probe = small[Math.floor(Math.random() * small.length)];
      let checked = false;
      if (probe) {
        let theirs = null;
        try { theirs = await gitSha(await websimFile(job.version, probe.item.path, probe.item.size)); } catch {}
        if (theirs && theirs !== probe.sha) { const e = new GhError(`${probe.item.path} didn’t match Websim’s copy. The push was stopped.`, 409); await failJob(job, e); throw e; }
        checked = !!theirs;
      }
      let next;
      try { next = await ghApply(env, row, job, got, 'browser', t0, { checked }); }
      catch (e) { if (e instanceof GhError && e.status === 429) return json({ retryAfter: e.extra.retryAfter, job: ghJobView(job, await ghOpts(env, job.id)) }); await failJob(job, e); throw e; }
      if (!next) return json({ busy: true, job: ghJobView(job, await ghOpts(env, job.id)) });
      // the commit is made by the next /push/step, in a request of its own (Cloudflare's per-request limit)
      return json({ job: ghJobView(next, await ghOpts(env, job.id)), ms: Date.now() - t0 });
    }
    if (route === 'push/step' && request.method === 'POST') {
      needRepo();
      const job = await running();
      if (!job) return json({ error: 'No push is running.' }, 404);
      try {
        const out = await ghStep(env, row, job, typeof body.only === 'string' ? body.only : null);
        const fresh = await env.DB.prepare('SELECT * FROM github_jobs WHERE id = ?').bind(job.id).first();
        return json({ ...out, job: out.job || ghJobView(fresh, await ghOpts(env, job.id)) });
      } catch (e) {
        if (e instanceof GhError && e.status === 429) return json({ retryAfter: e.extra.retryAfter, job: ghJobView(job) });
        await failJob(job, e);
        throw e;
      }
    }
    if (route === 'push/cancel' && request.method === 'POST') {
      await env.DB.prepare("UPDATE github_jobs SET status='cancelled', updated_at=? WHERE status='running'").bind(Date.now()).run();
      return json({ ok: true });
    }
    return json({ error: 'Not found' }, 404);
  } catch (e) {
    if (e.extra?.code === 'github_reconnect' && row.token) {
      await env.DB.prepare('UPDATE github_sync SET token=NULL, updated_at=? WHERE id=1 AND token=?').bind(Date.now(), row.token).run();
    }
    if (e instanceof GhError) return json({ error: e.message, ...e.extra }, e.status);
    console.error(e);
    return json({ error: 'GitHub sync failed: ' + String(e.message || e).slice(0, 200) }, 500);
  }
}

// --- Visitor submissions ---------------------------------------------------
// One table for the site's forms. Fields are whitelisted per kind; "private" fields (email) are
// shown only to the admin. Nothing is listed publicly until the admin approves it.
const SUBMISSION_KINDS = {
  contact: { listed: false, fields: { email: [1, 200, "email"], message: [1, 4000] } },
  directory: { listed: true, fields: { name: [1, 120], credential: [1, 40], states: [1, 200], license: [0, 60], specialties: [0, 300], website: [0, 300, "url"], email: [1, 200, "email", "private"] } },
  job: { listed: true, days: 60, fields: { title: [1, 120], company: [1, 120], location: [1, 160], type: [0, 40], pay: [0, 80], description: [0, 2000], apply: [1, 300, "url"], email: [1, 200, "email", "private"] } },
  mentor: { listed: true, fields: { name: [1, 120], credential: [1, 40], states: [1, 200], specialties: [1, 300], note: [0, 1000], email: [1, 200, "email", "private"] } },
  mentee: { listed: false, fields: { name: [1, 120], stage: [1, 60], states: [0, 200], goals: [1, 2000], email: [1, 200, "email"] } },
  event: { listed: true, fields: { title: [1, 160], starts: [1, 10, "date"], ends: [0, 10, "date"], location: [1, 160], format: [0, 40], description: [0, 1000], url: [1, 300, "url"], email: [1, 200, "email", "private"] } },
};
const SUBMISSIONS_PER_HOUR = 6;

function cleanSubmission(kind, raw) {
  const spec = SUBMISSION_KINDS[kind];
  if (!spec || !raw || typeof raw !== "object") return null;
  const out = {};
  for (const [key, [required, max, type]] of Object.entries(spec.fields)) {
    const v = typeof raw[key] === "string" ? raw[key].trim() : "";
    if (!v) { if (required) return null; continue; }
    if (v.length > max) return null;
    if (type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return null;
    if (type === "date" && (!/^\d{4}-\d{2}-\d{2}$/.test(v) || isNaN(Date.parse(v)))) return null;
    if (type === "url") { try { if (!/^https?:$/.test(new URL(v).protocol)) return null; } catch { return null; } }
    out[key] = v;
  }
  return out;
}
const publicFields = (kind, data) => Object.fromEntries(Object.entries(data).filter(([k]) => SUBMISSION_KINDS[kind].fields[k]?.[3] !== "private"));

async function submitForm(request, env) {
  if (request.method !== "POST" || !(request.headers.get("content-type") || "").includes("application/json")) return json({ error: "invalid_request" }, 400);
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return json({ error: "forbidden" }, 403);
  if (Number(request.headers.get("content-length") || 0) > 16000) return json({ error: "too_big" }, 413);
  const b = await request.json().catch(() => null);
  if (!b || typeof b.kind !== "string") return json({ error: "invalid_request" }, 400);
  if (b.website_confirm) return json({ ok: true });   // honeypot: bots fill every field
  const data = cleanSubmission(b.kind, b.data);
  if (!data) return json({ error: "Check the required fields." }, 400);
  const day = new Date().toISOString().slice(0, 10);
  const who = await sha256(day + "|" + (request.headers.get("cf-connecting-ip") || request.headers.get("x-websim-user-id") || "anon") + "|" + (request.headers.get("user-agent") || "").slice(0, 200));
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM submissions WHERE who = ? AND created_at > ?").bind(who, Date.now() - 3600e3).first("n");
  if (recent >= SUBMISSIONS_PER_HOUR) return json({ error: "Too many submissions from here. Try again in an hour." }, 429);
  await env.DB.prepare("INSERT INTO submissions (kind, data, who, created_at) VALUES (?,?,?,?)").bind(b.kind, JSON.stringify(data), who, Date.now()).run();
  return json({ ok: true, review: SUBMISSION_KINDS[b.kind].listed });
}

async function listApproved(url, env) {
  const kind = url.searchParams.get("kind");
  const spec = SUBMISSION_KINDS[kind];
  if (!spec?.listed) return json({ error: "not_found" }, 404);
  const since = spec.days ? Date.now() - spec.days * 86400e3 : 0;
  const { results } = await env.DB.prepare("SELECT id, data, created_at FROM submissions WHERE kind = ? AND status = 'approved' AND created_at > ? ORDER BY created_at DESC LIMIT 200").bind(kind, since).all();
  let items = results.map((r) => ({ id: r.id, at: r.created_at, ...publicFields(kind, JSON.parse(r.data)) }));
  if (kind === "event") {
    const today = new Date().toISOString().slice(0, 10);
    items = items.filter((e) => (e.ends || e.starts) >= today).sort((a, b) => a.starts.localeCompare(b.starts));
  }
  return json({ items });
}

async function adminSubmissions(request, env, path) {
  if (path === "/api/admin/submissions" && request.method === "GET") {
    const { results } = await env.DB.prepare("SELECT id, kind, data, status, created_at, reviewed_at FROM submissions ORDER BY (status = 'pending') DESC, created_at DESC LIMIT 300").all();
    return json({ items: results.map((r) => ({ ...r, data: JSON.parse(r.data), listed: !!SUBMISSION_KINDS[r.kind]?.listed })) });
  }
  const m = /^\/api\/admin\/submissions\/(\d+)$/.exec(path);
  if (m && request.method === "POST") {
    const b = await readJson(request);
    if (!["approved", "rejected", "pending", "done"].includes(b?.status)) return json({ error: "bad_request" }, 400);
    await env.DB.prepare("UPDATE submissions SET status = ?, reviewed_at = ? WHERE id = ?").bind(b.status, Date.now(), Number(m[1])).run();
    return json({ ok: true });
  }
  if (m && request.method === "DELETE") {
    await env.DB.prepare("DELETE FROM submissions WHERE id = ?").bind(Number(m[1])).run();
    return json({ ok: true });
  }
  return null;
}

// --- Public tool helpers ---------------------------------------------------
// Geoid height from NGS (geodesy.noaa.gov/api/geoid/ght). NGS sends no CORS headers, so the
// Geoid tool page calls this instead. Only numeric lat/lon/model pass through.
async function geoidLookup(url) {
  const lat = Number(url.searchParams.get("lat")), lon = Number(url.searchParams.get("lon"));
  const model = Number(url.searchParams.get("model") || 14);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180 || !Number.isInteger(model) || model < 1 || model > 20) {
    return json({ error: "bad_request" }, 400);
  }
  try {
    const r = await fetch(`https://geodesy.noaa.gov/api/geoid/ght?lat=${lat}&lon=${lon}&model=${model}`, { headers: { accept: "application/json" } });
    const d = await r.json().catch(() => null);
    if (!d) return json({ error: "ngs_unavailable" }, 502);
    if (!r.ok) return json({ error: String(d.message || d.error || `status ${r.status}`).slice(0, 200) }, 502);   // NGS's own reason
    return json(d);
  } catch {
    return json({ error: "ngs_unavailable" }, 502);
  }
}

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname === "/api/traffic/hit") return trafficHit(request, env);
    if (new URL(request.url).pathname === "/api/submit") return submitForm(request, env);
    if (new URL(request.url).pathname === "/api/listings" && request.method === "GET") return listApproved(new URL(request.url), env);
    if (new URL(request.url).pathname === "/api/tools/geoid" && request.method === "GET") return geoidLookup(new URL(request.url));
    const passport = await handlePassport(request, env);
    if (passport) return passport;
    const tools = await handleTools(request, env);
    if (tools) return tools;
    const config = await handleConfig(request, env);
    if (config) return config;
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/admin/github/')) return handleGithub(request, env, url, request.headers.get('x-websim-user-id'));
    const admin = await handleAdmin(request, env);
    if (admin) return admin;
    return json({ error: "not_found" }, 404);
  },
};
