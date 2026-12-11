#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { TextDecoder } from "node:util";
import { flagValue, isMain } from "./cli-utils.mjs";

const decoder = new TextDecoder("utf-8", { fatal: true });
const lockfile = /^(?:.*\.lock(?:b)?|(?:package-lock|npm-shrinkwrap)\.json|pnpm-lock\.yaml|composer\.lock)$/i;
const branches = /\b(?:if|else if|elif|for|foreach|while|case|catch|except|when)\b|&&|\|\||\?(?=\s)/g;

export function scanHotspots({ repo, limit = 15, since = "90 days ago" }) {
  const root = fs.realpathSync(repo);
  const args = ["-C", root, "log", "--relative", "--name-only", "--pretty=format:%x00%H%x00", "-z", "-m"];
  if (!since || since.startsWith("-")) throw new Error("Set --since to a Git range or date.");
  if (since.includes("..")) args.push(since, "--");
  else args.push(`--since=${/^\d+$/.test(since) ? `${since} days ago` : since}`, "--");
  if (!Number.isSafeInteger(limit) || limit < 1) throw new Error("--limit must be a positive integer.");
  const log = spawnSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (log.status !== 0) throw new Error(log.error?.message || log.stderr.trim() || "Git log failed.");

  // A blank NUL field starts a commit header. Git adds one newline before the first path.
  const commits = new Map();
  const fields = log.stdout.split("\0");
  let files;
  let firstPath = false;
  for (let i = 0; i < fields.length; i += 1) {
    const field = fields[i];
    if (!field) {
      const oid = fields[i + 1];
      if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(oid ?? "")) continue;
      if (!commits.has(oid)) commits.set(oid, new Set());
      files = commits.get(oid);
      firstPath = true;
      i += 1;
    } else if (files) {
      files.add(firstPath ? field.replace(/^\n/, "") : field);
      firstPath = false;
    }
  }
  const counts = new Map();
  for (const files of commits.values()) {
    for (const file of files) counts.set(file, (counts.get(file) ?? 0) + 1);
  }

  const hotspots = [];
  for (const [file, commit_count] of counts) {
    if (file.split("/").includes(".git") || lockfile.test(path.basename(file))) continue;
    const candidate = path.resolve(root, file);
    try {
      if (!fs.lstatSync(candidate).isFile() || fs.realpathSync(candidate) !== candidate) continue;
      const bytes = fs.readFileSync(candidate);
      if (bytes.includes(0)) continue;
      let content;
      try {
        content = decoder.decode(bytes);
      } catch {
        continue;
      }
      if (/[\x01-\x08\x0b\x0e-\x1f]/.test(content)) continue;
      const line_count = content ? content.split(/\r?\n/).length - Number(content.endsWith("\n")) : 0;
      const branch_count = (content.match(branches) ?? []).length;
      const branch_density = branch_count / (line_count || 1);
      const score = commit_count * (1 + branch_density) * Math.log2(2 + line_count);
      hotspots.push({ path: file, commit_count, line_count, branch_count, branch_density, score });
    } catch (err) {
      if (!["ENOENT", "ENOTDIR"].includes(err.code)) throw err;
    }
  }
  return hotspots.sort((a, b) => b.score - a.score || a.path.localeCompare(b.path, "en")).slice(0, limit);
}

function main(argv) {
  try {
    const opts = { format: "json" };
    for (let i = 0; i < argv.length; i += 1) {
      if (["--help", "-h"].includes(argv[i])) {
        console.log("Usage: scan-hotspots.mjs --repo <path> [--limit <N>] [--since <git-range-or-days>] [--format json|markdown]");
        return;
      }
      const key = argv[i].slice(2);
      if (!["--repo", "--limit", "--since", "--format"].includes(argv[i])) throw new Error(`Unknown flag: ${argv[i]}`);
      const value = flagValue(argv, i++);
      opts[key] = key === "limit" ? Number(value) : value;
    }
    if (!opts.repo || !["json", "markdown"].includes(opts.format)) throw new Error("Set --repo and use json or markdown.");
    const hotspots = scanHotspots(opts);
    if (opts.format === "json") {
      console.log(JSON.stringify(hotspots, null, 2));
      return;
    }
    console.log("| File | Commits | Lines | Branch density | Score |\n| --- | ---: | ---: | ---: | ---: |");
    for (const row of hotspots) {
      const file = row.path.replaceAll("|", "&#124;").replace(/[\r\n]/g, " ");
      console.log(`| ${file} | ${row.commit_count} | ${row.line_count} | ${row.branch_density.toFixed(3)} | ${row.score.toFixed(3)} |`);
    }
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exitCode = 2;
  }
}

if (isMain(import.meta.url)) main(process.argv.slice(2));
