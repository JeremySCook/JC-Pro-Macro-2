# Map config strings to adafruit_hid objects. Imported only on-device.

from adafruit_hid.keycode import Keycode
from adafruit_hid.consumer_control_code import ConsumerControlCode

_KEY_NAMES = (
    "A",
    "B",
    "C",
    "D",
    "E",
    "F",
    "G",
    "H",
    "I",
    "J",
    "K",
    "L",
    "M",
    "N",
    "O",
    "P",
    "Q",
    "R",
    "S",
    "T",
    "U",
    "V",
    "W",
    "X",
    "Y",
    "Z",
    "ONE",
    "TWO",
    "THREE",
    "FOUR",
    "FIVE",
    "SIX",
    "SEVEN",
    "EIGHT",
    "NINE",
    "ZERO",
    "ENTER",
    "ESCAPE",
    "BACKSPACE",
    "TAB",
    "SPACE",
    "MINUS",
    "EQUALS",
    "LEFT_BRACKET",
    "RIGHT_BRACKET",
    "BACKSLASH",
    "SEMICOLON",
    "QUOTE",
    "GRAVE_ACCENT",
    "COMMA",
    "PERIOD",
    "FORWARD_SLASH",
    "CAPS_LOCK",
    "F1",
    "F2",
    "F3",
    "F4",
    "F5",
    "F6",
    "F7",
    "F8",
    "F9",
    "F10",
    "F11",
    "F12",
    "PRINT_SCREEN",
    "SCROLL_LOCK",
    "PAUSE",
    "INSERT",
    "HOME",
    "PAGE_UP",
    "DELETE",
    "END",
    "PAGE_DOWN",
    "RIGHT_ARROW",
    "LEFT_ARROW",
    "DOWN_ARROW",
    "UP_ARROW",
    "LEFT_CONTROL",
    "LEFT_SHIFT",
    "LEFT_ALT",
    "LEFT_GUI",
    "RIGHT_CONTROL",
    "RIGHT_SHIFT",
    "RIGHT_ALT",
    "RIGHT_GUI",
)

_MEDIA_NAMES = (
    "MUTE",
    "VOLUME_INCREMENT",
    "VOLUME_DECREMENT",
    "PLAY_PAUSE",
    "SCAN_NEXT_TRACK",
    "SCAN_PREVIOUS_TRACK",
    "STOP",
    "FAST_FORWARD",
    "REWIND",
    "BRIGHTNESS_INCREMENT",
    "BRIGHTNESS_DECREMENT",
)

KEYCODES = {
    name: getattr(Keycode, name) for name in _KEY_NAMES if hasattr(Keycode, name)
}
MEDIA = {
    name: getattr(ConsumerControlCode, name)
    for name in _MEDIA_NAMES
    if hasattr(ConsumerControlCode, name)
}


def key_codes(names):
    out = []
    for name in names:
        code = KEYCODES.get(name)
        if code is None:
            raise ValueError(name)
        out.append(code)
    return out


def media_code(name):
    code = MEDIA.get(name)
    if code is None:
        raise ValueError(name)
    return code
