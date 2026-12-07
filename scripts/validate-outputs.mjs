#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const VALID_TYPES = [
  "issue-registry",
  "triage-queue",
  "checkpoint",
  "audit-report",
  "bug-report",
  "improve-report",
  "pr-report",
];

const PLACEHOLDER_RE = /^(?:tbd|todo|n\/a|none|placeholder|\[insert[^\]]*\]|\.\.\.|-+)$/i;

function isPlaceholder(str) {
  const trimmed = String(str ?? "").trim();
  return trimmed.length === 0 || PLACEHOLDER_RE.test(trimmed);
}

function findBlockingCycles(nodesMap) {
  const state = new Map(); // 0/undefined=unvisited, 1=visiting, 2=done
  const stack = [];
  const cycles = [];
  const seenKeys = new Set();

  function dfs(nodeId) {
    state.set(nodeId, 1);
    stack.push(nodeId);
    const deps = nodesMap.get(nodeId) || [];
    for (const dep of deps) {
      if (!nodesMap.has(dep)) continue;
      const st = state.get(dep);
      if (st === 1) {
        const idx = stack.indexOf(dep);
        const cycle = [...stack.slice(idx), dep];
        const minNode = cycle.slice(0, -1).reduce((a, b) => (a < b ? a : b));
        const rotIdx = cycle.indexOf(minNode);
        const canonical = [...cycle.slice(rotIdx, -1), ...cycle.slice(0, rotIdx), minNode].join("->");
        if (!seenKeys.has(canonical)) {
          seenKeys.add(canonical);
          cycles.push(cycle);
        }
      } else if (!st) {
        dfs(dep);
      }
    }
    stack.pop();
    state.set(nodeId, 2);
  }

  for (const id of nodesMap.keys()) {
    if (!state.get(id)) dfs(id);
  }
  return cycles;
}

