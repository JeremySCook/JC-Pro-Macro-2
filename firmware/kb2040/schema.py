# Validate config.json without clobbering a running keymap.

SCHEMA_VERSION = 1
KEY_COUNT = 10
ACTION_TYPES = (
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
    "text",
)
TEXT_MAX = 128

ANIM_MODES = ("solid", "breathe", "heatmap", "chase")
OLED_TYPES = ("ssd1306", "ch1116")


def _is_str(value):
    return isinstance(value, str) and value != ""


def _color(value):
    if not isinstance(value, list) or len(value) != 3:
        return False
    for part in value:
        if not isinstance(part, int) or part < 0 or part > 255:
            return False
    return True


def _action(value, layer_ids):
    if not isinstance(value, dict):
        return "action is not an object"
    kind = value.get("type")
    if kind not in ACTION_TYPES:
        return "unknown action type"
    if kind == "key":
        codes = value.get("codes")
        if not isinstance(codes, list):
            return "key action needs codes"
        for code in codes:
            if not _is_str(code):
                return "keycode must be a string"
    elif kind == "media":
        if not _is_str(value.get("code")):
            return "media action needs code"
    elif kind in ("df", "tg", "mo"):
        target = value.get("layer")
        if not _is_str(target):
            return "layer action needs layer id"
        if layer_ids is not None and target not in layer_ids:
            return "layer id not found"
    elif kind == "led_brightness":
        delta = value.get("delta")
        if not isinstance(delta, int):
            return "led_brightness needs integer delta"
    elif kind == "text":
        text = value.get("text")
        if not isinstance(text, str):
            return "text action needs text"
        if len(text) > TEXT_MAX:
            return "text longer than 128"
    return None


def validate_config(config):
    if not isinstance(config, dict):
        return "config must be an object"
    if config.get("version") != SCHEMA_VERSION:
        return "unsupported config version"
    brightness = config.get("brightness", 180)
    if not isinstance(brightness, int) or brightness < 0 or brightness > 255:
        return "brightness out of range"
    if "leds_on" in config and not isinstance(config.get("leds_on"), bool):
        return "leds_on must be boolean"
    if "sleep_minutes" in config:
        sleep = config.get("sleep_minutes")
        if not isinstance(sleep, int) or sleep < 0 or sleep > 1440:
            return "sleep_minutes must be 0-1440"
    if "led_anim" in config:
        anim = config.get("led_anim")
        if anim not in ANIM_MODES:
            return "led_anim must be solid, breathe, heatmap, or chase"
    if "oled_type" in config and config.get("oled_type") not in OLED_TYPES:
        return "oled_type must be ssd1306 or ch1116"
    if "oled_brightness" in config:
        oled_brightness = config.get("oled_brightness")
        if not isinstance(oled_brightness, int) or oled_brightness < 0 or oled_brightness > 255:
            return "oled_brightness out of range"
    layers = config.get("layers")
    if not isinstance(layers, list) or not layers:
        return "config needs at least one layer"
    ids = []
    for layer in layers:
        if not isinstance(layer, dict):
            return "layer must be an object"
        lid = layer.get("id")
        if not _is_str(lid):
            return "layer needs id"
        if lid in ids:
            return "duplicate layer id"
        ids.append(lid)
        if not _is_str(layer.get("name")):
            return "layer needs name"
        oled = layer.get("oled")
        if not isinstance(oled, list):
            return "layer oled must be a list of strings"
        for line in oled:
            if not isinstance(line, str):
                return "oled line must be a string"
        if not _color(layer.get("underglow", [0, 0, 0])):
            return "underglow must be [r,g,b]"
        keys = layer.get("keys")
        if not isinstance(keys, list) or len(keys) != KEY_COUNT:
            return "layer needs 10 keys"
        encoder = layer.get("encoder")
        if not isinstance(encoder, dict):
            return "layer needs encoder"
        if "ccw" not in encoder or "cw" not in encoder:
            return "encoder needs ccw and cw"
        key_colors = layer.get("key_colors")
        if key_colors is not None:
            if not isinstance(key_colors, list) or len(key_colors) != KEY_COUNT:
                return "key_colors must have 10 entries"
            for color in key_colors:
                if color is not None and not _color(color):
                    return "key color must be [r,g,b] or null"
    layer_ids = set(ids)
    for layer in layers:
        for action in layer["keys"]:
            err = _action(action, layer_ids)
            if err:
                return err
        for side in ("ccw", "cw"):
            err = _action(layer["encoder"][side], layer_ids)
            if err:
                return err
    return None
