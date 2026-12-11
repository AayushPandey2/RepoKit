#!/usr/bin/env node
import fs from "node:fs";
import { toUSVString } from "node:util";
import { flagValue, isMain } from "./cli-utils.mjs";
import { normalizeFilePath } from "./triage-graph.mjs";
import { validateIssueRegistry } from "./validate-outputs.mjs";

const levels = { P0: "error", P1: "error", P2: "warning", P3: "note", P4: "note" };

function locationFor(spec) {
  const file = normalizeFilePath(spec) || spec.trim();
  const uri = toUSVString(file).split("/").map(encodeURIComponent).join("/");
  const physicalLocation = { artifactLocation: { uri } };
  const match = spec.trim().replace(/`+$/, "").match(/:(\d+)(?:-(\d+))?$|\(lines? (\d+)(?:-(\d+))?\)$/i);
  const startLine = Number(match?.[1] ?? match?.[3]);
  const endLine = Number(match?.[2] ?? match?.[4]);
  if (Number.isSafeInteger(startLine) && startLine > 0) {
    physicalLocation.region = { startLine };
    if (Number.isSafeInteger(endLine) && endLine >= startLine) physicalLocation.region.endLine = endLine;
  }
  return { physicalLocation };
}

function createSarif(issues) {
  return {
    $schema: "https://docs.oasis-open.org/sarif/sarif/v2.1.0/os/schemas/sarif-schema-2.1.0.json",
    version: "2.1.0",
    runs: [{
      tool: {
        driver: {
          name: "RepoKit",
          rules: issues.map(({ id, title }) => ({ id, shortDescription: { text: title } })),
        },
      },
      results: issues.map(({ id, title, severity, affected_files, root_cause, reproduction_command }, ruleIndex) => ({
        ruleId: id,
        ruleIndex,
        level: levels[severity],
        message: { text: title },
        locations: affected_files.map(locationFor),
        properties: { affected_files, root_cause, reproduction_command },
      })),
    }],
  };
}

function main(argv) {
  const opts = { output: "-" };
  try {
    for (let i = 0; i < argv.length; i += 1) {
      const flag = argv[i];
      if (["--help", "-h"].includes(flag)) {
        console.log("Usage: export-sarif.mjs --input <issue-registry.json|-> [--output <path|->]");
        return;
      }
      if (!["--input", "--output"].includes(flag)) throw new Error(`Unknown flag: ${flag}`);
      opts[flag.slice(2)] = flagValue(argv, i++);
    }
    if (!opts.input) throw new Error("Set --input to a registry file or stdin (-).");
    const raw = fs.readFileSync(opts.input === "-" ? 0 : opts.input, "utf8");
    let issues;
    try {
      issues = JSON.parse(raw);
    } catch (err) {
      console.error(`Invalid JSON: ${err.message}`);
      process.exitCode = 1;
      return;
    }
    const validation = validateIssueRegistry(issues);
    if (!validation.ok) {
      console.error(validation.errors.join("\n"));
      process.exitCode = 1;
      return;
    }
    const output = `${JSON.stringify(createSarif(issues), null, 2)}\n`;
    if (opts.output === "-") process.stdout.write(output);
    else fs.writeFileSync(opts.output, output);
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exitCode = 2;
  }
}

if (isMain(import.meta.url)) main(process.argv.slice(2));