export function validateIssueRegistry(data) {
  const errors = [];
  const warnings = [];
  if (!Array.isArray(data)) {
    return { ok: false, errors: ["issue-registry must be a JSON array."], warnings, stats: {} };
  }

  const allowedSeverity = new Set(["P0", "P1", "P2", "P3", "P4"]);
  const allowedStatus = new Set([
    "CONFIRMED",
    "INTERMITTENT",
    "SUSPECTED",
    "DISPROVED",
    "BLOCKED",
    "DUPLICATE",
    "VERIFIED_FIXED",
    "PARTIAL",
    "REOPENED",
  ]);
  const allowedKeys = new Set([
    "id",
    "title",
    "severity",
    "status",
    "affected_files",
    "root_cause",
    "blocking_ids",
    "reproduction_command",
    "confidence",
    "discovery_iteration",
    "related_ids",
    "verification_evidence",
    "source_command",
  ]);
  const requiredKeys = [
    "id",
    "title",
    "severity",
    "status",
    "affected_files",
    "root_cause",
    "blocking_ids",
    "reproduction_command",
  ];

  const seenIds = new Set();
  const nodesMap = new Map();

  data.forEach((item, idx) => {
    const prefix = `item[${idx}]`;
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      errors.push(`${prefix}: must be a JSON object.`);
      return;
    }
    for (const k of Object.keys(item)) {
      if (!allowedKeys.has(k)) {
        errors.push(`${prefix}: unexpected property "${k}".`);
      }
    }
    for (const req of requiredKeys) {
      if (!(req in item)) {
        errors.push(`${prefix}: missing required property "${req}".`);
      }
    }
    if (typeof item.id !== "string" || !/^ISSUE-[A-Za-z0-9_-]+$/.test(item.id)) {
      errors.push(`${prefix}.id: must match ^ISSUE-[A-Za-z0-9_-]+$.`);
    } else if (seenIds.has(item.id)) {
      errors.push(`${prefix}.id: duplicate issue ID "${item.id}".`);
    } else {
      seenIds.add(item.id);
    }

    const label = typeof item.id === "string" ? item.id : prefix;
    if (typeof item.title !== "string" || item.title.trim().length === 0) {
      errors.push(`${label}.title: must be a non-empty string.`);
    }
    if (!allowedSeverity.has(item.severity)) {
      errors.push(`${label}.severity: invalid severity "${item.severity}".`);
    }
    if (!allowedStatus.has(item.status)) {
      errors.push(`${label}.status: invalid status "${item.status}".`);
    }
    if (
      !Array.isArray(item.affected_files) ||
      item.affected_files.length === 0 ||
      item.affected_files.some((f) => typeof f !== "string" || f.trim().length === 0)
    ) {
      errors.push(`${label}.affected_files: must be a non-empty array of non-empty strings.`);
    }
    if (typeof item.root_cause !== "string" || item.root_cause.trim().length === 0) {
      errors.push(`${label}.root_cause: must be a non-empty string.`);
    }
    if (!Array.isArray(item.blocking_ids)) {
      errors.push(`${label}.blocking_ids: must be an array.`);
    } else {
      for (const bid of item.blocking_ids) {
        if (typeof bid !== "string" || !/^ISSUE-[A-Za-z0-9_-]+$/.test(bid)) {
          errors.push(`${label}.blocking_ids: invalid ID "${bid}".`);
        } else if (bid === item.id) {
          errors.push(`${label}.blocking_ids: issue cannot block itself.`);
        }
      }
    }
    if (typeof item.reproduction_command !== "string") {
      errors.push(`${label}.reproduction_command: must be a string.`);
    } else if (
      (item.status === "CONFIRMED" || item.status === "REOPENED") &&
      isPlaceholder(item.reproduction_command)
    ) {
      errors.push(
        `${label}: status ${item.status} requires a non-empty, non-placeholder reproduction_command.`
      );
    }
    if (
      item.discovery_iteration !== undefined &&
      (!Number.isInteger(item.discovery_iteration) ||
        item.discovery_iteration < 0 ||
        item.discovery_iteration > 12)
    ) {
      errors.push(`${label}.discovery_iteration: must be an integer between 0 and 12.`);
    }
    if (
      item.source_command !== undefined &&
      !["repokit-analyze", "repokit-pr", "repokit-verify"].includes(item.source_command)
    ) {
      errors.push(`${label}.source_command: invalid value "${item.source_command}".`);
    }
    if (typeof item.id === "string" && Array.isArray(item.blocking_ids)) {
      nodesMap.set(item.id, item.blocking_ids);
    }
  });

  // Dangling blocking_ids & cycles
  for (const [id, deps] of nodesMap.entries()) {
    for (const dep of deps) {
      if (!seenIds.has(dep)) {
        errors.push(`${id}.blocking_ids: dangling reference "${dep}" not found in registry.`);
      }
    }
  }
  const cycles = findBlockingCycles(nodesMap);
  for (const cycle of cycles) {
    errors.push(`Dependency cycle detected in blocking_ids: ${cycle.join(" -> ")}`);
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    stats: {
      total_issues: data.length,
      confirmed: data.filter((x) => x?.status === "CONFIRMED").length,
    },
  };
}

