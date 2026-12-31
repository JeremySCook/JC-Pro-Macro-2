#!/usr/bin/env node
// Check that library layers can be combined: node scripts/test-layers.mjs

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { KEY_NAMES, MEDIA_NAMES } from "../configurator/keycodes.js";
import { LAYER_KEY, MAX_LAYERS, groupLayers, mergeLayers, removeLayer, uniqueName } from "../configurator/layers.js";
import { catalogEntryError } from "../configurator/library.js";
import { validateConfig } from "../configurator/schema.js";

const keys = new Set(KEY_NAMES);
const media = new Set(MEDIA_NAMES);
const read = (file) => JSON.parse(readFileSync(new URL("../configurator/keymaps/" + file, import.meta.url), "utf8"));
const ids = (config) => config.layers.map((layer) => layer.id);
const valid = (config) => assert.equal(validateConfig(config, keys, media), null);

const none = { type: "none" };
const press = (code) => ({ type: "key", codes: [code] });
const df = (layer) => ({ type: "df", layer });
const tg = (layer) => ({ type: "tg", layer });

function layer(id, overrides = {}) {
  return {
    id,
    name: id,
    oled: ["TITLE", "", "AAAA      BBBB CCCC", "", "DDDD      EEEE FFFF", "", "GGGG HHHH IIII JJJJ"],
    underglow: [10, 0, 0],
    keys: Array.from({ length: 10 }, (_, i) => overrides[i] ?? none),
    encoder: { ccw: none, cw: none },
  };
}
const layout = (...layers) => ({ version: 1, brightness: 64, oled_type: "ch1116", layers });

const mediaMap = layout(layer("media", { 1: press("A"), 3: df("media"), 9: tg("mod") }), layer("mod", { 9: tg("mod") }));
const agentMap = layout(layer("agent", { 1: press("B"), 3: tg("prompts") }), layer("prompts", { 2: press("C"), 3: tg("prompts") }));
const videoMap = layout(layer("media", { 3: df("video") }), layer("video", { 3: df("media") }));

// Names visited by pressing the side button from the first layer.
function walk(layers) {
  const byId = new Map(layers.map((l) => [l.id, l]));
  const seen = [];
  let at = layers[0];
  while (!seen.includes(at)) {
    seen.push(at);
    const action = at.keys[LAYER_KEY];
    assert.equal(action.type, "df");
    at = byId.get(action.layer);
  }
  assert.equal(at, layers[0]);
  return seen.map((l) => l.name);
}

test("every pairing of library keymaps gives a valid layout", () => {
  const maps = read("index.json").map((entry) => read(entry.file));
  for (const a of maps) {
    for (const b of maps) {
      const before = JSON.stringify([a, b]);
      const choices = [ids(b), ...groupLayers(b.layers).map((g) => [g.layer.id])];
      for (const choice of choices) {
        if (a.layers.length + choice.length > MAX_LAYERS) continue;
        for (const cycle of [true, false]) {
          const result = mergeLayers(a, b, choice, { cycle });
          assert.equal(result.error, null);
          valid(result.config);
          assert.equal(result.config.layers.length, a.layers.length + choice.length);
          if (cycle) assert.deepEqual(walk(result.config.layers), result.cycle);
        }
      }
      assert.equal(JSON.stringify([a, b]), before);
    }
  }
});

test("groups companions under their main layer", () => {
  const groups = groupLayers(mediaMap.layers);
  assert.deepEqual(groups.map((g) => [g.layer.id, g.companions.map((c) => c.id)]), [["media", ["mod"]]]);
  assert.ok(mergeLayers(mediaMap, agentMap, ["prompts"]).error);
});

test("keeps settings and renames duplicates", () => {
  const { config } = mergeLayers(mediaMap, mediaMap, ids(mediaMap));
  valid(config);
  assert.equal(config.brightness, 64);
  assert.equal(config.oled_type, "ch1116");
  assert.deepEqual(ids(config), ["media", "mod", "media_2", "mod_2"]);
  assert.equal(config.layers[2].name, "media 2");
  assert.deepEqual(config.layers[2].keys[9], tg("mod_2"));
  assert.equal(uniqueName("layer_2", new Set(["layer_2", "layer_2_2"])), "layer_2_3");
});

test("cycles through main layers", () => {
  const { config, cycle } = mergeLayers(mediaMap, videoMap, ["video"]);
  assert.deepEqual(cycle, ["media", "video"]);
  assert.deepEqual(walk(config.layers), cycle);
  assert.equal(config.layers[0].oled[4], "LAYR      EEEE FFFF");
});

test("a companion opened by the side button joins the cycle", () => {
  const { config, cycle } = mergeLayers(mediaMap, agentMap, ids(agentMap));
  assert.deepEqual(cycle, ["media", "agent", "prompts"]);
  assert.deepEqual(config.layers[3].keys[1], press("B"));
});

test("clears links to layers left out", () => {
  const { config, changes } = mergeLayers(agentMap, mediaMap, ["media"]);
  valid(config);
  assert.deepEqual(config.layers[2].keys[9], none);
  assert.equal(config.layers[2].oled[6], "GGGG HHHH IIII ____");
  assert.ok(changes.some((c) => c.kind === "cleared" && c.where === 9));
});

test("leaves cycling off when it would overwrite another action", () => {
  const custom = layout(layer("mine", { 3: press("Z") }));
  const result = mergeLayers(custom, videoMap, ["video"]);
  assert.equal(result.cycling, false);
  assert.equal(result.conflicts[0].layer, "mine");
  assert.deepEqual(result.config.layers[0], custom.layers[0]);
  valid(result.config);
  assert.deepEqual(mergeLayers(custom, videoMap, ["video"], { cycle: true }).cycle, ["mine", "video"]);
});

test("leaves custom OLED text alone", () => {
  const custom = layout({ ...layer("mine"), oled: ["MINE", "", "", "", "", "", ""] });
  assert.deepEqual(mergeLayers(custom, videoMap, ["video"]).config.layers[0].oled, custom.layers[0].oled);
});

test("removing a layer reconnects the cycle", () => {
  const { config } = mergeLayers(videoMap, agentMap, ids(agentMap));
  assert.deepEqual(walk(removeLayer(config.layers, "video")), ["media", "agent", "prompts"]);
  assert.deepEqual(walk(removeLayer(config.layers, "media")), ["video", "agent", "prompts"]);
  const rest = removeLayer(mediaMap.layers, "mod");
  assert.deepEqual(rest[0].keys[9], none);
  valid({ ...mediaMap, layers: rest });
});

test("refuses to pass the layer limit", () => {
  const full = layout(...Array.from({ length: MAX_LAYERS }, (_, i) => layer("l" + i)));
  assert.match(mergeLayers(full, videoMap, ["video"]).error, /up to/);
  assert.equal(mergeLayers(layout(...full.layers.slice(1)), videoMap, ["video"]).error, null);
});

test("accepts layer-only catalog entries", () => {
  const entry = read("index.json")[0];
  assert.equal(catalogEntryError({ ...entry, kind: "layer" }), null);
  assert.match(catalogEntryError({ ...entry, kind: "other" }), /kind/);
});
