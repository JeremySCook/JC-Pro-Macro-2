// Preview of the keycap LEDs. Keep the timing and mapping in sync with
// _paint_leds() in firmware/kb2040/runtime.py and KEY_LED_INDEX in pins.py.

const KEY_LED_INDEX = [null, 4, 5, null, 3, 6, 0, 1, 2, 7];
const KEY_LED_COUNT = 8;
// Eight key LEDs, four underglow LEDs, and the status LED.
const CHASE_LENGTH = 13;
const MODES = ["solid", "breathe", "heatmap", "chase"];
const TICK_MS = 30;
const BREATHE_PERIOD_S = 3.0;
const HEAT_FADE_S = 1.0;
const HEAT_MAX = 4.0;
const HEAT_HIT = 1.0;
const CHASE_STEP_S = 0.08;
const UNDERGLOW_END = 12;
// The firmware dims idle underglow to 7% in chase; lift it to stay visible.
const CHASE_IDLE = 0.15;

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const rgb = (color) => "rgb(" + color.map((v) => Math.round(v)).join(", ") + ")";

export function ledForKey(index) {
  return KEY_LED_INDEX[index] ?? null;
}

// Scale a color so its strongest channel is full, keeping the hue.
function displayColor(color) {
  const peak = Math.max(color[0], color[1], color[2]);
  if (!(peak > 0)) {
    return null;
  }
  return {
    hue: color.map((v) => (v * 255) / peak),
    // Very dim colors stay a little dimmer on screen.
    strength: 0.7 + 0.3 * Math.min(1, peak / 60),
  };
}

function lightLevel(mode, led, now, heat) {
  if (mode === "breathe") {
    const phase = (now % BREATHE_PERIOD_S) / BREATHE_PERIOD_S;
    const wave = phase < 0.5 ? phase * 2 : 2 - phase * 2;
    return 0.08 + 0.92 * wave;
  }
  if (mode === "chase") {
    return Math.floor(now / CHASE_STEP_S) % CHASE_LENGTH === led ? 1 : 0;
  }
  if (mode === "heatmap") {
    return Math.min(heat[led], HEAT_MAX);
  }
  return 1;
}

function underglowLevel(mode, now) {
  if (mode === "breathe") {
    return lightLevel(mode, 0, now);
  }
  if (mode === "chase") {
    const pos = Math.floor(now / CHASE_STEP_S) % CHASE_LENGTH;
    return pos >= KEY_LED_COUNT && pos < UNDERGLOW_END ? 1 : CHASE_IDLE;
  }
  return 1;
}

// lights[led] is the element that shows that LED; underglow shows the board edge.
export function createLedPreview(lights, underglow, getState) {
  const heat = new Array(KEY_LED_COUNT).fill(0);
  const targets = [...lights, underglow];
  const painted = targets.map(() => "");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let timer = null;
  let last = performance.now() / 1000;

  const currentMode = (config) => {
    if (reducedMotion.matches) {
      return "solid";
    }
    return MODES.includes(config.led_anim) ? config.led_anim : "solid";
  };

  const paint = (led, color, level) => {
    let opacity = 0;
    let glow = "";
    let core = "";
    if (color && level > 0) {
      opacity = Math.min(1, level);
      // Heat above 1 pushes the light toward white, as a saturated LED does.
      const extra = clamp((level - 1) / (HEAT_MAX - 1), 0, 1);
      const whiten = (amount) => rgb(color.map((v) => v + (255 - v) * amount));
      glow = whiten(0.3 * extra);
      core = whiten(0.6 + 0.35 * extra);
    }
    const key = opacity ? glow + core + opacity.toFixed(3) : "";
    if (key === painted[led]) {
      return;
    }
    painted[led] = key;
    const style = targets[led].style;
    style.opacity = opacity.toFixed(3);
    if (opacity) {
      style.setProperty("--led", glow);
      style.setProperty("--led-core", core);
    }
  };

  const refresh = () => {
    const { config, layer } = getState();
    const now = performance.now() / 1000;
    const mode = currentMode(config);
    const fade = (now - last) / HEAT_FADE_S;
    last = now;
    for (let led = 0; led < KEY_LED_COUNT; led++) {
      heat[led] = mode === "heatmap" ? Math.max(0, heat[led] - fade) : 0;
    }

    const brightness = clamp(Number(config.brightness ?? 191) || 0, 0, 255) / 255;
    // Lift the low settings so 25% is still clearly visible.
    const scale = Math.pow(brightness, 0.6);
    const base = layer.underglow || [0, 0, 0];
    const perKey = Array.isArray(layer.key_colors) ? layer.key_colors : [];
    let any = false;
    for (let led = 0; led < KEY_LED_COUNT; led++) {
      const color = scale > 0 ? displayColor(perKey[led] || base) : null;
      if (!color) {
        paint(led, null, 0);
        continue;
      }
      any = true;
      paint(led, color.hue, scale * color.strength * lightLevel(mode, led, now, heat));
    }

    const under =
      scale > 0 && config.leds_on !== false ? displayColor(base) : null;
    if (under) {
      any = true;
      paint(KEY_LED_COUNT, under.hue, scale * under.strength * underglowLevel(mode, now));
    } else {
      paint(KEY_LED_COUNT, null, 0);
    }

    const moving =
      any &&
      (mode === "breathe" || mode === "chase" || heat.some((value) => value > 0));
    if (moving && timer === null) {
      timer = setInterval(refresh, TICK_MS);
    } else if (!moving && timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  };

  const hit = (led) => {
    if (currentMode(getState().config) !== "heatmap") {
      return;
    }
    refresh();
    heat[led] = Math.min(HEAT_MAX, heat[led] + HEAT_HIT);
    refresh();
  };

  reducedMotion.addEventListener("change", refresh);
  return { refresh, hit };
}
