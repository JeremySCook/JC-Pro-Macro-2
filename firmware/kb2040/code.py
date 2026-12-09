import time

from protocol import SerialConfig
from runtime import Pad
from store import load_config


def main():
    pad = Pad(load_config())
    serial = SerialConfig(pad)
    while True:
        pad.poll()
        serial.poll()
        time.sleep(0.001)


main()
