#!/usr/bin/env python3
"""List the string literals in JavaScript files that look like visible text (a helper for translating)."""
import re, sys
CODE = re.compile(r'^(?:[a-z][a-z0-9_.:-]*|[A-Z_]+|#[0-9a-fA-F]+|[./]\S*|\d.*|.*[<>=].*|\s*)$')
def literals(src):
    for m in re.finditer(r"'((?:[^'\\\n]|\\.)*)'|\"((?:[^\"\\\n]|\\.)*)\"|`((?:[^`\\]|\\.)*)`", src):
        text = next(g for g in m.groups() if g is not None)
        yield src.count('\n', 0, m.start()) + 1, text
for path in sys.argv[1:]:
    src = open(path, encoding='utf-8').read()
    print('===', path)
    seen = set()
    for line, text in literals(src):
        t = text.strip()
        if len(t) < 2 or (CODE.match(t) and ' ' not in t): continue
        if re.match(r'^[a-z][a-zA-Z0-9-]*( [a-z0-9-]+)*$', t) and len(t.split()) <= 2 and not t[0].isupper(): continue
        if t.startswith(('http', 'https', 'M ', '<svg', 'data-', 'aria-', 'px', 'rgba', 'places-', '--', 'import ')): continue
        if (line, t) in seen: continue
        seen.add((line, t)); print(f'{line:4d}  {t[:170]}')
