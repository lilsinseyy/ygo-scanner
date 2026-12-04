"""Reihenfolge, in der der Browser die Module auswertet: Tiefensuche ab js/main.js,
Importe in ihrer Reihenfolge. Benutzt von tools/bundle.py und tests/test_smoke.py."""
import os
import re

IMPORT = re.compile(r"^import (?:\{[^}]*\} from )?'\./([^']+)';\n", re.M)
EXPORT = re.compile(r"^export (?=(?:const|let|function|async function|class) )", re.M)


def module_order(js_dir, entry="main.js"):
    order, seen = [], set()

    def visit(name):
        if name in seen:
            return
        seen.add(name)
        code = open(os.path.join(js_dir, name), encoding="utf-8").read()
        for dep in IMPORT.findall(code):
            visit(dep)
        order.append(name)

    visit(entry)
    return order
