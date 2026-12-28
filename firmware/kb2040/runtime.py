import math
import random
import time

import digitalio
import neopixel
import rotaryio
import usb_hid
from adafruit_hid.consumer_control import ConsumerControl
from adafruit_hid.keyboard import Keyboard
from adafruit_hid.keycode import Keycode
from adafruit_hid.mouse import Mouse

import hid_map
import pins
from schema import KEY_COUNT
from store import save_visuals

FIRMWARE_NAME = "jcpm2-kb2040"
FIRMWARE_VERSION = "1.0.0"
DEBOUNCE_S = 0.02
CHORD_GAP_S = 0.01
# tg/df fire on press; bounce often looks like a second press.
# Brightness and underglow toggle are left out so a fast second press still counts.
PRESS_LOCK_S = 0.08
PRESS_LOCK_TYPES = (
    "df",
    "tg",
    "led_hue",
    "led_anim",
    "media",
    "game_snake",
    "mouse_jiggle",
    "text",
)
# Write brightness and underglow after taps pause, so the flash write
# does not swallow the next press.
VISUAL_SAVE_DELAY_S = 0.35
ANIM_MODES = ("solid", "breathe", "heatmap", "chase")
LED_TICK_S = 0.03
BREATHE_PERIOD_S = 3.0
HEAT_FADE_S = 1.0
HEAT_MAX = 4.0
HEAT_HIT = 1.0
CHASE_STEP_S = 0.08
ANIM_LED_MODES = ("breathe", "heatmap", "chase")
BRIGHTNESS_LEVELS = (0, 64, 128, 191, 255)
SLEEP_LED_DIV = 4
JIGGLE_PERIOD_S = 1.0
JIGGLE_MIN_PX = 10
JIGGLE_MAX_PX = 50


def _oled_command(i2c, command):
    while not i2c.try_lock():
        pass
    try:
        i2c.writeto(pins.OLED_ADDRESS, bytes((0x00, command)))
    finally:
        i2c.unlock()


def _clear_oled_ram(i2c, columns):
    # Paint every RAM column before the panel is shown. Power-on RAM is noise,
    # and the CH1116 glass can show columns a 128-wide refresh never writes.
    blank = bytes([0x40]) + bytes(columns)
    while not i2c.try_lock():
        pass
    try:
        for page in range(8):
            i2c.writeto(
                pins.OLED_ADDRESS,
                bytes((0x80, 0xB0 | page, 0x80, 0x00, 0x80, 0x10)),
            )
            i2c.writeto(pins.OLED_ADDRESS, blank)
    finally:
        i2c.unlock()


def _clear_ch1116_ram(i2c):
    _clear_oled_ram(i2c, 132)


def _clamp(value, low, high):
    if value < low:
        return low
    if value > high:
        return high
    return value


def _scale(color, brightness):
    return (
        color[0] * brightness // 255,
        color[1] * brightness // 255,
        color[2] * brightness // 255,
    )


