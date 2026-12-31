import {
  BOARD_SIZE,
  DEFAULT_CONFIG,
  ENCODER_BOX,
  KEY_SLOTS,
  OLED_BOX,
  OLED_HOUSING,
  PCB_OUTLINE,
} from "./default-config.js";
import { KEY_NAMES, MEDIA_NAMES } from "./keycodes.js";
import { MAX_LAYERS, removeLayer, uniqueName } from "./layers.js";
import { createLedPreview, ledForKey } from "./led-preview.js";
import { createLibrary } from "./library.js";
import { BoardLink } from "./protocol.js";
import { validateConfig } from "./schema.js";

const BRIGHTNESS_LEVELS = [0, 64, 128, 191, 255];

const link = new BoardLink();
let config = structuredClone(DEFAULT_CONFIG);
let layerIndex = 0;
let selected = { kind: "key", index: 0 };
let dirty = false;
let setTimer = null;

const els = {
  connection: document.getElementById("connection"),
  status: document.getElementById("status"),
  connect: document.getElementById("connect"),
  save: document.getElementById("save"),
  unlock: document.getElementById("unlock"),
  exportLayout: document.getElementById("export-layout"),
  importLayout: document.getElementById("import-layout"),
  importFile: document.getElementById("import-file"),
  tabs: document.getElementById("tabs"),
  pad: document.getElementById("pad"),
  editor: document.getElementById("editor"),
  addLayer: document.getElementById("add-layer"),
};

let unlocking = false;

// Extra detail shown after the connection state, such as errors or "Saved to pad".
function setStatus(text) {
  els.status.textContent = text;
}

function currentLayer() {
  return config.layers[layerIndex];
}

const SHORT = {
  SCAN_PREVIOUS_TRACK: "PREV",
  SCAN_NEXT_TRACK: "NEXT",
  PLAY_PAUSE: "PLAY",
  VOLUME_INCREMENT: "VOL+",
  VOLUME_DECREMENT: "VOL-",
  LEFT_SHIFT: "SFT",
  LEFT_CONTROL: "CTL",
  LEFT_ALT: "ALT",
  LEFT_GUI: "GUI",
  BACKSPACE: "BSPC",
  LEFT_ARROW: "LEFT",
  RIGHT_ARROW: "RGHT",
  PERIOD: ".",
  COMMA: ",",
  EQUALS: "=",
  MINUS: "-",
  SPACE: "SPC",
  volume_mod: "mod",
  fcpx: "FCPX",
  volume: "VOL",
};

function shortName(name) {
  return SHORT[name] || name;
}

function formatKeyAction(action) {
  if (action.steps) {
    return action.steps
      .map((step) =>
        step.delay_ms != null
          ? String(step.delay_ms)
          : (step.codes || []).join("+")
      )
      .join(",");
  }
  return (action.codes || []).join("+");
}

function parseKeyField(text) {
  const steps = [];
  for (const part of text.split(",")) {
    const token = part.trim();
    if (!token) {
      continue;
    }
    if (/^\d+$/.test(token)) {
      steps.push({ delay_ms: Number(token) });
    } else {
      steps.push({
        codes: token
          .split("+")
          .map((code) => code.trim())
          .filter(Boolean),
      });
    }
  }
  const chords = steps.filter((step) => step.codes);
  if (chords.length <= 1 && steps.every((step) => step.codes)) {
    return { type: "key", codes: chords[0] ? chords[0].codes : [] };
  }
  return { type: "key", steps };
}

function labelAction(action) {
  if (!action || action.type === "none") {
    return "—";
  }
  if (action.type === "key") {
    if (!action.steps) {
      return (action.codes || []).map(shortName).join("+");
    }
    const text = action.steps
      .map((step) =>
        step.delay_ms != null
          ? String(step.delay_ms)
          : (step.codes || []).map(shortName).join("+")
      )
      .join(",");
    return text.length > 8 ? text.slice(0, 7) + "…" : text;
  }
  if (action.type === "media") {
    return shortName(action.code);
  }
  if (action.type === "df") {
    return "DF " + shortName(action.layer);
  }
  if (action.type === "tg") {
    return "TG " + shortName(action.layer);
  }
  if (action.type === "mo") {
    return "MO " + shortName(action.layer);
  }
  if (action.type === "led_brightness") {
    return action.delta > 0 ? "BRI+" : "BRI-";
  }
  if (action.type === "led_anim" || action.type === "led_hue") {
    return "ANIM";
  }
  if (action.type === "led_toggle") {
    return "UGLOW";
  }
  if (action.type === "game_snake") {
    return "SNAKE";
  }
  if (action.type === "mouse_jiggle") {
    return "JIGGLE";
  }
  if (action.type === "text") {
    const text = action.text || "";
    if (!text) {
      return "TEXT";
    }
    return text.length > 8 ? text.slice(0, 7) + "…" : text;
  }
  return action.type;
}

