#!/usr/bin/env node
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const VALIDATE_SCRIPT = path.join(REPO_ROOT, "scripts/validate-outputs.mjs");
const TRIAGE_SCRIPT = path.join(REPO_ROOT, "scripts/triage-graph.mjs");
const ISOLATE_SCRIPT = path.join(REPO_ROOT, "scripts/isolate-repo.mjs");
const CLI_SCRIPT = path.join(REPO_ROOT, "scripts/cli.mjs");

let passed = 0;
let failed = 0;

function check(name, fn) {
  try {
    fn();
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

check("package.json exists with zero dependencies", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "package.json"), "utf8"));
  assert.equal(pkg.name, "repokit");
  assert.equal(pkg.type, "module");
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.devDependencies, undefined);
});

check(".skills.json manifest parity with commands/ and skills/", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, ".skills.json"), "utf8"));
  assert.equal(manifest.entrypoint, "SKILL.md");
  const expectedCmds = [
    "repokit-analyze",
    "repokit-fix",
    "repokit-improve",
    "repokit-apply",
    "repokit-verify",
    "repokit-pr",
    "repokit-triage",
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

check("YAML frontmatter valid across SKILL.md, 7 commands, and 7 wrappers", () => {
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
  ];
  for (const c of cmds) {
    const cmdFm = parseFrontmatter(path.join(REPO_ROOT, "commands", `${c}.md`));
    assert.equal(cmdFm.name, c);
    assert.match(cmdFm.fm, /^argument-hint:\s+/m, `${c}: missing argument-hint`);

    const wrapFm = parseFrontmatter(path.join(REPO_ROOT, "skills", c, "SKILL.md"));
    assert.equal(wrapFm.name, c);
  }
});

