
import json, subprocess
def get(u, ref=False):
    cmd = ["curl","-s","-m","20"]
    if ref: cmd += ["-H","Referer: https://websim.com/"]
    cmd.append(u)
    return subprocess.run(cmd,capture_output=True,text=True).stdout
P="kkvir5x9xahvzoi2zupg"
t = get("https://api.websim.com/api/v1/projects/"+P)
j = json.loads(t)
print("PROJECT keys:", list(j.keys()), "| project keys:", list(j.get("project",{}).keys())[:30])
print("current_version", j.get("project",{}).get("current_version"), "thumb", j.get("project",{}).get("thumbnail"))
r = get("https://api.websim.com/api/v1/projects/"+P+"/revisions/115")
print("REV:", r[:400])
s = get("https://api.websim.com/api/v1/users/atozenith/slugs/a-to-zenith-surface-control")
print("SLUG:", s[:300])
a = json.loads(get("https://api.websim.com/api/v1/projects/"+P+"/revisions/115/assets"))["assets"]
print("ASSET PATHS:", [x["path"] for x in a][:60], len(a))
c = get("https://api.websim.com/content/projects/"+P+"/revisions/115/index.html?raw=true", ref=True)
print("INDEX head:", c[:200].replace("\n"," "))
