# Optional pin check. Copy over code.py temporarily as code.py, or import from REPL.
# Encoder vs OLED: if the display stays blank, swap pins in pins.py.

import time
import digitalio
import pins


def run():
    print("JCPM2 KB2040 bring-up")
    print("encoder", pins.ENCODER_A, pins.ENCODER_B)
    print("oled", pins.OLED_SCL, pins.OLED_SDA)
    print("pixels", pins.PIXEL_PIN)
    switches = []
    for index, pin in enumerate(pins.KEY_PINS):
        switch = digitalio.DigitalInOut(pin)
        switch.direction = digitalio.Direction.INPUT
        switch.pull = digitalio.Pull.UP
        switches.append(switch)
        print("key", index, pin)
    last = [True] * len(switches)
    while True:
        for index, switch in enumerate(switches):
            down = not switch.value
            if down and last[index]:
                print("press", index)
            if (not down) and (not last[index]):
                print("release", index)
            last[index] = not down
        time.sleep(0.01)


if __name__ == "__main__":
    run()
