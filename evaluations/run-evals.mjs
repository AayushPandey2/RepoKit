#!/usr/bin/env node
import assert from "node:assert/strict";
import { execFile, spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { runInstall } from "../scripts/cli.mjs";
import { stripFencedCodeBlocks } from "../scripts/cli-utils.mjs";
import { computeWorkingTreeHashes, createSnapshot } from "../scripts/isolate-repo.mjs";
import { buildTriagePlan } from "../scripts/triage-graph.mjs";
import { validateOutput } from "../scripts/validate-outputs.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const VALIDATE_SCRIPT = path.join(REPO_ROOT, "scripts/validate-outputs.mjs");
const TRIAGE_SCRIPT = path.join(REPO_ROOT, "scripts/triage-graph.mjs");
const ISOLATE_SCRIPT = path.join(REPO_ROOT, "scripts/isolate-repo.mjs");
const SCAN_SCRIPT = path.join(REPO_ROOT, "scripts/scan-hotspots.mjs");
const SARIF_SCRIPT = path.join(REPO_ROOT, "scripts/export-sarif.mjs");
const CLI_SCRIPT = path.join(REPO_ROOT, "scripts/cli.mjs");

let passed = 0;
let failed = 0;

async function check(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  PASS: ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`  FAIL: ${name}\n    ${err.stack || err.message}`);
  }
}

function runNode(scriptPath, args, input = undefined) {
  return spawnSync(process.execPath, [scriptPath, ...args], {
    cwd: REPO_ROOT,
    input,
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
}

function parseFrontmatter(filePath) {
  const text = fs.readFileSync(filePath, "utf8");
  const lines = text.split(/\r?\n/);
  assert.equal(lines[0], "---", `${filePath}: missing opening ---`);
  const endIdx = lines.indexOf("---", 1);
  assert.ok(endIdx > 1, `${filePath}: missing closing ---`);
  const fm = lines.slice(1, endIdx).join("\n");
  const nameM = fm.match(/^name:\s*(.+)$/m);
  const descM = fm.match(/^description:\s*(.+)$/m);
  assert.ok(nameM && nameM[1].trim(), `${filePath}: missing name`);
  assert.ok(descM && descM[1].trim(), `${filePath}: missing description`);
  return { name: nameM[1].trim(), fm, text, lines };
}

function makeMarkdownIterations(count, extra = "") {
  const blocks = [];
  for (let i = 1; i <= count; i += 1) {
    blocks.push(
      `### Iteration ${i} — Automated Check ${i}\n\nObserved execution evidence for iteration ${i} verified in isolated sandbox.\n`
    );
  }
  return `${blocks.join("\n")}\n${extra}`;
}

function makeScoringTable(weights, scores = null) {
  const rows = weights.map((w, idx) =>
    scores
      ? `| Dim ${idx + 1} | ${w}% | ${scores[idx]} |`
      : `| Dim ${idx + 1} | ${w}% |`
  );
  if (scores) {
    const total = weights.reduce((acc, w, idx) => acc + (w * scores[idx]) / 100, 0);
    rows.push(`| Total | 100% | ${total.toFixed(1)} |`);
    return `| Evaluation Dimension | Weight | Score |\n|---|---:|---:|\n${rows.join("\n")}\n`;
  }
  rows.push(`| Total | 100% |`);
  return `| Evaluation Dimension | Weight |\n|---|---:|\n${rows.join("\n")}\n`;
}

// =========================================================================
// LAYER 1: Structural & Contract Checks
// =========================================================================
console.log("\n[Layer 1] Structural & Contract Checks");

await check("package.json exists with zero dependencies", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "package.json"), "utf8"));
  assert.equal(pkg.name, "repokit");
  assert.equal(pkg.type, "module");
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.devDependencies, undefined);
  assert.equal(pkg.optionalDependencies, undefined);
  assert.equal(pkg.peerDependencies, undefined);
  assert.equal(pkg.scripts.scan, "node scripts/scan-hotspots.mjs");
  assert.equal(pkg.scripts.sarif, "node scripts/export-sarif.mjs");
});

await check(".skills.json entries and discovery roots match commands, wrappers, and README", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, ".skills.json"), "utf8"));
  assert.equal(manifest.entrypoint, "SKILL.md");
  const readme = fs.readFileSync(path.join(REPO_ROOT, "README.md"), "utf8");
  const targets = [...readme.matchAll(/^\| `(\w+)` \| `~\/([^`]+)` \|/gm)];
  assert.deepEqual(targets.map((match) => match[2]).sort(), [...manifest.discovery_roots].sort());
  for (const [, target, root] of targets) {
    assert.equal(root, `.${target}/skills`);
  }
  const expectedCmds = [
    "repokit-analyze",
    "repokit-fix",
    "repokit-improve",
    "repokit-apply",
    "repokit-verify",
    "repokit-pr",
    "repokit-triage",
    "repokit-sec",
    "repokit-bench",
    "repokit-bisect",
  ];
  const entryNames = manifest.entries.map((e) => e.name);
  assert.deepEqual(entryNames, ["repokit", ...expectedCmds]);
  for (const e of manifest.entries) {
    assert.ok(fs.existsSync(path.join(REPO_ROOT, e.path)), `Missing ${e.path}`);
    if (e.command) {
      assert.ok(fs.existsSync(path.join(REPO_ROOT, e.command)), `Missing ${e.command}`);
    }
  }
});

await check("YAML frontmatter valid across SKILL.md, 10 commands, and 10 wrappers", () => {
  const rootFm = parseFrontmatter(path.join(REPO_ROOT, "SKILL.md"));
  assert.equal(rootFm.name, "repokit");
  const cmds = [
    "repokit-analyze",
    "repokit-fix",
    "repokit-improve",
    "repokit-apply",
    "repokit-verify",
    "repokit-pr",
    "repokit-triage",
    "repokit-sec",
    "repokit-bench",
    "repokit-bisect",
  ];
  for (const c of cmds) {
    const cmdFm = parseFrontmatter(path.join(REPO_ROOT, "commands", `${c}.md`));
    assert.equal(cmdFm.name, c);
    assert.match(cmdFm.fm, /^argument-hint:\s+/m, `${c}: missing argument-hint`);

    const wrapFm = parseFrontmatter(path.join(REPO_ROOT, "skills", c, "SKILL.md"));
    assert.equal(wrapFm.name, c);
  }
});

await check("security, benchmark, and bisect entries declare two deliverables in the router and README", () => {
  const { text: router } = parseFrontmatter(path.join(REPO_ROOT, "SKILL.md"));
  const readme = fs.readFileSync(path.join(REPO_ROOT, "README.md"), "utf8");
  const workflows = [
    ["sec", "Sec", "security-audit-report.md", "security-findings.json"],
    ["bench", "Bench", "benchmark-report.md", "benchmark-results.json"],
    ["bisect", "Bisect", "bisect-report.md", "issue-registry.json"],
  ];
  for (const [suffix, label, primary, companion] of workflows) {
    const route = `/repokit-${suffix}`;
    const routerRow = router.split("\n").find((line) => line.startsWith(`| \`${route}\` |`));
    assert.equal(routerRow?.split("|")[4].trim(), `\`${primary}\` + \`${companion}\``);
    assert.ok(readme.includes(`[\`${route}\`](commands/${route.slice(1)}.md)`));
    const outputs = readme.split("\n").find((line) => line.startsWith(`| ${label} |`));
    assert.equal(outputs, `| ${label} | \`${primary}\` | \`${companion}\` |`);
  }
});

await check("All relative Markdown links resolve across README.md, SKILL.md, commands/, references/, and skills/", () => {
  const mdFiles = [
    "README.md",
    "SKILL.md",
    ...fs.readdirSync(path.join(REPO_ROOT, "commands")).map((f) => path.join("commands", f)),
    ...fs.readdirSync(path.join(REPO_ROOT, "references")).map((f) => path.join("references", f)),
    ...fs
      .readdirSync(path.join(REPO_ROOT, "skills"))
      .map((d) => path.join("skills", d, "SKILL.md")),
  ];
  for (const rel of mdFiles) {
    const abs = path.join(REPO_ROOT, rel);
    const text = fs.readFileSync(abs, "utf8");
    const links = [...text.matchAll(/\[[^\]]+\]\(([^)]+)\)/g)].map((m) => m[1]);
    for (const target of links) {
      if (/^(?:https?:|mailto:|#)/.test(target)) continue;
      const clean = target.split("#")[0];
      const resolved = path.resolve(path.dirname(abs), clean);
      assert.ok(fs.existsSync(resolved), `${rel}: broken link -> ${target}`);
    }
  }
});

await check("All 3 JSON schemas and 8 reference modules exist and parse cleanly", () => {
  for (const s of [
    "issue-registry.schema.json",
    "triage-queue.schema.json",
    "checkpoint.schema.json",
  ]) {
    const parsed = JSON.parse(
      fs.readFileSync(path.join(REPO_ROOT, "schemas", s), "utf8")
    );
    assert.ok(parsed.$schema && parsed.title, `${s}: invalid schema header`);
  }
  for (const rf of [
    "report-templates.md",
    "checkpoint-protocol.md",
    "deep-analyze.md",
    "deep-fix.md",
    "deep-improve.md",
    "deep-pr.md",
    "deep-sec.md",
    "deep-bench.md",
  ]) {
    const p = path.join(REPO_ROOT, "references", rf);
    assert.ok(fs.existsSync(p) && fs.statSync(p).size > 0, `Missing reference ${rf}`);
  }
});