function rgbToHex(rgb) {
  return (
    "#" +
    (rgb || [0, 0, 0])
      .map((part) => part.toString(16).padStart(2, "0"))
      .join("")
  );
}

function hexToRgb(hex) {
  const value = hex.replace("#", "");
  return [
    parseInt(value.slice(0, 2), 16),
    parseInt(value.slice(2, 4), 16),
    parseInt(value.slice(4, 6), 16),
  ];
}

function markDirty() {
  dirty = true;
  ledPreview.refresh();
  if (!link.connected) {
    return;
  }
  clearTimeout(setTimer);
  setTimer = setTimeout(pushLive, 180);
}

async function pushLive() {
  if (!link.connected) {
    return;
  }
  try {
    const reply = await link.set(config);
    if (!reply.ok) {
      setStatus("Board rejected config: " + reply.error);
      return;
    }
    setStatus("Live on pad (not saved)");
  } catch (error) {
    setStatus(error.message);
  }
}

function renderTabs() {
  els.tabs.innerHTML = "";
  config.layers.forEach((layer, index) => {
    const button = document.createElement("button");
    button.textContent = layer.name;
    button.className = index === layerIndex ? "active" : "";
    button.onclick = () => {
      layerIndex = index;
      render();
    };
    els.tabs.appendChild(button);
  });
}

function placeOnBoard(node, [left, top, width, height]) {
  const [boardWidth, boardHeight] = BOARD_SIZE;
  node.style.left = (left / boardWidth) * 100 + "%";
  node.style.top = (top / boardHeight) * 100 + "%";
  node.style.width = (width / boardWidth) * 100 + "%";
  node.style.height = (height / boardHeight) * 100 + "%";
}

const capLights = [];

function boardControl(name, shape, box, target) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "key" + (shape ? " " + shape : "");
  placeOnBoard(button, box);
  const led = target.kind === "key" ? ledForKey(target.index) : null;
  if (led !== null) {
    button.classList.add("cap");
    const body = document.createElement("i");
    body.className = "cap-body";
    const light = document.createElement("i");
    light.className = "cap-light";
    body.appendChild(light);
    button.appendChild(body);
    capLights[led] = light;
  }
  const label = document.createElement("span");
  button.appendChild(label);
  button.onclick = () => {
    selected = target;
    if (led !== null) {
      ledPreview.hit(led);
    }
    render();
  };
  els.pad.appendChild(button);
  return { button, label, name, target };
}

// Built once so the image and keyboard focus survive redraws.
const padControls = [
  boardControl("Encoder", "knob-turn", ENCODER_BOX, { kind: "encoder" }),
  ...KEY_SLOTS.map((slot) =>
    boardControl(slot.label, slot.shape, slot.box, { kind: "key", index: slot.id })
  ),
];

const SVG_NS = "http://www.w3.org/2000/svg";

// Glow outside the circuit board edge, masked off the board and past the OLED holder.
function createUnderglow() {
  const [width, height] = BOARD_SIZE;
  const { left, top, right, bottom, radius: r } = PCB_OUTLINE;
  const oled = OLED_HOUSING;
  const edge =
    `M${oled.left + 60} ${top} H${left + r} A${r} ${r} 0 0 0 ${left} ${top + r} ` +
    `V${bottom - r} A${r} ${r} 0 0 0 ${left + r} ${bottom} ` +
    `H${right - r} A${r} ${r} 0 0 0 ${right} ${bottom - r} V${oled.bottom - 60}`;
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", "underglow");
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = `
    <defs>
      <filter id="glow-wide" filterUnits="userSpaceOnUse" x="0" y="0" width="${width}" height="${height}">
        <feGaussianBlur stdDeviation="12" />
      </filter>
      <filter id="glow-near" filterUnits="userSpaceOnUse" x="0" y="0" width="${width}" height="${height}">
        <feGaussianBlur stdDeviation="5" />
      </filter>
      <mask id="glow-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="${width}" height="${height}">
        <rect width="${width}" height="${height}" fill="#fff" />
        <rect x="${left}" y="${top}" width="${right - left}" height="${bottom - top}" rx="${r}" fill="#000" />
        <rect x="${oled.left}" y="0" width="${width - oled.left}" height="${oled.bottom}" fill="#000" />
      </mask>
    </defs>
    <g mask="url(#glow-mask)" opacity="0.55">
      <g class="underglow-light" fill="none">
        <path d="${edge}" style="stroke: var(--led)" stroke-width="28" filter="url(#glow-wide)" />
        <path d="${edge}" style="stroke: var(--led)" stroke-width="12" filter="url(#glow-near)" />
        <path d="${edge}" style="stroke: var(--led-core)" stroke-width="4" opacity="0.5" filter="url(#glow-near)" />
      </g>
    </g>`;
  els.pad.insertBefore(svg, els.pad.querySelector(".key"));
  return svg.querySelector(".underglow-light");
}

