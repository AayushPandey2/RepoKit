#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { flagValue, isMain } from "./cli-utils.mjs";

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

// The bundled checkpoint and triage schemas use this subset of JSON Schema.
const outputSchemas = Object.fromEntries(["checkpoint", "triage-queue"].map((type) => [
  type,
  JSON.parse(fs.readFileSync(new URL(`../schemas/${type}.schema.json`, import.meta.url), "utf8")),
]));

const schemaTypeChecks = {
  array: Array.isArray,
  boolean: (value) => typeof value === "boolean",
  integer: Number.isInteger,
  object: (value) => value !== null && typeof value === "object" && !Array.isArray(value),
  string: (value) => typeof value === "string",
};

function validateSchema(value, schema, location, errors) {
  if (!schemaTypeChecks[schema.type](value)) {
    errors.push(`${location}: must be of type ${schema.type}.`);
    return;
  }
  if (schema.const !== undefined && value !== schema.const) {
    errors.push(`${location}: expected ${JSON.stringify(schema.const)}.`);
  }
  if (schema.enum && !schema.enum.includes(value)) {
    errors.push(`${location}: unsupported value ${JSON.stringify(value)}.`);
  }
  if (schema.type === "integer" && (value < (schema.minimum ?? -Infinity) || value > (schema.maximum ?? Infinity))) {
    errors.push(`${location}: must be between ${schema.minimum ?? "-Infinity"} and ${schema.maximum ?? "Infinity"}.`);
  }
  if (schema.type === "string" && schema.minLength && [...value].length < schema.minLength) {
    errors.push(`${location}: must contain at least ${schema.minLength} character(s).`);
  }
  if (schema.type === "object") {
    for (const key of schema.required || []) {
      if (!Object.hasOwn(value, key)) errors.push(`${location}: missing required property "${key}".`);
    }
    for (const key of Object.keys(value)) {
      if (schema.properties && Object.hasOwn(schema.properties, key)) {
        validateSchema(value[key], schema.properties[key], `${location}.${key}`, errors);
      } else if (schema.additionalProperties === false) {
        errors.push(`${location}: unexpected property "${key}".`);
      }
    }
  }
  if (schema.type === "array") {
    if (schema.minItems && value.length < schema.minItems) {
      errors.push(`${location}: must contain at least ${schema.minItems} item(s).`);
    }
    if (schema.items) {
      value.forEach((item, index) => validateSchema(item, schema.items, `${location}[${index}]`, errors));
    }
  }
}

function rejectWhitespace(value, location, errors) {
  if (typeof value === "string" && value.length > 0 && !value.trim()) {
    errors.push(`${location}: must be a non-empty string.`);
  }
}

export function validateTriageQueue(data) {
  const errors = [];
  validateSchema(data, outputSchemas["triage-queue"], "triage-queue", errors);
  const { generated_at, summary, cycles, waves } = data ?? {};
  rejectWhitespace(generated_at, "triage-queue.generated_at", errors);

  if (Array.isArray(waves)) {
    waves.forEach((wave, index) => {
      const location = `triage-queue.waves[${index}]`;
      if (Number.isInteger(wave?.wave) && wave.wave !== index + 1) {
        errors.push(`${location}.wave: expected ${index + 1}, got ${wave.wave}.`);
      }
      if (Array.isArray(wave?.batches)) {
        wave.batches.forEach((batch, batchIndex) => {
          rejectWhitespace(batch?.command_invocation, `${location}.batches[${batchIndex}].command_invocation`, errors);
        });
      }
    });
    if (Number.isInteger(summary?.wave_count) && summary.wave_count !== waves.length) {
      errors.push(`triage-queue.summary.wave_count (${summary.wave_count}) !== waves.length (${waves.length}).`);
    }
  }
  if (Array.isArray(cycles) && Number.isInteger(summary?.cycles_detected) && summary.cycles_detected !== cycles.length) {
    errors.push(`triage-queue.summary.cycles_detected (${summary.cycles_detected}) !== cycles.length (${cycles.length}).`);
  }
  if (Number.isInteger(summary?.actionable_issues) && Number.isInteger(summary.total_issues) &&
      summary.actionable_issues > summary.total_issues) {
    errors.push("triage-queue.summary.actionable_issues: cannot exceed total_issues.");
  }
  return {
    ok: errors.length === 0,
    errors,
    warnings: [],
    stats: { waves: Array.isArray(waves) ? waves.length : 0 },
  };
}

