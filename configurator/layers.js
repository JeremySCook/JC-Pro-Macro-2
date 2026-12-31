// Combine layers from library keymaps with the current layout.
// Tested by scripts/test-layers.mjs.

// Cautious limit on adding layers. Larger layouts that already exist still load.
export const MAX_LAYERS = 8;

// The small button below the knob.
export const LAYER_KEY = 3;

// [row, column] of each key's label in the standard OLED layout.
const OLED_CELLS = [
  [1, 0], [1, 10], [1, 15], [2, 0], [2, 10],
  [2, 15], [3, 0], [3, 5], [3, 10], [3, 15],
];

const copy = (value) => structuredClone(value);
const none = () => ({ type: "none" });
const isOverlay = (action) => action.type === "tg" || action.type === "mo";
const isLink = (action) => action.type === "df" || isOverlay(action);

// Every control on a layer as [action, set, keyIndex or null].
function controls(layer) {
  return [
    ...layer.keys.map((action, i) => [action, (next) => (layer.keys[i] = next), i]),
    [layer.encoder.ccw, (next) => (layer.encoder.ccw = next), "ccw"],
    [layer.encoder.cw, (next) => (layer.encoder.cw = next), "cw"],
  ];
}

const actions = (layer) => [...layer.keys, layer.encoder.ccw, layer.encoder.cw];

export function uniqueName(base, taken, separator = "_") {
  if (!taken.has(base)) {
    return base;
  }
  let n = 2;
  while (taken.has(base + separator + n)) {
    n++;
  }
  return base + separator + n;
}

// Split layers into main layers and the companions they open with tg or mo.
// Returns [{ layer, companions: [layer] }] in layout order.
export function groupLayers(layers) {
  const byId = new Map(layers.map((layer) => [layer.id, layer]));
  const switched = new Set();
  const opened = new Set();
  for (const layer of layers) {
    for (const action of actions(layer)) {
      if (action.layer === layer.id) {
        continue;
      }
      if (action.type === "df") {
        switched.add(action.layer);
      } else if (isOverlay(action)) {
        opened.add(action.layer);
      }
    }
  }
  const isCompanion = (layer, i) => i > 0 && opened.has(layer.id) && !switched.has(layer.id);
  const companionIds = new Set(layers.filter(isCompanion).map((layer) => layer.id));
  const claimed = new Set();
  const groups = [];
  for (const layer of layers) {
    if (companionIds.has(layer.id)) {
      continue;
    }
    const companions = [];
    const queue = [layer];
    while (queue.length) {
      for (const action of actions(queue.shift())) {
        if (isOverlay(action) && companionIds.has(action.layer) && !claimed.has(action.layer)) {
          claimed.add(action.layer);
          companions.push(byId.get(action.layer));
          queue.push(byId.get(action.layer));
        }
      }
    }
    groups.push({ layer, companions });
  }
  // Companions that only open each other stand on their own.
  for (const layer of layers) {
    if (companionIds.has(layer.id) && !claimed.has(layer.id)) {
      groups.push({ layer, companions: [] });
    }
  }
  return groups.sort((a, b) => layers.indexOf(a.layer) - layers.indexOf(b.layer));
}

// Replace the label of one key when the OLED text uses the standard grid.
function relabel(layer, index, text) {
  const cell = OLED_CELLS[index];
  const oled = layer.oled;
  if (!cell || oled.length < 7 || [1, 3, 5].some((i) => oled[i].trim())) {
    return;
  }
  const standard = [2, 4].every((i) => {
    const row = oled[i];
    return row.length >= 10 && row.length <= 21 && !row.slice(5, 10).trim() && row.slice(10).trim();
  });
  if (!standard || oled[6].length > 21) {
    return;
  }
  const [row, col] = cell;
  const line = oled[row * 2].padEnd(col + 5, " ");
  oled[row * 2] = (line.slice(0, col) + text.padEnd(5, " ") + line.slice(col + 5)).trimEnd();
}

// Layers the side button visits, with companions it opens placed after their main layer.
function cyclePlan(layers) {
  const byId = new Map(layers.map((layer) => [layer.id, layer]));
  const groups = groupLayers(layers);
  const companionIds = new Set(groups.flatMap((g) => g.companions.map((c) => c.id)));
  const promoted = new Set();
  const plan = groups.map(({ layer, companions }) => {
    const stops = [layer];
    let action = layer.keys[LAYER_KEY];
    while (isOverlay(action) && companionIds.has(action.layer) && !promoted.has(action.layer)) {
      const next = byId.get(action.layer);
      promoted.add(next.id);
      stops.push(next);
      action = next.keys[LAYER_KEY];
    }
    return { main: layer, stops, companions };
  });
  return { plan, promoted };
}

function fillFrom(layer, main) {
  layer.keys = layer.keys.map((a, i) => (a.type === "none" ? copy(main.keys[i]) : a));
  for (const side of ["ccw", "cw"]) {
    if (layer.encoder[side].type === "none") {
      layer.encoder[side] = copy(main.encoder[side]);
    }
  }
}

