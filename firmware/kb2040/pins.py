# QMK jcpm2 pin map on Adafruit KB2040 (Pro Micro outline).
# QMK D2/D3 are AVR port pins (Arduino 0/1), not KB2040 D2/D3.
# Encoder sits on TX/RX. OLED I2C is Arduino 2/3 (SDA/SCL).

import board

# LAYOUT order (10 keys), matching legacy/code/QMK/jcpm2/keyboard.json
# Row 0: encoder click, (gap), k1, k2
# Row 1: layer, (gap), k4, k5
# Row 2: k6, k7, k8, k9
KEY_PINS = (
    board.D4,  # 0 encoder click
    board.A3,  # 1
    board.MISO,  # 2
    board.D8,  # 3
    board.A2,  # 4
    board.MOSI,  # 5
    board.SCK,  # 6
    board.A0,  # 7
    board.A1,  # 8
    board.D10,  # 9
)

ENCODER_A = board.D0
ENCODER_B = board.D1

OLED_SCL = board.D3
OLED_SDA = board.D2
OLED_ADDRESS = 0x3C

PIXEL_PIN = board.D5
PIXEL_COUNT = 12
UNDERGLOW_INDICES = (8, 9, 10, 11)
KEY_LED_COUNT = 8
# key index -> NeoPixel index; None = no LED (Enc, Layer)
# Strip: 4 5 / 3 6 / 0 1 2 7  under K1 K2 / K4 K5 / K6 K7 K8 K9
KEY_LED_INDEX = (None, 4, 5, None, 3, 6, 0, 1, 2, 7)
STATUS_PIXEL = board.NEOPIXEL
