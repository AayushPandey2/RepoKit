#!/usr/bin/env node
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const SANDBOX_BASE = path.join(os.tmpdir(), "repokit-sandboxes");
const SAFE_NAME_RE = /^[a-zA-Z0-9._-]+$/;

function assertSafeName(value, label) {
  if (!value || !SAFE_NAME_RE.test(value) || value === "." || value === "..") {
    throw new Error(`Invalid ${label}: ${JSON.stringify(value)}. Use only [a-zA-Z0-9._-].`);
  }
}

function runGit(cwd, args) {
  return spawnSync("git", ["-C", cwd, ...args], {
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
}

function isGitRepo(repoPath) {
  const res = runGit(repoPath, ["rev-parse", "--git-dir"]);
  return res.status === 0;
}

function getGitInfo(repoPath) {
  if (!isGitRepo(repoPath)) {
    return { is_git: false, has_commits: false, head: null, status_porcelain: "" };
  }
  const headRes = runGit(repoPath, ["rev-parse", "HEAD"]);
  const hasCommits = headRes.status === 0;
  const head = hasCommits ? headRes.stdout.trim() : null;
  const statusRes = runGit(repoPath, ["status", "--porcelain=v1"]);
  const statusPorcelain = statusRes.status === 0 ? statusRes.stdout.trimEnd() : "";
  return {
    is_git: true,
    has_commits: hasCommits,
    head,
    status_porcelain: statusPorcelain,
  };
}

function hashFileEntry(fullPath, lstat) {
  const hash = crypto.createHash("sha256");
  if (lstat.isSymbolicLink()) {
    hash.update("SYMLINK:");
    hash.update(fs.readlinkSync(fullPath));
    return hash.digest("hex");
  }
  hash.update("FILE:");
  const fd = fs.openSync(fullPath, "r");
  try {
    const buf = Buffer.allocUnsafe(65536);
    let bytesRead = 0;
    while ((bytesRead = fs.readSync(fd, buf, 0, buf.length, null)) > 0) {
      hash.update(buf.subarray(0, bytesRead));
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest("hex");
}

export function computeWorkingTreeHashes(repoPath) {
  const hashes = {};
  function walk(dir, relPrefix) {
    const entries = fs.readdirSync(dir).sort();
    for (const entry of entries) {
      if (entry === ".git") continue;
      const fullPath = path.join(dir, entry);
      const relPath = relPrefix ? `${relPrefix}/${entry}` : entry;
      const st = fs.lstatSync(fullPath);
      if (st.isDirectory()) {
        walk(fullPath, relPath);
      } else if (st.isFile() || st.isSymbolicLink()) {
        hashes[relPath] = hashFileEntry(fullPath, st);
      }
    }
  }
  walk(repoPath, "");
  const treeHash = crypto.createHash("sha256");
  for (const key of Object.keys(hashes).sort()) {
    treeHash.update(`${key}\0${hashes[key]}\n`);
  }
  return { file_hashes: hashes, tree_sha256: treeHash.digest("hex") };
}

function copyTreeSafe(srcDir, dstDir) {
  fs.mkdirSync(dstDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir)) {
    const srcPath = path.join(srcDir, entry);
    const dstPath = path.join(dstDir, entry);
    const st = fs.lstatSync(srcPath);
    if (st.isDirectory()) {
      copyTreeSafe(srcPath, dstPath);
    } else if (st.isSymbolicLink()) {
      const target = fs.readlinkSync(srcPath);
      fs.symlinkSync(target, dstPath);
    } else if (st.isFile()) {
      fs.copyFileSync(srcPath, dstPath);
      fs.chmodSync(dstPath, st.mode & 0o777);
    }
  }
}

function disableSandboxPush(slotPath) {
  if (!isGitRepo(slotPath)) return false;
  const remotesRes = runGit(slotPath, ["remote"]);
  if (remotesRes.status !== 0) return true;
  const remotes = remotesRes.stdout
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  for (const remote of remotes) {
    runGit(slotPath, ["config", `remote.${remote}.pushurl`, "DISABLED_BY_REPOKIT"]);
  }
  return true;
}

function defaultRunId() {
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const rand = crypto.randomBytes(3).toString("hex");
  return `run-${stamp}-${rand}`;
}

function stateFileForRun(runId) {
  assertSafeName(runId, "run ID");
  return path.join(SANDBOX_BASE, runId, "state.json");
}

function readState(runId) {
  const sf = stateFileForRun(runId);
  if (!fs.existsSync(sf)) return null;
  return JSON.parse(fs.readFileSync(sf, "utf8"));
}

function writeState(runId, state) {
  const sf = stateFileForRun(runId);
  fs.mkdirSync(path.dirname(sf), { recursive: true });
  fs.writeFileSync(sf, `${JSON.stringify(state, null, 2)}\n`, "utf8");
}

export function createSnapshot({ repo, runId = defaultRunId() }) {
  const repoPath = path.resolve(repo);
  if (!fs.existsSync(repoPath) || !fs.statSync(repoPath).isDirectory()) {
    throw new Error(`Repository path does not exist or is not a directory: ${repoPath}`);
  }
  assertSafeName(runId, "run ID");
  const gitInfo = getGitInfo(repoPath);
  const { file_hashes, tree_sha256 } = computeWorkingTreeHashes(repoPath);
  const existing = readState(runId);
  const state = {
    run_id: runId,
    repo_path: repoPath,
    created_at: existing?.created_at || new Date().toISOString(),
    baseline: {
      ...gitInfo,
      file_count: Object.keys(file_hashes).length,
      tree_sha256,
      file_hashes,
    },
    slots: existing?.slots || {},
  };
  writeState(runId, state);
  return {
    run_id: runId,
    repo_path: repoPath,
    is_git: gitInfo.is_git,
    has_commits: gitInfo.has_commits,
    head: gitInfo.head,
    dirty: gitInfo.status_porcelain !== "",
    file_count: state.baseline.file_count,
    tree_sha256,
    state_file: stateFileForRun(runId),
  };
}

export function createSlot({ repo, runId = defaultRunId(), slot, strategy = "auto" }) {
  assertSafeName(runId, "run ID");
  assertSafeName(slot, "slot name");
  if (!["auto", "clone", "copy"].includes(strategy)) {
    throw new Error(`Invalid strategy: ${strategy}. Expected auto, clone, or copy.`);
  }
  let state = readState(runId);
  if (!state) {
    if (!repo) {
      throw new Error("--repo is required when creating the first slot for a run.");
    }
    createSnapshot({ repo, runId });
    state = readState(runId);
  }
  const repoPath = state.repo_path;
  if (state.slots[slot]) {
    throw new Error(`Slot "${slot}" already exists in run "${runId}".`);
  }
  const slotPath = path.join(SANDBOX_BASE, runId, "slots", slot);
  if (fs.existsSync(slotPath)) {
    throw new Error(`Slot path already exists on disk: ${slotPath}`);
  }
  fs.mkdirSync(path.dirname(slotPath), { recursive: true });

  const b = state.baseline;
  let strategyUsed = strategy;
  if (strategy === "auto") {
    strategyUsed = b.is_git && b.has_commits && b.status_porcelain === "" ? "clone" : "copy";
  }

  if (strategyUsed === "clone") {
    if (!b.is_git || !b.has_commits) {
      throw new Error(`Cannot use clone strategy for non-git or empty repo: ${repoPath}`);
    }
    const cloneRes = spawnSync(
      "git",
      ["clone", "--local", "--no-hardlinks", "--quiet", repoPath, slotPath],
      { encoding: "utf8" }
    );
    if (cloneRes.status !== 0) {
      throw new Error(`git clone failed: ${cloneRes.stderr || cloneRes.stdout}`);
    }
    const coRes = runGit(slotPath, ["checkout", "--detach", "--quiet", b.head]);
    if (coRes.status !== 0) {
      throw new Error(`git checkout --detach failed: ${coRes.stderr || coRes.stdout}`);
    }
  } else {
    copyTreeSafe(repoPath, slotPath);
  }

  const pushDisabled = disableSandboxPush(slotPath);
  state.slots[slot] = {
    slot,
    path: slotPath,
    strategy_used: strategyUsed,
    push_disabled: pushDisabled,
    created_at: new Date().toISOString(),
  };
  writeState(runId, state);
  return {
    run_id: runId,
    repo_path: repoPath,
    slot,
    path: slotPath,
    strategy_used: strategyUsed,
    push_disabled: pushDisabled,
  };
}

export function verifyClean({ runId, snapshotFile, repo }) {
  let baseline;
  let repoPath;
  if (snapshotFile) {
    const data = JSON.parse(fs.readFileSync(path.resolve(snapshotFile), "utf8"));
    baseline = data.baseline || data;
    repoPath = repo ? path.resolve(repo) : data.repo_path;
  } else {
    assertSafeName(runId, "run ID");
    const state = readState(runId);
    if (!state) {
      throw new Error(`No snapshot state found for run "${runId}".`);
    }
    baseline = state.baseline;
    repoPath = repo ? path.resolve(repo) : state.repo_path;
  }

  const currentGit = getGitInfo(repoPath);
  const { file_hashes: currentHashes, tree_sha256: currentTreeSha } =
    computeWorkingTreeHashes(repoPath);

  const added = [];
  const modified = [];
  const deleted = [];

  for (const [rel, hash] of Object.entries(currentHashes)) {
    if (!(rel in baseline.file_hashes)) {
      added.push(rel);
    } else if (baseline.file_hashes[rel] !== hash) {
      modified.push(rel);
    }
  }
  for (const rel of Object.keys(baseline.file_hashes)) {
    if (!(rel in currentHashes)) {
      deleted.push(rel);
    }
  }

  const headChanged = currentGit.head !== baseline.head;
  const statusChanged = currentGit.status_porcelain !== baseline.status_porcelain;
  const clean =
    added.length === 0 &&
    modified.length === 0 &&
    deleted.length === 0 &&
    !headChanged &&
    !statusChanged;

  return {
    clean,
    run_id: runId || null,
    repo_path: repoPath,
    head_changed: headChanged,
    status_changed: statusChanged,
    baseline_tree_sha256: baseline.tree_sha256,
    current_tree_sha256: currentTreeSha,
    added: added.sort(),
    modified: modified.sort(),
    deleted: deleted.sort(),
  };
}

export function listRuns(runId = null) {
  if (!fs.existsSync(SANDBOX_BASE)) return [];
  if (runId) {
    const st = readState(runId);
    return st ? [st] : [];
  }
  const runs = [];
  for (const dir of fs.readdirSync(SANDBOX_BASE).sort()) {
    const st = readState(dir);
    if (st) {
      runs.push({
        run_id: st.run_id,
        repo_path: st.repo_path,
        created_at: st.created_at,
        slots: Object.values(st.slots || {}),
      });
    }
  }
  return runs;
}

export function runSandboxLog({ runId, slot, label, cmd = null, cmdArgs = null, tail = 15 }) {
  assertSafeName(runId, "run ID");
  assertSafeName(slot, "slot name");
  assertSafeName(label, "log label");
  const state = readState(runId);
  if (!state || !state.slots?.[slot]) {
    throw new Error(`Slot "${slot}" not found in run "${runId}".`);
  }
  const slotPath = state.slots[slot].path;
  if (!fs.existsSync(slotPath)) {
    throw new Error(`Sandbox directory missing on disk: ${slotPath}`);
  }
  if (!cmd && (!cmdArgs || cmdArgs.length === 0)) {
    throw new Error("run-log requires --cmd <command> or -- <command args...>");
  }

  const tailLines = Math.max(1, Math.min(40, Number(tail) || 15));
  const startMs = Date.now();
  const res =
    cmdArgs && cmdArgs.length > 0
      ? spawnSync(cmdArgs[0], cmdArgs.slice(1), {
          cwd: slotPath,
          encoding: "utf8",
          maxBuffer: 32 * 1024 * 1024,
        })
      : spawnSync(String(cmd), {
          cwd: slotPath,
          shell: true,
          encoding: "utf8",
          maxBuffer: 32 * 1024 * 1024,
        });
  const durationMs = Date.now() - startMs;

  const outPart = res.stdout || "";
  const errPart = res.stderr || "";
  const sep = outPart && errPart && !outPart.endsWith("\n") ? "\n" : "";
  const combined = `${outPart}${sep}${errPart}`;

  const logsDir = path.join(SANDBOX_BASE, runId, "logs");
  fs.mkdirSync(logsDir, { recursive: true });
  const logPath = path.join(logsDir, `${slot}-${label}.log`);
  fs.writeFileSync(logPath, combined, "utf8");

  const lines = combined.split(/\r?\n/);
  if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop();
  const excerptLines = lines.slice(-tailLines);

  return {
    ok: res.status === 0,
    exit_code: res.status ?? 1,
    duration_ms: durationMs,
    log_path: logPath,
    total_lines: lines.length,
    truncated: lines.length > tailLines,
    excerpt: excerptLines.join("\n"),
  };
}

export function checkCheckpointDrift({ repo, checkpoint }) {
  const cp = typeof checkpoint === "string" ? JSON.parse(checkpoint) : checkpoint;
  const repoPath = path.resolve(repo || cp.repo_path);
  if (!fs.existsSync(repoPath) || !fs.statSync(repoPath).isDirectory()) {
    throw new Error(`Repository path does not exist or is not a directory: ${repoPath}`);
  }
  const currentGit = getGitInfo(repoPath);
  const currentDirty = currentGit.status_porcelain !== "";
  const reasons = [];
  if (currentGit.head !== cp.repo_commit_hash) {
    reasons.push(
      `HEAD changed from ${cp.repo_commit_hash ?? "null"} to ${currentGit.head ?? "null"}`
    );
  }
  if (currentDirty !== Boolean(cp.repo_dirty)) {
    reasons.push(`Dirty state changed from ${Boolean(cp.repo_dirty)} to ${currentDirty}`);
  }
  return {
    drifted: reasons.length > 0,
    repo_path: repoPath,
    checkpoint_head: cp.repo_commit_hash ?? null,
    current_head: currentGit.head,
    checkpoint_dirty: Boolean(cp.repo_dirty),
    current_dirty: currentDirty,
    reasons,
  };
}

export function cleanupSandboxes({ runId = null, all = false }) {
  if (all) {
    if (fs.existsSync(SANDBOX_BASE)) {
      fs.rmSync(SANDBOX_BASE, { recursive: true, force: true });
    }
    return { cleaned: "all", removed: !fs.existsSync(SANDBOX_BASE) };
  }
  assertSafeName(runId, "run ID");
  const runDir = path.join(SANDBOX_BASE, runId);
  if (fs.existsSync(runDir)) {
    fs.rmSync(runDir, { recursive: true, force: true });
  }
  return { cleaned: runId, removed: !fs.existsSync(runDir) };
}

function parseFlags(argv) {
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--") {
      flags._ = argv.slice(i + 1);
      break;
    }
    if (!arg.startsWith("--")) {
      throw new Error(`Unexpected positional argument: ${arg}`);
    }
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith("--")) {
      flags[key] = true;
    } else {
      flags[key] = next;
      i += 1;
    }
  }
  return flags;
}