const checkpointIterationLimits = {
  "repokit-analyze": 12,
  "repokit-fix": 12,
  "repokit-improve": 10,
  "repokit-pr": 6,
};

export function validateCheckpoint(data) {
  const errors = [];
  validateSchema(data, outputSchemas.checkpoint, "checkpoint", errors);
  const { command, repo_path, completed_iterations, next_iteration, total_iterations } = data ?? {};
  rejectWhitespace(repo_path, "checkpoint.repo_path", errors);

  if (typeof command === "string" && Object.hasOwn(checkpointIterationLimits, command) &&
      Number.isInteger(total_iterations) && total_iterations > checkpointIterationLimits[command]) {
    errors.push(
      `checkpoint.total_iterations: expected at most ${checkpointIterationLimits[command]} for ${command}, got ${total_iterations}.`
    );
  }
  if (Array.isArray(completed_iterations) && completed_iterations.length > 0) {
    const mismatch = completed_iterations.findIndex((iteration, index) => iteration !== index + 1);
    if (mismatch !== -1) {
      errors.push(`checkpoint.completed_iterations: must be sequential [1..N]; mismatch at index ${mismatch}.`);
    }
    if (next_iteration !== completed_iterations.length + 1) {
      errors.push(`checkpoint.next_iteration: expected ${completed_iterations.length + 1}, got ${JSON.stringify(next_iteration)}.`);
    }
    if (Number.isInteger(total_iterations) && Number.isInteger(next_iteration) && next_iteration > total_iterations + 1) {
      errors.push("checkpoint.next_iteration: exceeds total_iterations + 1.");
    }
  }
  return {
    ok: errors.length === 0,
    errors,
    warnings: [],
    stats: { completed: Array.isArray(completed_iterations) ? completed_iterations.length : 0 },
  };
}

function stripFencedCodeBlocks(markdown, allowLongLogs, errors) {
  const lines = markdown.split(/\r?\n/);
  let fence = null;
  function checkLength(end) {
    const blockLength = end - fence.index - 1;
    if (!allowLongLogs && blockLength > 60) {
      errors.push(
        `Concise-report violation near line ${fence.index + 1}: fenced block has ${blockLength} lines (max 60). Keep full logs in sandbox and include only a <= 10-line excerpt.`
      );
    }
  }
  const outside = lines.map((line, index) => {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      if (marker && marker[1][0] === fence.character && marker[1].length >= fence.length &&
          /^[ \t]*$/.test(marker[2])) {
        checkLength(index);
        fence = null;
      }
      return "";
    }
    if (marker && !(marker[1][0] === "`" && marker[2].includes("`"))) {
      fence = { character: marker[1][0], length: marker[1].length, index };
      return "";
    }
    return line;
  });
  if (fence) checkLength(lines.length - (lines.at(-1) === "" ? 1 : 0));
  return outside.join("\n");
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
        const totNumMatch = totCell.match(/^-?\d+(?:\.\d+)?$/);
        if (!totNumMatch) continue;
        let calculated = 0;
        let allNumeric = true;
        for (const row of dimRows) {
          const wMatch = (row[weightCol] || "").match(/(\d+(?:\.\d+)?)\s*%/);
          const sMatch = (row[sc.idx] || "").replace(/\*\*/g, "").trim().match(/^-?\d+(?:\.\d+)?$/);
          if (!wMatch || !sMatch) {
            allNumeric = false;
            break;
          }
          const scoreVal = parseFloat(sMatch[0]);
          if (scoreVal < 0 || scoreVal > 100) {
            errors.push(
              `Scoring table near line ${table.startLine}: score ${scoreVal} out of [0, 100] range.`
            );
          }
          calculated += (scoreVal * parseFloat(wMatch[1])) / 100;
        }
        if (allNumeric) {
          const reported = parseFloat(totNumMatch[0]);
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

  markdown = stripFencedCodeBlocks(markdown, options.allowLongLogs, errors);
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
      opts.type = flagValue(argv, i++);
    } else if (a === "--input") {
      opts.input = flagValue(argv, i++);
    } else if (a === "--depth") {
      opts.depth = flagValue(argv, i++);
    } else if (a === "--iterations") {
      const rawN = flagValue(argv, i++);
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

if (isMain(import.meta.url)) {
  main();
}
