# Security Policy

## Supported Versions

| Version | Supported |
| :--- | :--- |
| `1.1.x` (`main`) | Yes |
| `< 1.1.0` | No |

## Security Boundaries in This Repository

- **Browser workbench and WASM kernel (`src/`, `crates/invariant-kernel/`):** All diagnostic probes run locally inside the browser's WebAssembly sandbox with zero server round-trips and zero third-party Rust crates.
- **Python CLI, `pytest --invariants-only`, and GitHub Action (`python/when_tests_pass/`, `action.yml`):** Inspects source and SQL files statically without executing scanned user code or connecting to external networks.
- **Cloudflare Worker inbox (`worker/`):** Enforces a streaming 16 KB UTF-8 body cap before JSON parsing, parameterized D1 SQLite prepared statements, origin-scoped CORS headers, and HTML escaping on outbound notifications.

## Reporting a Vulnerability

Please do not open a public GitHub issue for suspected security vulnerabilities (for example, an evasion in `audit-rls` that misses a documented bypass class, a denial-of-service vector in `worker/`, or a workflow permission issue).

Report security findings privately via:

1. **GitHub Private Vulnerability Reporting:** Use the **Report a vulnerability** button under the repository's **Security** tab at `https://github.com/zuhalsicim/when-tests-pass/security/advisories/new`.
2. **Direct Email:** Send a concise reproduction to `sicimzuhal@gmail.com` with `[SECURITY] when-tests-pass` in the subject line.

You can expect an acknowledgment within 72 hours and a coordinated fix or status update within 14 days.
