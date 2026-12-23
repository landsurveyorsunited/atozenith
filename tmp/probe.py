
import json, re, subprocess
def get(u):
    return subprocess.run(["curl","-s","-m","20",u],capture_output=True,text=True).stdout
d = json.loads(get("https://api.websim.com/api/v1/users/atozenith/projects?first=1"))
x = d["projects"]["data"][0]
print(list(x.keys()))
print("site:", json.dumps(x.get("site"))[:500])
print("rev keys:", list(x["project_revision"].keys()))
print("ASSETS:", get("https://api.websim.com/api/v1/projects/kkvir5x9xahvzoi2zupg/revisions/115/assets")[:600])
s = open("/tmp/sdk.js").read()
for pat in ["dispatchEvent", "CustomEvent", "customElements.define", "localStorage", "passport-badge", "getSession", "isSignedIn", "azp:"]:
    for m in re.finditer(re.escape(pat), s):
        print(pat, "=>", s[max(0,m.start()-60):m.start()+120].replace("\n"," "))
        break