export function validateTriageQueue(data) {
  const errors = [];
  const warnings = [];
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { ok: false, errors: ["triage-queue must be a JSON object."], warnings, stats: {} };
  }
  for (const req of ["generated_at", "summary", "cycles", "waves", "excluded"]) {
    if (!(req in data)) errors.push(`triage-queue: missing required property "${req}".`);
  }
  if (typeof data.generated_at !== "string" || !data.generated_at.trim()) {
    errors.push("triage-queue.generated_at: must be a non-empty string.");
  }
  if (!data.summary || typeof data.summary !== "object" || Array.isArray(data.summary)) {
    errors.push("triage-queue.summary: must be an object.");
  } else {
    for (const k of [
      "total_issues",
      "actionable_issues",
      "blocked_issues",
      "proposal_count",
      "wave_count",
      "cycles_detected",
    ]) {
      if (!Number.isInteger(data.summary[k]) || data.summary[k] < 0) {
        errors.push(`triage-queue.summary.${k}: must be a non-negative integer.`);
      }
    }
  }
  if (!Array.isArray(data.cycles)) {
    errors.push("triage-queue.cycles: must be an array.");
  }
  if (!Array.isArray(data.waves)) {
    errors.push("triage-queue.waves: must be an array.");
  } else {
    data.waves.forEach((w, idx) => {
      if (!w || typeof w !== "object") {
        errors.push(`waves[${idx}]: must be an object.`);
        return;
      }
      if (w.wave !== idx + 1) {
        errors.push(`waves[${idx}].wave: expected ${idx + 1}, got ${w.wave}.`);
      }
      if (typeof w.parallel_safe !== "boolean") {
        errors.push(`waves[${idx}].parallel_safe: must be boolean.`);
      }
      if (!Array.isArray(w.batches) || w.batches.length === 0) {
        errors.push(`waves[${idx}].batches: must be a non-empty array.`);
        return;
      }
      w.batches.forEach((b, bIdx) => {
        const bp = `waves[${idx}].batches[${bIdx}]`;
        for (const req of [
          "batch_id",
          "kind",
          "item_ids",
          "shared_files",
          "max_severity",
          "direct_unblocks",
          "transitive_unblocks",
          "rationale",
          "command_invocation",
        ]) {
          if (!(req in b)) errors.push(`${bp}: missing "${req}".`);
        }
        if (!["bug", "improvement", "mixed"].includes(b.kind)) {
          errors.push(`${bp}.kind: invalid "${b.kind}".`);
        }
        if (!Array.isArray(b.item_ids) || b.item_ids.length === 0) {
          errors.push(`${bp}.item_ids: must be non-empty array.`);
        }
        if (typeof b.command_invocation !== "string" || !b.command_invocation.trim()) {
          errors.push(`${bp}.command_invocation: must be a non-empty string.`);
        }
      });
    });
    if (data.summary && Number.isInteger(data.summary.wave_count)) {
      if (data.summary.wave_count !== data.waves.length) {
        errors.push(
          `triage-queue.summary.wave_count (${data.summary.wave_count}) !== waves.length (${data.waves.length}).`
        );
      }
    }
  }
  if (!data.excluded || typeof data.excluded !== "object" || Array.isArray(data.excluded)) {
    errors.push("triage-queue.excluded: must be an object.");
  } else {
    for (const k of ["blocked", "suspected", "verified_fixed", "disproved", "duplicate"]) {
      if (!Array.isArray(data.excluded[k])) {
        errors.push(`triage-queue.excluded.${k}: must be an array.`);
      }
    }
  }
  return {
    ok: errors.length === 0,
    errors,
    warnings,
    stats: { waves: Array.isArray(data.waves) ? data.waves.length : 0 },
  };
}

export function validateCheckpoint(data) {
  const errors = [];
  const warnings = [];
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { ok: false, errors: ["checkpoint must be a JSON object."], warnings, stats: {} };
  }
  const maxTotals = {
    "repokit-analyze": 12,
    "repokit-fix": 12,
    "repokit-improve": 10,
    "repokit-pr": 6,
  };
  const reqFields = [
    "schema_version",
    "command",
    "repo_path",
    "repo_commit_hash",
    "repo_dirty",
    "completed_iterations",
    "next_iteration",
    "total_iterations",
    "baseline_metrics",
    "tracked_items",
    "open_hypotheses",
    "environment_limits",
    "created_at",
  ];
  for (const f of reqFields) {
    if (!(f in data)) errors.push(`checkpoint: missing required property "${f}".`);
  }
  if (data.schema_version !== "1.0") {
    errors.push(`checkpoint.schema_version: expected "1.0", got ${JSON.stringify(data.schema_version)}.`);
  }
  if (!(data.command in maxTotals)) {
    errors.push(`checkpoint.command: unsupported command "${data.command}".`);
  } else if (
    !Number.isInteger(data.total_iterations) ||
    data.total_iterations < 1 ||
    data.total_iterations > maxTotals[data.command]
  ) {
    errors.push(
      `checkpoint.total_iterations: expected integer 1..${maxTotals[data.command]} for ${data.command}, got ${data.total_iterations}.`
    );
  }
  if (
    data.depth !== undefined &&
    !["default", "deep", "custom"].includes(data.depth)
  ) {
    errors.push(`checkpoint.depth: invalid value "${data.depth}".`);
  }
  if (typeof data.repo_path !== "string" || !data.repo_path.trim()) {
    errors.push("checkpoint.repo_path: must be a non-empty string.");
  }
  if (typeof data.repo_dirty !== "boolean") {
    errors.push("checkpoint.repo_dirty: must be boolean.");
  }
  if (!Array.isArray(data.completed_iterations) || data.completed_iterations.length === 0) {
    errors.push("checkpoint.completed_iterations: must be a non-empty array.");
  } else {
    for (let i = 0; i < data.completed_iterations.length; i += 1) {
      if (data.completed_iterations[i] !== i + 1) {
        errors.push(
          `checkpoint.completed_iterations: must be sequential [1..N]; mismatch at index ${i} (got ${data.completed_iterations[i]}).`
        );
        break;
      }
    }
    const last = data.completed_iterations[data.completed_iterations.length - 1];
    if (data.next_iteration !== last + 1) {
      errors.push(`checkpoint.next_iteration: expected ${last + 1}, got ${data.next_iteration}.`);
    }
    if (Number.isInteger(data.total_iterations) && data.next_iteration > data.total_iterations + 1) {
      errors.push("checkpoint.next_iteration: exceeds total_iterations + 1.");
    }
  }
  return {
    ok: errors.length === 0,
    errors,
    warnings,
    stats: {
      completed: Array.isArray(data.completed_iterations) ? data.completed_iterations.length : 0,
    },
  };
}

