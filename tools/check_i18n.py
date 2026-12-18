#!/usr/bin/env python3
"""Check the translations.

    python tools/check_i18n.py            lists texts that have no Catalan translation (and unused translations)
    python tools/check_i18n.py --keys     prints every text the app can show, one per line

Texts come from t('...'), tn(n, '...', '...'), keep('...') in the JavaScript files and from data-i18n
attributes in index.html. The Catalan dictionary is js/core/lang-ca.js. Exit code 1 when texts are missing.
"""
import ast
import glob
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LIT = r"""(?:'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\$]|\\.|\$(?!\{))*`)"""
# keys built at run time from a small fixed set
DYNAMIC = (
    [f"dir:{d}" for d in ("left", "right", "slight left", "slight right", "sharp left", "sharp right", "straight")]
    + [f"compass:{c}" for c in ("north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest")]
    + [f"day-long:{d}" for d in ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")]
    + ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
)


def unquote(token):
    body = token[1:-1]
    if token[0] == "`":
        return body.replace("\\`", "`")
    return ast.literal_eval(token[0] + body + token[0])


def used_keys():
    keys = set(DYNAMIC)
    files = glob.glob(str(ROOT / "js" / "**" / "*.js"), recursive=True)
    for path in files:
        if path.endswith(("lang-ca.js", "i18n.js", "libs.js")):
            continue
        src = Path(path).read_text(encoding="utf-8")
        for m in re.finditer(r"(?<![\w.])(?:t|tr|keep)\(\s*(" + LIT + ")", src):
            keys.add(unquote(m.group(1)))
        for m in re.finditer(r"(?<![\w.])tn\(\s*[^,]+,\s*(" + LIT + r")\s*,\s*(" + LIT + ")", src):
            keys.add(unquote(m.group(1)))
            keys.add(unquote(m.group(2)))
    keys = {k for k in keys if not k.endswith(":")}   # "compass:" + name is built at run time; DYNAMIC lists the real ones
    html = (ROOT / "index.html").read_text(encoding="utf-8")
    for m in re.finditer(r'data-i18n(?:-[a-z-]+)?="([^"]*)"', html):
        keys.add(m.group(1).replace("&amp;", "&"))
    return keys


def dictionary():
    src = (ROOT / "js" / "core" / "lang-ca.js").read_text(encoding="utf-8")
    body = src[src.index("export const ca = ") + len("export const ca = "): src.rindex("}") + 1]
    body = re.sub(r",\s*}\s*$", "}", body)
    return json.loads(body)


def main():
    keys = used_keys()
    if "--keys" in sys.argv:
        print("\n".join(sorted(keys)))
        return
    have = dictionary()
    missing = sorted(k for k in keys if k not in have)
    unused = sorted(k for k in have if k not in keys)
    print(f"{len(keys)} texts in use, {len(have)} Catalan translations.")
    if missing:
        print(f"\nNo Catalan translation for {len(missing)} text(s):")
        for k in missing:
            print("  -", k)
    if unused:
        print(f"\n{len(unused)} translation(s) that nothing uses (harmless):")
        for k in unused:
            print("  -", k)
    if not missing:
        print("All texts are translated.")
    sys.exit(1 if missing else 0)


if __name__ == "__main__":
    main()
