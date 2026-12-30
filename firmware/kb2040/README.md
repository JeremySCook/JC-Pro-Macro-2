# JC Pro Macro 2 firmware for Adafruit KB2040

This is the firmware for the current KB2040 hardware revision. Original Pro Micro code and documentation are in [`legacy/`](../../legacy/).

- JC Pro Macro 2 available on SmallRun: https://smallrun.net/shop/jc-devices/jc-pro-macro-2-keypad  
- KB2040 available on Adafruit: https://www.adafruit.com/product/5302

CircuitPython firmware with a live USB serial configurator. Factory layers are Volume, Volume-mod, and Final Cut.

[![Easy Install video using original JCPM2 hardware with KB2040](https://img.youtube.com/vi/eiL_Fa8SixQ/maxresdefault.jpg)](https://www.youtube.com/watch?v=eiL_Fa8SixQ)

## KB2040 Easy Install [VIDEO W/ ORIGINAL JCPM2👆👆]

1. Download jcpm2-kb2040.uf2 from this directory
2. Enter UF2 mode on KB2040: plug KB2040 into computer. Hold reset button on back, hold boot button on back,  
   release reset, release boot.
   - RPI-RP2 will appear as a drive.
3. Copy jcpm2-kb2040.uf2 onto RPI-RP2
   - Reset if needed, go to configurator (outlined below) to customize your JCPM2 to your preferences.
   

## Manual Install

1. Put [CircuitPython for KB2040](https://circuitpython.org/board/adafruit_kb2040/) on the board (UF2).
   - DOWNLOAD .UF2 NOW from link above
   - To enter UF2 mode: plug KB2040 in to computer. Hold reset button on back, hold boot button on back,  
   release reset, release boot.
   - RPI-RP2 will appear as a drive.
   - Copy the downloaded CircuitPython UF2 onto the drive and it will reappear as a CIRCUITPY, on which you can copy  
   files as outlined below.
2. From the [Adafruit CircuitPython bundle](https://github.com/adafruit/Adafruit_CircuitPython_Bundle/releases), copy into `CIRCUITPY/lib/`:
   - `adafruit_hid/`
   - `adafruit_displayio_ssd1306.mpy`
   - `adafruit_displayio_sh1106.mpy`
   - `adafruit_display_text/`
   - `neopixel.mpy`
   - `adafruit_bus_device/`
3. Copy to `CIRCUITPY/`: `boot.py`, `code.py`, `pins.py`, `schema.py`, `store.py`, `runtime.py`, `protocol.py`, `hid_map.py`, `snake.py`, `splash.py`, and `default_config.json` from this directory.
4. Reboot

## Configurator

Open **http://www.jcpm2.com/** in **Chrome or Edge** (not Safari). Plug in the KB2040 and click **Connect**.

Connect to the serial port via the configurator. Device updates live, save to write to the board.
