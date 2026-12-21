# Contributing

Contributions that add reproducible invariant counterexamples, tighten false-positive guards, or improve numerical and SQL/RLS diagnostics are welcome.

## Design Standards

- **Zero runtime bloat:** `python/when_tests_pass/` uses only the Python 3.10+ standard library (with `pytest` used only when the optional `pytest11` plugin entrypoint is invoked by `pytest`), and `crates/invariant-kernel/` uses only the Rust standard library with `#[forbid(unsafe_code)]` on `core`.
- **Module size ceiling:** Keep every handwritten source file under 450 lines. Place new case definitions, diagnostic panels, or probers in focused submodules and re-export public symbols cleanly.
- **File hygiene:** Use UTF-8 and LF (`\n`) line endings across all files. Include the 2-line Apache-2.0 SPDX copyright header at the top of every handwritten `.py`, `.ts`, `.tsx`, `.js`, `.mjs`, `.rs`, `.sql`, and `.css` file.

## Local Verification Checklist

Run the full verification suite before opening a pull request:

```bash
# 1. Rust & WebAssembly kernel
cargo fmt --manifest-path crates/invariant-kernel/Cargo.toml --check
cargo clippy --manifest-path crates/invariant-kernel/Cargo.toml --all-targets -- -D warnings
cargo test --manifest-path crates/invariant-kernel/Cargo.toml

# 2. Python package, pytest plugin, scripts, and runnable example
ruff check python examples scripts
mypy --strict python examples scripts
pytest python/tests -q
pytest --invariants python/when_tests_pass -q
python examples/quickstart.py
python scripts/check_spdx.py

# 3. Web workbench and canon checks
npm run canon
npm run typecheck
npm run lint
npm test
npm run build

# 4. Cloudflare Worker inbox
cd worker && npm run typecheck && npm test
```

## Licensing

By submitting a pull request, you agree that your contribution is licensed under the Apache License, Version 2.0 (`LICENSE`).