const ledPreview = createLedPreview(capLights, createUnderglow(), () => ({
  config,
  layer: currentLayer(),
}));

const oledScreen = document.createElementNS(SVG_NS, "svg");
oledScreen.setAttribute("class", "oled-screen");
oledScreen.setAttribute("viewBox", "0 0 128 64");
oledScreen.setAttribute("role", "img");
placeOnBoard(oledScreen, OLED_BOX);
const oledLines = [0, 1, 2, 3].map((row) => {
  const line = document.createElementNS(SVG_NS, "text");
  line.setAttribute("x", "0");
  line.setAttribute("y", String(row * 16 + 9.5));
  oledScreen.appendChild(line);
  return line;
});
els.pad.appendChild(oledScreen);

const OLED_ROWS = 4;
const OLED_COLS = 21;

// Same row choice as _oled_rows() in firmware/kb2040/runtime.py.
function oledRows(oled) {
  const lines = Array.isArray(oled) ? oled.map((line) => String(line || "")) : [];
  const rows =
    lines.length >= 7
      ? [lines[0], lines[2], lines[4], lines[6]]
      : lines.filter((line) => line !== "");
  return [0, 1, 2, 3].map((row) =>
    Array.from(rows[row] || "").slice(0, OLED_COLS).join("")
  );
}

// The firmware shows lines 1, 3, 5, and 7 of a seven-line list.
function oledStored(rows) {
  return [rows[0], "", rows[1], "", rows[2], "", rows[3]];
}

function oledChars(text) {
  return Array.from(text.replace(/\t/g, " ").replace(/[\r\u0000-\u0009\u000b-\u001f\u007f]/g, ""));
}