function usage() {
  return [
    "Usage:",
    "  isolate-repo.mjs snapshot --repo <path> [--run <runId>]",
    "  isolate-repo.mjs create --repo <path> --slot <slotName> [--run <runId>] [--strategy auto|clone|copy]",
    "  isolate-repo.mjs run-log --run <runId> --slot <slotName> --label <name> [--tail <lines>] (--cmd <command> | -- <args...>)",
    "  isolate-repo.mjs check-drift --checkpoint <path|-> [--repo <path>]",
    "  isolate-repo.mjs verify-clean --run <runId> | (--snapshot <file> [--repo <path>])",
    "  isolate-repo.mjs list [--run <runId>]",
    "  isolate-repo.mjs cleanup (--run <runId> | --all)",
  ].join("\n");
}

function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  if (!cmd || cmd === "--help" || cmd === "-h") {
    console.log(usage());
    process.exit(cmd ? 0 : 2);
  }
  try {
    const flags = parseFlags(rest);
    if (cmd === "snapshot") {
      if (!flags.repo) throw new Error("snapshot requires --repo <path>");
      const out = createSnapshot({
        repo: flags.repo,
        runId: flags.run ? String(flags.run) : undefined,
      });
      console.log(JSON.stringify(out, null, 2));
      return;
    }
    if (cmd === "create") {
      if (!flags.slot) throw new Error("create requires --slot <slotName>");
      const out = createSlot({
        repo: flags.repo ? String(flags.repo) : undefined,
        runId: flags.run ? String(flags.run) : undefined,
        slot: String(flags.slot),
        strategy: flags.strategy ? String(flags.strategy) : "auto",
      });
      console.log(JSON.stringify(out, null, 2));
      return;
    }
    if (cmd === "verify-clean") {
      if (!flags.run && !flags.snapshot) {
        throw new Error("verify-clean requires --run <runId> or --snapshot <file>");
      }
      const out = verifyClean({
        runId: flags.run ? String(flags.run) : undefined,
        snapshotFile: flags.snapshot ? String(flags.snapshot) : undefined,
        repo: flags.repo ? String(flags.repo) : undefined,
      });
      console.log(JSON.stringify(out, null, 2));
      process.exit(out.clean ? 0 : 1);
    }
    if (cmd === "list") {
      const out = listRuns(flags.run ? String(flags.run) : null);
      console.log(JSON.stringify(out, null, 2));
      return;
    }
    if (cmd === "run-log") {
      if (!flags.run || !flags.slot || !flags.label) {
        throw new Error("run-log requires --run <runId> --slot <slotName> --label <name>");
      }
      const out = runSandboxLog({
        runId: String(flags.run),
        slot: String(flags.slot),
        label: String(flags.label),
        cmd: flags.cmd ? String(flags.cmd) : null,
        cmdArgs: flags._ || null,
        tail: flags.tail ? parseInt(String(flags.tail), 10) : 15,
      });
      console.log(JSON.stringify(out, null, 2));
      return;
    }
    if (cmd === "check-drift") {
      if (!flags.checkpoint) {
        throw new Error("check-drift requires --checkpoint <path|->");
      }
      const rawCp =
        flags.checkpoint === "-"
          ? fs.readFileSync(0, "utf8")
          : fs.readFileSync(path.resolve(String(flags.checkpoint)), "utf8");
      const out = checkCheckpointDrift({
        repo: flags.repo ? String(flags.repo) : undefined,
        checkpoint: rawCp,
      });
      console.log(JSON.stringify(out, null, 2));
      process.exit(out.drifted ? 1 : 0);
    }
    if (cmd === "cleanup") {
      if (!flags.run && !flags.all) {
        throw new Error("cleanup requires --run <runId> or --all");
      }
      const out = cleanupSandboxes({
        runId: flags.run ? String(flags.run) : null,
        all: Boolean(flags.all),
      });
      console.log(JSON.stringify(out, null, 2));
      return;
    }
    throw new Error(`Unknown subcommand: ${cmd}`);
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(2);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