check("All relative Markdown links resolve across SKILL.md, commands/, references/, and skills/", () => {
  const mdFiles = [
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

check("All 3 JSON schemas and 6 reference modules exist and parse cleanly", () => {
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
  ]) {
    const p = path.join(REPO_ROOT, "references", rf);
    assert.ok(fs.existsSync(p) && fs.statSync(p).size > 0, `Missing reference ${rf}`);
  }
});

check("Default Mode (2-3 iters) in commands/ and Deep Mode (12/12/10/6) in references/ with 100% weights", () => {
  const specs = [
    ["commands/repokit-analyze.md", "references/deep-analyze.md", 3, 12],
    ["commands/repokit-fix.md", "references/deep-fix.md", 3, 12],
    ["commands/repokit-improve.md", "references/deep-improve.md", 3, 10],
    ["commands/repokit-pr.md", "references/deep-pr.md", 2, 6],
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

check("validate-outputs.mjs: valid issue-registry passes; hostile cases fail", () => {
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

check("validate-outputs.mjs: valid & hostile checkpoint checks (default, deep, custom)", () => {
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
});

check("validate-outputs.mjs: default (2-3), deep (12/10/6), custom --iterations, math, and status gates", () => {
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

check("triage-graph.mjs: waves, batching, cycles, unified roadmap ordering, and schema check", () => {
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
      id: "ISSUE-C",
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
      blocking_ids: ["ISSUE-A"],
      reproduction_command: "node test/d.js",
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

    // Wave 1 should batch ISSUE-A + ISSUE-B (shared src/parser.js) and keep ISSUE-C separate -> parallel_safe true
    assert.equal(queue.waves[0].parallel_safe, true);
    const parserBatch = queue.waves[0].batches.find((b) => b.item_ids.includes("ISSUE-A"));
    assert.ok(parserBatch.item_ids.includes("ISSUE-B"), "ISSUE-A and ISSUE-B should batch on shared file");
    assert.equal(parserBatch.transitive_unblocks, 1);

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

check("isolate-repo.mjs: clean clone, push-disable, verify-clean, tamper fail, dirty copy, cleanup", () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "repokit-iso-test-"));
  const repoDir = path.join(tmpRoot, "prod-repo");
  const runId = `test-run-${process.pid}-${Date.now()}`;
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
    const dirtyRunId = `${runId}-dirty`;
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
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

check("cli.mjs: dry-run, symlink/copy install, doctor, update, and uninstall in sandboxed HOME", () => {
  const fakeHome = fs.mkdtempSync(path.join(os.tmpdir(), "repokit-cli-test-"));
  try {
    const dry = runNode(CLI_SCRIPT, ["install", "--target", "all", "--dry-run", "--home", fakeHome]);
    assert.equal(dry.status, 0, dry.stderr);
    assert.equal(fs.readdirSync(fakeHome).length, 0, "dry-run must make zero filesystem writes");

    const instAll = runNode(CLI_SCRIPT, ["install", "--target", "all", "--mode", "symlink", "--home", fakeHome]);
    assert.equal(instAll.status, 0, instAll.stderr);

    const docAll = runNode(CLI_SCRIPT, ["doctor", "--target", "all", "--home", fakeHome]);
    assert.equal(docAll.status, 0, docAll.stdout + docAll.stderr);

    const instCopy = runNode(CLI_SCRIPT, ["install", "--target", "agents", "--mode", "copy", "--home", fakeHome]);
    assert.equal(instCopy.status, 0, instCopy.stderr);
    assert.ok(
      fs.existsSync(path.join(fakeHome, ".agents/skills/repokit/references/report-templates.md")),
      "copy mode must include references/"
    );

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

// =========================================================================
// LAYER 3: Trigger & Routing Benchmark Evaluation
// =========================================================================
console.log("\n[Layer 3] Trigger & Routing Benchmark Evaluation");

check("routing-cases.json covers all 7 commands, explicit chaining, and negative triggers", () => {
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

check("Deterministic lexical/intent router matches every routing case accurately", () => {
  const rc = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, "evaluations/routing-cases.json"), "utf8")
  );
  const cmds = [
    "repokit-analyze",
    "repokit-fix",
    "repokit-improve",
    "repokit-apply",
    "repokit-verify",
    "repokit-pr",
    "repokit-triage",
  ];
  const descriptions = Object.fromEntries(
    cmds.map((c) => [
      c,
      parseFrontmatter(path.join(REPO_ROOT, "skills", c, "SKILL.md")).fm.toLowerCase(),
    ])
  );
  const negativeTaskRe = /\b(typo|rename|explain|format|git status|5-line helper|docstring|bump|regex)\b/i;

  for (const tc of rc.cases) {
    if (tc.expected_command === null) {
      assert.match(tc.prompt, negativeTaskRe, `${tc.id}: unexpected negative prompt`);
      continue;
    }
    const slashM = tc.prompt.match(/\/(repokit-[a-z]+)/);
    let predicted = slashM ? slashM[1] : null;
    if (!predicted) {
      const promptTokens = tc.prompt.toLowerCase().split(/[^a-z0-9-]+/).filter((t) => t.length >= 3);
      let bestScore = -1;
      for (const c of cmds) {
        const desc = descriptions[c];
        let score = 0;
        for (const tok of promptTokens) {
          if (desc.includes(tok)) score += 1;
        }
        if (score > bestScore) {
          bestScore = score;
          predicted = c;
        }
      }
    }
    assert.equal(
      predicted,
      tc.expected_command,
      `${tc.id}: routed to ${predicted}, expected ${tc.expected_command}`
    );
  }
});

// =========================================================================
// LAYER 4: Context-Rot, ASD-STE100 & AI-Skill Self-Audit (Section 10)
// =========================================================================
console.log("\n[Layer 4] Context-Rot, ASD-STE100 & AI-Skill Self-Audit (Section 10)");

check("Context-budget check: SKILL.md <= 90, wrappers <= 25, every command <= 160 lines", () => {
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

check("ASD-STE100 lint: zero contractions, zero banned fluff words, prose sentences <= 35 words", () => {
  const mdFiles = [
    "SKILL.md",
    ...fs.readdirSync(path.join(REPO_ROOT, "commands")).map((f) => path.join("commands", f)),
    ...fs.readdirSync(path.join(REPO_ROOT, "references")).map((f) => path.join("references", f)),
    ...fs
      .readdirSync(path.join(REPO_ROOT, "skills"))
      .map((d) => path.join("skills", d, "SKILL.md")),
  ];
  const contractionRe = /\b(?:don't|can't|doesn't|isn't|won't|aren't|wasn't|weren't|shouldn't|couldn't|wouldn't|haven't|hasn't|hadn't|it's|that's|there's|you're|we're|they're)\b/i;
  const bannedRe = /\b(?:ruthlessly|seamless|seamlessly|bulletproof|utilize|utilizes|utilized|leverage|leveraging|commence|terminate|effortless|supercharge)\b/i;

  for (const rel of mdFiles) {
    let text = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
    // Strip YAML frontmatter and fenced code blocks
    text = text.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n?/, "");
    text = text.replace(/```[\s\S]*?```/g, "");
    const proseOnly = text.replace(/`[^`]+`/g, "");
    assert.equal(contractionRe.test(proseOnly), false, `${rel}: contraction found in prose`);
    assert.equal(bannedRe.test(proseOnly), false, `${rel}: banned non-STE100 word found`);

    for (const rawLine of proseOnly.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#") || line.startsWith("|")) continue;
      const cleaned = line.replace(/^\s*(?:[-*]|\d+\.)\s+/, "");
      for (const sent of cleaned.split(/[.!?]+\s+/)) {
        const words = sent.trim().split(/\s+/).filter(Boolean);
        assert.ok(
          words.length <= 35,
          `${rel}: sentence exceeds 35 words (${words.length}w): "${sent.slice(0, 70)}..."`
        );
      }
    }
  }
});

check("Zero host-specific tool leakage, stale references, or disk-save conflicts", () => {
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

check("Executable scripts have node shebang and executable permission bit", () => {
  for (const rel of [
    "scripts/cli.mjs",
    "scripts/isolate-repo.mjs",
    "scripts/validate-outputs.mjs",
    "scripts/triage-graph.mjs",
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