// Editor that holds exactly the four 21-character rows the OLED shows.
function oledEditor(stored, onChange) {
  const box = document.createElement("textarea");
  box.className = "oled-text";
  box.cols = OLED_COLS;
  box.rows = OLED_ROWS;
  box.wrap = "off";
  box.spellcheck = false;
  box.setAttribute("autocapitalize", "off");
  box.setAttribute("autocomplete", "off");
  let rows = oledRows(stored);
  box.value = rows.join("\n");

  const locate = (offset) => {
    const before = box.value.slice(0, offset).split("\n");
    return { row: before.length - 1, col: Array.from(before[before.length - 1]).length };
  };
  const place = (row, col) => {
    let offset = Array.from(rows[row]).slice(0, col).join("").length;
    for (let i = 0; i < row; i++) {
      offset += rows[i].length + 1;
    }
    box.setSelectionRange(offset, offset);
    box.scrollLeft = 0;
    box.scrollTop = 0;
  };
  const commit = (next, row, col) => {
    const value = next.join("\n");
    const changed = value !== rows.join("\n");
    rows = next;
    if (box.value !== value) {
      box.value = value;
    }
    place(row, col);
    if (changed) {
      onChange(oledStored(rows));
    }
  };

  // Remove the selection, keeping four rows. Returns the rows and caret.
  const cut = () => {
    const start = locate(box.selectionStart);
    const end = locate(box.selectionEnd);
    const next = rows.map((line) => Array.from(line));
    if (start.row === end.row) {
      next[start.row].splice(start.col, end.col - start.col);
    } else {
      const head = next[start.row].slice(0, start.col);
      const tail = next[end.row].slice(end.col);
      for (let i = start.row; i <= end.row; i++) {
        next[i] = [];
      }
      if (head.length + tail.length <= OLED_COLS) {
        next[start.row] = head.concat(tail);
      } else {
        next[start.row] = head;
        next[end.row] = tail;
      }
    }
    return { next, row: start.row, col: start.col };
  };
  const done = (next, row, col) =>
    commit(next.map((line) => line.join("")), row, col);

  const insert = (text) => {
    const state = cut();
    const next = state.next;
    let { row, col } = state;
    let lines = text.replace(/\r\n?/g, "\n").split("\n");
    if (lines.length > 1 && lines[lines.length - 1] === "") {
      lines.pop();
    }
    // Accept the old seven-line layout with blank spacer lines.
    if (lines.length === 7 && [1, 3, 5].every((i) => lines[i] === "")) {
      lines = [lines[0], lines[2], lines[4], lines[6]];
    }
    const first = row;
    lines.forEach((line, index) => {
      const target = first + index;
      if (target >= OLED_ROWS) {
        return;
      }
      const chars = oledChars(line);
      if (index === 0) {
        const fit = chars.slice(0, Math.max(0, OLED_COLS - next[target].length));
        next[target].splice(col, 0, ...fit);
        col += fit.length;
      } else {
        next[target] = chars.slice(0, OLED_COLS);
        row = target;
        col = next[target].length;
      }
    });
    done(next, row, col);
  };

  const newline = () => {
    const { next, row, col } = cut();
    if (row === OLED_ROWS - 1) {
      done(next, row, col);
      return;
    }
    const free = next.findIndex((line, i) => i > row && line.length === 0);
    if (free > row) {
      const tail = next[row].splice(col);
      next.splice(free, 1);
      next.splice(row + 1, 0, tail);
      done(next, row + 1, 0);
      return;
    }
    done(next, row + 1, 0);
  };

  const join = (row) => {
    const next = rows.map((line) => Array.from(line));
    const col = next[row - 1].length;
    if (col + next[row].length > OLED_COLS) {
      place(row - 1, col);
      return;
    }
    next[row - 1] = next[row - 1].concat(next[row]);
    next.splice(row, 1);
    next.push([]);
    done(next, row - 1, col);
  };

  box.addEventListener("beforeinput", (event) => {
    const type = event.inputType;
    if (event.isComposing || type === "insertCompositionText") {
      return;
    }
    const ranged = box.selectionStart !== box.selectionEnd;
    if (type === "insertLineBreak" || type === "insertParagraph") {
      event.preventDefault();
      newline();
    } else if (type === "insertText" || type === "insertReplacementText") {
      const text = event.data ?? (event.dataTransfer && event.dataTransfer.getData("text/plain"));
      if (text == null) {
        return;
      }
      if (type === "insertReplacementText") {
        return;
      }
      const start = locate(box.selectionStart);
      const end = locate(box.selectionEnd);
      const chars = oledChars(text);
      const used = Array.from(rows[start.row]).length - (end.col - start.col);
      if (
        start.row === end.row &&
        !text.includes("\n") &&
        chars.join("") === text &&
        used + chars.length <= OLED_COLS
      ) {
        return; // Fits, so let the browser insert it and keep undo working.
      }
      event.preventDefault();
      insert(text);
    } else if (type.startsWith("delete")) {
      if (ranged) {
        event.preventDefault();
        const { next, row, col } = cut();
        done(next, row, col);
        return;
      }
      const { row, col } = locate(box.selectionStart);
      const length = Array.from(rows[row]).length;
      if (type.includes("Backward") && col === 0) {
        event.preventDefault();
        if (row > 0) {
          join(row);
        }
      } else if (type.includes("Forward") && col === length) {
        event.preventDefault();
        if (row < OLED_ROWS - 1) {
          join(row + 1);
        }
      }
    } else if (type === "insertFromDrop") {
      event.preventDefault();
    }
  });

  box.addEventListener("paste", (event) => {
    event.preventDefault();
    insert(event.clipboardData.getData("text/plain"));
  });

  // Fallback for edits the browser applies directly, such as IME input.
  const settle = () => {
    const caret = locate(box.selectionEnd);
    const clean = box.value.split("\n");
    if (
      clean.length === OLED_ROWS &&
      clean.every((line) => {
        const chars = oledChars(line);
        return chars.length <= OLED_COLS && chars.join("") === line;
      })
    ) {
      const changed = box.value !== rows.join("\n");
      rows = clean;
      box.scrollLeft = 0;
      if (changed) {
        onChange(oledStored(rows));
      }
      return;
    }
    const lines = box.value.split("\n");
    const next = [0, 1, 2, 3].map((i) =>
      oledChars(lines[i] || "").slice(0, OLED_COLS).join("")
    );
    const row = Math.min(caret.row, OLED_ROWS - 1);
    commit(next, row, Math.min(caret.col, Array.from(next[row]).length));
  };
  box.addEventListener("input", (event) => {
    if (!event.isComposing) {
      settle();
    }
  });
  box.addEventListener("compositionend", settle);
  return box;
}

