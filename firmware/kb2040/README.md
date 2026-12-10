# JC Pro Macro 2 firmware for Adafruit KB2040

CircuitPython firmware with a live USB serial configurator. Factory layers are Volume, Volume-mod, and Final Cut.

## Install

1. Put [CircuitPython for KB2040](https://circuitpython.org/board/adafruit_kb2040/) on the board (UF2).
2. From the [Adafruit CircuitPython bundle](https://github.com/adafruit/Adafruit_CircuitPython_Bundle/releases), copy into `CIRCUITPY/lib/`:
   - `adafruit_hid/`
   - `adafruit_displayio_ssd1306.mpy`
   - `adafruit_display_text/`
   - `neopixel.mpy`
   - `adafruit_bus_device/`
   - `i2cdisplaybus.mpy` (CircuitPython 9+)
3. Copy to `CIRCUITPY/`: `boot.py`, `code.py`, `pins.py`, `schema.py`, `store.py`, `runtime.py`, `protocol.py`, `hid_map.py`, and `default_config.json`.

## Configurator

Open **https://jeremyscook.github.io/JC-Pro-Macro-2/** in **Chrome or Edge** (not Safari). Plug in the KB2040 and click **Connect**.

The board lists **two** serial ports. Use the CircuitPython **data** port, not the REPL. On macOS that is usually the **higher** number (for example `…3` rather than `…1`). If Connect times out, pick the other port.

Edits apply live. **Save** writes them to the pad. **Sleep after (minutes)** blanks the LEDs and OLED after idle (default 10; 0 = never). **Unlock drive** is only for updating firmware files on `CIRCUITPY`.

`boot.py` makes `CIRCUITPY` read-only on the computer so the firmware can save `config.json`. Unlock reboots once with a writable drive; the next reboot locks it again.

## Pins (QMK map)

| Function | KB2040 pad |
| --- | --- |
| Encoder A/B | D0 / D1 (QMK D2/D3 = Arduino 0/1) |
| OLED SCL/SDA | D3 / D2 (QMK D0/D1 = Arduino 3/2) |
| NeoPixels | D5 (12 pixels, underglow 8–11) |
| Keys 0–9 | D4, A3, MISO, D8, A2, MOSI, SCK, A0, A1, D10 |

If the OLED stays blank, swap encoder and I2C pins in `pins.py` only.

## Serial protocol

Newline-terminated JSON on the extra CDC data port:

- `{"cmd":"hello"}`
- `{"cmd":"get"}`
- `{"cmd":"set","config":{...}}` — live, RAM only
- `{"cmd":"save"}` — writes `config.json`
- `{"cmd":"unlock"}` — host-writable drive, then reboot

A `set` that fails schema checks leaves the running keymap unchanged.
