
import re
p = "/workspace/server.js"
s = open(p, encoding="utf-8").read()

start = s.index("async function ingestFiles(env, b) {")
end = s.index("async function deleteProject(env, slug) {")
new_fn = '''// The browser downloads each file from Websim and PUTs its bytes here (one file per request).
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

'''
s = s[:start] + new_fn + s[end:]

# remove the JSON "files" step from the dispatcher
old_step = '  if (b.step === "files") return ingestFiles(env, b);\n'
assert old_step in s, "step line missing"
s = s.replace(old_step, "")

# route for the raw upload
anchor = '  if (path === "/api/admin/projects/ingest" && request.method === "POST") return ingestStep(env, await readJson(request));\n'
assert anchor in s, "anchor missing"
s = s.replace(anchor, anchor + '  if (path === "/api/admin/projects/file" && request.method === "PUT") return ingestFile(env, request);\n')
open(p, "w", encoding="utf-8").write(s)
print("ok", len(s), s.count("ingestFiles"), s.count("enc.encode"))
