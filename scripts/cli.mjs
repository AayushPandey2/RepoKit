#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { flagValue, isMain } from "./cli-utils.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const TARGET_DIRS = {
  agents: ".agents/skills",
  claude: ".claude/skills",
  codex: ".codex/skills",
  gemini: ".gemini/skills",
  github: ".github/skills",
};

const COPY_INCLUDE = [
  "SKILL.md",
  ".skills.json",
  "package.json",
  "commands",
  "references",
  "skills",
  "schemas",
  "scripts",
];

function readManifest() {
  const manifestPath = path.join(REPO_ROOT, ".skills.json");
  return JSON.parse(fs.readFileSync(manifestPath, "utf8"));
}

function parseWrapperFrontmatter(filePath) {
  const raw = fs.readFileSync(filePath, "utf8");
  const lines = raw.split(/\r?\n/);
  if (lines[0] !== "---") {
    throw new Error(`Missing YAML frontmatter in ${filePath}`);
  }
  const endIdx = lines.indexOf("---", 1);
  if (endIdx === -1) {
    throw new Error(`Unclosed YAML frontmatter in ${filePath}`);
  }
  return lines.slice(1, endIdx).join("\n");
}

function resolveTargets(targetArg, homeDir) {
  const t = targetArg || "agents";
  const keys = t === "all" ? Object.keys(TARGET_DIRS) : [t];
  return keys.map((k) => {
    if (!Object.hasOwn(TARGET_DIRS, k)) {
      throw new Error(`Unknown target "${k}". Expected agents, claude, codex, gemini, github, or all.`);
    }
    return { key: k, root: path.join(homeDir, TARGET_DIRS[k]) };
  });
}

function removeEntry(targetPath) {
  if (!fs.existsSync(targetPath)) {
    try {
      const lst = fs.lstatSync(targetPath);
      if (lst.isSymbolicLink()) fs.unlinkSync(targetPath);
    } catch {
      // Does not exist
    }
    return;
  }
  const st = fs.lstatSync(targetPath);
  if (st.isSymbolicLink()) {
    fs.unlinkSync(targetPath);
  } else {
    fs.rmSync(targetPath, { recursive: true, force: true });
  }
}

function copyTree(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src)) {
    const sp = path.join(src, entry);
    const dp = path.join(dst, entry);
    const st = fs.lstatSync(sp);
    if (st.isDirectory()) {
      copyTree(sp, dp);
    } else if (st.isFile()) {
      fs.copyFileSync(sp, dp);
      fs.chmodSync(dp, st.mode & 0o777);
    }
  }
}

function renderWrapperStub(entry) {
  const srcWrapper = path.join(REPO_ROOT, entry.path);
  const fm = parseWrapperFrontmatter(srcWrapper);
  const cmdFile = entry.command || `commands/${entry.name}.md`;
  return [
    "---",
    fm,
    "---",
    "",
    `# /${entry.name}`,
    "",
    `Read [the command](../repokit/${cmdFile}) and [the RepoKit rules](../repokit/SKILL.md).`,
    "Resolve relative paths from the `../repokit/` directory.",
    "",
  ].join("\n");
}

export function runInstall({ target = "agents", mode = "symlink", dryRun = false, home = os.homedir() }) {
  if (!["symlink", "copy"].includes(mode)) {
    throw new Error(`Invalid mode "${mode}". Use symlink or copy.`);
  }
  const manifest = readManifest();
  const targets = resolveTargets(target, home);
  const wrappers = manifest.entries.filter((e) => e.name !== "repokit");
  const actions = [];

  for (const t of targets) {
    const mainDst = path.join(t.root, "repokit");
    actions.push({ target: t.key, action: mode === "symlink" ? "symlink" : "copy", path: mainDst });

    if (!dryRun) {
      fs.mkdirSync(t.root, { recursive: true });
      removeEntry(mainDst);
      if (mode === "symlink") {
        fs.symlinkSync(REPO_ROOT, mainDst, "dir");
      } else {
        fs.mkdirSync(mainDst, { recursive: true });
        for (const item of COPY_INCLUDE) {
          const sp = path.join(REPO_ROOT, item);
          const dp = path.join(mainDst, item);
          if (!fs.existsSync(sp)) continue;
          const st = fs.lstatSync(sp);
          if (st.isDirectory()) copyTree(sp, dp);
          else {
            fs.copyFileSync(sp, dp);
            fs.chmodSync(dp, st.mode & 0o777);
          }
        }
      }
    }

    for (const w of wrappers) {
      const wDir = path.join(t.root, w.name);
      const wSkill = path.join(wDir, "SKILL.md");
      actions.push({ target: t.key, action: "write-wrapper", path: wSkill });
      if (!dryRun) {
        removeEntry(wDir);
        fs.mkdirSync(wDir, { recursive: true });
        fs.writeFileSync(wSkill, renderWrapperStub(w), "utf8");
        fs.writeFileSync(
          path.join(wDir, ".repokit-installed.json"),
          `${JSON.stringify({ installed_by: "repokit", version: manifest.version, mode }, null, 2)}\n`,
          "utf8"
        );
      }
    }
  }

  return { ok: true, dry_run: dryRun, mode, actions };
}

