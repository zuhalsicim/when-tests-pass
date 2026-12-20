// SPDX-License-Identifier: Apache-2.0
// Prerenders 8 static SEO HTML case pages, crawlable root fallback, sitemap.xml, and llms.txt into dist/.

import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const distDir = resolve(rootDir, "dist");
const BASE_URL = "https://zuhalsicimkaradavut.com/when-tests-pass";
const TODAY = "2026-12-20";

const SEO_CASES = [
  {
    id: "rk4-stage4-order-drop",
    numberLabel: "Case 01",
    track: "SciML & PDE Solvers",
    seoTitle:
      "RK4 Integrator Order Drop (Stage 4 rhs2 vs rhs3): Why Fixed-dt Tests Pass at 3rd Order",
    description:
      "How a classical 4-stage Runge-Kutta incompressible fluid step passes divergence and fixed-dt tolerance tests while Stage 4 evaluates u + dt * rhs2 instead of u + dt * rhs3, dropping global convergence order from 4 to 3.",
    greenAssertion: "max(|div(u_next)|) < 1e-6 and single-step L2 error < 1e-3",
    code: `def rk4_step(rhs, u, dt):
    rhs1 = rhs(u)
    rhs2 = rhs(u + 0.5 * dt * rhs1)
    rhs3 = rhs(u + 0.5 * dt * rhs2)
    rhs4 = rhs(u + dt * rhs2)  # Bug: reuses rhs2 instead of rhs3
    return u + (dt / 6.0) * (rhs1 + 2.0 * rhs2 + 2.0 * rhs3 + rhs4)`,
    brokenInvariant:
      "Fourth-order global truncation scaling O(dt^4) under step-halving refinement.",
    mechanism:
      "Because quadrature weights (1, 2, 2, 1) / 6 still sum to 1, single-step smoke checks at a coarse fixed timestep pass cleanly. Evaluating Stage 4 at u + dt * rhs2 leaves the O(dt^3) Taylor term uncancelled, dropping empirical log-log convergence slope from 4.00 to 3.00.",
    fix: "Evaluate Stage 4 at u + dt * rhs3 and assert empirical step-halving log-log slope >= 3.95 in CI.",
    proofUrl: "https://github.com/tum-pbs/PhiFlow/pull/219",
    proofLabel: "Merged upstream fix: tum-pbs/PhiFlow#219",
  },
  {
    id: "stencil-offset-and-physics-gate",
    numberLabel: "Case 02",
    track: "SciML & Numerical Physics",
    seoTitle:
      "Float32 Precision Loss on Background Offsets (288.15 K + 1e-5 K) & Physics Surrogate Conservation Gates",
    description:
      "Why storing absolute Kelvin (288.15 K) in IEEE-754 binary32 loses 100% of a 1e-5 K tendency while snapshot L2 error stays below 0.001%, and how deterministic conservation gates catch quantized surrogates breaking physical laws.",
    greenAssertion: "rel_l2_error(T_pred, T_ref) == 0.00055 across validation snapshots",
    code: `T_state = np.float32(288.15)
dT_step = np.float32(1.0e-5)
T_next  = np.float32(T_state + dT_step)  # ULP at 288.15 is ~3.05e-5 -> 0 surviving bits`,
    brokenInvariant:
      "Non-zero cumulative tendency accumulation and monotone thermal energy conservation across rollout steps.",
    mechanism:
      "Around 288.15 in IEEE-754 binary32, 1 ULP is 2^-15 (~3.05e-5), so adding 1e-5 rounds straight back to 288.15 while single-step relative error against 288.15 looks tiny. Similarly, quantized neural surrogates can pass aggregate holdout error thresholds while violating energy conservation on trajectories.",
    fix: "Store state perturbations around a reference profile so binary32 mantissa bits resolve small tendencies, and enforce a deterministic conservation-law gate at inference.",
    proofUrl: "https://doi.org/10.5281/zenodo.24952062",
    proofLabel: "Zenodo DOI: 10.5281/zenodo.24952062 (When Aggregate Metrics Pass and Physics Breaks)",
  },
  {
    id: "datafusion-signed-zero-topk",
    numberLabel: "Case 03",
    track: "Database Internals (Rust / Apache Arrow)",
    seoTitle:
      "IEEE-754 Signed Zero (-0.0 vs +0.0) totalOrder vs SQL Dynamic Filter Pushdown in TopK Queries",
    description:
      "Why mixing Arrow RowConverter IEEE-754 totalOrder(-0.0 < +0.0) in a TopK heap with a normalized SQL dynamic scan filter silently drops valid zero rows depending on RecordBatch arrival order.",
    greenAssertion: "SELECT v FROM t ORDER BY v ASC LIMIT 2 passes on non-zero float fixtures",
    code: `let cmp = left_val.total_cmp(&right_val); // IEEE-754 totalOrder: -0.0 < +0.0
let bound = normalize_sql_zero(heap_threshold); // collapses -0.0 and +0.0 to +0.0
let keep  = row_val.total_cmp(&bound) != Ordering::Less;`,
    brokenInvariant:
      "Partition and batch-arrival order invariance of SQL query results across streamed Arrow RecordBatches.",
    mechanism:
      "Under SQL numeric equality -0.0 = +0.0, whereas IEEE-754 totalOrder places -0.0 strictly below +0.0. Normalizing the dynamic filter threshold to +0.0 while pruning rows with totalOrder drops -0.0 whenever +0.0 arrives in an earlier batch.",
    fix: "Keep TopK heap ordering and pushed-down dynamic filter boundary predicates consistent across [-0.0, +0.0, NaN] and test all batch permutations.",
    proofUrl: "https://github.com/apache/datafusion/pull/28195",
    proofLabel: "Upstream PR: apache/datafusion#28195",
  },
  {
    id: "kleene-sql-not-in-rewrite",
    numberLabel: "Case 04",
    track: "Formal Verification (Lean 4 / SQL Three-Valued Logic)",
    seoTitle:
      "Why SQL NOT IN Returns 0 Rows When NULL Exists While LEFT JOIN IS NULL Keeps Rows (Kleene 3VL)",
    description:
      "Formal counterexample and constructive Lean 4 three-valued logic analysis of rewriting WHERE x NOT IN (SELECT ...) into LEFT JOIN ... WHERE b.x IS NULL on nullable database columns.",
    greenAssertion: "rewrite(q_not_in) == q_anti_join across 50 non-null benchmark tables",
    code: `-- Returns 0 rows when blocked contains (10), (NULL):
SELECT cust_id FROM orders WHERE cust_id NOT IN (SELECT cust_id FROM blocked);

-- Returns 1 row (42) on the exact same tables:
SELECT o.cust_id FROM orders o LEFT JOIN blocked b ON o.cust_id = b.cust_id WHERE b.cust_id IS NULL;`,
    brokenInvariant:
      "Semantic row-set equivalence under Kleene three-valued logic (TRUE, FALSE, UNKNOWN) on nullable schemas.",
    mechanism:
      "In SQL three-valued logic, 42 NOT IN (10, NULL) expands to (42 <> 10) AND (42 <> NULL), which evaluates to TRUE AND UNKNOWN = UNKNOWN, so WHERE discards every row. A LEFT JOIN treats UNKNOWN join predicates as non-matching and keeps row 42 with b.cust_id = NULL.",
    fix: "Use NOT EXISTS, or require a verified NOT NULL constraint (or explicit WHERE col IS NOT NULL filter) before rewriting NOT IN to an anti-join.",
    proofUrl: "https://doi.org/10.5281/zenodo.24952532",
    proofLabel: "Zenodo DOI: 10.5281/zenodo.24952532 (SQL Rewrite Soundness Scorecard)",
  },
  {
    id: "rerun-static-chunk-lineage",
    numberLabel: "Case 05",
    track: "Rust Systems & State Machines",
    seoTitle:
      "Out-of-Order Static Chunk Memory Leak When Timeless Bindings Skip Temporal GC in Rust",
    description:
      "How timeless static chunks in a multimodal Rust visualization store bypass temporal ring-buffer garbage collection and leak superseded payloads permanently across in-order and out-of-order replacements.",
    greenAssertion: "temporal_bytes_after_gc <= memory_budget_bytes",
    code: `if chunk.is_static() {
    self.static_index.insert(chunk.key(), chunk.id());
    self.chunks_by_id.insert(chunk.id(), chunk); // prior static ChunkId stays retained
}`,
    brokenInvariant:
      "Zero dangling retention of superseded static chunks while preserving manifest lineage and static transforms.",
    mechanism:
      "Temporal GC tests only exercise time-indexed data. Because static chunks intentionally skip temporal eviction, overwriting a static component binding (or rejecting an older out-of-order static chunk) without reclaiming zero-reference static ChunkIds retains every superseded static payload forever.",
    fix: "Track component reference counts on static chunks across in-order and out-of-order arrivals and evict unreferenced static chunks immediately.",
    proofUrl: "https://github.com/rerun-io/rerun/pull/13068",
    proofLabel: "Upstream Rust PR: rerun-io/rerun#13068",
  },
  {
    id: "monai-ct-hounsfield-lncc",
    numberLabel: "Case 06",
    track: "Medical Imaging & Inverse Problems",
    seoTitle:
      "Float32 Catastrophic Cancellation in 3D CT LocalNormalizedCrossCorrelationLoss at -1024 HU",
    description:
      "Why single-pass float32 variance E[X^2] - E[X]^2 passes zero-centered synthetic phantom tests and collapses on clinical lung CT air windows around -1024 Hounsfield Units.",
    greenAssertion: "grad_norm(LNCC(pred, target)) matches finite differences on N(0, 1) phantoms",
    code: `mean_I  = window_sum(I_f32) / N
mean_I2 = window_sum(I_f32 * I_f32) / N
var_I   = mean_I2 - mean_I * mean_I  # At -1024 HU, I^2 ~= 1.05e6 (binary32 ULP = 0.0625)`,
    brokenInvariant:
      "Shift invariance of sliding-window local variance Var(X + c) == Var(X) across Hounsfield intensity baselines.",
    mechanism:
      "Zero-centered synthetic unit tests keep E[X]^2 near zero. On clinical CT scans padded with -1024 HU air, squaring intensities produces ~1,048,576 where binary32 step size is 0.0625, wiping out subtle tissue variance (~2.5e-3) in E[X^2] - E[X]^2 and destabilizing registration gradients.",
    fix: "Subtract the local window mean before squaring or accumulate local second moments in float64.",
    proofUrl: "https://github.com/Project-MONAI/MONAI/pull/9369",
    proofLabel: "Upstream medical imaging PR: Project-MONAI/MONAI#9369",
  },
  {
    id: "compbio-equivariant-and-mgf-join",
    numberLabel: "Case 07",
    track: "Computational Biology & Equivariant ML",
    seoTitle:
      "JAX Spherical Harmonics Leading Batch-Axis Bugs & Reordered MGF Precursor m/z Joins in Proteomics",
    description:
      "Why hardcoded axis=0 spatial norms pass on single (3,) vectors while mixing molecules in (B, N, 3) batches, and why positional MGF spectrum attachment silently corrupts peptide-spectrum precursor masses.",
    greenAssertion: "single_vector_jvp_ok and ordered_fixture_mgf_ok",
    code: `spectra = read_mgf(mgf_path)
preds_df["precursor_mz"] = [s.precursor_mz for s in spectra]  # positional assignment
norm_r = jnp.linalg.norm(r_xyz, axis=0)  # collapses batch dimension on (B, N, 3)`,
    brokenInvariant:
      "Leading-batch equivariance under vmap and permutation-invariant relational joins on spectrum identifiers.",
    mechanism:
      "Single-vector (3,) and unshuffled 10-scan MGF fixtures hide both bugs without raising exceptions. In production conformer batches (B, N, 3) and async multi-worker inference, axis=0 mixes distinct conformers and positional list attachment pairs peptides with the wrong experimental precursor mass.",
    fix: "Reduce spatial coordinates over trailing axis=-1 with leading-batch vmap tests, and join experimental spectra explicitly by unique spectrum_id with precursor m/z tolerance checks.",
    proofUrl: "https://github.com/instadeepai/e3j/pull/14",
    proofLabel: "Merged upstream JAX fix: instadeepai/e3j#14",
  },
  {
    id: "postgres-force-rls-isolation",
    numberLabel: "Case 08",
    track: "Security-by-Design",
    seoTitle:
      "Why PostgreSQL ENABLE ROW LEVEL SECURITY Fails Without FORCE ROW LEVEL SECURITY for Table Owners",
    description:
      "How PostgreSQL multi-tenant schemas with ENABLE ROW LEVEL SECURITY still leak every tenant's rows when the backend pool connects as the migration/table-owner role or queries views without security_invoker = true.",
    greenAssertion: "GET /api/records?tenant=A returns 0 rows from tenant B in ORM tests",
    code: `ALTER TABLE clinical_notes ENABLE ROW LEVEL SECURITY;
-- Missing: ALTER TABLE clinical_notes FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON clinical_notes
  USING (tenant_id = current_setting('app.tenant_id')::uuid);`,
    brokenInvariant:
      "Fail-closed multi-tenant isolation across all database execution paths, including table-owner pools, INSERT/UPDATE writes, and SQL views.",
    mechanism:
      "PostgreSQL exempts table owners from row-level security policies unless FORCE ROW LEVEL SECURITY is explicitly enabled, and views run with view-owner privileges unless WITH (security_invoker = true) is set on PostgreSQL 15+. When the app pool reuses the migration owner role, raw queries see every tenant's rows.",
    fix: "Set both ENABLE and FORCE ROW LEVEL SECURITY, connect application pools as a non-owner role without BYPASSRLS, add explicit WITH CHECK clauses with NULLIF(current_setting('app.tenant_id', true), ''), and set security_invoker = true on views.",
    proofUrl: "https://github.com/SonarSource/sonar-scanner-cargo/pull/83",
    proofLabel: "Approved upstream security PR: SonarSource/sonar-scanner-cargo#83",
  },
];

