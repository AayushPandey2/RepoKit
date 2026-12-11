#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { flagValue, isMain, sectionEnds, stripFencedCodeBlocks } from "./cli-utils.mjs";

import { validateIssueRegistry } from "./validate-outputs.mjs";

const ACTIONABLE_STATUSES = new Set(["CONFIRMED", "INTERMITTENT", "PARTIAL", "REOPENED"]);
const SEV_RANK = { P0: 0, P1: 1, P2: 2, P3: 3, P4: 4, "N/A": 5 };

export function normalizeFilePath(spec) {
  let s = String(spec || "").trim().replace(/^`+|`+$/g, "");
  // Strip trailing :12 or :12-45 or (lines 12-45)
  s = s.replace(/:\d+(?:-\d+)?$/, "").replace(/\s*\([^)]*\)$/, "").trim();
  s = s.replace(/^\.\//, "").replace(/\\/g, "/");
  return s;
}

function normalizeRootCause(rc) {
  return String(rc || "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function maxSeverity(sevs) {
  let best = "N/A";
  for (const s of sevs) {
    if (Object.hasOwn(SEV_RANK, s) && SEV_RANK[s] < SEV_RANK[best]) {
      best = s;
    }
  }
  return best;
}

export function parseRoadmapProposals(rawText) {
  const trimmed = String(rawText || "").trim();
  if (!trimmed) return [];
  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    const parsed = JSON.parse(trimmed);
    const arr = Array.isArray(parsed) ? parsed : parsed.proposals || [];
    return arr
      .filter((p) => String(p.status || "").toUpperCase() === "APPROVED")
      .map((p) => ({
        id: String(p.id),
        title: String(p.title || p.id),
        tier: Number.isInteger(p.tier) ? p.tier : 2,
        target_files: (p.target_files || []).map(normalizeFilePath).filter(Boolean),
      }));
  }

  const proposals = [];
  const markdown = stripFencedCodeBlocks(trimmed);
  const matches = [...markdown.matchAll(/^###\s+(PROP-[A-Za-z0-9_-]+):\s*(.+)$/gm)]
    .map((match) => ({ id: match[1], title: match[2].trim(), start: match.index }));
  const ends = sectionEnds(markdown, matches);
  for (let i = 0; i < matches.length; i += 1) {
    const sec = markdown.slice(matches[i].start, ends[i]);

    const statusM = sec.match(/^\s*-\s*Status:\s*(.+)$/im);
    if (!statusM || !/\bAPPROVED\b/i.test(statusM[1])) continue;

    const filesM = sec.match(/^\s*-\s*Target files and components:\s*(.+)$/im);
    const files = [];
    if (filesM) {
      const line = filesM[1];
      const backticks = [...line.matchAll(/`([^`]+)`/g)].map((x) => x[1]);
      const tokens =
        backticks.length > 0
          ? backticks
          : line.split(/[,;]+/).map((x) => x.trim());
      for (const t of tokens) {
        const norm = normalizeFilePath(t);
        if (norm) files.push(norm);
      }
    }

    const tierM = sec.match(/\bTier\s*([123])\b/i);
    proposals.push({
      id: matches[i].id,
      title: matches[i].title,
      tier: tierM ? parseInt(tierM[1], 10) : 2,
      target_files: [...new Set(files)],
    });
  }
  return proposals;
}

function analyzeDependencies(ids, edgesFromBlockerToBlocked) {
  const state = new Map();
  const stack = [];
  const cycles = [];
  const seen = new Set();
  const finished = [];

  function dfs(u) {
    state.set(u, 1);
    stack.push(u);
    for (const v of edgesFromBlockerToBlocked.get(u) || []) {
      const st = state.get(v);
      if (st === 1) {
        const idx = stack.indexOf(v);
        const cyc = [...stack.slice(idx), v];
        const minNode = cyc.slice(0, -1).reduce((a, b) => (a < b ? a : b));
        const rot = cyc.indexOf(minNode);
        const key = [...cyc.slice(rot, -1), ...cyc.slice(0, rot), minNode].join("->");
        if (!seen.has(key)) {
          seen.add(key);
          cycles.push(cyc);
        }
      } else if (!st) {
        dfs(v);
      }
    }
    stack.pop();
    state.set(u, 2);
    finished.push(u);
  }

  for (const id of ids) {
    if (!state.get(id)) dfs(id);
  }
  return { cycles, finished };
}

// Collapse mutually reachable issues so every edge between components
// still imposes a strict ordering, including edges between distinct cycles.
function findComponents(finished, blockersOf) {
  const visited = new Set();
  const components = [];
  for (const id of finished.reverse()) {
    if (visited.has(id)) continue;
    const members = [id];
    visited.add(id);
    for (let i = 0; i < members.length; i += 1) {
      for (const blocker of blockersOf.get(members[i])) {
        if (visited.has(blocker)) continue;
        visited.add(blocker);
        members.push(blocker);
      }
    }
    components.push(members.sort());
  }
  return components;
}

function layerComponents(components, dependents) {
  const componentOf = new Map();
  for (const members of components) {
    for (const id of members) componentOf.set(id, members);
  }

  const nextComponents = new Map();
  const inDegree = new Map(components.map((members) => [members, 0]));
  for (const members of components) {
    const next = new Set();
    for (const id of members) {
      for (const dependent of dependents.get(id)) {
        const target = componentOf.get(dependent);
        if (target !== members) next.add(target);
      }
    }
    nextComponents.set(members, next);
    for (const target of next) inDegree.set(target, inDegree.get(target) + 1);
  }

  const waves = [];
  let frontier = components.filter((members) => inDegree.get(members) === 0);
  while (frontier.length > 0) {
    const readyIds = frontier.filter((members) => members.length === 1).flat();
    if (readyIds.length > 0) waves.push({ ids: readyIds.sort(), isCycle: false });

    const readyCycles = frontier.filter((members) => members.length > 1);
    readyCycles.sort(([a], [b]) => a.localeCompare(b));
    for (const members of readyCycles) waves.push({ ids: members, isCycle: true });

    const next = [];
    for (const members of frontier) {
      for (const target of nextComponents.get(members)) {
        const remaining = inDegree.get(target) - 1;
        inDegree.set(target, remaining);
        if (remaining === 0) next.push(target);
      }
    }
    frontier = next;
  }
  return waves;
}

function reachableIds(startId, adj) {
  const visited = new Set([startId]);
  const queue = [startId];
  for (let i = 0; i < queue.length; i += 1) {
    for (const dependent of adj.get(queue[i])) {
      if (visited.has(dependent)) continue;
      visited.add(dependent);
      queue.push(dependent);
    }
  }
  return queue;
}

function makeUnionFind(items) {
  const parent = new Map(items.map((id) => [id, id]));
  function find(x) {
    while (parent.get(x) !== x) {
      parent.set(x, parent.get(parent.get(x)));
      x = parent.get(x);
    }
    return x;
  }
  function union(a, b) {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  }
  return { find, union };
}

function groupRelatedItems(ids, filesFor, rootCauseFor) {
  const uf = makeUnionFind(ids);
  const fileOwner = new Map();
  const causeOwner = new Map();
  function joinBy(owners, key, id) {
    if (owners.has(key)) uf.union(owners.get(key), id);
    else owners.set(key, id);
  }
  for (const id of ids) {
    for (const file of filesFor(id)) joinBy(fileOwner, file, id);
    const cause = rootCauseFor?.(id);
    if (cause) joinBy(causeOwner, cause, id);
  }

  const groups = new Map();
  for (const id of ids) {
    const root = uf.find(id);
    if (!groups.has(root)) groups.set(root, []);
    groups.get(root).push(id);
  }
  return [...groups.values()];
}

export function buildTriagePlan(issues, proposals = [], repoPath = "") {
  const excluded = {
    blocked: [],
    suspected: [],
    verified_fixed: [],
    disproved: [],
    duplicate: [],
  };

  const actionable = [];
  for (const iss of issues) {
    if (ACTIONABLE_STATUSES.has(iss.status)) {
      actionable.push(iss);
    } else if (iss.status === "BLOCKED") excluded.blocked.push(iss.id);
    else if (iss.status === "SUSPECTED") excluded.suspected.push(iss.id);
    else if (iss.status === "VERIFIED_FIXED") excluded.verified_fixed.push(iss.id);
    else if (iss.status === "DISPROVED") excluded.disproved.push(iss.id);
    else if (iss.status === "DUPLICATE") excluded.duplicate.push(iss.id);
  }

  const actionableMap = new Map(actionable.map((x) => [x.id, x]));
  const actionableIds = actionable.map((x) => x.id).sort();

  // Edge: blocker -> blocked (blocker must finish before blocked)
  const dependents = new Map(actionableIds.map((id) => [id, []]));
  const blockersOf = new Map(actionableIds.map((id) => [id, []]));

  for (const iss of actionable) {
    for (const bid of new Set(iss.blocking_ids || [])) {
      if (actionableMap.has(bid) && bid !== iss.id) {
        dependents.get(bid).push(iss.id);
        blockersOf.get(iss.id).push(bid);
      }
    }
  }

  const { cycles, finished } = analyzeDependencies(actionableIds, dependents);
  const components = cycles.length > 0
    ? findComponents(finished, blockersOf)
    : actionableIds.map((id) => [id]);
  const rawBugWaves = layerComponents(components, dependents);

  const directUnblocks = new Map();
  const transitiveUnblocks = new Map();
  for (const id of actionableIds) {
    directUnblocks.set(id, (dependents.get(id) || []).length);
    transitiveUnblocks.set(id, reachableIds(id, dependents).length - 1);
  }

  const normalizedIssueFiles = new Map();
  for (const iss of actionable) {
    normalizedIssueFiles.set(
      iss.id,
      [...new Set((iss.affected_files || []).map(normalizeFilePath).filter(Boolean))].sort()
    );
  }

  let batchCounter = 0;
  function batchWaveItems(ids, isCycleWave = false) {
    const groups = isCycleWave ? [ids] : groupRelatedItems(
      ids,
      (id) => normalizedIssueFiles.get(id),
      (id) => normalizeRootCause(actionableMap.get(id).root_cause)
    );
    const batches = [];
    for (const memberIds of groups) {
      const files = new Set();
      const sevs = [];
      let dUnblock = 0;
      let tUnblock = 0;
      for (const mid of memberIds) {
        for (const f of normalizedIssueFiles.get(mid)) files.add(f);
        sevs.push(actionableMap.get(mid).severity);
        dUnblock += directUnblocks.get(mid) || 0;
        tUnblock = Math.max(tUnblock, transitiveUnblocks.get(mid) || 0);
      }
      const mSev = maxSeverity(sevs);
      const sharedFiles = [...files].sort();
      const repoArg = repoPath ? ` --repo "${repoPath}"` : "";
      const leadId = memberIds[0];
      const extraIds = memberIds.length > 1 ? ` (plus ${memberIds.slice(1).join(", ")})` : "";
      const rationaleParts = [];
      if (isCycleWave) rationaleParts.push("Breaks dependency cycle in blocking_ids");
      if (memberIds.length > 1 && !isCycleWave) rationaleParts.push("Batched due to shared files or shared root cause");
      if (tUnblock > 0) rationaleParts.push(`Unblocks ${tUnblock} downstream issue(s)`);
      if (rationaleParts.length === 0) rationaleParts.push("Independent actionable issue at current frontier");

      batches.push({
        _sortSev: SEV_RANK[mSev],
        _sortUnblock: tUnblock,
        kind: "bug",
        item_ids: memberIds,
        shared_files: sharedFiles,
        max_severity: mSev,
        direct_unblocks: dUnblock,
        transitive_unblocks: tUnblock,
        rationale: rationaleParts.join("; "),
        command_invocation: `/repokit-fix ${leadId}${extraIds}${repoArg}`,
      });
    }

    batches.sort((a, b) => {
      if (a._sortSev !== b._sortSev) return a._sortSev - b._sortSev;
      if (a._sortUnblock !== b._sortUnblock) return b._sortUnblock - a._sortUnblock;
      return a.item_ids[0].localeCompare(b.item_ids[0]);
    });

    return batches.map((b) => {
      batchCounter += 1;
      const { _sortSev, _sortUnblock, ...clean } = b;
      return { batch_id: `BATCH-${String(batchCounter).padStart(2, "0")}`, ...clean };
    });
  }

  const waves = [];
  const fileWaveMap = new Map(); // normalized file -> highest bug wave index (1-based)
  let highestP0P1Wave = 0;

  rawBugWaves.forEach(({ ids, isCycle }, idx) => {
    const waveNum = idx + 1;
    const batches = batchWaveItems(ids, isCycle);
    for (const b of batches) {
      for (const f of b.shared_files) {
        fileWaveMap.set(f, Math.max(fileWaveMap.get(f) || 0, waveNum));
      }
      if (b.max_severity === "P0" || b.max_severity === "P1") {
        highestP0P1Wave = Math.max(highestP0P1Wave, waveNum);
      }
    }
    waves.push({
      wave: waveNum,
      parallel_safe: batches.length > 1,
      batches,
    });
  });

  // Schedule approved improvements after overlapping bugs
  if (proposals.length > 0) {
    const propBuckets = new Map();
    for (const prop of proposals) {
      let minWave = prop.tier === 1 ? highestP0P1Wave + 1 : waves.length + 1;
      for (const f of prop.target_files) {
        if (fileWaveMap.has(f)) {
          minWave = Math.max(minWave, fileWaveMap.get(f) + 1);
        }
      }
      if (minWave < 1) minWave = 1;
      if (!propBuckets.has(minWave)) propBuckets.set(minWave, []);
      propBuckets.get(minWave).push(prop);
    }

    const sortedPropWaves = [...propBuckets.keys()].sort((a, b) => a - b);
    for (const targetWave of sortedPropWaves) {
      const propsHere = propBuckets.get(targetWave);
      const ids = propsHere.map((p) => p.id).sort();
      const propMap = new Map(propsHere.map((p) => [p.id, p]));
      const groups = groupRelatedItems(ids, (id) => propMap.get(id).target_files);
      const impBatches = [];
      for (const gIds of groups) {
        const files = new Set();
        const overlapNotes = [];
        for (const gid of gIds) {
          for (const f of propMap.get(gid).target_files) {
            files.add(f);
            if (fileWaveMap.has(f)) overlapNotes.push(f);
          }
        }
        batchCounter += 1;
        const repoArg = repoPath ? ` --repo "${repoPath}"` : "";
        const rationale =
          overlapNotes.length > 0
            ? `Approved improvement scheduled after bug wave(s) touching ${[...new Set(overlapNotes)].join(", ")}`
            : `Approved Tier-${propMap.get(gIds[0]).tier} improvement with no overlapping open bugs`;
        const extraIds = gIds.length > 1 ? ` (plus ${gIds.slice(1).join(", ")})` : "";
        impBatches.push({
          batch_id: `BATCH-${String(batchCounter).padStart(2, "0")}`,
          kind: "improvement",
          item_ids: gIds,
          shared_files: [...files].sort(),
          max_severity: "N/A",
          direct_unblocks: 0,
          transitive_unblocks: 0,
          rationale,
          command_invocation: `/repokit-apply ${gIds[0]}${extraIds}${repoArg}`,
        });
      }

      // If targetWave corresponds to an existing bug wave, insert/merge safely?
      // Better: keep improvement batches in their wave slot if <= waves.length ONLY when file-disjoint,
      // otherwise append a dedicated wave; sequential wave numbering is applied right after.
      const existingWave = waves[targetWave - 1];
      if (existingWave) {
        const usedBugFiles = new Set(existingWave.batches.flatMap((b) => b.shared_files));
        const hasCollision = impBatches.some((b) =>
          b.shared_files.some((f) => usedBugFiles.has(f))
        );
        if (!hasCollision && !rawBugWaves[targetWave - 1]?.isCycle) {
          existingWave.batches.push(...impBatches);
          existingWave.parallel_safe = existingWave.batches.length > 1;
        } else {
          waves.push({
            wave: waves.length + 1,
            parallel_safe: impBatches.length > 1,
            batches: impBatches,
          });
        }
      } else {
        waves.push({
          wave: waves.length + 1,
          parallel_safe: impBatches.length > 1,
          batches: impBatches,
        });
      }
    }
  }

  // Renumber waves sequentially 1..W
  waves.forEach((w, idx) => {
    w.wave = idx + 1;
  });

  return {
    generated_at: new Date().toISOString(),
    summary: {
      total_issues: issues.length,
      actionable_issues: actionable.length,
      blocked_issues: excluded.blocked.length,
      proposal_count: proposals.length,
      wave_count: waves.length,
      cycles_detected: cycles.length,
    },
    cycles,
    waves,
    excluded,
  };
}

export function renderTriageMarkdown(plan, issues) {
  const lines = [
    "# RepoKit Triage Plan",
    "",
    `- **Generated:** ${plan.generated_at}`,
    `- **Total Issues:** ${plan.summary.total_issues} (${plan.summary.actionable_issues} actionable, ${plan.summary.blocked_issues} blocked)`,
    `- **Approved Improvements Merged:** ${plan.summary.proposal_count}`,
    `- **Execution Waves:** ${plan.summary.wave_count}`,
    `- **Dependency Cycles Detected:** ${plan.summary.cycles_detected}`,
    "",
  ];

  if (plan.cycles.length > 0) {
    lines.push("## Dependency Cycles Alert", "");
    for (const cyc of plan.cycles) {
      lines.push(`- Cycle: \`${cyc.join(" -> ")}\``);
    }
    lines.push("");
  }

  lines.push("## Dependency Graph", "", "```mermaid", "flowchart TD");
  const issueIds = new Set(issues.map((i) => i.id));
  for (const iss of issues) {
    const safeTitle = `${iss.id} (${iss.severity} ${iss.status})`.replace(/"/g, "'");
    lines.push(`  ${iss.id}["${safeTitle}"]`);
    for (const bid of new Set(iss.blocking_ids || [])) {
      if (issueIds.has(bid)) {
        lines.push(`  ${bid} --> ${iss.id}`);
      }
    }
  }
  lines.push("```", "", "## Execution Waves", "");

  if (plan.waves.length === 0) {
    lines.push("No actionable issues or approved improvements found.", "");
  } else {
    for (const w of plan.waves) {
      lines.push(
        `### Wave ${w.wave} (${w.parallel_safe ? "Parallel-Safe Across Batches" : "Sequential"})`,
        ""
      );
      lines.push("| Batch | Kind | Items | Max Severity | Transitive Unblocks | Shared Files | Rationale |");
      lines.push("|---|---|---|---|---:|---|---|");
      for (const b of w.batches) {
        lines.push(
          `| ${b.batch_id} | ${b.kind} | ${b.item_ids.join(", ")} | ${b.max_severity} | ${b.transitive_unblocks} | ${b.shared_files.join(", ") || "—"} | ${b.rationale} |`
        );
      }
      lines.push("", "**Commands:**", "");
      for (const b of w.batches) {
        lines.push(`- \`${b.batch_id}\`: \`${b.command_invocation}\``);
      }
      lines.push("");
    }
  }

  lines.push("## Excluded / Non-Actionable Issues", "");
  for (const [bucket, ids] of Object.entries(plan.excluded)) {
    lines.push(`- **${bucket}:** ${ids.length > 0 ? ids.join(", ") : "none"}`);
  }
  lines.push("");
  return lines.join("\n");
}

function issueSignature(issue) {
  const files = issue.affected_files.map((file) => path.posix.normalize(normalizeFilePath(file)));
  return JSON.stringify([[...new Set(files)].sort(), normalizeRootCause(issue.root_cause)]);
}

function groupBySignature(issues) {
  const groups = new Map();
  for (const issue of issues) {
    const key = issueSignature(issue);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(issue);
  }
  return groups;
}

export function diffIssueRegistries(current, baseline) {
  const currentIds = new Set(current.map(({ id }) => id));
  const baselineById = new Map(baseline.map((issue) => [issue.id, issue]));
  const currentBySignature = groupBySignature(current.filter(({ id }) => !baselineById.has(id)));
  const baselineBySignature = groupBySignature(baseline.filter(({ id }) => !currentIds.has(id)));
  const matched = new Set();
  const buckets = { NEW: [], PERSISTING: [], REOPENED: [], VERIFIED_FIXED: [] };

  for (const issue of current) {
    let prior = baselineById.get(issue.id);
    if (!prior) {
      const key = issueSignature(issue);
      const candidates = baselineBySignature.get(key);
      if (currentBySignature.get(key).length === 1 && candidates?.length === 1) prior = candidates[0];
    }
    if (prior) matched.add(prior.id);

    let bucket = prior ? "PERSISTING" : "NEW";
    if (issue.status === "VERIFIED_FIXED") bucket = "VERIFIED_FIXED";
    else if (issue.status === "REOPENED" ||
        (prior?.status === "VERIFIED_FIXED" && ACTIONABLE_STATUSES.has(issue.status))) bucket = "REOPENED";
    buckets[bucket].push({ id: issue.id, baseline_id: prior?.id ?? null });
  }

  for (const prior of baseline) {
    if (matched.has(prior.id)) continue;
    const bucket = prior.status === "VERIFIED_FIXED" ? "VERIFIED_FIXED" : "PERSISTING";
    buckets[bucket].push({ id: null, baseline_id: prior.id });
  }

  const summary = Object.fromEntries(Object.entries(buckets).map(([key, issues]) => [key, issues.length]));
  return { summary, buckets };
}

function renderRegistryDiff({ buckets }) {
  const rows = ["| Classification | Current ID | Baseline ID |", "| --- | --- | --- |"];
  for (const [key, issues] of Object.entries(buckets)) {
    for (const { id, baseline_id } of issues) rows.push(`| ${key} | ${id ?? "—"} | ${baseline_id ?? "—"} |`);
  }
  return rows.join("\n");
}

function checkTarget(issues, target) {
  const validation = validateIssueRegistry(issues);
  if (!validation.ok) throw new Error(validation.errors.join("\n"));
  const byId = new Map(issues.map((issue) => [issue.id, issue]));
  if (!byId.has(target)) throw new Error(`Unknown target issue "${target}".`);
  const dependencies = new Map(issues.map(({ id, blocking_ids }) => [id, blocking_ids]));
  const openBlockers = reachableIds(target, dependencies).slice(1)
    .filter((id) => ACTIONABLE_STATUSES.has(byId.get(id).status))
    .sort();
  return { ok: openBlockers.length === 0, target, open_blockers: openBlockers };
}

function parseArgs(argv) {
  const opts = { format: "json", issues: "-" };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--issues") opts.issues = flagValue(argv, i++);
    else if (a === "--check-target") opts.checkTarget = flagValue(argv, i++);
    else if (a === "--baseline") opts.baseline = flagValue(argv, i++);
    else if (a === "--roadmap") opts.roadmap = flagValue(argv, i++);
    else if (a === "--repo") opts.repo = flagValue(argv, i++);
    else if (a === "--format") opts.format = flagValue(argv, i++);
    else if (a === "--help" || a === "-h") opts.help = true;
    else throw new Error(`Unknown flag: ${a}`);
  }
  return opts;
}

function main() {
  try {
    const opts = parseArgs(process.argv.slice(2));
    if (opts.help) {
      console.log(
        "Usage: triage-graph.mjs --issues <path|-> [--roadmap <path> | --baseline <path> | --check-target <ISSUE-ID>] [--repo <path>] [--format json|markdown]"
      );
      process.exit(0);
    }
    const rawIssues =
      !opts.issues || opts.issues === "-"
        ? fs.readFileSync(0, "utf8")
        : fs.readFileSync(path.resolve(opts.issues), "utf8");
    const issues = JSON.parse(rawIssues);
    if (!Array.isArray(issues)) {
      throw new Error("Issues input must be a JSON array.");
    }
    if (opts.checkTarget !== undefined) {
      if (opts.baseline || opts.roadmap || opts.format !== "json") {
        throw new Error("--check-target uses JSON and cannot be combined with --baseline or --roadmap.");
      }
      const result = checkTarget(issues, opts.checkTarget);
      console.log(JSON.stringify(result));
      process.exitCode = result.ok ? 0 : 1;
      return;
    }
    if (opts.baseline) {
      if (opts.roadmap) throw new Error("Use --baseline or --roadmap.");
      if (!["json", "markdown"].includes(opts.format)) throw new Error("Use json or markdown.");
      const baseline = JSON.parse(fs.readFileSync(opts.baseline, "utf8"));
      for (const [label, registry] of [["Current", issues], ["Baseline", baseline]]) {
        const validation = validateIssueRegistry(registry);
        if (!validation.ok) throw new Error(`${label} registry: ${validation.errors.join("\n")}`);
      }
      const diff = diffIssueRegistries(issues, baseline);
      console.log(opts.format === "json" ? JSON.stringify(diff) : renderRegistryDiff(diff));
      return;
    }
    let proposals = [];
    if (opts.roadmap) {
      const rawRoadmap = fs.readFileSync(path.resolve(opts.roadmap), "utf8");
      proposals = parseRoadmapProposals(rawRoadmap);
    }
    const plan = buildTriagePlan(issues, proposals, opts.repo || "");
    if (opts.format === "markdown") {
      console.log(renderTriageMarkdown(plan, issues));
    } else if (opts.format === "json") {
      console.log(JSON.stringify(plan, null, 2));
    } else {
      throw new Error(`Unsupported --format "${opts.format}". Use json or markdown.`);
    }
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(2);
  }
}

if (isMain(import.meta.url)) {
  main();
}