export function runUninstall({ target = "agents", dryRun = false, home = os.homedir() }) {
  const manifest = readManifest();
  const targets = resolveTargets(target, home);
  const names = manifest.entries.map((e) => e.name);
  const actions = [];

  for (const t of targets) {
    for (const name of names) {
      const dst = path.join(t.root, name);
      let exists = fs.existsSync(dst);
      if (!exists) {
        try {
          exists = fs.lstatSync(dst).isSymbolicLink();
        } catch {
          exists = false;
        }
      }
      if (exists) {
        actions.push({ target: t.key, action: "remove", path: dst });
        if (!dryRun) removeEntry(dst);
      }
    }
  }

  return { ok: true, dry_run: dryRun, actions };
}

export function runDoctor({ target = "agents", home = os.homedir() }) {
  const errors = [];
  const warnings = [];
  const checks = [];

  // 1. Runtime checks
  const nodeMajor = parseInt(process.versions.node.split(".")[0], 10);
  if (nodeMajor < 18) errors.push(`Node >= 18 required, found ${process.versions.node}`);
  else checks.push(`node ${process.versions.node}`);

  const gitRes = spawnSync("git", ["--version"], { encoding: "utf8" });
  if (gitRes.status !== 0) errors.push("git executable not found in PATH");
  else checks.push(gitRes.stdout.trim());

  // 2. Local RepoKit integrity checks
  const manifest = readManifest();
  for (const entry of manifest.entries) {
    const p = path.join(REPO_ROOT, entry.path);
    if (!fs.existsSync(p)) {
      errors.push(`Missing manifest entry file: ${entry.path}`);
    } else if (entry.command) {
      const cmdPath = path.join(REPO_ROOT, entry.command);
      if (!fs.existsSync(cmdPath)) {
        errors.push(`Missing command target for ${entry.name}: ${entry.command}`);
      }
    }
  }
  for (const s of [
    "schemas/issue-registry.schema.json",
    "schemas/triage-queue.schema.json",
    "schemas/checkpoint.schema.json",
  ]) {
    try {
      JSON.parse(fs.readFileSync(path.join(REPO_ROOT, s), "utf8"));
    } catch (err) {
      errors.push(`Invalid schema ${s}: ${err.message}`);
    }
  }
  const refFiles = [
    "references/report-templates.md",
    "references/checkpoint-protocol.md",
    "references/deep-analyze.md",
    "references/deep-fix.md",
    "references/deep-improve.md",
    "references/deep-pr.md",
    "references/deep-sec.md",
    "references/deep-bench.md",
  ];
  for (const rf of refFiles) {
    const reference = path.join(REPO_ROOT, rf);
    if (!fs.existsSync(reference) || !fs.statSync(reference).isFile()) {
      errors.push(`Missing reference file: ${rf}`);
    }
  }
  checks.push(`local manifest entries (${manifest.entries.length}) + schemas (3) + references (${refFiles.length})`);

  for (const script of ["scripts/scan-hotspots.mjs", "scripts/export-sarif.mjs"]) {
    try {
      const scriptPath = path.join(REPO_ROOT, script);
      fs.accessSync(scriptPath, fs.constants.X_OK);
      if (!fs.readFileSync(scriptPath, "utf8").startsWith("#!/usr/bin/env node\n")) {
        errors.push(`Missing Node.js shebang in ${script}`);
      }
    } catch (err) {
      errors.push(`Cannot execute ${script}: ${err.message}`);
    }
  }

  // 3. Target installation checks
  const targets = resolveTargets(target, home);
  const wrappers = manifest.entries.filter((e) => e.name !== "repokit");
  for (const t of targets) {
    const mainDst = path.join(t.root, "repokit");
    let hasMain = false;
    try {
      const st = fs.lstatSync(mainDst);
      hasMain = true;
      if (st.isSymbolicLink() && !fs.existsSync(mainDst)) {
        errors.push(`Broken symlink at ${mainDst}`);
      } else if (!fs.existsSync(path.join(mainDst, "SKILL.md"))) {
        errors.push(`Installed ${mainDst} is missing SKILL.md`);
      }
    } catch {
      warnings.push(`${t.key} (${t.root}): repokit not installed`);
    }

    if (hasMain) {
      for (const w of wrappers) {
        const wSkill = path.join(t.root, w.name, "SKILL.md");
        if (!fs.existsSync(wSkill)) {
          errors.push(`Missing wrapper skill at ${wSkill}`);
        } else {
          const content = fs.readFileSync(wSkill, "utf8");
          const links = [...content.matchAll(/\(\.\.\/repokit\/([^)]+)\)/g)];
          if (links.length === 0) errors.push(`Wrapper ${wSkill} has no links to repokit`);
          for (const [, target] of links) {
            const targetPath = path.resolve(mainDst, target);
            if (!targetPath.startsWith(mainDst + path.sep) ||
                !fs.existsSync(targetPath) || !fs.statSync(targetPath).isFile()) {
              errors.push(`Wrapper ${wSkill} has broken link to repokit file: ${target}`);
            }
          }
        }
      }
      checks.push(`installed target ${t.key} verified`);
    }
  }

  return { ok: errors.length === 0, errors, warnings, checks };
}

