export const DEFAULT_CONFIG = {
  version: 1,
  brightness: 191,
  leds_on: true,
  sleep_minutes: 10,
  led_anim: "solid",
  oled_type: "ssd1306",
  oled_brightness: 255,
  oled_splash: ["", "", "    CONFIGURE VIA", "", "      JCPM2.COM", "", ""],
  layers: [
    {
      id: "volume",
      name: "Volume",
      oled: [
        "(VOL- VOL+) LAYER0",
        "",
        "MUTE      SLOW FAST",
        "",
        "LAYR      10BK 10FW",
        "",
        "MREV MPLA MFWD +OPT",
      ],
      underglow: [60, 0, 0],
      keys: [
        { type: "media", code: "MUTE" },
        { type: "key", codes: ["LEFT_SHIFT", "COMMA"] },
        { type: "key", codes: ["LEFT_SHIFT", "PERIOD"] },
        { type: "df", layer: "fcpx" },
        { type: "key", codes: ["J"] },
        { type: "key", codes: ["L"] },
        { type: "media", code: "SCAN_PREVIOUS_TRACK" },
        { type: "media", code: "PLAY_PAUSE" },
        { type: "media", code: "SCAN_NEXT_TRACK" },
        { type: "tg", layer: "volume_mod" },
      ],
      encoder: {
        ccw: { type: "media", code: "VOLUME_DECREMENT" },
        cw: { type: "media", code: "VOLUME_INCREMENT" },
      },
    },
    {
      id: "volume_mod",
      name: "Volume-mod",
      oled: [
        "____ ____ 0-MOD",
        "",
        "____      BRI+ ANIM",
        "",
        "____      BRI- TOGG",
        "",
        "EMOJ SNAKE ____ -OPT",
      ],
      underglow: [30, 0, 30],
      keys: [
        { type: "none" },
        { type: "led_brightness", delta: 20 },
        { type: "led_anim" },
        { type: "none" },
        { type: "led_brightness", delta: -20 },
        { type: "led_toggle" },
        { type: "key", codes: ["LEFT_CONTROL", "LEFT_GUI", "SPACE"] },
        { type: "game_snake" },
        { type: "none" },
        { type: "tg", layer: "volume_mod" },
      ],
      encoder: {
        ccw: { type: "none" },
        cw: { type: "none" },
      },
    },
    {
      id: "fcpx",
      name: "Final Cut",
      oled: [
        "(FRA- FRA+) FCPX",
        "",
        "XXXX      BRAK ZOM+",
        "",
        "LAYR      KFRA ZOM-",
        "",
        "BACK STOP FORW DELT",
      ],
      underglow: [0, 60, 0],
      keys: [
        { type: "key", codes: ["LEFT_SHIFT", "LEFT_GUI", "B"] },
        { type: "key", codes: ["LEFT_GUI", "B"] },
        { type: "key", codes: ["LEFT_GUI", "EQUALS"] },
        { type: "df", layer: "volume" },
        { type: "key", codes: ["LEFT_ALT", "K"] },
        { type: "key", codes: ["LEFT_GUI", "MINUS"] },
        { type: "key", codes: ["J"] },
        { type: "key", codes: ["K"] },
        { type: "key", codes: ["L"] },
        { type: "key", codes: ["BACKSPACE"] },
      ],
      encoder: {
        ccw: { type: "key", codes: ["LEFT_ARROW"] },
        cw: { type: "key", codes: ["RIGHT_ARROW"] },
      },
    },
  ],
};

// Control positions are [left, top, width, height] in board.png pixels.
export const BOARD_SIZE = [1008, 1212];

const cap = (col, row) => [86 + col * 212.5, 471 + row * 212.5, 200, 200];

export const KEY_SLOTS = [
  { id: 0, label: "Enc", shape: "knob-press", box: [77, 600, 276, 138] },
  { id: 1, label: "K1", box: cap(2, 0) },
  { id: 2, label: "K2", box: cap(3, 0) },
  { id: 3, label: "K3", shape: "mode", box: [90, 788, 76, 76] },
  { id: 4, label: "K4", box: cap(2, 1) },
  { id: 5, label: "K5", box: cap(3, 1) },
  { id: 6, label: "K6", box: cap(0, 2) },
  { id: 7, label: "K7", box: cap(1, 2) },
  { id: 8, label: "K8", box: cap(2, 2) },
  { id: 9, label: "K9", box: cap(3, 2) },
];

export const ENCODER_BOX = [77, 462, 276, 138];

// Circuit board outline in board.png, and the OLED housing that covers its
// top right corner. The underglow stops where the housing begins.
export const PCB_OUTLINE = { left: 80, top: 395, right: 931, bottom: 1170, radius: 32 };
export const OLED_HOUSING = { left: 432, right: 955, bottom: 468 };

// Flat 2:1 OLED area, centered on the blue panel before the 30 degree tilt.
export const OLED_BOX = [497, 182, 392, 196];