function renderOled() {
  const rows = oledRows(currentLayer().oled);
  rows.forEach((text, row) => {
    const line = oledLines[row];
    // SVG drops plain spaces; keep them so columns line up like the OLED.
    line.textContent = text.replace(/ /g, "\u00a0");
    const count = Array.from(text).length;
    if (count) {
      line.setAttribute("textLength", String(count * 6));
      line.setAttribute("lengthAdjust", "spacingAndGlyphs");
    } else {
      line.removeAttribute("textLength");
    }
  });
  oledScreen.setAttribute(
    "aria-label",
    "OLED: " + (rows.map((text) => text.trim()).filter(Boolean).join(", ") || "blank")
  );
}

function renderPad() {
  const layer = currentLayer();
  padControls.forEach(({ button, label, name, target }) => {
    const text =
      target.kind === "encoder"
        ? labelAction(layer.encoder.ccw) + " / " + labelAction(layer.encoder.cw)
        : labelAction(layer.keys[target.index]);
    const on = selected.kind === target.kind && selected.index === target.index;
    label.textContent = text;
    button.title = name + ": " + text;
    button.setAttribute("aria-label", name + " " + text);
    button.setAttribute("aria-pressed", String(on));
    button.classList.toggle("selected", on);
  });
  renderOled();
  ledPreview.refresh();
}

function select(id, options, value) {
  const node = document.createElement("select");
  node.id = id;
  for (const option of options) {
    const item = document.createElement("option");
    item.value = option;
    item.textContent = option;
    if (option === value) {
      item.selected = true;
    }
    node.appendChild(item);
  }
  return node;
}

function actionEditor(action, onChange) {
  const wrap = document.createElement("div");
  const type = select(
    "type",
    [
      "none",
      "key",
      "media",
      "df",
      "tg",
      "mo",
      "led_brightness",
      "led_anim",
      "led_toggle",
      "game_snake",
      "mouse_jiggle",
      "text",
    ],
    action.type || "none"
  );
  wrap.appendChild(labeled("Type", type));
  type.onchange = () => onChange(blankAction(type.value, action));

  if (action.type === "key") {
    const codes = document.createElement("input");
    codes.value = formatKeyAction(action);
    codes.placeholder = "LEFT_GUI+C,20,LEFT_GUI+V";
    wrap.appendChild(labeled("Keycodes (+ chord, comma sequence)", codes));
    const hint = document.createElement("select");
    hint.appendChild(new Option("Insert keycode…", ""));
    KEY_NAMES.forEach((name) => hint.appendChild(new Option(name, name)));
    hint.onchange = () => {
      if (!hint.value) {
        return;
      }
      const current = codes.value.trim();
      if (!current || current.endsWith(",") || current.endsWith("+")) {
        codes.value = current + hint.value;
      } else {
        codes.value = current + "+" + hint.value;
      }
      codes.onchange();
    };
    wrap.appendChild(labeled("Add", hint));
    codes.onchange = () => {
      onChange(parseKeyField(codes.value));
    };
  }
  if (action.type === "media") {
    const media = select("media", MEDIA_NAMES, action.code || "PLAY_PAUSE");
    wrap.appendChild(labeled("Media", media));
    media.onchange = () => onChange({ type: "media", code: media.value });
  }
  if (action.type === "df" || action.type === "tg" || action.type === "mo") {
    const layers = config.layers.map((layer) => layer.id);
    const target = select("layer", layers, action.layer || layers[0]);
    wrap.appendChild(labeled("Layer", target));
    target.onchange = () =>
      onChange({ type: action.type, layer: target.value });
  }
  if (action.type === "led_brightness") {
    const delta = document.createElement("input");
    delta.type = "number";
    delta.value = String(action.delta || 20);
    wrap.appendChild(labeled("Delta", delta));
    delta.onchange = () =>
      onChange({ type: "led_brightness", delta: Number(delta.value) });
  }
  if (action.type === "text") {
    const text = document.createElement("input");
    text.value = action.text || "";
    text.placeholder = "HI, there I'm Jeremy";
    text.maxLength = 128;
    wrap.appendChild(labeled("Text", text));
    text.onchange = () => onChange({ type: "text", text: text.value.slice(0, 128) });
  }
  return wrap;
}

function labeled(text, control) {
  const field = document.createElement("div");
  field.className = "field";
  const label = document.createElement("label");
  label.textContent = text;
  field.appendChild(label);
  field.appendChild(control);
  return field;
}

