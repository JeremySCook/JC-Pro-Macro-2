#!/usr/bin/env python3
"""Build a one-step KB2040 install UF2.

The image is CircuitPython 11.0.0 for the Adafruit KB2040 plus a CIRCUITPY
filesystem containing this firmware and the matching 11.x libraries. The
KB2040 uses the RP2040 8MB layout: 1020KB of firmware, a 4KB NVM sector, then
the drive at flash offset 0x100000.

folder2uf2 leaves the NVM gap out of the UF2 and numbers the remaining blocks
from zero. The RP2040 bootloader erases a sector only the first time it sees
that block number, so the drive's boot sector would be programmed on top of
the old filesystem and CircuitPython would format a blank drive. This script
fills every missing page from the start of flash, including NVM, and numbers
blocks so block_no matches the flash address.

Requires the folder2uf2 tool: pip install folder2uf2
"""

import os
import shutil
import struct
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
    "splash.py",
    "default_config.json",
)
LIB_ITEMS = (
    "adafruit_hid",
    "adafruit_displayio_ssd1306.mpy",
    "adafruit_displayio_sh1106.mpy",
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
FLASH_BASE = 0x10000000
PAGE = 256
ERASE = 4096
DRIVE_ADDR = FLASH_BASE + 0x100000
UF2_MAGIC0 = 0x0A324655
UF2_MAGIC1 = 0x9E5D5157
UF2_MAGIC_END = 0x0AB16F30
UF2_FLAG_FAMILY = 0x00002000


def download(url, dest):
    if os.path.exists(dest) and os.path.getsize(dest) > 0:
        return
    print("download", url)
    urllib.request.urlretrieve(url, dest)


def _fail(message):
    sys.exit("jcpm2-kb2040.uf2: " + message)


def read_uf2(path):
    raw = open(path, "rb").read()
    if len(raw) % 512:
        _fail("not a whole number of 512-byte blocks")
    blocks = {}
    for i in range(len(raw) // 512):
        block = raw[i * 512:(i + 1) * 512]
        magic0, magic1, flags, addr, size, _no, _total, fam = struct.unpack(
            "<IIIIIIII", block[:32]
        )
        end = struct.unpack_from("<I", block, 508)[0]
        if magic0 != UF2_MAGIC0 or magic1 != UF2_MAGIC1 or end != UF2_MAGIC_END:
            _fail("block %d has a bad UF2 magic" % i)
        if size != PAGE or addr % PAGE:
            _fail("block %d is not a 256-byte page at 0x%08x" % (i, addr))
        if not flags & UF2_FLAG_FAMILY or fam != int(FAMILY_ID, 16):
            _fail("block %d has family 0x%08x" % (i, fam))
        if addr in blocks:
            _fail("duplicate page at 0x%08x" % addr)
        blocks[addr] = block[32:32 + PAGE]
    return blocks


def lfn_names(root):
    """Long names in one FAT directory, in entry order."""
    names = []
    pending = {}
    for i in range(0, len(root), 32):
        entry = root[i:i + 32]
        if entry[0] == 0:
            break
        if entry[0] == 0xE5:
            pending.clear()
            continue
        if entry[11] == 0x0F:
            chars = []
            for off in (1, 3, 5, 7, 9, 14, 16, 18, 20, 22, 24, 28, 30):
                code = struct.unpack_from("<H", entry, off)[0]
                if code in (0, 0xFFFF):
                    break
                chars.append(chr(code))
            pending[entry[0] & 0x1F] = "".join(chars)
            continue
        if pending:
            names.append("".join(pending[n] for n in sorted(pending)))
            pending.clear()
    return names


def fat_root(blocks):
    """Root directory of the filesystem whose boot sector is at DRIVE_ADDR."""
    def sector(n):
        data = b""
        for page in range(2):
            addr = DRIVE_ADDR + n * 512 + page * PAGE
            if addr not in blocks:
                _fail("filesystem sector %d is missing at 0x%08x" % (n, addr))
            data += blocks[addr]
        return data

    boot = sector(0)
    if boot[510:512] != b"\x55\xaa" or boot[54:57] != b"FAT":
        _fail("drive at 0x%08x is not a FAT boot sector" % DRIVE_ADDR)
    reserved = struct.unpack_from("<H", boot, 14)[0]
    fats = boot[16]
    root_entries = struct.unpack_from("<H", boot, 17)[0]
    fat_sectors = struct.unpack_from("<H", boot, 22)[0]
    root_sector = reserved + fats * fat_sectors
    root_bytes = root_entries * 32
    root = b""
    for n in range(root_sector, root_sector + (root_bytes + 511) // 512):
        root += sector(n)
    return root[:root_bytes]


def pad_install_uf2(path):
    """Fill the flash gap and number blocks by address.

    The bootloader's erase bitmap is indexed by block number, not by address.
    A missing page makes a later page reuse an earlier erase slot, so that
    page is programmed without being erased.
    """
    blocks = read_uf2(path)
    if FLASH_BASE not in blocks:
        _fail("does not start at 0x%08x" % FLASH_BASE)
    last = max(blocks)
    padded = []
    addr = FLASH_BASE
    gap = 0
    while addr <= last:
        if addr in blocks:
            padded.append((addr, blocks[addr]))
        else:
            padded.append((addr, b"\xff" * PAGE))
            gap += 1
        addr += PAGE
    total = len(padded)
    erased = {}
    with open(path, "wb") as out:
        for number, (addr, payload) in enumerate(padded):
            if addr != FLASH_BASE + number * PAGE:
                _fail("page 0x%08x is not block %d" % (addr, number))
            page_no = number * PAGE // ERASE
            erase_addr = addr & ~(ERASE - 1)
            if page_no not in erased:
                erased[page_no] = erase_addr
            elif erased[page_no] != erase_addr:
                _fail(
                    "block %d would program 0x%08x without erasing it"
                    % (number, erase_addr)
                )
            head = struct.pack(
                "<IIIIIIII",
                UF2_MAGIC0,
                UF2_MAGIC1,
                UF2_FLAG_FAMILY,
                addr,
                PAGE,
                number,
                total,
                int(FAMILY_ID, 16),
            )
            out.write(head + payload.ljust(476, b"\x00") + struct.pack("<I", UF2_MAGIC_END))
    written = read_uf2(path)
    if len(written) != total or sorted(written) != [FLASH_BASE + i * PAGE for i in range(total)]:
        _fail("rewrite is not contiguous")
    names = lfn_names(fat_root(written))
    missing = [name for name in ROOT_FILES + ("lib",) if name not in names]
    if missing:
        _fail("filesystem is missing " + ", ".join(missing))
    nvm = b"".join(written[FLASH_BASE + 0xFF000 + i * PAGE] for i in range(ERASE // PAGE))
    if nvm != b"\xff" * ERASE:
        _fail("NVM sector is not cleared")
    print("padded %d gap pages; %d blocks, contiguous 0x%08x..0x%08x" % (
        gap, total, FLASH_BASE, FLASH_BASE + total * PAGE
    ))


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
        pad_install_uf2(out)
    finally:
        shutil.rmtree(stage)
    print("wrote", out)


if __name__ == "__main__":
    main()
