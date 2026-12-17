# JC Pro Macro 2 firmware for Adafruit KB2040

JC Pro Macro 2 available on SmallRun: https://smallrun.net/shop/jc-devices/jc-pro-macro-2-keypad

CircuitPython firmware with a live USB serial configurator. Factory layers are Volume, Volume-mod, and Final Cut.

## Install

1. Put [CircuitPython for KB2040](https://circuitpython.org/board/adafruit_kb2040/) on the board (UF2).
   - DOWNLOAD .UF2 NOW from link above
   - To go into UF2 mode: plug KB2040 in to computer. Hold reset button on back, hold boot button on back,  
   release reset, release boot.
   - RPI-RP2 will appear as a drive.
   - Copy the downloaded CircuitPython UF2 onto the drive and it will reappear as a CIRCUITPY, on which you can copy  
   files as outlined below below.
3. From the [Adafruit CircuitPython bundle](https://github.com/adafruit/Adafruit_CircuitPython_Bundle/releases), copy into `CIRCUITPY/lib/`:
   - `adafruit_hid/`
   - `adafruit_displayio_ssd1306.mpy`
   - `adafruit_display_text/`
   - `neopixel.mpy`
   - `adafruit_bus_device/`
   - `i2cdisplaybus.mpy` (CircuitPython 9+)
4. Copy to `CIRCUITPY/`: `boot.py`, `code.py`, `pins.py`, `schema.py`, `store.py`, `runtime.py`, `protocol.py`, `hid_map.py`, `snake.py`, and `default_config.json` from this directory.

## Configurator

Open **https://jeremyscook.github.io/JC-Pro-Macro-2/** in **Chrome or Edge** (not Safari). Plug in the KB2040 and click **Connect**.

Choose a serial port in the configurator - generally the larger value port will be correct. Device updates live, save to write to the board.