function splitMarkdownTables(markdown) {
  const lines = markdown.split(/\r?\n/);
  const tables = [];
  let i = 0;
  while (i < lines.length) {
    if (
      lines[i].trim().startsWith("|") &&
      i + 1 < lines.length &&
      /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1])
    ) {
      const header = lines[i]
        .trim()
        .slice(1, -1)
        .split("|")
        .map((c) => c.trim());
      const rows = [];
      let j = i + 2;
      while (j < lines.length && lines[j].trim().startsWith("|")) {
        const cells = lines[j]
          .trim()
          .slice(1, -1)
          .split("|")
          .map((c) => c.trim());
        rows.push(cells);
        j += 1;
      }
      tables.push({ header, rows, startLine: i + 1 });
      i = j;
    } else {
      i += 1;
    }
  }
  return tables;
}

function validateWeightedTables(markdown, errors) {
  const tables = splitMarkdownTables(markdown);
  let foundWeightTable = false;

  for (const table of tables) {
    const weightCol = table.header.findIndex((h) => /^weight$/i.test(h));
    if (weightCol === -1) continue;
    foundWeightTable = true;

    let weightSum = 0;
    const scoreCols = [];
    table.header.forEach((h, idx) => {
      if (idx !== 0 && idx !== weightCol && !/^weighted/i.test(h) && !/^notes?$/i.test(h)) {
        scoreCols.push({ idx, name: h });
      }
    });
    const weightedCol = table.header.findIndex((h) => /^weighted/i.test(h));

    const dimRows = [];
    let totalRow = null;
    for (const row of table.rows) {
      const label = (row[0] || "").replace(/\*\*/g, "").trim();
      if (/^total$/i.test(label)) {
        totalRow = row;
      } else {
        dimRows.push(row);
      }
    }

    for (const row of dimRows) {
      const wMatch = (row[weightCol] || "").match(/(\d+(?:\.\d+)?)\s*%/);
      if (!wMatch) {
        errors.push(`Scoring table near line ${table.startLine}: missing % weight in row "${row[0]}".`);
      } else {
        weightSum += parseFloat(wMatch[1]);
      }
    }

    if (Math.abs(weightSum - 100) > 0.01) {
      errors.push(
        `Scoring table near line ${table.startLine}: dimension weights sum to ${weightSum}%, expected 100%.`
      );
    }

    if (totalRow) {
      const totW = (totalRow[weightCol] || "").match(/(\d+(?:\.\d+)?)\s*%/);
      if (totW && Math.abs(parseFloat(totW[1]) - 100) > 0.01) {
        errors.push(
          `Scoring table near line ${table.startLine}: Total row weight is ${totW[1]}%, expected 100%.`
        );
      }
    }

    // Verify numeric score math if a Score column + Total row (or Weighted column) has numeric scores
    if (totalRow && scoreCols.length > 0) {
      for (const sc of scoreCols) {
        if (!/score/i.test(sc.name) && scoreCols.length > 1) continue;
        const totCell = (totalRow[sc.idx] || "").replace(/\*\*/g, "").trim();
        const totNumMatch = totCell.match(/^(\d+(?:\.\d+)?)$/);
        if (!totNumMatch) continue;
        let calculated = 0;
        let allNumeric = true;
        for (const row of dimRows) {
          const wMatch = (row[weightCol] || "").match(/(\d+(?:\.\d+)?)\s*%/);
          const sMatch = (row[sc.idx] || "").replace(/\*\*/g, "").trim().match(/^(\d+(?:\.\d+)?)$/);
          if (!wMatch || !sMatch) {
            allNumeric = false;
            break;
          }
          const scoreVal = parseFloat(sMatch[1]);
          if (scoreVal < 0 || scoreVal > 100) {
            errors.push(
              `Scoring table near line ${table.startLine}: score ${scoreVal} out of [0, 100] range.`
            );
          }
          calculated += (scoreVal * parseFloat(wMatch[1])) / 100;
        }
        if (allNumeric) {
          const reported = parseFloat(totNumMatch[1]);
          if (Math.abs(calculated - reported) > 0.5) {
            errors.push(
              `Scoring table near line ${table.startLine} (${sc.name}): reported total ${reported} does not match calculated weighted sum ${calculated.toFixed(2)}.`
            );
          }
        }
      }
    }

    if (totalRow && weightedCol !== -1) {
      const totCell = (totalRow[weightedCol] || "").replace(/\*\*/g, "").trim();
      const totMatch = totCell.match(/^(\d+(?:\.\d+)?)$/);
      if (totMatch) {
        let sumWeighted = 0;
        let allNumeric = true;
        for (const row of dimRows) {
          const m = (row[weightedCol] || "").replace(/\*\*/g, "").trim().match(/^(\d+(?:\.\d+)?)$/);
          if (!m) {
            allNumeric = false;
            break;
          }
          sumWeighted += parseFloat(m[1]);
        }
        if (allNumeric && Math.abs(sumWeighted - parseFloat(totMatch[1])) > 0.5) {
          errors.push(
            `Scoring table near line ${table.startLine}: Weighted column total ${totMatch[1]} does not match sum ${sumWeighted.toFixed(2)}.`
          );
        }
      }
    }
  }

  return foundWeightTable;
}

