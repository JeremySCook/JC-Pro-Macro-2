#!/usr/bin/env node
// Check the keymap library and its README table.
//   node scripts/check-keymaps.mjs          check only
//   node scripts/check-keymaps.mjs --write  also refresh the README table

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { KEY_NAMES, MEDIA_NAMES } from "../configurator/keycodes.js";
import { catalogEntryError } from "../configurator/library.js";
import { validateConfig } from "../configurator/schema.js";

const root = fileURLToPath(new URL("../configurator/keymaps/", import.meta.url));
const START = "<!-- keymap-table:start -->";
const END = "<!-- keymap-table:end -->";
const write = process.argv.includes("--write");
const errors = [];

function fail() {
  for (const error of errors) {
    console.error("error: " + error);
  }
  process.exit(1);
}

function readJson(path) {
  return JSON.parse(readFileSync(join(root, path), "utf8"));
}

function listFiles(dir = "") {
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((item) => {
    const path = dir ? `${dir}/${item.name}` : item.name;
    if (item.isDirectory()) {
      return listFiles(path);
    }
    return path.toLowerCase().endsWith(".json") && path !== "index.json" ? [path] : [];
  });
}

let catalog;
try {
  catalog = readJson("index.json");
} catch (err) {
  errors.push(`index.json: ${err.message}`);
  fail();
}
if (!Array.isArray(catalog)) {
  errors.push("index.json must be a list");
  fail();
}

const files = new Set(listFiles());
const listed = new Set();
const keys = new Set(KEY_NAMES);
const media = new Set(MEDIA_NAMES);

catalog.forEach((entry, index) => {
  const problem = catalogEntryError(entry);
  if (problem) {
    errors.push(`index.json entry ${index + 1}: ${problem}`);
    return;
  }
  if (listed.has(entry.file)) {
    errors.push(`${entry.file} is listed more than once`);
    return;
  }
  listed.add(entry.file);
  if (!files.has(entry.file)) {
    errors.push(`${entry.file} does not exist`);
    return;
  }
  try {
    const error = validateConfig(readJson(entry.file), keys, media);
    if (error) {
      errors.push(`${entry.file}: ${error}`);
    }
  } catch (err) {
    errors.push(`${entry.file}: ${err.message}`);
  }
});
for (const file of files) {
  if (!listed.has(file)) {
    errors.push(`${file} is not listed in index.json`);
  }
}
if (errors.length) {
  fail();
}

const cell = (text) => text.replace(/\s+/g, " ").replace(/\|/g, "\\|").trim();
const table = [
  "| Application | Category | OS | Description | Author | Download |",
  "|---|---|---|---|---|---|",
  ...catalog.map(
    (e) =>
      `| ${cell(e.name)} | ${cell(e.category)} | ${cell(e.os)} | ${e.kind === "layer" ? "Add-on layer: " : ""}${cell(e.description)} | ${cell(e.author)} | [Download](./${e.file}?raw=true) |`
  ),
].join("\n");

const readmePath = join(root, "README.md");
const readme = readFileSync(readmePath, "utf8").replace(/\r\n/g, "\n");
const start = readme.indexOf(START);
const end = readme.indexOf(END);
if (start < 0 || end < start) {
  errors.push(`README.md needs ${START} and ${END} markers`);
  fail();
}
const updated = `${readme.slice(0, start)}${START}\n\n${table}\n\n${readme.slice(end)}`;
if (updated !== readme) {
  if (!write) {
    errors.push("README.md table is out of date. Run: node scripts/check-keymaps.mjs --write");
    fail();
  }
  writeFileSync(readmePath, updated);
  console.log("Updated the README.md table.");
}
console.log(`${catalog.length} keymaps OK`);
