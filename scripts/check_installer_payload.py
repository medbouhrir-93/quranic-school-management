#!/usr/bin/env python3
"""V5-6.69 — Un installeur doit pouvoir compiler seul.

L'incident du 2 décembre : `install_v5_6_65.py` écrivait `school-admin.tsx`
(version du jour) qui importait `@/components/school-admin/role-manager`, un
fichier né au 6.66 — donc absent du payload. TypeScript refusait l'installation
à l'étape 7, après 345 fichiers écrits et les migrations appliquées. Le client a
vécu une installation rouge et une restauration complète.

Ce script ouvre un installeur, décode son payload, et vérifie que **chaque import
local d'un fichier embarqué trouve son fichier dans le payload lui-même**. Ce
n'est pas la peine de connaître l'état de la machine du client : si le payload
est fermé, aucun « Cannot find module » n'est possible.

    python3 scripts/check_installer_payload.py install_v5_6_65.py [autres…]

Code de sortie 0 si tous les installeurs sont complets, 1 sinon.
"""

from __future__ import annotations

import base64
import json
import posixpath
import re
import sys
import zlib
from pathlib import Path

CHUNK_RE = re.compile(r'"([A-Za-z0-9+/=]+)"')
IMPORT_RE = re.compile(r'(?:\bfrom\s+|\bimport\s*\()\s*["\']([^"\']+)["\']')
SOURCE_SUFFIXES = (".ts", ".tsx", ".js", ".jsx", ".mjs")
CANDIDATE_SUFFIXES = ("", ".ts", ".tsx", ".js", ".jsx", ".mjs", "/index.ts", "/index.tsx", "/index.js")


def read_payload(path: Path) -> dict:
    """Le payload est écrit sur plusieurs lignes : `PAYLOAD_B64 = ("…" "…" )`."""
    raw = path.read_text(encoding="utf-8", errors="replace")
    start = raw.find("PAYLOAD_B64 =")
    if start < 0:
        raise SystemExit(f"{path.name} : aucun payload trouvé (est-ce un installeur ?)")
    block = raw[start:raw.find("\n)", start)]
    chunks = CHUNK_RE.findall(block)
    if not chunks:
        raise SystemExit(f"{path.name} : payload illisible")
    blob = base64.b64decode("".join(chunks))
    return json.loads(zlib.decompress(blob).decode("utf-8"))


def target_of(rel: str, spec: str) -> str | None:
    if spec.startswith("@/"):
        return "src/" + spec[2:]
    if spec.startswith(("./", "../")):
        joined = posixpath.normpath(posixpath.join(posixpath.dirname(rel), spec))
        return joined.lstrip("./") if joined.startswith("./") else joined
    return None


def gaps(payload: dict) -> list[tuple[str, str]]:
    files = payload.get("files", {})
    present = set(files)
    missing: list[tuple[str, str]] = []
    for rel, meta in files.items():
        if not rel.endswith(SOURCE_SUFFIXES):
            continue
        content = meta.get("content", "") if isinstance(meta, dict) else ""
        for spec in IMPORT_RE.findall(content):
            base = target_of(rel, spec)
            if base is None:
                continue
            if not any((base + suffix) in present for suffix in CANDIDATE_SUFFIXES):
                missing.append((rel, spec))
    return missing


def main(argv: list[str]) -> int:
    if not argv:
        print(__doc__)
        return 2
    failed = 0
    for name in argv:
        path = Path(name)
        payload = read_payload(path)
        files = payload.get("files", {})
        version = payload.get("version", "?")
        missing = gaps(payload)
        label = f"{path.name} ({version}, {len(files)} fichiers)"
        if missing:
            failed += 1
            print(f"[ÉCHEC] {label} : {len(missing)} import(s) sans fichier")
            for rel, spec in missing[:30]:
                print(f"        {rel} → {spec}")
            if len(missing) > 30:
                print(f"        … {len(missing) - 30} autre(s)")
        else:
            print(f"[OK]    {label} : payload fermé sur ses imports")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
