#!/usr/bin/env python3
"""Build a one-step KB2040 install UF2.

The image is CircuitPython 11.0.0 for the Adafruit KB2040 plus a CIRCUITPY
filesystem containing this firmware and the matching 11.x libraries. The
KB2040 uses the RP2040 8MB layout: 1020KB of firmware, a 4KB NVM sector, then
the drive at flash offset 0x100000.

Requires the folder2uf2 tool: pip install folder2uf2
"""

import os
import shutil
import subprocess
import sys
import tempfile
import urllib.request
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT_FILES = (
    "boot.py",
    "code.py",
    "pins.py",
    "schema.py",
    "store.py",
    "runtime.py",
    "protocol.py",
    "hid_map.py",
    "snake.py",
    "default_config.json",
)
LIB_ITEMS = (
    "adafruit_hid",
    "adafruit_displayio_ssd1306.mpy",
    "adafruit_display_text",
    "neopixel.mpy",
    "adafruit_bus_device",
)
CP_UF2 = (
    "https://downloads.circuitpython.org/bin/adafruit_kb2040/en_US/"
    "adafruit-circuitpython-adafruit_kb2040-en_US-11.0.0.uf2"
)
BUNDLE = (
    "https://github.com/adafruit/Adafruit_CircuitPython_Bundle/releases/"
    "download/20261217/adafruit-circuitpython-bundle-11.x-mpy-20261217.zip"
)
# RP2040 family, drive starts after firmware + NVM. Chip flash is 8MB.
FLASH_OFFSET = "0x100000"
FLASH_SIZE = "0x800000"
FAMILY_ID = "0xe48bff56"


def download(url, dest):
    if os.path.exists(dest) and os.path.getsize(dest) > 0:
        return
    print("download", url)
    urllib.request.urlretrieve(url, dest)


def main():
    out = os.path.join(HERE, "jcpm2-kb2040.uf2")
    cache = os.path.join(HERE, "build")
    os.makedirs(cache, exist_ok=True)
    cp_path = os.path.join(cache, "circuitpython-kb2040-11.0.0.uf2")
    bundle_path = os.path.join(cache, "bundle-11.x-mpy.zip")
    download(CP_UF2, cp_path)
    download(BUNDLE, bundle_path)

    stage = tempfile.mkdtemp(prefix="jcpm2-stage-")
    try:
        lib = os.path.join(stage, "lib")
        os.makedirs(lib)
        for name in ROOT_FILES:
            shutil.copy(os.path.join(HERE, name), os.path.join(stage, name))
        with zipfile.ZipFile(bundle_path) as bundle:
            prefix = None
            for info in bundle.infolist():
                parts = info.filename.split("/")
                if len(parts) > 2 and parts[1] == "lib":
                    prefix = parts[0] + "/lib/"
                    break
            if prefix is None:
                sys.exit("bundle has no lib/ directory")
            for item in LIB_ITEMS:
                matches = [
                    info
                    for info in bundle.infolist()
                    if info.filename.startswith(prefix + item)
                ]
                if not matches:
                    sys.exit("bundle is missing " + item)
                for info in matches:
                    rel = info.filename[len(prefix) :]
                    dest = os.path.join(lib, rel)
                    if info.is_dir() or info.filename.endswith("/"):
                        os.makedirs(dest, exist_ok=True)
                        continue
                    os.makedirs(os.path.dirname(dest), exist_ok=True)
                    with bundle.open(info) as src, open(dest, "wb") as out_f:
                        shutil.copyfileobj(src, out_f)
        folder2uf2 = shutil.which("folder2uf2")
        if folder2uf2 is None:
            sys.exit("folder2uf2 is not on PATH. pip install folder2uf2")
        subprocess.check_call(
            [
                folder2uf2,
                "--flash-offset",
                FLASH_OFFSET,
                "--flash-size",
                FLASH_SIZE,
                "--family-id",
                FAMILY_ID,
                "--combine",
                cp_path,
                "--no-extra-files",
                "-o",
                out,
                stage,
            ]
        )
    finally:
        shutil.rmtree(stage)
    print("wrote", out)


if __name__ == "__main__":
    main()