function blankAction(type, previous) {
  if (type === "key") {
    if (Array.isArray(previous.steps)) {
      return { type, steps: previous.steps };
    }
    return { type, codes: Array.isArray(previous.codes) ? previous.codes : [] };
  }
  if (type === "media") {
    return { type, code: previous.code || "PLAY_PAUSE" };
  }
  if (type === "df" || type === "tg" || type === "mo") {
    return { type, layer: previous.layer || config.layers[0].id };
  }
  if (type === "led_brightness") {
    return { type, delta: previous.delta || 20 };
  }
  if (type === "text") {
    return { type, text: typeof previous.text === "string" ? previous.text : "" };
  }
  return { type };
}

function renderEditor() {
  const layer = currentLayer();
  els.editor.innerHTML = "";

  const name = document.createElement("input");
  name.value = layer.name;
  name.oninput = () => {
    layer.name = name.value;
    renderTabs();
    markDirty();
  };
  els.editor.appendChild(labeled("Layer name", name));

  const color = document.createElement("input");
  color.type = "color";
  color.value = rgbToHex(layer.underglow);
  color.oninput = () => {
    layer.underglow = hexToRgb(color.value);
    markDirty();
  };
  els.editor.appendChild(labeled("LED color", color));

  const oled = oledEditor(layer.oled, (lines) => {
    layer.oled = lines;
    renderOled();
    markDirty();
  });
  els.editor.appendChild(labeled("OLED labels", oled));

  if (selected.kind === "key") {
    const heading = document.createElement("h3");
    heading.textContent = "Key " + selected.index;
    els.editor.appendChild(heading);
    els.editor.appendChild(
      actionEditor(layer.keys[selected.index], (next) => {
        layer.keys[selected.index] = next;
        markDirty();
        renderPad();
        renderEditor();
      })
    );
  } else {
    const heading = document.createElement("h3");
    heading.textContent = "Encoder";
    els.editor.appendChild(heading);
    els.editor.appendChild(document.createTextNode("Counter-clockwise"));
    els.editor.appendChild(
      actionEditor(layer.encoder.ccw, (next) => {
        layer.encoder.ccw = next;
        markDirty();
        renderPad();
        renderEditor();
      })
    );
    els.editor.appendChild(document.createTextNode("Clockwise"));
    els.editor.appendChild(
      actionEditor(layer.encoder.cw, (next) => {
        layer.encoder.cw = next;
        markDirty();
        renderPad();
        renderEditor();
      })
    );
  }

  const remove = document.createElement("button");
  remove.textContent = "Remove this layer";
  remove.disabled = config.layers.length < 2;
  remove.onclick = () => {
    config.layers = removeLayer(config.layers, config.layers[layerIndex].id);
    layerIndex = Math.max(0, layerIndex - 1);
    markDirty();
    render();
  };
  els.editor.appendChild(remove);

  const sleep = document.createElement("input");
  sleep.type = "number";
  sleep.min = "0";
  sleep.max = "1440";
  sleep.step = "1";
  sleep.value = String(config.sleep_minutes ?? 10);
  sleep.title = "0 disables sleep";
  sleep.onchange = () => {
    config.sleep_minutes = Math.max(0, Math.min(1440, parseInt(sleep.value, 10) || 0));
    markDirty();
  };
  els.editor.appendChild(labeled("Sleep after (minutes, 0 = never)", sleep));

  const anim = document.createElement("select");
  for (const mode of ["solid", "breathe", "heatmap", "chase"]) {
    const option = document.createElement("option");
    option.value = mode;
    option.textContent = mode;
    if (mode === (config.led_anim || "solid")) {
      option.selected = true;
    }
    anim.appendChild(option);
  }
  anim.onchange = () => {
    config.led_anim = anim.value;
    markDirty();
  };
  els.editor.appendChild(labeled("Animation", anim));

  const brightness = document.createElement("select");
  let nearest = 0;
  let nearestDist = 256;
  const currentBri = config.brightness ?? 191;
  BRIGHTNESS_LEVELS.forEach((level, index) => {
    const dist = Math.abs(level - currentBri);
    if (dist < nearestDist) {
      nearestDist = dist;
      nearest = index;
    }
    const option = document.createElement("option");
    option.value = String(level);
    option.textContent = ["0%", "25%", "50%", "75%", "100%"][index];
    brightness.appendChild(option);
  });
  brightness.value = String(BRIGHTNESS_LEVELS[nearest]);
  brightness.onchange = () => {
    config.brightness = Number(brightness.value);
    markDirty();
  };
  els.editor.appendChild(labeled("LED brightness", brightness));

  const oledType = document.createElement("select");
  for (const [value, text] of [["ssd1306", "SSD1306"], ["ch1116", "CH1116"]]) {
    const option = document.createElement("option");
    option.value = value;
    option.textContent = text;
    oledType.appendChild(option);
  }
  oledType.value = config.oled_type === "ch1116" ? "ch1116" : "ssd1306";
  oledType.onchange = () => {
    config.oled_type = oledType.value;
    markDirty();
  };
  els.editor.appendChild(labeled("OLED", oledType));

  const oledBrightness = document.createElement("select");
  let nearestOled = 0;
  let nearestOledDist = 256;
  const currentOled = config.oled_brightness ?? 255;
  BRIGHTNESS_LEVELS.forEach((level, index) => {
    const dist = Math.abs(level - currentOled);
    if (dist < nearestOledDist) {
      nearestOledDist = dist;
      nearestOled = index;
    }
    const option = document.createElement("option");
    option.value = String(level);
    option.textContent = ["0%", "25%", "50%", "75%", "100%"][index];
    oledBrightness.appendChild(option);
  });
  oledBrightness.value = String(BRIGHTNESS_LEVELS[nearestOled]);
  oledBrightness.onchange = () => {
    config.oled_brightness = Number(oledBrightness.value);
    markDirty();
  };
  els.editor.appendChild(labeled("OLED brightness", oledBrightness));

  const splash = oledEditor(splashLines(config), (lines) => {
    config.oled_splash = lines;
    markDirty();
  });
  els.editor.appendChild(labeled("OLED splash", splash));
}

