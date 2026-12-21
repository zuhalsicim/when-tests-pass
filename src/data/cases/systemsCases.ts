// Copyright 2026 Zuhal Karadavut
// SPDX-License-Identifier: Apache-2.0

import type { MysteryCase } from "./types.ts";

export const SYSTEMS_CASES: readonly MysteryCase[] = [
  {
    id: "datafusion-signed-zero-topk",
    numberLabel: "Case 03",
    track: "Database Internals (Rust / Arrow)",
    title: "The Order-Dependent Signed Zero",
    ciStatusLabel: "CI PASS: numeric TopK sort & limit tests green",
    greenAssertion:
      "SELECT v FROM t ORDER BY v ASC LIMIT 2 passes on all non-zero float fixtures",
    scenario:
      "A columnar Rust query engine executes ORDER BY v ASC LIMIT 2 over streamed Arrow RecordBatches. The TopK operator maintains its heap using Arrow's binary RowConverter and pushes a dynamic scalar filter predicate down to the scan.",
    codeSnippet: `// Heap ordering inside TopK operator:
let cmp = left_val.total_cmp(&right_val); // IEEE-754 totalOrder: -0.0 < +0.0

// Pushed-down dynamic scan filter after batch 1 sets threshold:
let bound = normalize_sql_zero(heap_threshold); // -0.0 and +0.0 collapse to +0.0
let keep  = row_val.total_cmp(&bound) != Ordering::Less;`,
    instrumentKind: "signed-zero-batch",
    instrumentPrompt:
      "Flip the RecordBatch arrival order between [+0.0] -> [-0.0, 1.0] and [-0.0] -> [+0.0, 1.0] in the WASM prober.",
    invariantOptions: [
      {
        id: "inv-partition",
        text: "Partition-order invariance of SQL query results across RecordBatch boundaries",
      },
      {
        id: "inv-utf8",
        text: "Arrow StringView inline-prefix byte alignment",
      },
      {
        id: "inv-spill",
        text: "External disk-spill memory reservation accounting",
      },
      {
        id: "inv-nan-count",
        text: "COUNT(*) row cardinality on empty Parquet row groups",
      },
    ],
    correctInvariantId: "inv-partition",
    mechanismOptions: [
      {
        id: "mech-hash",
        text: "Random hash seeds shuffle ties without a secondary sort key",
      },
      {
        id: "mech-totalorder",
        text: "RowConverter orders -0.0 < +0.0 via IEEE-754 totalOrder while SQL dynamic filter normalization collapses signed zeros, dropping valid zero rows depending on batch order",
      },
      {
        id: "mech-simd",
        text: "AVX2 flush-to-zero CSR bit clears subnormal floats in batch 2",
      },
      {
        id: "mech-nullbit",
        text: "Arrow validity bitmap treats signbit 1 as a SQL NULL marker",
      },
    ],
    correctMechanismId: "mech-totalorder",
    explanation:
      "In IEEE-754 floating-point arithmetic, -0.0 == +0.0 under standard SQL numeric equality, whereas totalOrder places -0.0 strictly before +0.0. Mixing totalOrder comparisons with a dynamic filter boundary that normalizes -0.0 and +0.0 makes scan pruning depend on which zero arrived in the first batch.",
    fixSummary:
      "Align dynamic filter boundary semantics with the TopK comparator over signed zeros and test all batch-arrival permutations containing [-0.0, +0.0, NaN].",
    proofLinks: [
      {
        label: "Upstream PR: apache/datafusion#28195",
        url: "https://github.com/apache/datafusion/pull/28195",
      },
    ],
  },
  {
    id: "kleene-sql-not-in-rewrite",
    numberLabel: "Case 04",
    track: "Formal Verification (Lean 4 / SQL)",
    title: "The Empty Witness Under NOT IN",
    ciStatusLabel: "CI PASS: 100% fixture equivalence on seeded TPC tables",
    greenAssertion:
      "rewrite(q_not_in) == q_anti_join across 50 non-null integration tables",
    scenario:
      "A SQL transpiler rewrites WHERE cust_id NOT IN (SELECT cust_id FROM blocked) into a LEFT JOIN anti-join (WHERE b.cust_id IS NULL) so analytical engines can hash-join instead of running a nested loop.",
    codeSnippet: `-- Original query:
SELECT cust_id FROM orders
WHERE cust_id NOT IN (SELECT cust_id FROM blocked);

-- Optimizer rewrite:
SELECT o.cust_id FROM orders o
LEFT JOIN blocked b ON o.cust_id = b.cust_id
WHERE b.cust_id IS NULL;`,
    instrumentKind: "kleene-null",
    instrumentPrompt:
      "Toggle a single NULL entry inside blocked.cust_id and compare the row counts returned by NOT IN versus the anti-join rewrite.",
    invariantOptions: [
      {
        id: "inv-kleene",
        text: "Semantic row-set equivalence under Kleene three-valued logic on nullable schemas",
      },
      {
        id: "inv-fk",
        text: "B-tree index selectivity estimation under skewed zipfian keys",
      },
      {
        id: "inv-tx",
        text: "Repeatable-read snapshot isolation across concurrent inserts",
      },
      {
        id: "inv-collation",
        text: "Case-insensitive UTF-8 collation sorting",
      },
    ],
    correctInvariantId: "inv-kleene",
    mechanismOptions: [
      {
        id: "mech-dup",
        text: "LEFT JOIN duplicates rows whenever orders contains repeated cust_id values",
      },
      {
        id: "mech-unknown",
        text: "A single NULL in blocked makes 42 <> NULL evaluate to UNKNOWN, causing NOT IN to empty the entire result while LEFT JOIN treats UNKNOWN join matches as unmatched and keeps row 42",
      },
      {
        id: "mech-cast",
        text: "Implicit BIGINT-to-INT narrowing truncates keys larger than 2^31 - 1",
      },
      {
        id: "mech-limit",
        text: "Hash anti-join reorders output rows when no ORDER BY clause is present",
      },
    ],
    correctMechanismId: "mech-unknown",
    explanation:
      "Standard benchmark fixtures rarely populate NULL inside foreign-key-like lookup columns. Under SQL three-valued logic, x NOT IN (10, NULL) expands to x <> 10 AND x <> NULL, which evaluates to TRUE AND UNKNOWN = UNKNOWN, filtering out every unmatched row, whereas LEFT JOIN ... WHERE b.cust_id IS NULL retains unmatched rows.",
    fixSummary:
      "Gate the anti-join rewrite on a proven NOT NULL schema constraint (verified in Lean 4 three-valued semantics) or emit null-aware anti-join predicates.",
    proofLinks: [
      {
        label: "DOI: SQL Rewrite Soundness Scorecard (Lean 4 + DuckDB/SQLite)",
        url: "https://doi.org/10.5281/zenodo.24952532",
      },
      {
        label: "Portfolio write-up: zuhalsicimkaradavut.com",
        url: "https://zuhalsicimkaradavut.com",
      },
    ],
  },
  {
    id: "rerun-static-chunk-lineage",
    numberLabel: "Case 05",
    track: "Rust Systems & State Machines",
    title: "The Immortal Static Chunk",
    ciStatusLabel: "CI PASS: temporal ring-buffer GC & memory budget tests green",
    greenAssertion: "temporal_bytes_after_gc <= memory_budget_bytes",
    scenario:
      "A multimodal Rust visualization store separates time-indexed temporal chunks (evicted by a memory-budget garbage collector) from timeless static chunks (such as sensor extrinsics or static meshes) that overwrite prior static bindings per entity component.",
    codeSnippet: `fn insert_chunk(&mut self, chunk: Arc<Chunk>) {
    if chunk.is_static() {
        // Bind latest static chunk id for (entity, component)
        self.static_index.insert(chunk.key(), chunk.id());
        self.chunks_by_id.insert(chunk.id(), chunk);
    } else {
        self.insert_temporal_and_track_gc(chunk);
    }
}`,
    instrumentKind: "static-chunk-gc",
    instrumentPrompt:
      "Stream repeated static chunk updates (including out-of-order ChunkId arrivals) and watch live retained memory versus reachable index bindings.",
    invariantOptions: [
      {
        id: "inv-reachability",
        text: "Zero dangling retention of superseded static chunks while preserving manifest lineage and static transforms",
      },
      {
        id: "inv-send-sync",
        text: "Thread-safe Arc reference counting across worker threads",
      },
      {
        id: "inv-endian-ipc",
        text: "Zero-copy Arrow IPC buffer alignment on 64-byte boundaries",
      },
      {
        id: "inv-lockorder",
        text: "Mutex acquisition ordering between reader and writer handles",
      },
    ],
    correctInvariantId: "inv-reachability",
    mechanismOptions: [
      {
        id: "mech-arc-cycle",
        text: "Weak pointers upgrade into a cyclic Rc graph inside Chunk",
      },
      {
        id: "mech-static-skip-gc",
        text: "Static chunks intentionally skip temporal GC, so overwriting or rejecting out-of-order static bindings without evicting unreferenced ChunkIds leaks every superseded static payload permanently",
      },
      {
        id: "mech-jemalloc",
        text: "Allocator arena fragmentation prevents returning freed pages to the OS",
      },
      {
        id: "mech-clock",
        text: "Monotonic wall-clock skew drops negative timestamps during ingestion",
      },
    ],
    correctMechanismId: "mech-static-skip-gc",
    explanation:
      "Temporal GC tests only exercise time-series streams. Because static chunks live outside temporal eviction by design, replacing a static component binding (or receiving an older ChunkId out of order) leaves the superseded Arc<Chunk> inside chunks_by_id forever unless dangling static chunks are reclaimed when their last component binding disappears.",
    fixSummary:
      "Track static component reference counts across in-order and out-of-order replacements, reclaim zero-reference static chunks immediately, and verify state-machine transitions with randomized differential trials.",
    proofLinks: [
      {
        label: "Upstream Rust PR: rerun-io/rerun#13068",
        url: "https://github.com/rerun-io/rerun/pull/13068",
      },
      {
        label: "Related VM state-machine audit: mpi-dsg/clawvm#1",
        url: "https://github.com/mpi-dsg/clawvm/pull/1",
      },
    ],
  },
];
