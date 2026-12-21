// Copyright 2026 Zuhal Karadavut
// SPDX-License-Identifier: Apache-2.0

import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { SEO_CASES } from "./seo-cases-data.mjs";

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const distDir = resolve(rootDir, "dist");
const BASE_URL = "https://zuhalsicimkaradavut.com/when-tests-pass";
const TODAY = "2026-12-21";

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

for (const c of SEO_CASES) {
  const caseDir = resolve(distDir, "cases", c.id);
  mkdirSync(caseDir, { recursive: true });
  writeFileSync(resolve(caseDir, "index.html"), renderCasePage(c), "utf8");
}

const rootHtmlPath = resolve(distDir, "index.html");
const rootHtml = readFileSync(rootHtmlPath, "utf8");
const fallbackSummary = `<div id="root"><main style="max-width:920px;margin:0 auto;padding:2rem 1rem;color:#e8eef5;font-family:system-ui,sans-serif"><h1>When Tests Pass: Interactive Invariant Deduction &amp; Rust WASM Diagnostic Bench</h1><p>Eight interactive deduction cases and a compiled safe Rust WebAssembly prober covering real scientific computing, Apache Arrow query engine, Lean 4 SQL three-valued logic, medical imaging CT registration, computational biology, and PostgreSQL Row-Level Security bugs where unit tests passed while core invariants broke.</p><ul>${SEO_CASES.map((c) => `<li><a href="./cases/${c.id}/">${escapeHtml(c.numberLabel)}: ${escapeHtml(c.seoTitle)}</a></li>`).join("")}</ul><p>Author: <a href="https://zuhalsicimkaradavut.com">Zuhal Karadavut</a> (<a href="https://github.com/zuhalsicim/when-tests-pass">GitHub repository</a>).</p></main></div>`;
writeFileSync(
  rootHtmlPath,
  rootHtml.replace('<div id="root"></div>', fallbackSummary),
  "utf8",
);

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

const llmsTxt = [
  "# When Tests Pass: Interactive Invariant Deduction & Rust WASM Diagnostic Bench",
  "",
  "> Open-source interactive laboratory, 2.2 KB safe Rust WebAssembly kernel, zero-dependency Python 3.10+ CLI & pytest --invariants plugin, and composite GitHub Action for silent numerical, SQL three-valued logic, signed-zero, medical-imaging, and PostgreSQL Row-Level Security bugs that survive green test suites.",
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
  "- Pytest Plugin: `pip install git+https://github.com/zuhalsicim/when-tests-pass && pytest --invariants`",
  "- Rust CLI: `cargo install --git https://github.com/zuhalsicim/when-tests-pass invariant-kernel && when-tests-pass-rs scorecard`",
  "- GitHub Action: `uses: zuhalsicim/when-tests-pass@v1.1.1`",
  "",
].join("\n");
writeFileSync(resolve(distDir, "llms.txt"), llmsTxt, "utf8");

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
