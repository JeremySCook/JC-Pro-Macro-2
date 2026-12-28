// Keep in step with firmware/kb2040/schema.py and hid_map.py.

const SCHEMA_VERSION = 1;
const KEY_COUNT = 10;
const TEXT_MAX = 128;
const KEY_STEP_MAX = 16;
const DELAY_MS_MAX = 1000;
const ACTION_TYPES = new Set([
  "none",
  "key",
  "media",
  "df",
  "tg",
  "mo",
  "led_brightness",
  "led_hue",
  "led_anim",
  "led_toggle",
  "game_snake",
  "mouse_jiggle",
  "text",
]);
const ANIM_MODES = new Set(["solid", "breathe", "heatmap", "chase"]);
const OLED_TYPES = new Set(["ssd1306", "ch1116"]);

function isText(value) {
  return typeof value === "string" && value !== "";
}

function isInt(value) {
  return Number.isInteger(value);
}

function colorOk(value) {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every((part) => isInt(part) && part >= 0 && part <= 255)
  );
}

function keyCodes(codes, knownKeys) {
  if (!Array.isArray(codes) || codes.length === 0) {
    return "key step needs codes";
  }
  for (const code of codes) {
    if (!isText(code)) {
      return "keycode must be a string";
    }
    if (knownKeys && !knownKeys.has(code)) {
      return "unknown keycode";
    }
  }
  return null;
}

function keySteps(steps, knownKeys) {
  if (!Array.isArray(steps)) {
    return "key steps must be a list";
  }
  let keyCount = 0;
  let previousDelay = true;
  for (const step of steps) {
    if (!step || typeof step !== "object" || Array.isArray(step)) {
      return "key step must be an object";
    }
    if ("delay_ms" in step) {
      if ("codes" in step) {
        return "key step must be codes or delay";
      }
      const delay = step.delay_ms;
      if (!isInt(delay) || delay < 0 || delay > DELAY_MS_MAX) {
        return "delay_ms out of range";
      }
      if (previousDelay) {
        return "delay_ms must sit between key steps";
      }
      previousDelay = true;
      continue;
    }
    const err = keyCodes(step.codes, knownKeys);
    if (err) {
      return err;
    }
    keyCount += 1;
    previousDelay = false;
  }
  if (keyCount < 2) {
    return "key sequence needs at least two steps";
  }
  if (previousDelay) {
    return "delay_ms must sit between key steps";
  }
  if (keyCount > KEY_STEP_MAX) {
    return "key sequence longer than 16";
  }
  return null;
}

function actionError(value, layerIds, knownKeys, knownMedia) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return "action is not an object";
  }
  const kind = value.type;
  if (!ACTION_TYPES.has(kind)) {
    return "unknown action type";
  }
  if (kind === "key") {
    if ("steps" in value) {
      if ("codes" in value) {
        return "key action needs codes or steps";
      }
      return keySteps(value.steps, knownKeys);
    }
    if (!Array.isArray(value.codes)) {
      return "key action needs codes";
    }
    for (const code of value.codes) {
      if (!isText(code)) {
        return "keycode must be a string";
      }
      if (knownKeys && !knownKeys.has(code)) {
        return "unknown keycode";
      }
    }
  } else if (kind === "media") {
    if (!isText(value.code)) {
      return "media action needs code";
    }
    if (knownMedia && !knownMedia.has(value.code)) {
      return "unknown media code";
    }
  } else if (kind === "df" || kind === "tg" || kind === "mo") {
    if (!isText(value.layer)) {
      return "layer action needs layer id";
    }
    if (layerIds && !layerIds.has(value.layer)) {
      return "layer id not found";
    }
  } else if (kind === "led_brightness") {
    if (!isInt(value.delta)) {
      return "led_brightness needs integer delta";
    }
  } else if (kind === "text") {
    if (typeof value.text !== "string") {
      return "text action needs text";
    }
    if (value.text.length > TEXT_MAX) {
      return "text longer than 128";
    }
  }
  return null;
}

export function validateConfig(config, knownKeys, knownMedia) {
  if (!config || typeof config !== "object" || Array.isArray(config)) {
    return "config must be an object";
  }
  if (config.version !== SCHEMA_VERSION) {
    return "unsupported config version";
  }
  const brightness = config.brightness ?? 180;
  if (!isInt(brightness) || brightness < 0 || brightness > 255) {
    return "brightness out of range";
  }
  if ("leds_on" in config && typeof config.leds_on !== "boolean") {
    return "leds_on must be boolean";
  }
  if ("sleep_minutes" in config) {
    const sleep = config.sleep_minutes;
    if (!isInt(sleep) || sleep < 0 || sleep > 1440) {
      return "sleep_minutes must be 0-1440";
    }
  }
  if ("led_anim" in config && !ANIM_MODES.has(config.led_anim)) {
    return "led_anim must be solid, breathe, heatmap, or chase";
  }
  if ("oled_type" in config && !OLED_TYPES.has(config.oled_type)) {
    return "oled_type must be ssd1306 or ch1116";
  }
  if ("oled_brightness" in config) {
    const level = config.oled_brightness;
    if (!isInt(level) || level < 0 || level > 255) {
      return "oled_brightness out of range";
    }
  }
  if ("oled_splash" in config) {
    const splash = config.oled_splash;
    if (typeof splash !== "boolean") {
      if (!Array.isArray(splash)) {
        return "oled_splash must be a list of strings";
      }
      for (const line of splash) {
        if (typeof line !== "string") {
          return "oled_splash line must be a string";
        }
      }
    }
  }
  const layers = config.layers;
  if (!Array.isArray(layers) || layers.length === 0) {
    return "config needs at least one layer";
  }
  const ids = [];
  for (const layer of layers) {
    if (!layer || typeof layer !== "object" || Array.isArray(layer)) {
      return "layer must be an object";
    }
    if (!isText(layer.id)) {
      return "layer needs id";
    }
    if (ids.includes(layer.id)) {
      return "duplicate layer id";
    }
    ids.push(layer.id);
    if (!isText(layer.name)) {
      return "layer needs name";
    }
    if (!Array.isArray(layer.oled)) {
      return "layer oled must be a list of strings";
    }
    for (const line of layer.oled) {
      if (typeof line !== "string") {
        return "oled line must be a string";
      }
    }
    const underglow = layer.underglow ?? [0, 0, 0];
    if (!colorOk(underglow)) {
      return "underglow must be [r,g,b]";
    }
    if (!Array.isArray(layer.keys) || layer.keys.length !== KEY_COUNT) {
      return "layer needs 10 keys";
    }
    if (!layer.encoder || typeof layer.encoder !== "object") {
      return "layer needs encoder";
    }
    if (!("ccw" in layer.encoder) || !("cw" in layer.encoder)) {
      return "encoder needs ccw and cw";
    }
    if (layer.key_colors != null) {
      if (!Array.isArray(layer.key_colors) || layer.key_colors.length !== KEY_COUNT) {
        return "key_colors must have 10 entries";
      }
      for (const color of layer.key_colors) {
        if (color != null && !colorOk(color)) {
          return "key color must be [r,g,b] or null";
        }
      }
    }
  }
  const layerIds = new Set(ids);
  for (const layer of layers) {
    for (const action of layer.keys) {
      const err = actionError(action, layerIds, knownKeys, knownMedia);
      if (err) {
        return err;
      }
    }
    for (const side of ["ccw", "cw"]) {
      const err = actionError(layer.encoder[side], layerIds, knownKeys, knownMedia);
      if (err) {
        return err;
      }
    }
  }
  return null;
}