class Pad:
    def __init__(self, config):
        self.config = config
        self.keyboard = None
        self.cc = None
        self.mouse = None
        self._us_layout = None
        self.keys = []
        for pin in pins.KEY_PINS:
            switch = digitalio.DigitalInOut(pin)
            switch.direction = digitalio.Direction.INPUT
            switch.pull = digitalio.Pull.UP
            self.keys.append(switch)
        self.pressed = [False] * KEY_COUNT
        self.held = [None] * KEY_COUNT
        self._raw = [False] * KEY_COUNT
        self._raw_since = [0.0] * KEY_COUNT
        self._lock_until = [0.0] * KEY_COUNT
        # A/B are swapped: the wired quadrature direction is opposite QMK's cw/ccw.
        self.encoder = rotaryio.IncrementalEncoder(pins.ENCODER_B, pins.ENCODER_A)
        self.last_encoder = self.encoder.position
        self.pixels = neopixel.NeoPixel(
            pins.PIXEL_PIN, pins.PIXEL_COUNT, auto_write=False, brightness=1.0
        )
        self.status = None
        if getattr(pins, "STATUS_PIXEL", None) is not None:
            try:
                self.status = neopixel.NeoPixel(
                    pins.STATUS_PIXEL, 1, auto_write=True, brightness=1.0
                )
            except Exception as exc:
                print("status pixel unavailable", exc)
        self.display = None
        self.oled_labels = []
        self._oled_group = None
        self._snake = None
        self._splash = None
        self._splash_done = False
        self._init_oled()
        self.default_layer = config["layers"][0]["id"]
        self.toggled = set()
        self.momentary = set()
        self._oled_text = None
        self._asleep = False
        self._last_activity = time.monotonic()
        self._visual_dirty = False
        self._visual_save_at = 0.0
        self._heat = [0.0] * pins.KEY_LED_COUNT
        self._last_led_tick = time.monotonic()
        self._jiggle_on = False
        self._jiggle_key = None
        self._jiggle_leds = [False] * pins.KEY_LED_COUNT
        self._last_jiggle = 0.0
        self._rebuild_index()
        self._start_splash()
        self.apply_visuals()
        self._ensure_hid()

    def _init_oled(self):
        try:
            import displayio
            import terminalio
            import busio
            from adafruit_display_text import label
            import adafruit_displayio_ssd1306

            displayio.release_displays()
            i2c = busio.I2C(pins.OLED_SCL, pins.OLED_SDA)
            try:
                from i2cdisplaybus import I2CDisplayBus

                bus = I2CDisplayBus(i2c, device_address=pins.OLED_ADDRESS)
            except ImportError:
                bus = displayio.I2CDisplay(i2c, device_address=pins.OLED_ADDRESS)
            ch1116 = self.config.get("oled_type", "ssd1306") == "ch1116"
            # Driver init ends with DISPLAY_ON, which flashes power-on RAM.
            # Blank the panel and leave it off until the first real frame.
            try:
                _oled_command(i2c, 0xAE)
                _clear_oled_ram(i2c, 132 if ch1116 else 128)
            except OSError:
                pass
            if ch1116:
                import adafruit_displayio_sh1106

                # CH1116 RAM is 132 columns. This 1.54 inch panel shows
                # columns 0-127, so the 128-pixel window starts at column 0.
                self.display = adafruit_displayio_sh1106.SH1106(
                    bus, width=128, height=64, rotation=180, colstart=0
                )
                _clear_ch1116_ram(i2c)
            else:
                self.display = adafruit_displayio_ssd1306.SSD1306(
                    bus, width=128, height=64, rotation=180
                )
            try:
                self.display.bus.send(0xAE, b"")
            except (AttributeError, OSError, RuntimeError, TypeError):
                pass
            splash = displayio.Group()
            self._oled_group = splash
            self.oled_labels = []
            # terminalio.FONT is ~6x12; four 16px rows match QMK's four caption lines.
            for row in range(4):
                lab = label.Label(terminalio.FONT, text=" ", color=0xFFFFFF)
                try:
                    lab.anchor_point = (0.0, 0.0)
                    lab.anchored_position = (0, row * 16)
                except (AttributeError, TypeError):
                    lab.x = 0
                    lab.y = 6 + row * 16
                splash.append(lab)
                self.oled_labels.append(lab)
            try:
                from snake import SnakeGame

                self._snake = SnakeGame()
                self._snake.setup(self.display, splash)
            except Exception as snake_exc:
                print("snake unavailable", snake_exc)
                self._snake = None
            try:
                from splash import Splash

                self._splash = Splash()
                self._splash.setup(self.display, splash, terminalio.FONT)
            except Exception as splash_exc:
                print("splash unavailable", splash_exc)
                self._splash = None
            # Show the splash group first so the layout captions never flash.
            from splash import splash_blank, splash_lines

            if (
                self._splash is not None
                and not self._splash_done
                and not splash_blank(splash_lines(self.config))
            ):
                try:
                    self._splash.start(splash_lines(self.config))
                except Exception as splash_exc:
                    print("splash failed", splash_exc)
                    self._splash = None
                    try:
                        self.display.root_group = splash
                    except AttributeError:
                        self.display.show(splash)
            else:
                try:
                    self.display.root_group = splash
                except AttributeError:
                    self.display.show(splash)
        except Exception as exc:
            print("oled unavailable", exc)
            self.display = None
            self.oled_labels = []
            self._oled_group = None
            self._snake = None
            self._splash = None

    def _rebuild_index(self):
        self.by_id = {}
        self.order = []
        for index, layer in enumerate(self.config["layers"]):
            self.by_id[layer["id"]] = (index, layer)
            self.order.append(layer["id"])
        if self.default_layer not in self.by_id:
            self.default_layer = self.order[0]
        self.toggled = {lid for lid in self.toggled if lid in self.by_id}
        self.momentary = {lid for lid in self.momentary if lid in self.by_id}

    def _ensure_hid(self):
        if self.keyboard is not None:
            return
        try:
            import supervisor

            if not supervisor.runtime.usb_connected:
                return
        except Exception:
            pass
        try:
            self.keyboard = Keyboard(usb_hid.devices)
            self.cc = ConsumerControl(usb_hid.devices)
            try:
                self.mouse = Mouse(usb_hid.devices)
            except Exception as mouse_exc:
                print("mouse unavailable", mouse_exc)
                self.mouse = None
        except Exception as exc:
            print("hid unavailable", exc)
            self.keyboard = None
            self.cc = None
            self.mouse = None

    def _persist_visuals(self):
        try:
            error = save_visuals(self.config)
            if error:
                print("persist visuals", error)
        except OSError as exc:
            print("persist visuals", exc)

    def _schedule_visuals(self):
        self._visual_dirty = True
        self._visual_save_at = time.monotonic() + VISUAL_SAVE_DELAY_S

    def _flush_visuals(self, now):
        if not self._visual_dirty or now < self._visual_save_at:
            return
        self._visual_dirty = False
        self._persist_visuals()

    def replace_config(self, config):
        _preflight(config)
        try:
            if self.keyboard is not None:
                self.keyboard.release_all()
        except Exception:
            pass
        prev = (
            self.config.get("brightness"),
            self.config.get("leds_on"),
            self.config.get("led_anim"),
        )
        prev_oled = self.config.get("oled_type", "ssd1306")
        self.config = config
        self.pressed = [False] * KEY_COUNT
        self.held = [None] * KEY_COUNT
        self._raw = [False] * KEY_COUNT
        self._raw_since = [0.0] * KEY_COUNT
        self._lock_until = [0.0] * KEY_COUNT
        self._touch()
        self._rebuild_index()
        if self._snake is not None and self._snake.active:
            self._snake_exit()
        self._jiggle_stop()
        if self.config.get("oled_type", "ssd1306") != prev_oled:
            self._init_oled()
            self._oled_text = None
        self.apply_visuals()
        now = (
            self.config.get("brightness"),
            self.config.get("leds_on"),
            self.config.get("led_anim"),
        )
        if now != prev:
            self._visual_dirty = False
            self._persist_visuals()

    def active_layer(self):
        best_id = self.default_layer
        best_index = self.by_id[best_id][0]
        for lid in self.toggled.union(self.momentary):
            index = self.by_id[lid][0]
            if index >= best_index:
                best_index = index
                best_id = lid
        return self.by_id[best_id][1]

    def _fallthrough(self, action, getter):
        if action.get("type") != "none":
            return action
        default_layer = self.by_id[self.default_layer][1]
        fallback = getter(default_layer)
        if fallback.get("type") == "none":
            return action
        return fallback

    def _key_action(self, index):
        layer = self.active_layer()
        return self._fallthrough(layer["keys"][index], lambda item: item["keys"][index])

    def _encoder_action(self, side):
        layer = self.active_layer()
        return self._fallthrough(
            layer["encoder"][side], lambda item: item["encoder"][side]
        )

    def _touch(self):
        self._last_activity = time.monotonic()
        woke = False
        if self._splash is not None and self._splash.active:
            self._splash.finish()
            self._splash_done = True
            self._oled_text = None
            woke = True
        if self._asleep:
            self._asleep = False
            woke = True
        if woke:
            self.apply_visuals()

    def _snake_exit_index(self):
        for index in range(KEY_COUNT):
            action = self._key_action(index)
            if action and action.get("type") == "game_snake":
                return index
        return None

    def _snake_enter(self):
        if self._snake is None:
            return
        if self._splash is not None and self._splash.active:
            self._splash.finish()
            self._splash_done = True
        if self._snake.enter(self._snake_exit_index()):
            self._oled_text = None

    def _snake_exit(self):
        if self._snake is None or not self._snake.active:
            return
        self._snake.exit()
        self._oled_text = None
        if self._jiggle_on:
            self._last_jiggle = 0.0
        self.apply_visuals()

    def _jiggle_active(self):
        return self._jiggle_on and (self._snake is None or not self._snake.active)

    def _jiggle_pattern(self):
        self._jiggle_leds = [
            bool(random.getrandbits(1)) for _ in range(pins.KEY_LED_COUNT)
        ]

    def _jiggle_move(self):
        if self.mouse is None:
            self._jiggle_stop()
            return
        angle = random.random() * 2.0 * math.pi
        distance = random.randint(JIGGLE_MIN_PX, JIGGLE_MAX_PX)
        dx = int(round(math.cos(angle) * distance))
        dy = int(round(math.sin(angle) * distance))
        if dx == 0 and dy == 0:
            dx = distance
        try:
            self.mouse.move(dx, dy)
        except Exception as exc:
            print("mouse jiggle failed", exc)
            self.mouse = None
            self._jiggle_stop()

    def _jiggle_start(self, index):
        self._ensure_hid()
        if self.mouse is None:
            return
        try:
            random.seed(int(time.monotonic() * 1000) & 0x7FFFFFFF)
        except Exception:
            pass
        self._jiggle_on = True
        self._jiggle_key = index
        self._last_jiggle = 0.0
        self._jiggle_tick(time.monotonic())

    def _jiggle_stop(self):
        if not self._jiggle_on and self._jiggle_key is None:
            return
        self._jiggle_on = False
        self._jiggle_key = None
        self._jiggle_leds = [False] * pins.KEY_LED_COUNT
        self.apply_visuals()

    def _jiggle_toggle(self, index):
        if self._jiggle_on:
            self._jiggle_stop()
            return
        self._jiggle_start(index)

    def _jiggle_tick(self, now):
        if not self._jiggle_active():
            return
        if self._last_jiggle and (now - self._last_jiggle) < JIGGLE_PERIOD_S:
            return
        self._last_jiggle = now
        self._jiggle_pattern()
        self._paint_leds()
        self._jiggle_move()

    def _sleep_timeout_s(self):
        minutes = self.config.get("sleep_minutes", 10)
        if not isinstance(minutes, int) or minutes <= 0:
            return 0
        return minutes * 60

    def _anim_mode(self):
        mode = self.config.get("led_anim", "solid")
        if mode not in ANIM_MODES:
            return "solid"
        return mode

    def _cycle_anim(self):
        mode = self._anim_mode()
        self.config["led_anim"] = ANIM_MODES[(ANIM_MODES.index(mode) + 1) % len(ANIM_MODES)]
        self.apply_visuals()
        self._persist_visuals()

    def _base_colors(self):
        layer = self.active_layer()
        brightness = _clamp(int(self.config.get("brightness", 191)), 0, 255)
        under = list(layer.get("underglow", [0, 0, 0]))
        color = _scale(under, brightness)
        under_on = self.config.get("leds_on", True)
        under_color = color if under_on else (0, 0, 0)
        key_colors = layer.get("key_colors")
        keys = []
        for i in range(pins.KEY_LED_COUNT):
            if key_colors and i < len(key_colors) and key_colors[i]:
                keys.append(_scale(key_colors[i], brightness))
            else:
                keys.append(color)
        return color, under_color, keys

    def _set_oled_brightness(self):
        if self.display is None:
            return
        raw = self.config.get("oled_brightness", 255)
        try:
            raw = int(raw)
        except (TypeError, ValueError):
            raw = 255
        awake = _clamp(raw, 0, 255) / 255.0
        # SH1106 sleep()/wake() pass an empty list to I2CDisplayBus.send,
        # which CircuitPython rejects. Send display off/on with a bytes buffer.
        try:
            if self._asleep:
                self.display.bus.send(0xAE, b"")
                return
            self.display.bus.send(0xAF, b"")
        except (AttributeError, OSError, RuntimeError, TypeError):
            if self._asleep:
                return
        try:
            self.display.brightness = awake
        except (AttributeError, OSError, RuntimeError, TypeError):
            pass

    def _paint_leds(self):
        color, under_color, keys = self._base_colors()
        mode = self._anim_mode()
        now = time.monotonic()
        jiggle_keys = self._jiggle_active()
        if mode == "breathe":
            phase = (now % BREATHE_PERIOD_S) / BREATHE_PERIOD_S
            wave = phase * 2.0 if phase < 0.5 else 2.0 - phase * 2.0
            scale = 0.08 + 0.92 * wave
            under_color = _scale(under_color, int(scale * 255))
            if not jiggle_keys:
                color = _scale(color, int(scale * 255))
                keys = [_scale(item, int(scale * 255)) for item in keys]
        if jiggle_keys:
            keys = [
                keys[i] if self._jiggle_leds[i] else (0, 0, 0)
                for i in range(pins.KEY_LED_COUNT)
            ]
        chase_pos = -1
        chase_len = pins.PIXEL_COUNT + (1 if self.status is not None else 0)
        if mode == "chase":
            chase_pos = int(now / CHASE_STEP_S) % chase_len
        for i in range(pins.PIXEL_COUNT):
            if i in pins.UNDERGLOW_INDICES:
                pixel = under_color
            elif i < pins.KEY_LED_COUNT:
                pixel = keys[i]
            else:
                pixel = color
            if not jiggle_keys and mode == "heatmap" and i < pins.KEY_LED_COUNT:
                pixel = _heat_color(pixel, self._heat[i])
            if mode == "chase":
                if i == chase_pos:
                    pass
                elif i < pins.KEY_LED_COUNT:
                    if not jiggle_keys:
                        pixel = (0, 0, 0)
                else:
                    pixel = _scale(pixel, 18)
            if self._asleep:
                pixel = (
                    pixel[0] // SLEEP_LED_DIV,
                    pixel[1] // SLEEP_LED_DIV,
                    pixel[2] // SLEEP_LED_DIV,
                )
            self.pixels[i] = pixel
        self.pixels.show()
        if self.status is not None:
            status = under_color
            if mode == "chase":
                status = (
                    under_color
                    if chase_pos == pins.PIXEL_COUNT
                    else _scale(under_color, 18)
                )
            if self._asleep:
                status = (
                    status[0] // SLEEP_LED_DIV,
                    status[1] // SLEEP_LED_DIV,
                    status[2] // SLEEP_LED_DIV,
                )
            self.status[0] = status

    def _caption_rows(self):
        return _oled_rows(self.active_layer().get("oled", []))

    def _start_splash(self):
        if self._splash is None or self.display is None or self._splash_done:
            return
        if self._splash.active:
            return
        from splash import splash_blank, splash_lines

        lines = splash_lines(self.config)
        if splash_blank(lines):
            self._splash_done = True
            return
        try:
            self._splash.start(lines)
        except Exception as exc:
            print("splash failed", exc)
            self._splash.finish()
            self._splash_done = True

    def apply_visuals(self):
        self._paint_leds()
        self._set_oled_brightness()
        if self._snake is not None and self._snake.active:
            return
        if self._splash is not None and self._splash.active:
            return
        if self.oled_labels:
            rows = self._caption_rows()
            if rows != self._oled_text:
                for lab, line in zip(self.oled_labels, rows):
                    lab.text = (line or " ")[:21]
                self._oled_text = rows

    def _chord_codes(self, names):
        try:
            codes = hid_map.key_codes(names)
        except Exception:
            return [], []
        mods = []
        keys = []
        for code in codes:
            if Keycode.modifier_bit(code):
                mods.append(code)
            else:
                keys.append(code)
        return mods, keys

    def _press_chord(self, names):
        if self.keyboard is None:
            return
        mods, keys = self._chord_codes(names)
        for code in mods:
            try:
                self.keyboard.press(code)
            except Exception:
                pass
        if mods and keys:
            time.sleep(CHORD_GAP_S)
        if keys:
            try:
                self.keyboard.press(*keys)
            except Exception:
                pass

    def _release_chord(self, names):
        if self.keyboard is None:
            return
        mods, keys = self._chord_codes(names)
        for code in keys:
            try:
                self.keyboard.release(code)
            except Exception:
                pass
        if mods and keys:
            time.sleep(CHORD_GAP_S)
        for code in mods:
            try:
                self.keyboard.release(code)
            except Exception:
                pass

    def _keyboard_layout(self):
        if self.keyboard is None:
            return None
        if self._us_layout is not None:
            return self._us_layout
        try:
            from adafruit_hid.keyboard_layout_us import KeyboardLayoutUS

            self._us_layout = KeyboardLayoutUS(self.keyboard)
        except Exception as exc:
            print("text layout unavailable", exc)
            return None
        return self._us_layout

    def _run_sequence(self, steps):
        if self.keyboard is None:
            return
        pending_delay = None
        started = False
        for step in steps:
            if "delay_ms" in step:
                pending_delay = step.get("delay_ms")
                continue
            if started:
                wait_ms = 10 if pending_delay is None else pending_delay
                if wait_ms:
                    time.sleep(wait_ms / 1000.0)
            pending_delay = None
            try:
                codes = hid_map.key_codes(step.get("codes") or [])
            except Exception:
                codes = ()
            self._tap_codes(codes)
            started = True

    def _tap_codes(self, codes):
        mods = []
        keys = []
        for code in codes:
            if Keycode.modifier_bit(code):
                mods.append(code)
            else:
                keys.append(code)
        for code in mods:
            try:
                self.keyboard.press(code)
            except Exception:
                pass
        if mods and keys:
            time.sleep(CHORD_GAP_S)
        if keys:
            try:
                self.keyboard.press(*keys)
            except Exception:
                pass
        for code in keys:
            try:
                self.keyboard.release(code)
            except Exception:
                pass
        if mods and keys:
            time.sleep(CHORD_GAP_S)
        for code in mods:
            try:
                self.keyboard.release(code)
            except Exception:
                pass

    def _type_text(self, text):
        if not text or self.keyboard is None:
            return
        layout = self._keyboard_layout()
        if layout is None:
            return
        try:
            self.keyboard.release_all()
        except Exception:
            pass
        for char in text:
            try:
                codes = layout.keycodes(char)
            except ValueError:
                continue
            if isinstance(codes, int):
                self._tap_codes((codes,))
            else:
                self._tap_codes(codes)

    def _tap(self, action):
        self._down(action)
        time.sleep(0.01)
        self._up(action)

    def _down(self, action, index=None):
        kind = action.get("type")
        if kind == "key":
            if action.get("steps"):
                self._run_sequence(action.get("steps") or [])
            else:
                self._press_chord(action.get("codes") or [])
        elif kind == "text":
            self._type_text(action.get("text") or "")
        elif kind == "media":
            if self.cc is None:
                return
            try:
                self.cc.send(hid_map.media_code(action["code"]))
            except Exception:
                pass
        elif kind == "df":
            self.default_layer = action["layer"]
            self.toggled.clear()
            self.apply_visuals()
        elif kind == "tg":
            lid = action["layer"]
            if lid in self.toggled:
                self.toggled.remove(lid)
            else:
                self.toggled.add(lid)
            self.apply_visuals()
        elif kind == "mo":
            self.momentary.add(action["layer"])
            self.apply_visuals()
        elif kind == "led_brightness":
            self.config["brightness"] = _step_brightness(
                int(self.config.get("brightness", 191)),
                int(action.get("delta", 0)),
            )
            self.apply_visuals()
            self._schedule_visuals()
        elif kind in ("led_anim", "led_hue"):
            self._cycle_anim()
        elif kind == "led_toggle":
            self.config["leds_on"] = not self.config.get("leds_on", True)
            self.apply_visuals()
            self._schedule_visuals()
        elif kind == "game_snake":
            self._snake_enter()
        elif kind == "mouse_jiggle":
            self._jiggle_toggle(index)

    def _up(self, action):
        kind = action.get("type")
        if kind == "key" and not action.get("steps"):
            self._release_chord(action.get("codes") or [])
        elif kind == "mo":
            self.momentary.discard(action["layer"])
            self.apply_visuals()

    def poll(self):
        self._ensure_hid()
        now = time.monotonic()
        for index, switch in enumerate(self.keys):
            raw = not switch.value
            if raw != self._raw[index]:
                self._raw[index] = raw
                self._raw_since[index] = now
                continue
            if raw == self.pressed[index]:
                continue
            if (now - self._raw_since[index]) < DEBOUNCE_S:
                continue
            if raw:
                if now < self._lock_until[index]:
                    self.pressed[index] = True
                    continue
                self._touch()
                if self._snake is not None and self._snake.active:
                    action = self._key_action(index)
                    if action and action.get("type") == "game_snake":
                        self._snake_exit()
                    elif index == 0:
                        self._snake.click()
                    self.held[index] = None
                    self._lock_until[index] = now + PRESS_LOCK_S
                    self.pressed[index] = raw
                    continue
                if self._jiggle_on and index == self._jiggle_key:
                    self._jiggle_stop()
                    self.held[index] = None
                    self._lock_until[index] = now + PRESS_LOCK_S
                    self.pressed[index] = raw
                    continue
                if self._anim_mode() == "heatmap":
                    led = pins.KEY_LED_INDEX[index]
                    if led is not None:
                        heat = self._heat[led] + HEAT_HIT
                        self._heat[led] = heat if heat < HEAT_MAX else HEAT_MAX
                        self._paint_leds()
                action = self._key_action(index)
                self.held[index] = action
                self._down(action, index)
                if action and (
                    action.get("type") in PRESS_LOCK_TYPES
                    or (action.get("type") == "key" and action.get("steps"))
                ):
                    self._lock_until[index] = now + PRESS_LOCK_S
            else:
                action = self.held[index]
                if action is not None:
                    self._up(action)
                self.held[index] = None
            self.pressed[index] = raw

        position = self.encoder.position
        delta = position - self.last_encoder
        if delta != 0:
            self.last_encoder = position
            self._touch()
            if self._snake is not None and self._snake.active:
                # One detent can report >1; only the sign matters.
                # Positive delta is clockwise after the A/B swap.
                self._snake.turn(1 if delta > 0 else -1)
            else:
                side = "cw" if delta > 0 else "ccw"
                self._tap(self._encoder_action(side))

        timeout = self._sleep_timeout_s()
        if timeout and (not self._asleep) and (now - self._last_activity) >= timeout:
            self._asleep = True
            self.apply_visuals()

        if (now - self._last_led_tick) >= LED_TICK_S:
            dt = now - self._last_led_tick
            self._last_led_tick = now
            mode = self._anim_mode()
            if mode == "heatmap":
                step = dt / HEAT_FADE_S
                for i in range(pins.KEY_LED_COUNT):
                    heat = self._heat[i] - step
                    self._heat[i] = heat if heat > 0 else 0.0
            if mode in ANIM_LED_MODES:
                self._paint_leds()

        if self._snake is not None and self._snake.active:
            self._snake.tick(now)
        elif self._splash is not None and self._splash.active:
            if self._splash.tick(now):
                self._splash_done = True
                self._oled_text = None
                self.apply_visuals()

        self._jiggle_tick(now)
        self._flush_visuals(now)