await check("Default Mode (2-3 iters) in commands/ and Deep Mode (12/12/10/6/8/6) in references/ with 100% weights", () => {
  const specs = [
    ["commands/repokit-analyze.md", "references/deep-analyze.md", 3, 12],
    ["commands/repokit-fix.md", "references/deep-fix.md", 3, 12],
    ["commands/repokit-improve.md", "references/deep-improve.md", 3, 10],
    ["commands/repokit-pr.md", "references/deep-pr.md", 2, 6],
    ["commands/repokit-sec.md", "references/deep-sec.md", 3, 8],
    ["commands/repokit-bench.md", "references/deep-bench.md", 2, 6],
  ];
  for (const [cmdRel, deepRel, defIter, expIter] of specs) {
    const cmdText = fs.readFileSync(path.join(REPO_ROOT, cmdRel), "utf8");
    const deepText = fs.readFileSync(path.join(REPO_ROOT, deepRel), "utf8");
    assert.ok(
      cmdText.includes(`#### Default Mode (${defIter} Iterations)`),
      `${cmdRel}: missing Default Mode (${defIter} Iterations)`
    );
    assert.ok(
      cmdText.includes(`../${deepRel}`),
      `${cmdRel}: missing lazy-load link to ../${deepRel}`
    );
    const iters = [...deepText.matchAll(/^### Iteration (\d+) —/gm)].map((m) => Number(m[1]));
    assert.deepEqual(
      iters,
      Array.from({ length: expIter }, (_, i) => i + 1),
      `${deepRel}: deep iteration mismatch`
    );
    const weights = [...cmdText.matchAll(/\|\s*(\d+)%\s*\|/g)]
      .map((m) => Number(m[1]))
      .filter((w) => w !== 100);
    if (weights.length > 0) {
      assert.equal(
        weights.reduce((a, b) => a + b, 0),
        100,
        `${cmdRel}: weights do not sum to 100%`
      );
    }
  }
});

// =========================================================================
// LAYER 2: Real Integration & Adversarial Script Tests
// =========================================================================
console.log("\n[Layer 2] Real Integration & Adversarial Script Tests");

await check("validate-outputs.mjs: valid issue-registry passes; hostile cases fail", () => {
  const validReg = [
    {
      id: "ISSUE-1",
      title: "Auth bypass on empty header",
      severity: "P0",
      status: "CONFIRMED",
      affected_files: ["src/auth.js:10-20"],
      root_cause: "Missing null check",
      blocking_ids: [],
      reproduction_command: "node test/auth.test.js",
    },
    {
      id: "ISSUE-2",
      title: "Session panic",
      severity: "P1",
      status: "CONFIRMED",
      affected_files: ["src/session.js:5"],
      root_cause: "Depends on auth token",
      blocking_ids: ["ISSUE-1"],
      reproduction_command: "node test/session.test.js",
    },
  ];
  assert.equal(
    runNode(VALIDATE_SCRIPT, ["--type", "issue-registry"], JSON.stringify(validReg)).status,
    0
  );

  // Empty reproduction_command on CONFIRMED
  const bad1 = structuredClone(validReg);
  bad1[0].reproduction_command = "";
  assert.equal(runNode(VALIDATE_SCRIPT, ["--type", "issue-registry"], JSON.stringify(bad1)).status, 1);

  // Placeholder reproduction_command on CONFIRMED
  const bad2 = structuredClone(validReg);
  bad2[0].reproduction_command = "TBD";
  assert.equal(runNode(VALIDATE_SCRIPT, ["--type", "issue-registry"], JSON.stringify(bad2)).status, 1);

  // Dangling blocking_ids
  const bad3 = structuredClone(validReg);
  bad3[1].blocking_ids = ["ISSUE-999"];
  assert.equal(runNode(VALIDATE_SCRIPT, ["--type", "issue-registry"], JSON.stringify(bad3)).status, 1);

  // Cycle in blocking_ids
  const bad4 = structuredClone(validReg);
  bad4[0].blocking_ids = ["ISSUE-2"];
  assert.equal(runNode(VALIDATE_SCRIPT, ["--type", "issue-registry"], JSON.stringify(bad4)).status, 1);

  // Duplicate ID
  const bad5 = [...validReg, { ...validReg[0] }];
  assert.equal(runNode(VALIDATE_SCRIPT, ["--type", "issue-registry"], JSON.stringify(bad5)).status, 1);
});

await check("validate-outputs.mjs: valid & hostile checkpoint checks (default, deep, custom)", () => {
  const validDeepCp = {
    schema_version: "1.0",
    command: "repokit-analyze",
    repo_path: "/tmp/repo",
    repo_commit_hash: "abc123",
    repo_dirty: false,
    completed_iterations: [1, 2, 3, 4],
    next_iteration: 5,
    total_iterations: 12,
    depth: "deep",
    baseline_metrics: { tests_passed: 10 },
    tracked_items: [],
    open_hypotheses: [],
    environment_limits: [],
    created_at: "2026-12-07T00:00:00Z",
  };
  assert.equal(runNode(VALIDATE_SCRIPT, ["--type", "checkpoint"], JSON.stringify(validDeepCp)).status, 0);

  const validDefaultCp = {
    ...validDeepCp,
    completed_iterations: [1, 2],
    next_iteration: 3,
    total_iterations: 3,
    depth: "default",
  };
  assert.equal(runNode(VALIDATE_SCRIPT, ["--type", "checkpoint"], JSON.stringify(validDefaultCp)).status, 0);

  const badCp = structuredClone(validDeepCp);
  badCp.completed_iterations = [1, 2, 4];
  assert.equal(runNode(VALIDATE_SCRIPT, ["--type", "checkpoint"], JSON.stringify(badCp)).status, 1);

  const badMaxCp = structuredClone(validDeepCp);
  badMaxCp.total_iterations = 15;
  assert.equal(runNode(VALIDATE_SCRIPT, ["--type", "checkpoint"], JSON.stringify(badMaxCp)).status, 1);
  const malformed = {
    command: "constructor",
    repo_commit_hash: null,
    baseline_metrics: [],
    tracked_items: {},
    open_hypotheses: [1],
    environment_limits: "unavailable",
    created_at: "",
    unexpected_prop: true,
  };
  const result = validateOutput("checkpoint", JSON.stringify({ ...validDeepCp, ...malformed }));
  assert.equal(result.ok, false);
  for (const field of Object.keys(malformed)) {
    assert.ok(result.errors.some((error) => error.includes(field)), `Missing error for ${field}`);
  }
  const unsupported = validateOutput("checkpoint", JSON.stringify({ ...validDeepCp, command: ["repokit-pr"] }));
  assert.equal(unsupported.ok, false);
  const badNext = validateOutput("checkpoint", JSON.stringify({ ...validDeepCp, next_iteration: 14 }));
  assert.ok(badNext.errors.some((error) => error.includes("next_iteration")));

});

await check("validate-outputs.mjs: default (2-3), deep (12/10/6), custom --iterations, math, and status gates", () => {
  // Default depth (3 for audit/bug/improve, 2 for pr)
  const validDefaultAudit = makeMarkdownIterations(3, makeScoringTable([50, 50], [80, 90]));
  assert.equal(runNode(VALIDATE_SCRIPT, ["--type", "audit-report"], validDefaultAudit).status, 0);

  // 3-iter audit FAILS under --depth deep
  assert.equal(
    runNode(VALIDATE_SCRIPT, ["--type", "audit-report", "--depth", "deep"], validDefaultAudit).status,
    1
  );

  // Full 12-iter audit PASSES under --depth deep
  const validDeepAudit = makeMarkdownIterations(12, makeScoringTable([50, 50], [80, 90]));
  assert.equal(
    runNode(VALIDATE_SCRIPT, ["--type", "audit-report", "--depth", "deep"], validDeepAudit).status,
    0
  );

  // Custom --iterations 5: 5-iter passes, 4-iter fails, 20 fails
  assert.equal(
    runNode(
      VALIDATE_SCRIPT,
      ["--type", "audit-report", "--iterations", "5"],
      makeMarkdownIterations(5, makeScoringTable([50, 50], [80, 90]))
    ).status,
    0
  );
  assert.equal(
    runNode(
      VALIDATE_SCRIPT,
      ["--type", "audit-report", "--iterations", "5"],
      makeMarkdownIterations(4, makeScoringTable([50, 50], [80, 90]))
    ).status,
    1
  );
  assert.equal(
    runNode(VALIDATE_SCRIPT, ["--type", "audit-report", "--iterations", "20"], validDeepAudit).status,
    1
  );

  // Missing iteration 2 in default audit
  const missingIter = validDefaultAudit.replace("### Iteration 2 — Automated Check 2", "### Note 2");
  assert.equal(runNode(VALIDATE_SCRIPT, ["--type", "audit-report"], missingIter).status, 1);

  // Empty iteration body
  const emptyIter = validDefaultAudit.replace(
    "Observed execution evidence for iteration 2 verified in isolated sandbox.",
    "TBD"
  );
  assert.equal(runNode(VALIDATE_SCRIPT, ["--type", "audit-report"], emptyIter).status, 1);

  // Wrong weighted total math (80*0.5 + 90*0.5 = 85, claim 99)
  const badMath = makeMarkdownIterations(
    3,
    "| Dimension | Weight | Score |\n|---|---:|---:|\n| A | 50% | 80 |\n| B | 50% | 90 |\n| Total | 100% | 99 |\n"
  );
  assert.equal(runNode(VALIDATE_SCRIPT, ["--type", "audit-report"], badMath).status, 1);

  // bug-report (3 default / 12 deep) must have exactly 1 SELECTED candidate
  const validBug = makeMarkdownIterations(
    3,
    makeScoringTable([60, 40], [90, 80]) +
      "\n### CANDIDATE-1: Good\n- Status: SELECTED\n- Correctness: PASS\n### CANDIDATE-2: Alt\n- Status: VIABLE\n"
  );
  assert.equal(runNode(VALIDATE_SCRIPT, ["--type", "bug-report"], validBug).status, 0);
  const twoSelected = validBug.replace("- Status: VIABLE", "- Status: SELECTED");
  assert.equal(runNode(VALIDATE_SCRIPT, ["--type", "bug-report"], twoSelected).status, 1);

  const failedCorrectness = validBug.replace("Correctness: PASS", "Correctness: FAIL");
  assert.match(validateOutput("bug-report", failedCorrectness).errors.join("\n"), /failed correctness gate/);

  for (const score of [-1, 101]) {
    const badScore = makeMarkdownIterations(3, makeScoringTable([100], [score]));
    assert.match(validateOutput("audit-report", badScore).errors.join("\n"), /out of \[0, 100\] range/);
  }

  // improve-report (3 default / 10 deep) APPROVED proposal < 70 fails
  const badImprove = makeMarkdownIterations(
    3,
    makeScoringTable([50, 50], [60, 60]) +
      "\n### PROP-01: Bloat\n- Status: APPROVED\n- Weighted score breakdown: total = 60\n"
  );
  assert.equal(runNode(VALIDATE_SCRIPT, ["--type", "improve-report"], badImprove).status, 1);

  // pr-report (2 default / 6 deep) requires merge verdict
  const validPr = makeMarkdownIterations(2, "\nMerge Verdict: APPROVE\n");
  assert.equal(runNode(VALIDATE_SCRIPT, ["--type", "pr-report"], validPr).status, 0);
  assert.equal(
    runNode(VALIDATE_SCRIPT, ["--type", "pr-report", "--depth", "deep"], validPr).status,
    1
  );
  assert.equal(
    runNode(VALIDATE_SCRIPT, ["--type", "pr-report"], makeMarkdownIterations(2, "Done.")).status,
    1
  );

  // Concise-report log-bloat check: >60-line fenced code block fails
  const bloatedBlock = Array.from({ length: 70 }, (_, i) => `log line ${i + 1}`).join("\n");
  const bloatedReport = `${validDefaultAudit}\n\`\`\`text\n${bloatedBlock}\n\`\`\`\n`;
  assert.equal(runNode(VALIDATE_SCRIPT, ["--type", "audit-report"], bloatedReport).status, 1);
});

await check("validate-outputs.mjs: fenced examples cannot provide iteration headings or scoring rows", () => {
  const validTable = makeScoringTable([100], [80]);
  const report = makeMarkdownIterations(3, validTable);
  const invalidTable = makeScoringTable([65], [80]);
  for (const [opening, closing, short] of [["````md", "````", "```"], ["~~~~ md", "~~~~~", "~~~"]]) {
    const fencedTable = `${opening}\n${short}\n${closing} with text\n${invalidTable}${closing}\n`;
    assert.equal(validateOutput("audit-report", `${fencedTable}${report}`).ok, true);
    const fakeIterations = makeMarkdownIterations(3).replace(/^[\s\S]*?(?=### Iteration 2)/, "");
    const fencedIterations = makeMarkdownIterations(1, `${opening}\n${fakeIterations}${closing}\n\n${validTable}`);
    const errors = validateOutput("audit-report", fencedIterations).errors.join("\n");
    assert.match(errors, /Missing mandatory section: Iteration 2/);
    assert.match(errors, /Missing mandatory section: Iteration 3/);
  }
  const missingTable = makeMarkdownIterations(3, `~~~\n${validTable}`);
  assert.match(validateOutput("audit-report", missingTable).errors.join("\n"), /missing weighted scoring table/);
  const badTableAfterFence = `~~~\nexample\n~~~\n${makeMarkdownIterations(3, invalidTable)}`;
  const tableIndex = badTableAfterFence.split("\n").findIndex((line) => line.startsWith("| Evaluation"));
  assert.match(validateOutput("audit-report", badTableAfterFence).errors.join("\n"), new RegExp(`near line ${tableIndex + 1}:`));
});

await check("triage-graph.mjs: waves, batching, severity, duplicate blockers, and roadmap ordering", () => {
  const issues = [
    {
      id: "ISSUE-A",
      title: "Root parser bug",
      severity: "P0",
      status: "CONFIRMED",
      affected_files: ["src/parser.js:10-30"],
      root_cause: "Bad token split",
      blocking_ids: [],
      reproduction_command: "node test/a.js",
    },
    {
      id: "ISSUE-B",
      title: "Second parser bug sharing file",
      severity: "P2",
      status: "CONFIRMED",
      affected_files: ["src/parser.js:80"],
      root_cause: "Missing EOF guard",
      blocking_ids: [],
      reproduction_command: "node test/b.js",
    },
    {
      id: "ISSUE-0",
      title: "Cache bug independent file",
      severity: "P1",
      status: "CONFIRMED",
      affected_files: ["src/cache.js:12"],
      root_cause: "Stale key",
      blocking_ids: [],
      reproduction_command: "node test/c.js",
    },
    {
      id: "ISSUE-D",
      title: "Downstream serializer blocked by A",
      severity: "P1",
      status: "CONFIRMED",
      affected_files: ["src/serialize.js:4"],
      root_cause: "Expects valid AST",
      blocking_ids: ["ISSUE-A", "ISSUE-A"],
      reproduction_command: "node test/d.js",
    },
    {
      id: "ISSUE-F",
      title: "Downstream view blocked by the cache bug",
      severity: "P3",
      status: "CONFIRMED",
      affected_files: ["src/view.js"],
      root_cause: "Expects fresh value",
      blocking_ids: ["ISSUE-0"],
      reproduction_command: "node test/f.js",
    },
    {
      id: "ISSUE-E",
      title: "Blocked issue",
      severity: "P3",
      status: "BLOCKED",
      affected_files: ["src/other.js:1"],
      root_cause: "Env limit",
      blocking_ids: [],
      reproduction_command: "",
    },
  ];

  const roadmapMd = [
    "### PROP-01: Optimize parser allocation",
    "- Status: APPROVED",
    "- Tier 1 — Quick Wins",
    "- Target files and components: `src/parser.js`, `src/lexer.js`",
    "",
    "### PROP-02: Rejected bloat",
    "- Status: REJECTED — BLOAT",
    "- Target files and components: `src/cache.js`",
  ].join("\n");

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "repokit-triage-test-"));
  try {
    const issuesPath = path.join(tmpDir, "issues.json");
    const roadmapPath = path.join(tmpDir, "roadmap.md");
    fs.writeFileSync(issuesPath, JSON.stringify(issues), "utf8");
    fs.writeFileSync(roadmapPath, roadmapMd, "utf8");

    const res = runNode(TRIAGE_SCRIPT, [
      "--issues",
      issuesPath,
      "--roadmap",
      roadmapPath,
      "--format",
      "json",
    ]);
    assert.equal(res.status, 0, res.stderr);
    const queue = JSON.parse(res.stdout);

    // Must validate strictly against triage-queue schema
    const valRes = runNode(VALIDATE_SCRIPT, ["--type", "triage-queue"], res.stdout);
    assert.equal(valRes.status, 0, valRes.stderr);

    // Wave 1 should batch the parser issues and keep the independent cache issue separate.
    assert.equal(queue.waves[0].parallel_safe, true);
    const parserBatch = queue.waves[0].batches.find((b) => b.item_ids.includes("ISSUE-A"));
    assert.ok(parserBatch.item_ids.includes("ISSUE-B"), "ISSUE-A and ISSUE-B should batch on shared file");
    assert.equal(parserBatch.direct_unblocks, 1);
    assert.equal(parserBatch.transitive_unblocks, 1);
    assert.deepEqual(queue.waves[0].batches.map((batch) => batch.max_severity), ["P0", "P1"]);

    // Wave 2 has ISSUE-D (blocked by A)
    const waveD = queue.waves.find((w) => w.batches.some((b) => b.item_ids.includes("ISSUE-D")));
    assert.ok(waveD.wave > queue.waves[0].wave);

    // PROP-01 touches src/parser.js -> scheduled strictly after wave 1; PROP-02 excluded
    assert.equal(queue.summary.proposal_count, 1);
    const propWave = queue.waves.find((w) => w.batches.some((b) => b.item_ids.includes("PROP-01")));
    assert.ok(propWave.wave > queue.waves[0].wave);
    assert.deepEqual(queue.excluded.blocked, ["ISSUE-E"]);

    // Markdown output includes Mermaid DAG
    const mdRes = runNode(TRIAGE_SCRIPT, ["--issues", issuesPath, "--roadmap", roadmapPath, "--format", "markdown"]);
    assert.equal(mdRes.status, 0);
    assert.match(mdRes.stdout, /```mermaid/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

await check("triage-graph.mjs: cyclic components respect incoming and outgoing dependencies", () => {
  const makeIssue = (id, blocking_ids) => ({
    id, blocking_ids, severity: "P2", status: "CONFIRMED", affected_files: [`${id}.js`],
  });
  const queue = buildTriagePlan([
    makeIssue("ISSUE-DOWNSTREAM", ["ISSUE-C"]),
    makeIssue("ISSUE-A", ["ISSUE-B", "ISSUE-UPSTREAM"]),
    makeIssue("ISSUE-B", ["ISSUE-A"]),
    makeIssue("ISSUE-C", ["ISSUE-D", "ISSUE-B"]),
    makeIssue("ISSUE-D", ["ISSUE-C"]),
    makeIssue("ISSUE-UPSTREAM", []),
  ]);
  assert.equal(queue.summary.cycles_detected, 2);
  assert.deepEqual(queue.waves.map((wave) => wave.batches.map((batch) => batch.item_ids)), [
    [["ISSUE-UPSTREAM"]],
    [["ISSUE-A", "ISSUE-B"]],
    [["ISSUE-C", "ISSUE-D"]],
    [["ISSUE-DOWNSTREAM"]],
  ]);
  assert.equal(queue.waves[1].parallel_safe, false);
  assert.equal(queue.waves[2].parallel_safe, false);
  assert.equal(validateOutput("triage-queue", JSON.stringify(queue)).ok, true);
});

await check("validate-outputs.mjs: triage queue rejects extra fields and inconsistent counts", () => {
  const queue = buildTriagePlan([{ id: "ISSUE-A", severity: "P2", status: "CONFIRMED" }]);
  queue.unexpected_prop = true;
  queue.summary.actionable_issues = 2;
  queue.summary.cycles_detected = 5;
  queue.summary.wave_count = 0;
  queue.summary.extra_summary = true;
  queue.excluded.extra_excluded = true;
  queue.excluded.blocked = [null];
  queue.cycles.push(["ISSUE-A", ""]);
  const [wave] = queue.waves;
  wave.extra_wave = true;
  wave.batches.push(null);
  wave.batches[0].extra_batch = true;
  wave.batches[0].transitive_unblocks = -1;
  wave.batches[0].shared_files = [1];

  const result = validateOutput("triage-queue", JSON.stringify(queue));
  assert.equal(result.ok, false);
  for (const field of [
    "unexpected_prop", "actionable_issues", "cycles_detected", "wave_count", "extra_summary",
    "extra_excluded", "blocked[0]", "cycles[0][1]", "extra_wave", "batches[1]",
    "extra_batch", "transitive_unblocks", "shared_files[0]",
  ]) {
    assert.ok(result.errors.some((error) => error.includes(field)), `Missing error for ${field}`);
  }
});

await check("isolate-repo.mjs: clean clone, push-disable, verify-clean, tamper fail, dirty copy, cleanup", () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "repokit-iso-test-"));
  const repoDir = path.join(tmpRoot, "prod-repo");
  const runId = `test-run-${process.pid}-${Date.now()}`;
  const dirtyRunId = `${runId}-dirty`;
  try {
    fs.mkdirSync(repoDir, { recursive: true });
    fs.writeFileSync(path.join(repoDir, "app.js"), "console.log('v1');\n", "utf8");
    const git = (cwd, ...args) =>
      spawnSync("git", ["-C", cwd, ...args], { encoding: "utf8" });
    assert.equal(git(repoDir, "init").status, 0);
    assert.equal(git(repoDir, "config", "user.email", "test@example.com").status, 0);
    assert.equal(git(repoDir, "config", "user.name", "Test").status, 0);
    assert.equal(git(repoDir, "remote", "add", "origin", "https://example.com/repo.git").status, 0);
    assert.equal(git(repoDir, "add", ".").status, 0);
    assert.equal(git(repoDir, "commit", "-m", "initial").status, 0);

    // Create clean sandbox slot
    const c1 = runNode(ISOLATE_SCRIPT, ["create", "--repo", repoDir, "--run", runId, "--slot", "cand-1"]);
    assert.equal(c1.status, 0, c1.stderr);
    const c1Info = JSON.parse(c1.stdout);
    assert.equal(c1Info.strategy_used, "clone");
    assert.equal(c1Info.push_disabled, true);

    // Exercise rollback after clone succeeds but checkout fails.
    const stateFile = path.join(c1Info.path, "..", "..", "state.json");
    const originalState = fs.readFileSync(stateFile, "utf8");
    const invalidState = JSON.parse(originalState);
    invalidState.baseline.head = "0".repeat(invalidState.baseline.head.length);
    fs.writeFileSync(stateFile, JSON.stringify(invalidState));
    const retryArgs = ["create", "--run", runId, "--slot", "retry"];
    const failedCheckout = runNode(ISOLATE_SCRIPT, retryArgs);
    assert.equal(failedCheckout.status, 2);
    assert.match(failedCheckout.stderr, /git checkout --detach failed/);
    assert.equal(fs.existsSync(path.join(path.dirname(c1Info.path), "retry")), false);
    fs.writeFileSync(stateFile, originalState);
    const retry = runNode(ISOLATE_SCRIPT, retryArgs);
    assert.equal(retry.status, 0, retry.stderr);

    // Verify sandbox preserves git log & disabled pushurl while prod remote is untouched
    const sbLog = git(c1Info.path, "log", "--oneline");
    assert.match(sbLog.stdout, /initial/);
    assert.equal(
      git(c1Info.path, "config", "--get", "remote.origin.pushurl").stdout.trim(),
      "DISABLED_BY_REPOKIT"
    );
    assert.equal(git(repoDir, "config", "--get", "remote.origin.pushurl").status, 1);

    // Modify inside sandbox -> production verify-clean STILL passes!
    fs.writeFileSync(path.join(c1Info.path, "app.js"), "console.log('mutated-in-sandbox');\n");
    const vc1 = runNode(ISOLATE_SCRIPT, ["verify-clean", "--run", runId]);
    assert.equal(vc1.status, 0, vc1.stdout);
    assert.equal(JSON.parse(vc1.stdout).clean, true);

    // Test run-log: 200-line noisy output stays in os.tmpdir(), returns <= 15-line excerpt
    const rl = runNode(ISOLATE_SCRIPT, [
      "run-log",
      "--run",
      runId,
      "--slot",
      "cand-1",
      "--label",
      "noisy",
      "--tail",
      "12",
      "--",
      process.execPath,
      "-e",
      "for (let i = 1; i <= 200; i++) console.log('line ' + i);",
    ]);
    assert.equal(rl.status, 0, rl.stderr);
    const rlJson = JSON.parse(rl.stdout);
    assert.equal(rlJson.ok, true);
    assert.equal(rlJson.total_lines, 200);
    assert.equal(rlJson.truncated, true);
    assert.ok(rlJson.excerpt.split(/\r?\n/).length <= 12);
    assert.ok(fs.existsSync(rlJson.log_path));
    assert.ok(rlJson.log_path.startsWith(os.tmpdir()));

    // Test check-drift: passes when clean matching HEAD, fails after dirtying prod
    const headHash = git(repoDir, "rev-parse", "HEAD").stdout.trim();
    const cpObj = JSON.stringify({
      repo_path: repoDir,
      repo_commit_hash: headHash,
      repo_dirty: false,
    });
    const cdOk = runNode(ISOLATE_SCRIPT, ["check-drift", "--repo", repoDir, "--checkpoint", "-"], cpObj);
    assert.equal(cdOk.status, 0, cdOk.stderr);
    assert.equal(JSON.parse(cdOk.stdout).drifted, false);

    // Now test dirty fallback copy
    fs.writeFileSync(path.join(repoDir, "dirty.txt"), "uncommitted\n");
    const cdDrift = runNode(ISOLATE_SCRIPT, ["check-drift", "--repo", repoDir, "--checkpoint", "-"], cpObj);
    assert.equal(cdDrift.status, 1);
    assert.equal(JSON.parse(cdDrift.stdout).drifted, true);
    const c2 = runNode(ISOLATE_SCRIPT, ["create", "--repo", repoDir, "--run", dirtyRunId, "--slot", "dirty-1"]);
    assert.equal(c2.status, 0, c2.stderr);
    const c2Info = JSON.parse(c2.stdout);
    assert.equal(c2Info.strategy_used, "copy");
    assert.equal(fs.readFileSync(path.join(c2Info.path, "dirty.txt"), "utf8"), "uncommitted\n");
    runNode(ISOLATE_SCRIPT, ["cleanup", "--run", dirtyRunId]);

    // Original clean snapshot now detects dirty.txt added in prod-repo!
    const vcFail = runNode(ISOLATE_SCRIPT, ["verify-clean", "--run", runId]);
    assert.equal(vcFail.status, 1);
    const vcFailJson = JSON.parse(vcFail.stdout);
    assert.equal(vcFailJson.clean, false);
    assert.deepEqual(vcFailJson.added, ["dirty.txt"]);

    // Cleanup removes sandbox cleanly
    const cln = runNode(ISOLATE_SCRIPT, ["cleanup", "--run", runId]);
    assert.equal(cln.status, 0);
    assert.equal(fs.existsSync(c1Info.path), false);
  } finally {
    runNode(ISOLATE_SCRIPT, ["cleanup", "--run", runId]);
    runNode(ISOLATE_SCRIPT, ["cleanup", "--run", dirtyRunId]);
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

await check("isolate-repo.mjs: parallel creates persist each slot and reserve duplicate names", async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "repokit-parallel-test-"));
  const runId = `test-${randomUUID()}`;
  const exec = promisify(execFile);
  const create = (slot) => exec(process.execPath, [
    ISOLATE_SCRIPT, "create", "--repo", temp, "--run", runId, "--slot", slot,
  ]);
  try {
    fs.writeFileSync(path.join(temp, "file.txt"), "sandbox fixture\n");
    const slots = ["one", "two", "three", "four", "five"];
    const concurrent = await Promise.allSettled(slots.map(create));
    for (const result of concurrent) {
      assert.equal(result.status, "fulfilled", result.reason?.message);
    }
    const duplicates = await Promise.allSettled([create("duplicate"), create("duplicate")]);
    assert.equal(duplicates.filter((result) => result.status === "fulfilled").length, 1);
    const rejected = duplicates.find((result) => result.status === "rejected");
    assert.match(rejected.reason.stderr, /already exists/);

    const data = runNode(ISOLATE_SCRIPT, ["list", "--run", runId]);
    assert.equal(data.status, 0, data.stderr);
    const [state] = JSON.parse(data.stdout);
    const expected = [...slots, "duplicate"].sort();
    assert.deepEqual(Object.keys(state.slots).sort(), expected);
    const stateFile = path.join(state.slots.one.path, "..", "..", "state.json");
    assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(stateFile, "utf8")).slots).sort(), expected);
    assert.equal(fs.readFileSync(path.join(state.slots.duplicate.path, "file.txt"), "utf8"), "sandbox fixture\n");

    const log = runNode(ISOLATE_SCRIPT, [
      "run-log", "--run", runId, "--slot", "one", "--label", "missing", "--", path.join(temp, "missing-tool"),
    ]);
    assert.equal(log.status, 0, log.stderr);
    const result = JSON.parse(log.stdout);
    assert.equal(result.ok, false);
    assert.equal(result.exit_code, 1);
    assert.match(result.excerpt, /Spawn error: .*ENOENT/);
    assert.match(fs.readFileSync(result.log_path, "utf8"), /Spawn error: .*ENOENT/);

    const invalidName = runNode(ISOLATE_SCRIPT, ["list", "--run", "invalid run name"]);
    assert.equal(invalidName.status, 2);
    assert.match(invalidName.stderr, /Invalid run ID/);

    const checkpoint = JSON.stringify({ repo_path: temp, repo_commit_hash: "", repo_dirty: false });
    const drift = runNode(ISOLATE_SCRIPT, ["check-drift", "--checkpoint", "-"], checkpoint);
    assert.equal(drift.status, 0, drift.stderr);
    assert.equal(JSON.parse(drift.stdout).drifted, false);
  } finally {
    runNode(ISOLATE_SCRIPT, ["cleanup", "--run", runId]);
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

await check("isolate-repo.mjs: tree digest preserves file and symlink hashing", () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "repokit-hash-test-"));
  try {
    const contents = Buffer.alloc(65537, 0x61);
    const target = "missing-target";
    fs.writeFileSync(path.join(temp, "data"), contents);
    fs.symlinkSync(target, path.join(temp, "link"));
    fs.mkdirSync(path.join(temp, ".git"));
    fs.writeFileSync(path.join(temp, ".git", "ignored"), "ignored");

    const expected = {
      data: createHash("sha256").update("FILE:").update(contents).digest("hex"),
      link: createHash("sha256").update("SYMLINK:").update(target).digest("hex"),
    };
    const tree = createHash("sha256");
    for (const [name, hash] of Object.entries(expected)) tree.update(`${name}\0${hash}\n`);
    assert.deepEqual(computeWorkingTreeHashes(temp), { file_hashes: expected, tree_sha256: tree.digest("hex") });
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

await check("command entrypoints run through symlinks and diagnose missing flag values", () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "repokit-entrypoint-test-"));
  try {
    const bin = path.join(temp, "repokit");
    fs.symlinkSync(CLI_SCRIPT, bin);
    const doctor = runNode(bin, ["doctor", "--home", temp]);
    assert.equal(doctor.status, 0, doctor.stderr);
    assert.match(doctor.stdout, /DOCTOR PASS/);
    for (const script of [ISOLATE_SCRIPT, TRIAGE_SCRIPT, VALIDATE_SCRIPT]) {
      const link = path.join(temp, path.basename(script));
      fs.symlinkSync(script, link);
      const help = runNode(link, ["--help"]);
      assert.equal(help.status, 0, help.stderr);
      assert.match(help.stdout, /Usage:/);
    }
    const cases = [
      [CLI_SCRIPT, ["install", "--dry-run", "--target"], "--target"],
      [CLI_SCRIPT, ["install", "--home", "--dry-run"], "--home"],
      [ISOLATE_SCRIPT, ["list", "--run"], "--run"],
      [TRIAGE_SCRIPT, ["--issues", "--format", "json"], "--issues"],
      [VALIDATE_SCRIPT, ["--type", "checkpoint", "--input"], "--input"],
    ];
    for (const [script, args, flag] of cases) {
      const result = runNode(script, args);
      assert.equal(result.status, 2, result.stdout + result.stderr);
      assert.match(result.stderr, new RegExp(`Flag ${flag} requires a value`));
    }
    assert.equal(runNode(TRIAGE_SCRIPT, ["--issues", "-"], "[]").status, 0);
    assert.equal(runNode(VALIDATE_SCRIPT, ["--type", "issue-registry", "--input", "-"], "[]").status, 0);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

await check("cli.mjs: dry-run, symlink/copy install, doctor, update, and uninstall in sandboxed HOME", () => {
  const fakeHome = fs.mkdtempSync(path.join(os.tmpdir(), "repokit-cli-test-"));
  try {
    const dry = runNode(CLI_SCRIPT, ["install", "--target", "all", "--dry-run", "--home", fakeHome]);
    assert.equal(dry.status, 0, dry.stderr);
    assert.equal(fs.readdirSync(fakeHome).length, 0, "dry-run must make zero filesystem writes");

    const instAll = runNode(CLI_SCRIPT, ["install", "--target", "all", "--mode", "symlink", "--home", fakeHome]);
    assert.equal(instAll.status, 0, instAll.stderr);

    assert.ok(fs.existsSync(path.join(fakeHome, ".codex", "skills", "repokit", "SKILL.md")));

    const docAll = runNode(CLI_SCRIPT, ["doctor", "--target", "all", "--home", fakeHome]);
    assert.equal(docAll.status, 0, docAll.stdout + docAll.stderr);

    const instCopy = runNode(CLI_SCRIPT, ["install", "--target", "agents", "--mode", "copy", "--home", fakeHome]);
    assert.equal(instCopy.status, 0, instCopy.stderr);
    assert.ok(
      fs.existsSync(path.join(fakeHome, ".agents/skills/repokit/references/report-templates.md")),
      "copy mode must include references/"
    );

    const copiedBin = path.join(fakeHome, ".agents", "skills", "repokit", "scripts", "cli.mjs");
    assert.equal(fs.statSync(copiedBin).mode & 0o111, fs.statSync(CLI_SCRIPT).mode & 0o111);

    const docCopy = runNode(CLI_SCRIPT, ["doctor", "--target", "agents", "--home", fakeHome]);
    assert.equal(docCopy.status, 0, docCopy.stdout + docCopy.stderr);

    const uninst = runNode(CLI_SCRIPT, ["uninstall", "--target", "all", "--home", fakeHome]);
    assert.equal(uninst.status, 0, uninst.stderr);
    assert.equal(fs.existsSync(path.join(fakeHome, ".agents/skills/repokit")), false);
    assert.equal(fs.existsSync(path.join(fakeHome, ".claude/skills/repokit-pr")), false);
  } finally {
    fs.rmSync(fakeHome, { recursive: true, force: true });
  }
});

await check("cli.mjs: copy install restores execute bits when file copying omits them", () => {
  const fakeHome = fs.mkdtempSync(path.join(os.tmpdir(), "repokit-copy-mode-test-"));
  const copyFile = fs.copyFileSync;
  const lstat = fs.lstatSync;
  const rootSkill = path.join(REPO_ROOT, "SKILL.md");
  try {
    // Exercise mode restoration even on filesystems where copyFileSync already copies permissions.
    fs.copyFileSync = (source, destination) => {
      copyFile(source, destination);
      fs.chmodSync(destination, fs.statSync(destination).mode & 0o666);
    };
    fs.lstatSync = (source, options) => {
      const stat = lstat(source, options);
      if (source === rootSkill) stat.mode |= 0o100;
      return stat;
    };
    runInstall({ home: fakeHome, mode: "copy" });
    const copiedSkill = path.join(fakeHome, ".agents", "skills", "repokit", "SKILL.md");
    assert.equal(fs.statSync(copiedSkill).mode & 0o100, 0o100);
    const copiedBin = path.join(fakeHome, ".agents", "skills", "repokit", "scripts", "cli.mjs");
    assert.equal(fs.statSync(copiedBin).mode & 0o111, fs.statSync(CLI_SCRIPT).mode & 0o111);
  } finally {
    fs.copyFileSync = copyFile;
    fs.lstatSync = lstat;
    fs.rmSync(fakeHome, { recursive: true, force: true });
  }
});

function issueRecord(id, fields = {}) {
  return {
    id: `ISSUE-${id}`, title: "Incorrect result", severity: "P2", status: "CONFIRMED",
    affected_files: ["src/app.mjs:2"], root_cause: "A boundary check is missing",
    blocking_ids: [], reproduction_command: "node test.mjs", ...fields,
  };
}

function fixtureGit(repo, ...args) {
  const result = spawnSync("git", ["-C", repo, ...args], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trimEnd();
}

function initFixtureGit(repo) {
  fixtureGit(repo, "init");
  fixtureGit(repo, "config", "user.email", "fixture@example.test");
  fixtureGit(repo, "config", "user.name", "RepoKit fixture");
}

function jsonResult(result) {
  assert.equal(result.status, 0, result.stderr + result.stdout);
  return JSON.parse(result.stdout);
}

await check("PROP-01: registry rejects hostile optional fields and whitespace", () => {
  const hostile = issueRecord("HOSTILE", {
    confidence: 12345, related_ids: "BAD", verification_evidence: 999,
  });
  const rejected = runNode(VALIDATE_SCRIPT, ["--type", "issue-registry", "--json"], JSON.stringify([hostile]));
  assert.equal(rejected.status, 1, rejected.stdout);
  assert.deepEqual(JSON.parse(rejected.stdout).errors, [
    "issue-registry[0].confidence: must be of type string.",
    "issue-registry[0].related_ids: must be of type array.",
    "issue-registry[0].verification_evidence: must be of type string.",
  ]);
  for (const [field, value] of [
    ["confidence", "   "], ["related_ids", ["../ISSUE-2"]],
  ]) {
    const result = runNode(VALIDATE_SCRIPT, ["--type", "issue-registry", "--json"],
      JSON.stringify([issueRecord("HOSTILE", { [field]: value })]));
    assert.equal(result.status, 1, result.stdout);
    assert.match(result.stdout, new RegExp(field));
  }
  const valid = issueRecord("VALID", {
    confidence: "high", related_ids: ["ISSUE-OTHER"], verification_evidence: "Test failed",
    source_command: "repokit-sec",
  });
  assert.equal(runNode(VALIDATE_SCRIPT, ["--type", "issue-registry"], JSON.stringify([valid])).status, 0);
});

await check("PROP-02: status matches Git on non-repositories, unborn branches, detached HEAD, and dirty trees", () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "repokit-status-"));
  const run = `test-${randomUUID()}`;
  const snapshot = () => {
    const info = jsonResult(runNode(ISOLATE_SCRIPT, ["snapshot", "--repo", repo, "--run", run]));
    const { baseline } = JSON.parse(fs.readFileSync(info.state_file, "utf8"));
    const { is_git, has_commits, head, dirty } = info;
    return { is_git, has_commits, head, dirty, status_porcelain: baseline.status_porcelain };
  };
  try {
    assert.deepEqual(snapshot(), { is_git: false, has_commits: false, head: null, dirty: false, status_porcelain: "" });
    initFixtureGit(repo);
    assert.deepEqual(snapshot(), { is_git: true, has_commits: false, head: null, dirty: false, status_porcelain: "" });
    fs.writeFileSync(path.join(repo, "app.txt"), "original\n");
    fixtureGit(repo, "add", ".");
    fixtureGit(repo, "commit", "-m", "Initial");
    const head = fixtureGit(repo, "rev-parse", "HEAD");
    fixtureGit(repo, "checkout", "--detach", head);
    assert.deepEqual(snapshot(), { is_git: true, has_commits: true, head, dirty: false, status_porcelain: "" });

    fs.writeFileSync(path.join(repo, "app.txt"), "new value\n");
    fs.writeFileSync(path.join(repo, "other.txt"), "untracked\n");
    const status_porcelain = fixtureGit(repo, "status", "--porcelain=v2", "--branch")
      .split("\n").filter((line) => line && !line.startsWith("#")).join("\n");
    assert.deepEqual(snapshot(), { is_git: true, has_commits: true, head, dirty: true, status_porcelain });
    const [state] = jsonResult(runNode(ISOLATE_SCRIPT, ["list", "--run", run]));
    state.baseline.status_porcelain = fixtureGit(repo, "status", "--porcelain=v1");
    const legacyPath = path.join(repo, "..", `${run}.json`);
    try {
      fs.writeFileSync(legacyPath, JSON.stringify(state));
      assert.equal(jsonResult(runNode(ISOLATE_SCRIPT, ["verify-clean", "--snapshot", legacyPath])).clean, true);
    } finally {
      fs.rmSync(legacyPath, { force: true });
    }
  } finally {
    runNode(ISOLATE_SCRIPT, ["cleanup", "--run", run]);
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

await check("PROP-03: fenced proposals are ignored and batches name every proposal", () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "repokit-roadmap-"));
  try {
    const roadmap = path.join(temp, "roadmap.md");
    fs.writeFileSync(roadmap, "~~~md\n### PROP-99: Example\n- Status: APPROVED\n~~~\n");
    const onlyExample = jsonResult(runNode(TRIAGE_SCRIPT, ["--roadmap", roadmap], "[]"));
    assert.equal(onlyExample.summary.proposal_count, 0);
    fs.appendFileSync(roadmap, [
      "### PROP-01: First", "- Status: APPROVED", "- Target files and components: `app.mjs`",
      "### PROP-02: Second", "- Status: APPROVED", "- Target files and components: `app.mjs`",
      "### PROP-03: Unapproved", "## Other", "- Status: APPROVED",
    ].join("\n"));
    const result = jsonResult(runNode(TRIAGE_SCRIPT, ["--roadmap", roadmap], "[]"));
    assert.equal(result.summary.proposal_count, 2);
    const batch = result.waves[0].batches[0];
    assert.deepEqual(batch.item_ids, ["PROP-01", "PROP-02"]);
    assert.equal(batch.command_invocation, "/repokit-apply PROP-01 (plus PROP-02)");
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

await check("PROP-04: concurrent recovery reclaims dead locks and listing ignores stray directories", async () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "repokit-recovery-"));
  const run = `test-${randomUUID()}`;
  const base = path.join(os.tmpdir(), "repokit-sandboxes");
  const lock = path.join(base, run, "state.json.lock");
  const stray = path.join(base, `${run} unsafe`);
  const exec = promisify(execFile);
  try {
    const dead = spawnSync(process.execPath, ["-e", ""]);
    assert.equal(dead.status, 0);
    const seedDeadLock = () => {
      fs.mkdirSync(lock, { recursive: true });
      fs.writeFileSync(path.join(lock, "owner.json"), JSON.stringify({ pid: dead.pid, at: Date.now() }));
    };
    seedDeadLock();
    const started = performance.now();
    createSnapshot({ repo, runId: run });
    const elapsed = performance.now() - started;
    assert.ok(elapsed < 100, `Dead-lock recovery took ${elapsed.toFixed(1)} ms.`);
    assert.equal(fs.existsSync(lock), false);
    seedDeadLock();
    const snapshots = await Promise.allSettled(["one", "two"].map((slot) =>
      exec(process.execPath, [ISOLATE_SCRIPT, "create", "--repo", repo, "--run", run, "--slot", slot])));
    for (const result of snapshots) assert.equal(result.status, "fulfilled", result.reason?.message);
    assert.equal(fs.existsSync(lock), false);

    fs.mkdirSync(lock);
    fs.writeFileSync(path.join(lock, "owner.json"), JSON.stringify({ pid: process.pid, at: Date.now() - 31000 }));
    fs.mkdirSync(stray);
    const result = runNode(ISOLATE_SCRIPT, ["snapshot", "--repo", repo, "--run", run]);
    assert.equal(result.status, 0, result.stderr);
    const listed = jsonResult(runNode(ISOLATE_SCRIPT, ["list"]));
    assert.equal(listed.some(({ run_id }) => run_id === run + " unsafe"), false);
    assert.deepEqual(listed.find(({ run_id }) => run_id === run).slots.map(({ slot }) => slot).sort(), ["one", "two"]);
    assert.equal(fs.existsSync(lock), false);
  } finally {
    runNode(ISOLATE_SCRIPT, ["cleanup", "--run", run]);
    fs.rmSync(stray, { recursive: true, force: true });
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

await check("PROP-05: doctor checks the second installed wrapper link and rejects missing links", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "repokit-doctor-"));
  try {
    assert.equal(runNode(CLI_SCRIPT, ["install", "--home", home, "--mode", "copy"]).status, 0);
    const wrapper = path.join(home, ".agents", "skills", "repokit-apply", "SKILL.md");
    const original = fs.readFileSync(wrapper, "utf8");
    assert.match(original, /\.\.\/repokit\/commands\/repokit-apply\.md/);
    fs.writeFileSync(wrapper, original.replace("../repokit/SKILL.md", "../repokit/missing.md"));
    const broken = runNode(CLI_SCRIPT, ["doctor", "--home", home]);
    assert.equal(broken.status, 1);
    assert.match(broken.stdout + broken.stderr, /missing\.md/);
    fs.writeFileSync(wrapper, original.replaceAll("../repokit/", "../missing/"));
    const absent = runNode(CLI_SCRIPT, ["doctor", "--home", home]);
    assert.equal(absent.status, 1);
    assert.match(absent.stdout + absent.stderr, /has no links/);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

await check("improve-report requires a numeric weighted total for each approved proposal", () => {
  const report = makeMarkdownIterations(3, makeScoringTable([100], [90])) +
    "\n### PROP-01: Simplify\n- Status: APPROVED\n";
  const args = ["--type", "improve-report", "--json"];
  const diagnostics = "improve-report: APPROVED proposal PROP-01 is missing a numeric Weighted score breakdown total.";
  for (const extra of ["", "- Weighted score breakdown: Correctness = 90, total = TBD\n",
    "## Appendix\n- Weighted score breakdown: total = 90\n"]) {
    const result = runNode(VALIDATE_SCRIPT, args, report + extra);
    assert.equal(result.status, 1);
    assert.ok(JSON.parse(result.stdout).errors.includes(diagnostics));
  }
  const belowMinimum = runNode(VALIDATE_SCRIPT, args, report +
    "- Weighted score breakdown: Correctness = 90, total = 69.5\n");
  assert.equal(belowMinimum.status, 1);
  assert.match(belowMinimum.stdout, /69\.5 < 70/);
  assert.equal(runNode(VALIDATE_SCRIPT, args, report + "- Weighted score breakdown: `total = 70`\n").status, 0);
});

await check("triage-graph --check-target reports direct and transitive actionable blockers", () => {
  const fixed = { status: "VERIFIED_FIXED" };
  const issues = [
    issueRecord("TARGET", { blocking_ids: ["ISSUE-B", "ISSUE-A", "ISSUE-N"] }),
    issueRecord("B", { ...fixed, blocking_ids: ["ISSUE-A", "ISSUE-C"] }),
    issueRecord("A", { status: "CONFIRMED" }),
    issueRecord("C", { status: "REOPENED", blocking_ids: ["ISSUE-D"] }),
    issueRecord("D", { status: "PARTIAL" }),
    issueRecord("N", { status: "SUSPECTED" }),
    issueRecord("OTHER", { status: "INTERMITTENT" }),
  ];
  const args = ["--issues", "-", "--check-target", "ISSUE-TARGET"];
  const open = runNode(TRIAGE_SCRIPT, args, JSON.stringify(issues));
  assert.equal(open.status, 1, open.stderr);
  assert.deepEqual(JSON.parse(open.stdout), {
    ok: false, target: "ISSUE-TARGET", open_blockers: ["ISSUE-A", "ISSUE-C", "ISSUE-D"],
  });
  const closed = issues.map((issue) => ({ ...issue, ...fixed }));
  assert.deepEqual(jsonResult(runNode(TRIAGE_SCRIPT, args, JSON.stringify(closed))), {
    ok: true, target: "ISSUE-TARGET", open_blockers: [],
  });
  const unknown = runNode(TRIAGE_SCRIPT, ["--check-target", "ISSUE-UNKNOWN"], JSON.stringify(issues));
  assert.equal(unknown.status, 2);
  assert.match(unknown.stderr, /Unknown target issue/);
  const dangling = runNode(TRIAGE_SCRIPT, args, JSON.stringify(issues.filter(({ id }) => id !== "ISSUE-D")));
  assert.equal(dangling.status, 2);
  assert.match(dangling.stderr, /dangling reference "ISSUE-D"/);
});

await check("verify-repro runs applicable issues in one slot and retains named runs", () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "repokit-reproduction-"));
  const run = `test-${randomUUID()}`;
  const input = [
    issueRecord("FAIL", { reproduction_command: 'node -e "for (let i = 1; i <= 12; i++) console.log(i); require(\'node:fs\').writeFileSync(\'marker\', \'\'); process.exit(3)"'  }),
    issueRecord("PASS", { status: "REOPENED", reproduction_command: 'node -e "process.exit(Number(!require(\'node:fs\').existsSync(\'marker\')))"'  }),
    issueRecord("SKIP", { status: "SUSPECTED", reproduction_command: "node -e \"require('node:fs').writeFileSync('skipped', '')\"" }),
  ];
  const args = ["verify-repro", "--repo", repo, "--issues", "-"];
  try {
    const transient = jsonResult(runNode(ISOLATE_SCRIPT, args, JSON.stringify(input)));
    assert.equal(transient.retained, false);
    assert.deepEqual(transient.results.map(({ id, exit_code, reproduced }) => [id, exit_code, reproduced]),
      [["ISSUE-FAIL", 3, true], ["ISSUE-PASS", 0, false]]);
    assert.equal(transient.results[0].excerpt.split("\n").length, 10);
    assert.ok(transient.results.every(({ duration_ms }) => duration_ms >= 0));
    assert.ok(transient.results.every(({ log_path }) => !fs.existsSync(log_path)));
    assert.deepEqual(jsonResult(runNode(ISOLATE_SCRIPT, ["list", "--run", transient.run_id])), []);
    assert.deepEqual(fs.readdirSync(repo), []);

    const registry = path.join(repo, "registry.json");
    fs.writeFileSync(registry, JSON.stringify(input));
    const retained = jsonResult(runNode(ISOLATE_SCRIPT,
      ["verify-repro", "--repo", repo, "--issues", registry, "--run", run, "--tail", "2"]));
    assert.equal(retained.retained, true);
    assert.equal(retained.run_id, run);
    assert.equal(retained.results[0].excerpt, "11\n12");
    assert.equal(fs.readFileSync(retained.results[0].log_path, "utf8").split("\n").length, 13);
    const [state] = jsonResult(runNode(ISOLATE_SCRIPT, ["list", "--run", run]));
    assert.deepEqual(Object.keys(state.slots), [retained.slot]);
    assert.equal(fs.existsSync(path.join(state.slots[retained.slot].path, "skipped")), false);
    const reused = jsonResult(runNode(ISOLATE_SCRIPT, [...args, "--run", run, "--tail", "30"], JSON.stringify(input)));
    assert.equal(reused.run_id, run);
    assert.notEqual(reused.slot, retained.slot);
    assert.equal(reused.results[0].excerpt.split("\n").length, 10);
    assert.equal(jsonResult(runNode(ISOLATE_SCRIPT, ["verify-clean", "--run", run])).clean, true);
    const bad = runNode(ISOLATE_SCRIPT, args, JSON.stringify([issueRecord("BAD", { reproduction_command: "TODO" })]));
    assert.equal(bad.status, 2);
    assert.match(bad.stderr, /non-placeholder/);
  } finally {
    runNode(ISOLATE_SCRIPT, ["cleanup", "--run", run]);
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

await check("verify-repro: a dirty linked worktree keeps source Git configuration intact", () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "repokit-worktree-"));
  const repo = path.join(temp, "repo");
  const worktree = path.join(temp, "linked");
  try {
    fs.mkdirSync(repo);
    initFixtureGit(repo);
    fs.writeFileSync(path.join(repo, "app"), "committed");
    fixtureGit(repo, "add", ".");
    fixtureGit(repo, "commit", "-m", "Initial");
    fixtureGit(repo, "remote", "add", "origin", "https://example.test/repo");
    fixtureGit(repo, "worktree", "add", "--detach", worktree);
    fs.writeFileSync(path.join(worktree, "app"), "dirty");
    const issue = issueRecord("WORKTREE", { reproduction_command: 'node -e "process.exit(7)"' });
    const result = jsonResult(runNode(ISOLATE_SCRIPT,
      ["verify-repro", "--repo", worktree, "--issues", "-"], JSON.stringify([issue])));
    assert.equal(result.results[0].exit_code, 7);
    assert.equal(fixtureGit(repo, "remote", "get-url", "--push", "origin"), "https://example.test/repo");
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

await check("bisect workflow verifies both endpoints and localizes a regression in a clone", () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "repokit-bisect-"));
  const run = `test-${randomUUID()}`;
  try {
    initFixtureGit(repo);
    fs.writeFileSync(path.join(repo, "repro.mjs"), "import fs from 'node:fs'; process.exit(fs.existsSync('fault') ? 1 : 0);");
    fixtureGit(repo, "add", ".");
    fixtureGit(repo, "commit", "-m", "Good endpoint");
    const good = fixtureGit(repo, "rev-parse", "HEAD");
    fs.writeFileSync(path.join(repo, "fault"), "regression");
    fixtureGit(repo, "add", ".");
    fixtureGit(repo, "commit", "-m", "First bad commit");
    const culprit = fixtureGit(repo, "rev-parse", "HEAD");
    fixtureGit(repo, "commit", "--allow-empty", "-m", "Bad endpoint");
    const head = fixtureGit(repo, "rev-parse", "HEAD");
    const slot = jsonResult(runNode(ISOLATE_SCRIPT,
      ["create", "--repo", repo, "--run", run, "--slot", "bisect", "--strategy", "clone"]));
    const log = (label, ...command) => jsonResult(runNode(ISOLATE_SCRIPT,
      ["run-log", "--run", run, "--slot", "bisect", "--label", label, "--", ...command]));
    fixtureGit(slot.path, "checkout", "--detach", good);
    assert.equal(log("good", process.execPath, "repro.mjs").exit_code, 0);
    fixtureGit(slot.path, "checkout", "--detach", head);
    assert.equal(log("bad", process.execPath, "repro.mjs").exit_code, 1);
    fixtureGit(slot.path, "bisect", "start", head, good);
    const result = log("bisect", "git", "bisect", "run", process.execPath, "repro.mjs");
    assert.equal(result.exit_code, 0, result.excerpt);
    assert.equal(fixtureGit(slot.path, "rev-parse", "refs/bisect/bad"), culprit);
    fixtureGit(slot.path, "bisect", "reset");
    assert.equal(jsonResult(runNode(ISOLATE_SCRIPT, ["verify-clean", "--run", run])).clean, true);
  } finally {
    runNode(ISOLATE_SCRIPT, ["cleanup", "--run", run]);
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

await check("scan-hotspots: ranks Git churn and branch density and ignores deleted, binary, and lock files", () => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), "repokit-hotspots-"));
  try {
    initFixtureGit(repo);
    fs.writeFileSync(path.join(repo, "hot file.mjs"), "if (true) {}\nwhile (false) {}\n");
    fs.writeFileSync(path.join(repo, "cold.mjs"), "const ready = true;\n");
    fs.writeFileSync(path.join(repo, "obsolete"), "deleted soon");
    fs.writeFileSync(path.join(repo, "image.dat"), Buffer.from([42, 0, 41]));
    fs.writeFileSync(path.join(repo, "pnpm-lock.yaml"), "if false\n");
    fixtureGit(repo, "add", ".");
    fixtureGit(repo, "commit", "-m", "Initial");
    const base = fixtureGit(repo, "rev-parse", "HEAD");
    fs.appendFileSync(path.join(repo, "hot file.mjs"), "if (ready) {}\n");
    fs.unlinkSync(path.join(repo, "obsolete"));
    fixtureGit(repo, "add", "-A");
    fixtureGit(repo, "commit", "-m", "Update");
    const args = ["--repo", repo];
    const data = jsonResult(runNode(SCAN_SCRIPT, args));
    assert.deepEqual(data.map(({ path }) => path), ["hot file.mjs", "cold.mjs"]);
    assert.deepEqual([data[0].commit_count, data[0].line_count, data[0].branch_count], [2, 3, 3]);
    const ranged = jsonResult(runNode(SCAN_SCRIPT, [...args, "--since", `${base}..HEAD`, "--limit", "1"]));
    assert.deepEqual(ranged.map(({ commit_count }) => commit_count), [1]);
    const md = runNode(SCAN_SCRIPT, [...args, "--since", "90", "--format", "markdown"]);
    assert.equal(md.status, 0, md.stderr);
    assert.match(md.stdout, /\| hot file\.mjs \| 2 \| 3 \|/);
    assert.equal(runNode(SCAN_SCRIPT, [...args, "--limit", "0"]).status, 2);
  } finally {
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

await check("baseline diff: reserves exact IDs and handles normalized matches and verified status", () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "repokit-diff-"));
  const prior = path.join(temp, "prior.json");
  const old = [
    issueRecord("RENAMED", { affected_files: ["b.mjs (lines 2-4)", "`./a.mjs:8`"] }),
    issueRecord("REOPEN", { status: "VERIFIED_FIXED" }),
    issueRecord("FIX"), issueRecord("UNLISTED"),
  ];
  const current = [
    issueRecord("NEW", { affected_files: ["other.mjs"] }),
    issueRecord("CURRENT", { affected_files: ["a.mjs", "b.mjs:4"], root_cause: "A  BOUNDARY check is missing" }),
    issueRecord("REOPEN"),
    issueRecord("FIX", { status: "VERIFIED_FIXED" }),
  ];
  try {
    fs.writeFileSync(prior, JSON.stringify(old));
    const args = ["--issues", "-", "--baseline", prior];
    const input = JSON.stringify(current);
    const diff = jsonResult(runNode(TRIAGE_SCRIPT, args, input));
    assert.deepEqual(diff.summary, { NEW: 1, PERSISTING: 2, REOPENED: 1, VERIFIED_FIXED: 1 });
    assert.deepEqual(diff.buckets.PERSISTING, [
      { id: "ISSUE-CURRENT", baseline_id: "ISSUE-RENAMED" },
      { id: null, baseline_id: "ISSUE-UNLISTED" },
    ]);
    const md = runNode(TRIAGE_SCRIPT, [...args, "--format", "markdown"], input);
    assert.match(md.stdout, /\| REOPENED \| ISSUE-REOPEN \| ISSUE-REOPEN \|/);
    assert.equal(runNode(TRIAGE_SCRIPT, args, '{"not":"a registry"}').status, 2);
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

await check("SARIF: exports rules, levels, locations, and registry evidence to stdout and a file", () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), "repokit-sarif-"));
  try {
    const issues = Array.from({ length: 5 }, (_, i) => issueRecord(i, {
      severity: `P${i}`, affected_files: ["src/test #1.mjs:2-3"],
    }));
    const input = JSON.stringify(issues);
    const data = jsonResult(runNode(SARIF_SCRIPT, ["--input", "-"], input));
    assert.equal(data.version, "2.1.0");
    assert.match(data.$schema, /^https:\/\//);
    const [{ tool, results }] = data.runs;
    assert.equal(tool.driver.name, "RepoKit");
    assert.deepEqual(tool.driver.rules.map(({ id }) => id), issues.map(({ id }) => id));
    assert.deepEqual(results.map(({ level }) => level), ["error", "error", "warning", "note", "note"]);
    assert.deepEqual(results[0].locations[0].physicalLocation, {
      artifactLocation: { uri: "src/test%20%231.mjs" }, region: { startLine: 2, endLine: 3 },
    });
    assert.equal(results[0].properties.root_cause, issues[0].root_cause);
    assert.equal(results[0].properties.reproduction_command, issues[0].reproduction_command);
    const output = path.join(temp, "output.sarif");
    const registry = path.join(temp, "registry.json");
    fs.writeFileSync(registry, input);
    assert.equal(runNode(SARIF_SCRIPT, ["--input", registry, "--output", output]).status, 0);
    assert.deepEqual(JSON.parse(fs.readFileSync(output, "utf8")), data);
    for (const invalid of ["[", "[{}]", JSON.stringify([issueRecord("X", { confidence: {} })])]) {
      const result = runNode(SARIF_SCRIPT, ["--input", "-"], invalid);
      assert.equal(result.status, 1);
      assert.equal(result.stdout, "");
    }
  } finally {
    fs.rmSync(temp, { recursive: true, force: true });
  }
});

await check("doctor rejects a missing Deep Mode reference and an invalid executable in a copied install", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "repokit-doctor-artifacts-"));
  try {
    runInstall({ home, mode: "copy" });
    const copied = path.join(home, ".agents", "skills", "repokit");
    const copiedCli = path.join(copied, "scripts", "cli.mjs");
    const reference = path.join(copied, "references", "deep-sec.md");
    fs.unlinkSync(reference);
    fs.mkdirSync(reference);
    const exporter = path.join(copied, "scripts", "export-sarif.mjs");
    const exporterText = fs.readFileSync(exporter, "utf8");
    fs.writeFileSync(exporter, exporterText.slice(exporterText.indexOf("\n") + 1));
    const result = runNode(copiedCli, ["doctor", "--home", home]);
    assert.equal(result.status, 1, result.stdout + result.stderr);
    const diagnostics = result.stdout + result.stderr;
    assert.match(diagnostics, /Missing reference file: references\/deep-sec\.md/);
    assert.match(diagnostics, /Missing Node\.js shebang in scripts\/export-sarif\.mjs/);
  } finally {
    fs.rmSync(home, { recursive: true, force: true });
  }
});

await check("coverage and new report gates validate evidence and iteration limits", () => {
  const checkpoint = {
    schema_version: "1.0", command: "repokit-sec", repo_path: "/tmp/fixture", repo_commit_hash: "",
    repo_dirty: false, completed_iterations: [1], next_iteration: 2, total_iterations: 8,
    baseline_metrics: {}, tracked_items: [], open_hypotheses: [], environment_limits: [], created_at: "2026-01-01",
    coverage: { scanned_files: 1, total_source_files: 3, skipped_paths: [{ path: "generated", reason: "Out of scope" }],
      executed_commands: ["node test.mjs"], blocked_commands: ["npm run check"] },
  };
  const validateCheckpoint = (fixture) => runNode(VALIDATE_SCRIPT, ["--type", "checkpoint"], JSON.stringify(fixture)).status;
  assert.equal(validateCheckpoint(checkpoint), 0);
  assert.equal(validateCheckpoint({ ...checkpoint, total_iterations: 9 }), 1);
  assert.equal(validateCheckpoint({ ...checkpoint, command: "repokit-bench", total_iterations: 6 }), 0);
  assert.equal(validateCheckpoint({ ...checkpoint, command: "repokit-bench" }), 1);
  for (const changed of [
    { scanned_files: 4 }, { skipped_paths: [{ path: "generated" }] }, { skipped_paths: [{ path: "a", reason: " " }] },
    { executed_commands: [1] }, { blocked_commands: "npm run check" },
  ]) {
    assert.equal(validateCheckpoint({ ...checkpoint, coverage: { ...checkpoint.coverage, ...changed } }), 1);
  }

  const report = (type, content, args = []) => runNode(VALIDATE_SCRIPT, ["--type", type, ...args], content).status;
  assert.equal(report("sec-report", makeMarkdownIterations(3)), 0);
  assert.equal(report("sec-report", makeMarkdownIterations(8), ["--depth", "deep"]), 0);
  assert.equal(report("sec-report", makeMarkdownIterations(7), ["--depth", "deep"]), 1);
  assert.equal(report("sec-report", makeMarkdownIterations(9), ["--iterations", "9"]), 1);
  assert.equal(report("bench-report", makeMarkdownIterations(2)), 1);
  for (const verdict of ["PASS", "WARN_REGRESSION", "FAIL_REGRESSION"]) {
    const field = `Regression verdict: ${verdict}`;
    assert.equal(report("bench-report", makeMarkdownIterations(2, field)), 0);
    assert.equal(report("bench-report", makeMarkdownIterations(6, field), ["--depth", "deep"]), 0);
    assert.equal(report("bench-report", makeMarkdownIterations(7, field), ["--iterations", "7"]), 1);
  }
  assert.equal(report("bisect-report", "Culprit commit: abc1234\nReproduction verdict: REPRODUCED"), 0);
  assert.equal(report("bisect-report", "Culprit commit: abc123\nReproduction verdict: REPRODUCED"), 1);
  assert.equal(report("bisect-report", "Culprit commit: abc1234"), 1);
  assert.equal(runNode(VALIDATE_SCRIPT, ["--type", "issue-registry"],
    JSON.stringify([issueRecord("BISECT", { source_command: "repokit-bisect" })])).status, 0);
});

// =========================================================================
// LAYER 3: Trigger & Routing Benchmark Evaluation
// =========================================================================
console.log("\n[Layer 3] Trigger & Routing Benchmark Evaluation");

await check("routing-cases.json covers all 10 commands, explicit chaining, and negative triggers", () => {
  const rc = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, "evaluations/routing-cases.json"), "utf8")
  );
  const allCmds = [
    "repokit-analyze",
    "repokit-fix",
    "repokit-improve",
    "repokit-apply",
    "repokit-verify",
    "repokit-pr",
    "repokit-triage",
    "repokit-sec",
    "repokit-bench",
    "repokit-bisect",
  ];
  for (const cmd of allCmds) {
    const pos = rc.cases.filter((c) => c.expected_command === cmd);
    assert.ok(pos.length >= 2, `Expected >=2 positive routing cases for ${cmd}`);
  }
  const chains = rc.cases.filter((c) => c.explicit_chain);
  assert.ok(chains.length >= 2, "Expected >=2 explicit chaining cases");
  const negs = rc.cases.filter((c) => c.expected_command === null);
  assert.ok(negs.length >= 5, "Expected >=5 negative restraint cases");
});

// Require both a workflow action and a domain signal before inferring a command.
const workflowSignals = {
  "repokit-analyze": [/\b(?:audit|analy[sz]e|analysis)\b/, /\b(?:repository|repo|all modules|issue registry)\b/],
  "repokit-fix": [/\b(?:fix|resol(?:ve|ution)|optimi[sz](?:e|ation))\b/, /\b(?:root[- ]cause|implementation guide|competing candidates)\b/],
  "repokit-improve": [/\b(?:improve|simplify|refactor|evaluate|assess|propose)\b/, /\b(?:anti[- ]bloat|roadmap|prototypes)\b/],
  "repokit-apply": [/\bapply\b/, /\b(?:implementation[- ]guide|improvement[- ]roadmap|dedicated branch)\b/],
  "repokit-verify": [/\bverif(?:y|ication)\b/, /\b(?:post[- ]fix|differential|reproduction)\b/],
  "repokit-pr": [/\b(?:audit|review)\b/, /\b(?:pull request|pre[- ]merge|pr diff)\b/],
  "repokit-sec": [/\b(?:audit|review|check)\b/, /\b(?:security|threat boundaries|trust boundaries)\b/],
  "repokit-bench": [/\b(?:benchmark|compare|measure)\b/, /\b(?:scaling|latency|startup time|performance|peak rss)\b/, /\b(?:between|baseline|revisions|refs|base\.\.head)\b/],
  "repokit-bisect": [/(?:^bisect\b|\b(?:run|use) git bisect\b|\b(?:find|locate)\b)/, /\b(?:first bad commit|known[- ]good|git bisect)\b/],
  "repokit-triage": [/\b(?:triage|remediation|prioriti[sz]e)\b/, /\b(?:dependency[- ]ordered|blocking issues|wave plan)\b/],
};

function routePrompt(prompt) {
  const explicit = [...prompt.matchAll(/\/(repokit-[a-z]+)\b/ig)]
    .map((match) => match[1].toLowerCase())
    .filter((command) => Object.hasOwn(workflowSignals, command));
  if (explicit.length > 0) return explicit;

  const text = prompt.toLowerCase();
  const matches = Object.entries(workflowSignals)
    .filter(([, signals]) => signals.every((signal) => signal.test(text)))
    .map(([command]) => command);
  const collisions = {
    "repokit-sec": ["repokit-pr"],
    "repokit-analyze": ["repokit-pr", "repokit-sec"],
    "repokit-bench": ["repokit-improve"],
    "repokit-bisect": ["repokit-fix"],
  };
  const selected = matches.filter((command) => !collisions[command]?.some((other) => matches.includes(other)));
  return selected.length === 1 ? selected : [];
}

await check("Deterministic router evaluates positive, negative, and explicit-chain prompts", () => {
  const { cases } = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "evaluations/routing-cases.json"), "utf8"));
  for (const fixture of cases) {
    const actual = routePrompt(fixture.prompt);
    assert.equal(actual[0] ?? null, fixture.expected_command, fixture.id);
    assert.deepEqual(actual, fixture.expected_chain ?? [], fixture.id);
  }
});

// =========================================================================
// LAYER 4: Context-Rot, ASD-STE100 & AI-Skill Self-Audit (Section 10)
// =========================================================================
console.log("\n[Layer 4] Context-Rot, ASD-STE100 & AI-Skill Self-Audit (Section 10)");

await check("Context-budget check: SKILL.md <= 90, wrappers <= 25, every command <= 160 lines", () => {
  const rootLines = fs.readFileSync(path.join(REPO_ROOT, "SKILL.md"), "utf8").split(/\r?\n/).length;
  assert.ok(rootLines <= 90, `SKILL.md has ${rootLines} lines (max 90)`);
  for (const dir of fs.readdirSync(path.join(REPO_ROOT, "skills"))) {
    const p = path.join(REPO_ROOT, "skills", dir, "SKILL.md");
    const n = fs.readFileSync(p, "utf8").split(/\r?\n/).length;
    assert.ok(n <= 25, `${p} has ${n} lines (max 25)`);
  }
  for (const cmdFile of fs.readdirSync(path.join(REPO_ROOT, "commands"))) {
    const p = path.join(REPO_ROOT, "commands", cmdFile);
    const n = fs.readFileSync(p, "utf8").split(/\r?\n/).length;
    assert.ok(n <= 160, `${p} has ${n} lines (max 160)`);
  }
});

function markdownProse(markdown) {
  const withDescription = markdown.replace(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/, (_, frontmatter) => {
    const description = frontmatter.match(/^description:[ \t]*([^\r\n]*(?:\r?\n[ \t]+[^\r\n]+)*)/m)?.[1] ?? "";
    return description.replace(/^[|>][+-]?/, "").trim() + "\n\n";
  });
  return stripFencedCodeBlocks(withDescription)
    .replace(/`+[^`\n]+`+/g, "code")
    .replace(/\[!\[[^\]\n]*\]\([^)\n]*\)\]\([^)\n]*\)/g, "")
    .replace(/\[([^\]\n]*)\]\([^)\n]*\)/g, "$1")
    .replace(/<\/?[a-z][^>\n]*>/gi, "")
    .replace(/^>[ \t]?/gm, "")
    .replace(/^[ \t]*(?:#{1,6}|[-+*]|\d+[.)])[ \t]+/gm, "\n\n")
    .split(/\n[ \t]*\n|(?:\n|^)(?=\|)/)
    .flatMap((block) => block.startsWith("|") ? block.split("|") : block)
    .map((block) => block.trim())
    .filter(Boolean);
}

await check("ASD-STE100 lint covers README, descriptions, and prose sentences across lines", () => {
  const mdFiles = [
    "README.md",
    "SKILL.md",
    ...fs.readdirSync(path.join(REPO_ROOT, "commands")).map((f) => path.join("commands", f)),
    ...fs.readdirSync(path.join(REPO_ROOT, "references")).map((f) => path.join("references", f)),
    ...fs
      .readdirSync(path.join(REPO_ROOT, "skills"))
      .map((d) => path.join("skills", d, "SKILL.md")),
  ];
  const contractionRe = /\b(?:[a-z]+['’](?:t|re|ve|m|ll|d)|(?:it|that|there|here|who|what|where|when|why|how|let|he|she|this|everyone|someone|nothing)['’]s)\b/i;
  const bannedRe = /\b(?:ruthlessly|seamless|seamlessly|bulletproof|utilize|utilizes|utilized|leverage|leveraging|commence|terminate|effortless|supercharge|basically|simply|really|just)\b/i;

  for (const rel of mdFiles) {
    const blocks = markdownProse(fs.readFileSync(path.join(REPO_ROOT, rel), "utf8"));
    for (const block of blocks) {
      assert.equal(contractionRe.test(block), false, `${rel}: contraction in "${block}"`);
      assert.equal(bannedRe.test(block), false, `${rel}: banned word in "${block}"`);
      for (const sent of block.split(/[.!?]+\s+/)) {
        const words = sent.match(/[a-z0-9]+(?:[-'’./][a-z0-9]+)*/gi) ?? [];
        assert.ok(
          words.length <= 30,
          `${rel}: sentence exceeds 30 words (${words.length}w): "${sent.slice(0, 70)}..."`
        );
      }
    }
  }
});

await check("Zero host-specific tool leakage, stale references, or disk-save conflicts", () => {
  const files = [
    "SKILL.md",
    ...fs.readdirSync(path.join(REPO_ROOT, "commands")).map((f) => path.join("commands", f)),
    ...fs.readdirSync(path.join(REPO_ROOT, "references")).map((f) => path.join("references", f)),
    ...fs
      .readdirSync(path.join(REPO_ROOT, "skills"))
      .map((d) => path.join("skills", d, "SKILL.md")),
  ];
  const forbidden = [
    "Bug_solution.md",
    "[Insert ",
    "in the output location",
    "$ARGUMENTS",
    "run_command",
    "write_file",
    "edit_file",
    "read_file",
    "invoke_subagent",
  ];
  for (const rel of files) {
    const text = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
    for (const bad of forbidden) {
      assert.equal(text.includes(bad), false, `${rel}: contains forbidden token ${bad}`);
    }
  }
});

await check("Executable scripts have node shebang and executable permission bit", () => {
  for (const rel of [
    "scripts/cli.mjs",
    "scripts/isolate-repo.mjs",
    "scripts/validate-outputs.mjs",
    "scripts/triage-graph.mjs",
    "scripts/scan-hotspots.mjs",
    "scripts/export-sarif.mjs",
    "evaluations/run-evals.mjs",
  ]) {
    const p = path.join(REPO_ROOT, rel);
    const firstLine = fs.readFileSync(p, "utf8").split(/\r?\n/)[0];
    assert.equal(firstLine, "#!/usr/bin/env node", `${rel}: missing node shebang`);
    const mode = fs.statSync(p).mode;
    assert.ok((mode & 0o111) !== 0, `${rel}: missing executable permission (+x)`);
  }
});

console.log(`\nSummary: ${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