function parseArgs(argv) {
  const [subcmd, ...rest] = argv;
  const opts = { subcmd, target: "agents", mode: "symlink", dryRun: false, json: false, home: os.homedir() };
  for (let i = 0; i < rest.length; i += 1) {
    const a = rest[i];
    if (a === "--target" || a === "--mode" || a === "--home") {
      const value = flagValue(rest, i++);
      opts[a.slice(2)] = a === "--home" ? path.resolve(value) : value;
    }
    else if (a === "--dry-run") opts.dryRun = true;
    else if (a === "--json") opts.json = true;
    else if (a === "--help" || a === "-h") opts.help = true;
    else throw new Error(`Unknown flag: ${a}`);
  }
  return opts;
}

function usage() {
  return [
    "Usage: cli.mjs <install|update|uninstall|doctor> [options]",
    "Options:",
    "  --target <agents|claude|codex|gemini|github|all>   (default: agents)",
    "  --mode <symlink|copy>                        (default: symlink)",
    "  --home <dir>                                 (default: os.homedir())",
    "  --dry-run                                    Preview actions without writing",
    "  --json                                       Output JSON",
  ].join("\n");
}

function main() {
  const argv = process.argv.slice(2);
  if (argv.length === 0 || argv[0] === "--help" || argv[0] === "-h") {
    console.log(usage());
    process.exit(argv.length === 0 ? 2 : 0);
  }
  try {
    const opts = parseArgs(argv);
    if (opts.help) {
      console.log(usage());
      process.exit(0);
    }
    let res;
    if (opts.subcmd === "install" || opts.subcmd === "update") {
      res = runInstall(opts);
    } else if (opts.subcmd === "uninstall") {
      res = runUninstall(opts);
    } else if (opts.subcmd === "doctor") {
      res = runDoctor(opts);
    } else {
      throw new Error(`Unknown command: ${opts.subcmd}`);
    }

    if (opts.json) {
      console.log(JSON.stringify(res, null, 2));
    } else if (opts.subcmd === "doctor") {
      console.log(`DOCTOR ${res.ok ? "PASS" : "FAIL"}`);
      for (const c of res.checks) console.log(`  OK: ${c}`);
      for (const w of res.warnings) console.log(`  WARN: ${w}`);
      for (const e of res.errors) console.error(`  ERR: ${e}`);
    } else {
      console.log(
        `${opts.subcmd.toUpperCase()} ${res.dry_run ? "(DRY RUN) " : ""}- ${res.actions.length} action(s)`
      );
      for (const a of res.actions) {
        console.log(`  [${a.target}] ${a.action}: ${a.path}`);
      }
    }
    process.exit(res.ok ? 0 : 1);
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(2);
  }
}

if (isMain(import.meta.url)) {
  main();
}
