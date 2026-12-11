import fs from "node:fs";
import { pathToFileURL } from "node:url";

export function isMain(moduleUrl) {
  const entry = process.argv[1];
  if (!entry) return false;
  if (pathToFileURL(entry).href === moduleUrl) return true;
  try {
    return pathToFileURL(fs.realpathSync(entry)).href === moduleUrl;
  } catch (err) {
    if (err.code === "ENOENT" || err.code === "ENOTDIR") return false;
    throw err;
  }
}

export function flagValue(args, index) {
  const value = args[index + 1];
  if (value === undefined || value.startsWith("--") || value === "-h") {
    throw new Error(`Flag ${args[index]} requires a value.`);
  }
  return value;
}

export function stripFencedCodeBlocks(markdown, onBlock = () => {}) {
  const lines = markdown.split(/\r?\n/);
  let fence = null;
  const outside = lines.map((line, index) => {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      if (marker && marker[1][0] === fence.character && marker[1].length >= fence.length &&
          /^[ \t]*$/.test(marker[2])) {
        onBlock(fence.index, index);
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
  if (fence) onBlock(fence.index, lines.length - (lines.at(-1) === "" ? 1 : 0));
  return outside.join("\n");
}

export function sectionEnds(markdown, sections) {
  const headings = [...markdown.matchAll(/^##\s+/gm)];
  let cursor = 0;
  return sections.map(({ start }, index) => {
    while (headings[cursor]?.index <= start) cursor += 1;
    return Math.min(sections[index + 1]?.start ?? markdown.length, headings[cursor]?.index ?? markdown.length);
  });
}