function render() {
  const connected = link.connected;
  els.save.disabled = !connected;
  els.unlock.disabled = !connected;
  els.connect.textContent = connected ? "Disconnect" : "Connect";
  els.connection.textContent = connected ? "Connected" : "Not Connected";
  renderTabs();
  renderPad();
  renderEditor();
}

els.connect.onclick = async () => {
  if (link.connected) {
    await link.disconnect();
    setStatus("");
    render();
    return;
  }
  unlocking = false;
  try {
    await link.connect();
    const hello = await link.hello();
    if (!hello.ok) {
      throw new Error("not a JC Pro Macro data port");
    }
    const got = await link.get();
    if (!got.ok || !got.config) {
      throw new Error(got.error || "get failed");
    }
    config = normalizeConfig(got.config);
    layerIndex = 0;
    dirty = false;
    setStatus("");
    render();
  } catch (error) {
    try {
      await link.disconnect();
    } catch {
      /* ignore */
    }
    setStatus(error.message);
    render();
  }
};

els.save.onclick = async () => {
  try {
    const live = await link.set(config);
    if (!live.ok) {
      throw new Error(live.error);
    }
    const saved = await link.save();
    if (!saved.ok) {
      throw new Error(saved.error);
    }
    dirty = false;
    setStatus("Saved to pad");
  } catch (error) {
    setStatus(error.message);
  }
};

els.unlock.onclick = async () => {
  try {
    unlocking = true;
    await link.unlock();
    setStatus("Drive unlocked; board is rebooting");
  } catch (error) {
    unlocking = false;
    setStatus(error.message);
  }
};

function knownSets() {
  return {
    keys: new Set(KEY_NAMES),
    media: new Set(MEDIA_NAMES),
  };
}

const DEFAULT_SPLASH = ["", "", "    CONFIGURE VIA", "", "      JCPM2.COM", "", ""];
const FACTORY_SPLASH_TEXTS = ["CONFIGURE VIA\nJCPM2.COM", "CONFIGURE\nJCPM2.COM"];

function splashVisibleText(lines) {
  const rows = lines.length >= 7 ? [lines[0], lines[2], lines[4], lines[6]] : lines;
  return rows
    .map((line) => (typeof line === "string" ? line.trim() : ""))
    .filter(Boolean)
    .join("\n");
}

function splashLines(next) {
  const raw = next.oled_splash;
  if (raw === false) {
    return ["", "", "", "", "", "", ""];
  }
  if (Array.isArray(raw)) {
    const lines = raw.map((line) => (typeof line === "string" ? line : ""));
    if (FACTORY_SPLASH_TEXTS.includes(splashVisibleText(lines))) {
      return DEFAULT_SPLASH.slice();
    }
    return lines;
  }
  return DEFAULT_SPLASH.slice();
}

function normalizeConfig(next) {
  if (!next.led_anim) {
    next.led_anim = "solid";
  }
  if (next.oled_type !== "ch1116") {
    next.oled_type = "ssd1306";
  }
  next.oled_splash = splashLines(next);
  for (const layer of next.layers) {
    const actions = [...layer.keys, layer.encoder.ccw, layer.encoder.cw];
    for (const action of actions) {
      if (action.type === "led_hue") {
        action.type = "led_anim";
      }
    }
  }
  return next;
}

