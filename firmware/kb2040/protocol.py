import json

import microcontroller
import usb_cdc

from schema import validate_config
from store import save_config

UNLOCK_FLAG = 0x55


class SerialConfig:
    def __init__(self, pad):
        self.pad = pad
        self.buffer = ""
        self.port = getattr(usb_cdc, "data", None)

    def poll(self):
        port = self.port
        if port is None:
            return
        waiting = getattr(port, "in_waiting", 0)
        if not waiting:
            return
        try:
            chunk = port.read(waiting)
        except Exception:
            return
        if not chunk:
            return
        self.buffer += chunk.decode("utf-8")
        while "\n" in self.buffer:
            line, self.buffer = self.buffer.split("\n", 1)
            line = line.strip()
            if line:
                self._handle(line)

    def _reply(self, payload):
        if self.port is None:
            return
        self.port.write((json.dumps(payload) + "\n").encode("utf-8"))

    def _handle(self, line):
        try:
            message = json.loads(line)
        except ValueError:
            self._reply({"ok": False, "error": "not json"})
            return
        cmd = message.get("cmd")
        if cmd == "hello":
            from runtime import FIRMWARE_NAME, FIRMWARE_VERSION

            self._reply(
                {
                    "ok": True,
                    "cmd": "hello",
                    "firmware": FIRMWARE_NAME,
                    "version": FIRMWARE_VERSION,
                }
            )
            return
        if cmd == "get":
            self._reply({"ok": True, "cmd": "get", "config": self.pad.config})
            return
        if cmd == "set":
            config = message.get("config")
            error = validate_config(config)
            if error:
                self._reply({"ok": False, "cmd": "set", "error": error})
                return
            previous = self.pad.config
            try:
                self.pad.replace_config(config)
            except Exception as exc:
                self.pad.replace_config(previous)
                self._reply({"ok": False, "cmd": "set", "error": str(exc)})
                return
            self._reply({"ok": True, "cmd": "set"})
            return
        if cmd == "save":
            error = save_config(self.pad.config)
            if error:
                self._reply({"ok": False, "cmd": "save", "error": error})
                return
            self._reply({"ok": True, "cmd": "save"})
            return
        if cmd == "unlock":
            try:
                microcontroller.nvm[0] = UNLOCK_FLAG
            except Exception as exc:
                self._reply({"ok": False, "cmd": "unlock", "error": str(exc)})
                return
            self._reply({"ok": True, "cmd": "unlock"})
            time_sleep_reset()
            return
        self._reply({"ok": False, "error": "unknown cmd"})


def time_sleep_reset():
    import time

    time.sleep(0.05)
    microcontroller.reset()