// Add the chosen layers of `source` to `current` without changing either.
// `chosen` holds source layer IDs. `cycle` defaults to on unless it would
// overwrite an unrelated action on the side button.
export function mergeLayers(current, source, chosen, { cycle } = {}) {
  const picked = new Set(chosen);
  const added = [];
  for (const { layer, companions } of groupLayers(source.layers)) {
    if (picked.has(layer.id)) {
      added.push(copy(layer), ...companions.filter((c) => picked.has(c.id)).map(copy));
    }
  }
  const result = { config: null, cycle: [], conflicts: [], changes: [], cycling: false, error: null };
  if (!added.length) {
    result.error = "Choose at least one layer.";
    return result;
  }
  if (current.layers.length + added.length > MAX_LAYERS) {
    result.error = `A layout can have up to ${MAX_LAYERS} layers. Choose fewer or remove one first.`;
    return result;
  }

  const ids = new Set(current.layers.map((layer) => layer.id));
  const names = new Set(current.layers.map((layer) => layer.name));
  const renamed = new Map();
  for (const layer of added) {
    const id = uniqueName(layer.id, ids);
    ids.add(id);
    renamed.set(layer.id, id);
    layer.id = id;
    layer.name = uniqueName(layer.name, names, " ");
    names.add(layer.name);
  }
  for (const layer of added) {
    for (const [action, set, where] of controls(layer)) {
      if (!isLink(action)) {
        continue;
      }
      if (renamed.has(action.layer)) {
        action.layer = renamed.get(action.layer);
      } else {
        set(none());
        result.changes.push({ layer: layer.name, where, kind: "cleared", action });
      }
    }
  }

  const existing = copy(current.layers);
  const all = [...existing, ...added];
  const { plan, promoted } = cyclePlan(all);
  const stops = plan.flatMap((group) => group.stops);
  for (const layer of stops) {
    const action = layer.keys[LAYER_KEY];
    if (action.type !== "none" && !isLink(action)) {
      result.conflicts.push({ layer: layer.name, where: LAYER_KEY, action: copy(action) });
    }
  }

  let layers = all;
  result.cycling = cycle ?? result.conflicts.length === 0;
  if (result.cycling) {
    for (const { main, stops: group } of plan) {
      for (const layer of group.slice(1)) {
        fillFrom(layer, main);
      }
    }
    stops.forEach((layer, i) => {
      const before = layer.keys[LAYER_KEY];
      const target = stops[(i + 1) % stops.length].id;
      result.changes = result.changes.filter(
        (c) => !(c.kind === "cleared" && c.layer === layer.name && c.where === LAYER_KEY)
      );
      if (before.type === "df" && before.layer === target) {
        return;
      }
      if (isOverlay(before) && promoted.has(before.layer) && before.layer !== layer.id) {
        result.changes.push({ layer: layer.name, where: LAYER_KEY, kind: "promoted", action: before });
      }
      layer.keys[LAYER_KEY] = { type: "df", layer: target };
      relabel(layer, LAYER_KEY, "LAYR");
    });
    // A promoted layer is now a main layer, so toggling it makes no sense.
    for (const layer of all) {
      for (const [action, set, where] of controls(layer)) {
        if (isOverlay(action) && promoted.has(action.layer)) {
          set(none());
          result.changes.push({ layer: layer.name, where, kind: "cleared", action });
        }
      }
    }
    // Keep promoted layers ahead of the companions they can still open.
    layers = all.filter((layer) => !promoted.has(layer.id));
    for (const { main, stops: group } of plan) {
      layers.splice(layers.indexOf(main) + 1, 0, ...group.slice(1));
    }
    result.cycle = stops.map((layer) => layer.name);
  }

  for (const change of result.changes) {
    if (change.kind === "cleared" && typeof change.where === "number") {
      relabel(layers.find((layer) => layer.name === change.layer), change.where, "____");
    }
  }
  result.config = { ...copy(current), layers };
  result.firstAdded = layers.findIndex((layer) => layer.id === added[0].id);
  return result;
}

// Remove a layer and keep the rest of the cycle connected.
export function removeLayer(layers, id) {
  const removed = layers.find((layer) => layer.id === id);
  const rest = copy(layers.filter((layer) => layer.id !== id));
  const ids = new Set(rest.map((layer) => layer.id));
  const onward = removed.keys[LAYER_KEY];
  const fallback =
    onward.type === "df" && ids.has(onward.layer) ? onward.layer : rest[0].id;
  for (const layer of rest) {
    for (const [action, set] of controls(layer)) {
      if (!isLink(action) || action.layer !== id) {
        continue;
      }
      if (action.type === "df") {
        action.layer = fallback;
      } else {
        // Toggling the first layer would do nothing useful.
        set(none());
      }
    }
  }
  return rest;
}