function escapeHtml(value) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderCasePage(c) {
  const canonical = `${BASE_URL}/cases/${c.id}/`;
  const interactiveHref = `../../?case=${c.id}`;
  const jsonLd = JSON.stringify({
    "@context": "https://schema.org",
    "@type": "TechArticle",
    headline: c.seoTitle,
    description: c.description,
    datePublished: TODAY,
    dateModified: TODAY,
    url: canonical,
    image: `${BASE_URL}/og-card.png`,
    author: {
      "@type": "Person",
      name: "Zuhal Karadavut",
      url: "https://zuhalsicimkaradavut.com",
      sameAs: [
        "https://github.com/zuhalsicim",
        "https://orcid.org/0009-0008-0228-3282",
        "https://www.linkedin.com/in/zuhal-sicim-70908b167",
      ],
    },
    isPartOf: {
      "@type": "WebApplication",
      name: "When Tests Pass",
      url: `${BASE_URL}/`,
    },
  });

  const otherLinks = SEO_CASES.filter((other) => other.id !== c.id)
    .map(
      (other) =>
        `<li><a href="../${other.id}/">${escapeHtml(other.numberLabel)} (${escapeHtml(other.track)}): ${escapeHtml(other.seoTitle)}</a></li>`,
    )
    .join("\n          ");

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <title>${escapeHtml(c.seoTitle)} | When Tests Pass</title>
    <meta name="description" content="${escapeHtml(c.description)}" />
    <link rel="canonical" href="${canonical}" />
    <link rel="icon" type="image/svg+xml" href="../../favicon.svg" />
    <meta property="og:type" content="article" />
    <meta property="og:site_name" content="When Tests Pass" />
    <meta property="og:title" content="${escapeHtml(c.seoTitle)}" />
    <meta property="og:description" content="${escapeHtml(c.description)}" />
    <meta property="og:url" content="${canonical}" />
    <meta property="og:image" content="${BASE_URL}/og-card.png" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escapeHtml(c.seoTitle)}" />
    <meta name="twitter:description" content="${escapeHtml(c.description)}" />
    <meta name="twitter:image" content="${BASE_URL}/og-card.png" />
    <script type="application/ld+json">${jsonLd}</script>
    <style>
      :root { color-scheme: dark; }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        background: #0b0f14;
        color: #e8eef5;
        font-family: Inter, "Segoe UI", system-ui, -apple-system, sans-serif;
        line-height: 1.62;
      }
      main { max-width: 860px; margin: 0 auto; padding: 2.2rem 1.25rem 4rem; }
      a { color: #e0a458; text-underline-offset: 3px; }
      .kicker {
        font-family: ui-monospace, Consolas, monospace;
        font-size: 0.78rem;
        text-transform: uppercase;
        letter-spacing: 0.05em;
        color: #82e3af;
      }
      h1 {
        font-family: Georgia, "Palatino Linotype", serif;
        font-size: clamp(1.65rem, 3.2vw, 2.3rem);
        line-height: 1.2;
        margin: 0.45rem 0 0.8rem;
      }
      h2 {
        font-family: Georgia, "Palatino Linotype", serif;
        font-size: 1.25rem;
        margin: 1.75rem 0 0.55rem;
      }
      .card {
        background: #111720;
        border: 1px solid #253243;
        border-radius: 10px;
        padding: 1.1rem 1.25rem;
        margin: 1.1rem 0;
      }
      pre {
        background: #0d131b;
        border: 1px solid #253243;
        border-radius: 8px;
        padding: 1rem;
        overflow-x: auto;
        font-family: ui-monospace, Consolas, monospace;
        font-size: 0.85rem;
        color: #d5e2f2;
      }
      .cta {
        display: inline-block;
        margin-top: 0.6rem;
        margin-right: 0.75rem;
        padding: 0.68rem 1.15rem;
        border-radius: 8px;
        background: #e0a458;
        color: #0b0f14;
        font-weight: 600;
        text-decoration: none;
      }
      .cta-sec {
        display: inline-block;
        margin-top: 0.6rem;
        padding: 0.66rem 1.05rem;
        border-radius: 8px;
        border: 1px solid #374a62;
        background: #151d28;
        color: #e8eef5;
        text-decoration: none;
      }
      ul { padding-left: 1.2rem; color: #b5c3d4; }
      li { margin-bottom: 0.45rem; }
      footer {
        margin-top: 2.6rem;
        padding-top: 1.2rem;
        border-top: 1px solid #253243;
        font-size: 0.86rem;
        color: #9aa9bc;
      }
    </style>
  </head>
  <body>
    <main>
      <div class="kicker">${escapeHtml(c.numberLabel)} · ${escapeHtml(c.track)} · Green CI Failure Analysis</div>
      <h1>${escapeHtml(c.seoTitle)}</h1>
      <p>${escapeHtml(c.description)}</p>

      <div>
        <a class="cta" href="${interactiveHref}">Open Interactive Rust WASM Probe (${escapeHtml(c.numberLabel)})</a>
        <a class="cta-sec" href="../../?tab=prober">Paste Your Own Code / SQL / DDL</a>
      </div>

      <div class="card">
        <strong>Passing CI Assertion:</strong> <code>${escapeHtml(c.greenAssertion)}</code>
      </div>

      <h2>Minimal Code Pattern</h2>
      <pre><code>${escapeHtml(c.code)}</code></pre>

      <h2>Broken Physical or Formal Invariant</h2>
      <p>${escapeHtml(c.brokenInvariant)}</p>

      <h2>Why Unit Tests Stay Green While Production Breaks</h2>
      <p>${escapeHtml(c.mechanism)}</p>

      <h2>Engineering Safeguard</h2>
      <p>${escapeHtml(c.fix)}</p>
      <p><a href="${escapeHtml(c.proofUrl)}" rel="noreferrer">${escapeHtml(c.proofLabel)}</a></p>

      <h2>Reproduce From Terminal or GitHub Actions CI</h2>
      <pre><code>uvx --from git+https://github.com/zuhalsicim/when-tests-pass when-tests-pass scorecard
cargo install --git https://github.com/zuhalsicim/when-tests-pass invariant-kernel
when-tests-pass-rs scorecard</code></pre>

      <h2>More Green-CI Invariant Mysteries</h2>
      <ul>
          ${otherLinks}
      </ul>

      <footer>
        Built by <a href="https://zuhalsicimkaradavut.com">Zuhal Karadavut</a> (<a href="https://github.com/zuhalsicim/when-tests-pass">GitHub source</a> · <a href="../../?tab=teams">About &amp; For R&amp;D Engineering Teams in Germany</a>).
      </footer>
    </main>
  </body>
</html>
`;
}

// 1. Write 8 static SEO case pages
for (const c of SEO_CASES) {
  const caseDir = resolve(distDir, "cases", c.id);
  mkdirSync(caseDir, { recursive: true });
  writeFileSync(resolve(caseDir, "index.html"), renderCasePage(c), "utf8");
}

// 2. Inject crawlable static summary into dist/index.html <div id="root">...</div> so search crawlers index all 8 links immediately
const rootHtmlPath = resolve(distDir, "index.html");
const rootHtml = readFileSync(rootHtmlPath, "utf8");
const fallbackSummary = `<div id="root"><main style="max-width:920px;margin:0 auto;padding:2rem 1rem;color:#e8eef5;font-family:system-ui,sans-serif"><h1>When Tests Pass: Interactive Invariant Deduction &amp; Rust WASM Diagnostic Bench</h1><p>Eight interactive deduction cases and a compiled safe Rust WebAssembly prober covering real scientific computing, Apache Arrow query engine, Lean 4 SQL three-valued logic, medical imaging CT registration, computational biology, and PostgreSQL Row-Level Security bugs where unit tests passed while core invariants broke.</p><ul>${SEO_CASES.map((c) => `<li><a href="./cases/${c.id}/">${escapeHtml(c.numberLabel)}: ${escapeHtml(c.seoTitle)}</a></li>`).join("")}</ul><p>Author: <a href="https://zuhalsicimkaradavut.com">Zuhal Karadavut</a> (<a href="https://github.com/zuhalsicim/when-tests-pass">GitHub repository</a>).</p></main></div>`;
writeFileSync(
  rootHtmlPath,
  rootHtml.replace('<div id="root"></div>', fallbackSummary),
  "utf8",
);

// 3. Generate dist/sitemap.xml
const allUrls = [
  `${BASE_URL}/`,
  ...SEO_CASES.map((c) => `${BASE_URL}/cases/${c.id}/`),
];
const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${allUrls
  .map(
    (u) => `  <url>
    <loc>${u}</loc>
    <lastmod>${TODAY}</lastmod>
  </url>`,
  )
  .join("\n")}
</urlset>
`;
writeFileSync(resolve(distDir, "sitemap.xml"), sitemapXml, "utf8");

// 4. Generate dist/llms.txt for AI search engines and coding agents
const llmsTxt = [
  "# When Tests Pass: Interactive Invariant Deduction & Rust WASM Diagnostic Bench",
  "",
  "> Open-source interactive laboratory, 1.9 KB safe Rust WebAssembly kernel, zero-dependency Python 3.12 CLI, and composite GitHub Action for silent numerical, SQL three-valued logic, signed-zero, medical-imaging, and PostgreSQL Row-Level Security bugs that survive green test suites.",
  "",
  `- Live Web Application: ${BASE_URL}/`,
  "- Source Repository: https://github.com/zuhalsicim/when-tests-pass",
  "- Author: Zuhal Karadavut (https://zuhalsicimkaradavut.com | ORCID https://orcid.org/0009-0008-0228-3282)",
  "",
  "## Eight Crawlable Green-CI Failure Case Write-Ups",
  ...SEO_CASES.map(
    (c) =>
      `- [${c.numberLabel}: ${c.seoTitle}](${BASE_URL}/cases/${c.id}/): ${c.description}`,
  ),
  "",
  "## CLI & CI Usage",
  "- Python CLI: `uvx --from git+https://github.com/zuhalsicim/when-tests-pass when-tests-pass scorecard`",
  "- Rust CLI: `cargo install --git https://github.com/zuhalsicim/when-tests-pass invariant-kernel && when-tests-pass-rs scorecard`",
  "- GitHub Action: `uses: zuhalsicim/when-tests-pass@v1.0.0`",
  "",
].join("\n");
writeFileSync(resolve(distDir, "llms.txt"), llmsTxt, "utf8");

// 5. Enrich dist/sw.js precache manifest with compiled hashed assets for full offline support
const swPath = resolve(distDir, "sw.js");
const assetsDir = resolve(distDir, "assets");
if (existsSync(swPath) && existsSync(assetsDir)) {
  const assetEntries = readdirSync(assetsDir)
    .filter((f) => f.endsWith(".js") || f.endsWith(".css"))
    .sort()
    .map((f) => `  "./assets/${f}",`);
  if (assetEntries.length > 0) {
    const swRaw = readFileSync(swPath, "utf8");
    const updatedSw = swRaw.replace(
      '  "./apple-touch-icon.png",',
      `  "./apple-touch-icon.png",\n${assetEntries.join("\n")}`,
    );
    writeFileSync(swPath, updatedSw, "utf8");
  }
}

console.log(
  `[prerender-seo] Generated ${String(SEO_CASES.length)} static SEO case pages, crawlable index.html, sitemap.xml, and llms.txt.`,
);
