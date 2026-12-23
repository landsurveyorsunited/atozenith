
s = open("/tmp/sdk.js").read()
import re
i = s.find("// Embeddable")
print(s[:200])
print("-----")
for m in re.finditer(r"window\.passport|passport-session|passport\.(login|logout|getSession|on)\b", s):
    print(s[max(0,m.start()-80):m.start()+140].replace("\n"," | "))
    print("..")
