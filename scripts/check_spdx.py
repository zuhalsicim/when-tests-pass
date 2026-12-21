# Copyright 2026 Zuhal Karadavut
# SPDX-License-Identifier: Apache-2.0

"""Verify exact 2-line Apache-2.0 SPDX headers across all handwritten source files."""

from __future__ import annotations

import sys
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parent.parent

IGNORED_DIRS = frozenset(
    {
        ".git",
        ".mypy_cache",
        ".pytest_cache",
        ".ruff_cache",
        ".venv",
        ".wrangler",
        "__pycache__",
        "dist",
        "node_modules",
        "release-assets",
        "target",
    }
)

SKIPPED_RELATIVE_PATHS = frozenset(
    {
        "worker/worker-configuration.d.ts",
    }
)

EXPECTED_HEADERS: dict[str, tuple[str, str]] = {
    ".py": (
        "# Copyright 2026 Zuhal Karadavut",
        "# SPDX-License-Identifier: Apache-2.0",
    ),
    ".ts": (
        "// Copyright 2026 Zuhal Karadavut",
        "// SPDX-License-Identifier: Apache-2.0",
    ),
    ".tsx": (
        "// Copyright 2026 Zuhal Karadavut",
        "// SPDX-License-Identifier: Apache-2.0",
    ),
    ".js": (
        "// Copyright 2026 Zuhal Karadavut",
        "// SPDX-License-Identifier: Apache-2.0",
    ),
    ".mjs": (
        "// Copyright 2026 Zuhal Karadavut",
        "// SPDX-License-Identifier: Apache-2.0",
    ),
    ".rs": (
        "// Copyright 2026 Zuhal Karadavut",
        "// SPDX-License-Identifier: Apache-2.0",
    ),
    ".sql": (
        "-- Copyright 2026 Zuhal Karadavut",
        "-- SPDX-License-Identifier: Apache-2.0",
    ),
    ".css": (
        "/* Copyright 2026 Zuhal Karadavut */",
        "/* SPDX-License-Identifier: Apache-2.0 */",
    ),
}


def iter_source_files(root: Path) -> list[Path]:
    collected: list[Path] = []
    for entry in sorted(root.iterdir()):
        if entry.name in IGNORED_DIRS or entry.name.endswith(".egg-info"):
            continue
        if entry.is_dir():
            collected.extend(iter_source_files(entry))
        elif entry.suffix in EXPECTED_HEADERS:
            collected.append(entry)
    return collected


def main() -> int:
    failures: list[str] = []
    checked = 0

    for path in iter_source_files(ROOT_DIR):
        rel = path.relative_to(ROOT_DIR).as_posix()
        if rel in SKIPPED_RELATIVE_PATHS:
            continue
        expected = EXPECTED_HEADERS[path.suffix]
        lines = path.read_text(encoding="utf-8").splitlines()
        checked += 1
        if len(lines) < 2 or (lines[0], lines[1]) != expected:
            failures.append(f"{rel}: missing exact 2-line Apache-2.0 SPDX header")

    if failures:
        sys.stderr.write("SPDX header verification failed:\n")
        for failure in failures:
            sys.stderr.write(f"  - {failure}\n")
        return 1

    sys.stdout.write(f"[spdx] Verified 2-line Apache-2.0 headers across {checked} files.\n")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
