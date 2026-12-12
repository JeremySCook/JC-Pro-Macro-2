# Configure USB and flash before code.py.
# Default: firmware can write config.json; CIRCUITPY is hidden from the host.
# Serial command "unlock" sets NVM and reboots so the host can update code.

import microcontroller
import storage
import supervisor
import usb_cdc

# CircuitPython 8+ replaced supervisor.disable_autoreload().
try:
    supervisor.runtime.autoreload = False
except AttributeError:
    supervisor.disable_autoreload()
usb_cdc.enable(console=False, data=True)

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
    try:
        storage.disable_usb_drive()
    except Exception:
        pass
