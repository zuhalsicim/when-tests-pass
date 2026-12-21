# Changelog

All notable changes to `when-tests-pass` are documented in this file. The project follows Semantic Versioning.

## [Unreleased]

### Changed
- Modularize monolithic TypeScript, React, CSS, SEO prerender, and Python prober files into focused modules under 450 lines each while preserving 100% backwards-compatible exports from `src/components/MysteryBench.tsx`, `src/components/LiveProber.tsx`, `src/wasm/kernel.ts`, `src/data/cases.ts`, `when_tests_pass`, and `when_tests_pass.probers`.
- Add `NOTICE`, enforced 2-line Apache-2.0 SPDX headers verified by `scripts/check_spdx.py`, `crates/invariant-kernel/deny.toml` (`cargo-deny`), `.typos.toml`, `ARCHITECTURE.md`, `CONTRIBUTING.md`, `SECURITY.md`, runnable `examples/quickstart.py`, least-privilege `zizmor`-verified workflows, and PyPI release provenance attestation with `SHA256SUMS.txt`.

## [1.1.1] - 2026-12-21

### Added
- Embed `public/mantissa-extinction.gif` demonstrating 24 IEEE-754 `float32` mantissa bits extinguishing under state offsets.
- Add `pytest --invariants-only` no-import collection mode and directory scanning in `when-tests-pass probe-code --file <dir>`.

## [1.1.0] - 2026-12-21

### Added
- Add `pytest --invariants` plugin (`when_tests_pass.pytest_plugin`) and `invariant_probe` fixture (`assert_convergence_order`, `assert_float32_survives`, `assert_signed_zero_symmetric`, `assert_numerical_code_safe`, `assert_sql_sound`, `assert_rls_safe`).
- Add Richardson step-halving convergence-order prober (`probe_convergence_order`, `measure_step_convergence`, CLI `probe-order`), IEEE-754 signed-zero symmetry prober (`probe_signed_zero_symmetry`), live float presets, and Rust 2024 edition upgrade.

## [1.0.0] - 2026-12-20

### Added
- Eight interactive invariant-deduction mysteries backed by a `#[forbid(unsafe_code)]` Rust and WebAssembly diagnostic kernel (`crates/invariant-kernel`, `public/invariant_kernel.wasm`) with exact IEEE-754 TypeScript fallback parity.
- Live browser diagnostic benches, zero-dependency Python CLI, composite GitHub Action (`action.yml`), static SEO prerendering, offline PWA precaching, and Cloudflare Worker EU D1 inbox (`worker/`).
- Archived release at Zenodo DOI `10.5281/zenodo.25073926`.