function validateIterationsLedger(markdown, expectedCount, errors) {
  const headingRe = /^#{2,3}\s+Iteration\s+(\d+)\b[^\n]*$/gm;
  const matches = [];
  let m;
  while ((m = headingRe.exec(markdown)) !== null) {
    matches.push({
      num: parseInt(m[1], 10),
      index: m.index,
      headerEnd: m.index + m[0].length,
    });
  }

  const foundNums = matches.map((x) => x.num);
  for (let i = 1; i <= expectedCount; i += 1) {
    if (!foundNums.includes(i)) {
      errors.push(`Missing mandatory section: Iteration ${i} (expected 1..${expectedCount}).`);
    }
  }

  for (let i = 0; i < matches.length; i += 1) {
    const start = matches[i].headerEnd;
    let end = markdown.length;
    if (i + 1 < matches.length) {
      end = matches[i + 1].index;
    } else {
      const nextTopHeading = markdown.slice(start).search(/\n##\s+/);
      if (nextTopHeading !== -1) end = start + nextTopHeading;
    }
    const body = markdown.slice(start, end).trim();
    if (body.length < 15 || isPlaceholder(body)) {
      errors.push(
        `Iteration ${matches[i].num}: section body is empty or placeholder-only; substantive evidence is required.`
      );
    }
  }
}

const REPORT_ITER_LIMITS = {
  "audit-report": { default: 3, deep: 12, max: 12 },
  "bug-report": { default: 3, deep: 12, max: 12 },
  "improve-report": { default: 3, deep: 10, max: 10 },
  "pr-report": { default: 2, deep: 6, max: 6 },
};

export function validateMarkdownReport(type, markdown, options = {}) {
  const errors = [];
  const warnings = [];
  if (typeof markdown !== "string" || markdown.trim().length === 0) {
    return { ok: false, errors: [`${type}: report content is empty.`], warnings, stats: {} };
  }

  const limits = REPORT_ITER_LIMITS[type];
  let expectedIters = limits.default;
  if (options.iterations !== undefined && options.iterations !== null) {
    if (!Number.isInteger(options.iterations) || options.iterations < 1 || options.iterations > limits.max) {
      return {
        ok: false,
        errors: [`${type}: --iterations must be an integer between 1 and ${limits.max}, got ${options.iterations}.`],
        warnings,
        stats: {},
      };
    }
    expectedIters = options.iterations;
  } else if (options.depth === "deep") {
    expectedIters = limits.deep;
  } else if (options.depth && options.depth !== "default") {
    return {
      ok: false,
      errors: [`${type}: --depth must be "default" or "deep", got ${JSON.stringify(options.depth)}.`],
      warnings,
      stats: {},
    };
  }

  validateIterationsLedger(markdown, expectedIters, errors);

  if (type === "audit-report" || type === "bug-report" || type === "improve-report") {
    const hasTable = validateWeightedTables(markdown, errors);
    if (!hasTable) {
      errors.push(`${type}: missing weighted scoring table.`);
    }
  }

  if (type === "bug-report") {
    const candRe = /^###\s+(CANDIDATE-[A-Za-z0-9_-]+)[^\n]*$/gm;
    const cands = [];
    let m;
    while ((m = candRe.exec(markdown)) !== null) {
      cands.push({ id: m[1], start: m.index, end: markdown.length });
    }
    for (let i = 0; i < cands.length; i += 1) {
      const nextTop = markdown.slice(cands[i].start + 1).search(/\n##\s+/);
      const nextCand = i + 1 < cands.length ? cands[i + 1].start : markdown.length;
      cands[i].end = Math.min(
        nextCand,
        nextTop === -1 ? markdown.length : cands[i].start + 1 + nextTop
      );
    }
    if (cands.length === 0) {
      errors.push("bug-report: no ### CANDIDATE-[ID] sections found.");
    } else {
      const selected = [];
      for (const c of cands) {
        const sec = markdown.slice(c.start, c.end);
        const statusMatch = sec.match(/^\s*-\s*Status:\s*(.+)$/im);
        if (statusMatch && /\bSELECTED\b/i.test(statusMatch[1])) {
          selected.push({ id: c.id, sec });
        }
      }
      if (selected.length !== 1) {
        errors.push(`bug-report: expected exactly 1 SELECTED candidate, found ${selected.length}.`);
      } else {
        const s = selected[0];
        if (/Correctness[^\n]*:\s*(?:FAIL|REJECTED)\b/i.test(s.sec)) {
          errors.push(`bug-report: SELECTED candidate ${s.id} failed correctness gate.`);
        }
        if (/Security[^\n]*:\s*(?:FAIL|REJECTED)\b/i.test(s.sec)) {
          errors.push(`bug-report: SELECTED candidate ${s.id} failed security gate.`);
        }
      }
    }
  }

  if (type === "improve-report") {
    const propRe = /^###\s+(PROP-[A-Za-z0-9_-]+)[^\n]*$/gm;
    const props = [];
    let m;
    while ((m = propRe.exec(markdown)) !== null) {
      props.push({ id: m[1], start: m.index, end: markdown.length });
    }
    for (let i = 0; i < props.length; i += 1) {
      const nextTop = markdown.slice(props[i].start + 1).search(/\n##\s+/);
      const nextProp = i + 1 < props.length ? props[i + 1].start : markdown.length;
      props[i].end = Math.min(
        nextProp,
        nextTop === -1 ? markdown.length : props[i].start + 1 + nextTop
      );
    }
    for (const p of props) {
      const sec = markdown.slice(p.start, p.end);
      const st = sec.match(/^\s*-\s*Status:\s*(.+)$/im);
      if (st && /\bAPPROVED\b/i.test(st[1])) {
        const scoreMatch = sec.match(
          /Weighted score breakdown:[^\n]*?(?:total|overall|=)\s*(\d+(?:\.\d+)?)/i
        );
        if (scoreMatch && parseFloat(scoreMatch[1]) < 70) {
          errors.push(
            `improve-report: APPROVED proposal ${p.id} has score ${scoreMatch[1]} < 70 minimum.`
          );
        }
      }
    }
  }

  if (type === "pr-report") {
    if (!/\b(APPROVE|REQUEST_CHANGES|BLOCK_MERGE)\b/.test(markdown)) {
      errors.push("pr-report: missing merge verdict (APPROVE, REQUEST_CHANGES, or BLOCK_MERGE).");
    }
  }

  if (!options.allowLongLogs) {
    const mdLines = markdown.split(/\r?\n/);
    let inFence = false;
    let fenceStart = 0;
    let fenceChar = "";
    for (let idx = 0; idx < mdLines.length; idx += 1) {
      const line = mdLines[idx];
      const fenceM = line.match(/^\s*(`{3,}|~{3,})/);
      if (!inFence && fenceM) {
        inFence = true;
        fenceStart = idx + 1;
        fenceChar = fenceM[1][0];
      } else if (inFence && fenceM && fenceM[1][0] === fenceChar) {
        const blockLen = idx + 1 - fenceStart - 1;
        if (blockLen > 60) {
          errors.push(
            `Concise-report violation near line ${fenceStart}: fenced block has ${blockLen} lines (max 60). Keep full logs in sandbox and include only a <= 10-line excerpt.`
          );
        }
        inFence = false;
      }
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    stats: { expected_iterations: expectedIters },
  };
}

export function validateOutput(type, rawText, options = {}) {
  if (!VALID_TYPES.includes(type)) {
    throw new Error(`Unsupported --type "${type}". Allowed: ${VALID_TYPES.join(", ")}`);
  }
  if (type === "issue-registry" || type === "triage-queue" || type === "checkpoint") {
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch (err) {
      return { ok: false, errors: [`Invalid JSON: ${err.message}`], warnings: [], stats: {} };
    }
    if (type === "issue-registry") return validateIssueRegistry(parsed);
    if (type === "triage-queue") return validateTriageQueue(parsed);
    return validateCheckpoint(parsed);
  }
  return validateMarkdownReport(type, rawText, options);
}

function parseArgs(argv) {
  const opts = { json: false, input: "-", depth: "default", iterations: null, allowLongLogs: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--type") {
      opts.type = argv[++i];
    } else if (a === "--input") {
      opts.input = argv[++i];
    } else if (a === "--depth") {
      opts.depth = argv[++i];
    } else if (a === "--iterations") {
      const rawN = argv[++i];
      if (!/^\d+$/.test(String(rawN))) {
        throw new Error(`--iterations must be a positive integer, got ${JSON.stringify(rawN)}`);
      }
      opts.iterations = parseInt(rawN, 10);
    } else if (a === "--allow-long-logs") {
      opts.allowLongLogs = true;
    } else if (a === "--json") {
      opts.json = true;
    } else if (a === "--help" || a === "-h") {
      opts.help = true;
    } else {
      throw new Error(`Unknown flag: ${a}`);
    }
  }
  return opts;
}

function main() {
  try {
    const opts = parseArgs(process.argv.slice(2));
    if (opts.help || !opts.type) {
      console.log(
        `Usage: validate-outputs.mjs --type <${VALID_TYPES.join("|")}> [--input <path|->] [--depth default|deep] [--iterations N] [--allow-long-logs] [--json]`
      );
      process.exit(opts.help ? 0 : 2);
    }
    const raw =
      !opts.input || opts.input === "-"
        ? fs.readFileSync(0, "utf8")
        : fs.readFileSync(path.resolve(opts.input), "utf8");
    const result = validateOutput(opts.type, raw, {
      depth: opts.depth,
      iterations: opts.iterations,
      allowLongLogs: opts.allowLongLogs,
    });
    if (opts.json) {
      console.log(JSON.stringify({ type: opts.type, ...result }, null, 2));
    } else if (result.ok) {
      console.log(`PASS [${opts.type}]`, JSON.stringify(result.stats));
    } else {
      console.error(`FAIL [${opts.type}] (${result.errors.length} error(s)):`);
      for (const e of result.errors) console.error(`  - ${e}`);
    }
    process.exit(result.ok ? 0 : 1);
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(2);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