def _oled_rows(oled):
    # QMK used 7 write_ln calls (caption, blank, caption, ...) with an 8px font.
    if len(oled) >= 7:
        return [oled[0], oled[2], oled[4], oled[6]]
    filled = [line for line in oled if line != ""]
    while len(filled) < 4:
        filled.append("")
    return filled[:4]


def _preflight(config):
    for layer in config["layers"]:
        actions = list(layer["keys"])
        actions.append(layer["encoder"]["ccw"])
        actions.append(layer["encoder"]["cw"])
        for action in actions:
            kind = action.get("type")
            if kind == "key":
                if action.get("steps"):
                    for step in action["steps"]:
                        if "codes" in step:
                            hid_map.key_codes(step["codes"])
                else:
                    hid_map.key_codes(action["codes"])
            elif kind == "media":
                hid_map.media_code(action["code"])


def _brightness_index(value):
    best = 0
    best_d = 256
    for i, level in enumerate(BRIGHTNESS_LEVELS):
        dist = abs(level - value)
        if dist < best_d:
            best_d = dist
            best = i
    return best


def _step_brightness(value, delta):
    index = _brightness_index(value)
    if delta > 0:
        index = min(len(BRIGHTNESS_LEVELS) - 1, index + 1)
    elif delta < 0:
        index = max(0, index - 1)
    return BRIGHTNESS_LEVELS[index]


def _heat_color(color, heat):
    if heat <= 0:
        return (0, 0, 0)
    scale = int(255 * min(heat, HEAT_MAX))
    return (
        min(255, color[0] * scale // 255),
        min(255, color[1] * scale // 255),
        min(255, color[2] * scale // 255),
    )
