## Summary

- **Mechanism or bug class addressed:**
- **Broken invariant or false-positive fixed:**

## Verification

- [ ] `npm run canon && npm run typecheck && npm run lint && npm test && npm run build`
- [ ] `ruff check python examples scripts && mypy --strict python examples scripts`
- [ ] `pytest python/tests -q && pytest --invariants python/when_tests_pass -q`
- [ ] `python examples/quickstart.py && python scripts/check_spdx.py`
- [ ] `cargo test --manifest-path crates/invariant-kernel/Cargo.toml`
- [ ] Every modified handwritten source file remains under 450 lines with 2-line Apache-2.0 SPDX headers and LF line endings
