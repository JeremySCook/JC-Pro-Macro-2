# Configure USB and flash before code.py.
# Default: firmware can write config.json; CIRCUITPY is read-only on the host.
# Serial command "unlock" sets NVM and reboots so the host can update code.

import storage
import usb_cdc
import microcontroller

usb_cdc.enable(console=True, data=True)

UNLOCK_FLAG = 0x55

try:
    unlocked = microcontroller.nvm[0] == UNLOCK_FLAG
except Exception:
    unlocked = False

if unlocked:
    try:
        microcontroller.nvm[0] = 0
    except Exception:
        pass
else:
    try:
        storage.remount("/", readonly=False)
    except Exception:
        pass