els.exportLayout.onclick = () => {
  const blob = new Blob([JSON.stringify(config, null, 2) + "\n"], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "jcpm2-layout.json";
  link.click();
  URL.revokeObjectURL(url);
  setStatus("Exported layout");
};

els.importLayout.onclick = () => {
  els.importFile.value = "";
  els.importFile.click();
};

// Validate and replace the whole layout. Returns an error, or null on success.
function loadLayout(next, message) {
  const { keys, media } = knownSets();
  const error = validateConfig(next, keys, media);
  if (error) {
    return error;
  }
  config = normalizeConfig(next);
  layerIndex = 0;
  selected = { kind: "key", index: 0 };
  markDirty();
  render();
  if (!link.connected) {
    setStatus(message);
  }
  return null;
}

function checkLayout(next) {
  const { keys, media } = knownSets();
  return validateConfig(next, keys, media);
}

const openLibrary = createLibrary({
  isConnected: () => link.connected,
  getConfig: () => config,
  validate: checkLayout,
  describe: (action) => (action.type === "text" ? `"${action.text}"` : labelAction(action)),
  onAdd: (next, index, entry) => {
    const error = checkLayout(next);
    if (error) {
      return error;
    }
    config = normalizeConfig(next);
    layerIndex = index;
    selected = { kind: "key", index: 0 };
    markDirty();
    render();
    if (!link.connected) {
      setStatus("Added layers from " + entry.name);
    }
    return null;
  },
  onLoad: (next, entry) => {
    if (next && typeof next === "object" && !Array.isArray(next)) {
      // The OLED type belongs to the user's hardware.
      next.oled_type = config.oled_type === "ch1116" ? "ch1116" : "ssd1306";
    }
    return loadLayout(next, "Loaded " + entry.name);
  },
});
document.getElementById("library").onclick = () => openLibrary();

els.importFile.onchange = () => {
  const file = els.importFile.files && els.importFile.files[0];
  if (!file) {
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    let parsed;
    try {
      parsed = JSON.parse(String(reader.result));
    } catch {
      setStatus("Import is not JSON");
      return;
    }
    const error = loadLayout(parsed, "Imported layout");
    if (error) {
      setStatus("Import rejected: " + error);
    }
  };
  reader.onerror = () => setStatus("Could not read the layout file");
  reader.readAsText(file);
};

const layerMenu = document.getElementById("layer-menu");

function showLayerMenu(open) {
  layerMenu.hidden = !open;
  els.addLayer.setAttribute("aria-expanded", String(open));
  if (open) {
    // Open toward whichever side has room.
    const row = els.addLayer.closest(".actions").getBoundingClientRect();
    const box = els.addLayer.getBoundingClientRect();
    layerMenu.classList.toggle("align-left", box.left + layerMenu.offsetWidth <= row.right);
  }
}

els.addLayer.onclick = () => showLayerMenu(layerMenu.hidden);
document.addEventListener("click", (event) => {
  if (!event.target.closest(".layer-menu")) {
    showLayerMenu(false);
  }
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !layerMenu.hidden) {
    showLayerMenu(false);
    els.addLayer.focus();
  }
});

document.getElementById("add-from-library").onclick = () => {
  showLayerMenu(false);
  els.addLayer.focus();
  openLibrary({ onlyAdd: true });
};

document.getElementById("add-blank").onclick = () => {
  showLayerMenu(false);
  if (config.layers.length >= MAX_LAYERS) {
    setStatus(`A layout can have up to ${MAX_LAYERS} layers`);
    return;
  }
  const ids = new Set(config.layers.map((layer) => layer.id));
  let number = config.layers.length + 1;
  while (ids.has("layer_" + number)) {
    number++;
  }
  const id = "layer_" + number;
  const none = { type: "none" };
  config.layers.push({
    id,
    name: uniqueName("Layer " + number, new Set(config.layers.map((layer) => layer.name)), " "),
    oled: [id.toUpperCase(), "", "", "", "", "", ""],
    underglow: [40, 40, 40],
    keys: Array.from({ length: 10 }, () => ({ ...none })),
    encoder: { ccw: { ...none }, cw: { ...none } },
  });
  layerIndex = config.layers.length - 1;
  markDirty();
  render();
};

link.onDisconnected = () => {
  if (!unlocking) {
    setStatus("");
  }
  render();
};

if (!("serial" in navigator)) {
  setStatus("Open this page in Chrome or Edge to talk to the pad.");
  els.connect.disabled = true;
}

render();
