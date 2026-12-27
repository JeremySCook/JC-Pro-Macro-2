# Boot splash: pad OLED lines for two seconds. Blank lines skip the splash.
# Drawn like the layer captions: seven stored lines, four visible rows.

import time

SPLASH_S = 2.0
DEFAULT_SPLASH = (
    "",
    "",
    "    CONFIGURE VIA",
    "",
    "      JCPM2.COM",
    "",
    "",
)
_FACTORY_TEXTS = (
    ("CONFIGURE VIA", "JCPM2.COM"),
    ("CONFIGURE", "JCPM2.COM"),
)


def splash_lines(config):
    raw = config.get("oled_splash", None)
    if raw is False:
        return []
    if isinstance(raw, list):
        return _factory_or_lines(raw)
    return list(DEFAULT_SPLASH)


def splash_rows(lines):
    if len(lines) >= 7:
        rows = [lines[0], lines[2], lines[4], lines[6]]
    else:
        rows = [line for line in lines if line != ""]
        while len(rows) < 4:
            rows.append("")
        rows = rows[:4]
    return rows


def splash_blank(lines):
    for line in splash_rows(lines or []):
        if isinstance(line, str) and line.strip():
            return False
    return True


def _factory_or_lines(lines):
    visible = []
    for line in splash_rows(lines):
        if isinstance(line, str) and line.strip():
            visible.append(line.strip())
    if tuple(visible) in _FACTORY_TEXTS:
        return list(DEFAULT_SPLASH)
    return lines


class Splash:
    def __init__(self):
        self.active = False
        self.display = None
        self._captions = None
        self._group = None
        self._labels = []
        self._started = 0.0

    def setup(self, display, captions, font):
        import displayio
        from adafruit_display_text import label

        self.display = display
        self._captions = captions
        group = displayio.Group()
        self._labels = []
        for row in range(4):
            lab = label.Label(font, text=" ", color=0xFFFFFF)
            try:
                lab.anchor_point = (0.0, 0.0)
                lab.anchored_position = (0, row * 16)
            except (AttributeError, TypeError):
                lab.x = 0
                lab.y = 6 + row * 16
            group.append(lab)
            self._labels.append(lab)
        self._group = group

    def start(self, lines):
        if self.display is None or self._group is None or splash_blank(lines):
            return False
        rows = splash_rows(lines)
        for row, (lab, line) in enumerate(zip(self._labels, rows)):
            text = line if isinstance(line, str) else ""
            lab.text = (text or " ")[:21]
            try:
                lab.anchor_point = (0.0, 0.0)
                lab.anchored_position = (0, row * 16)
            except (AttributeError, TypeError):
                lab.x = 0
                lab.y = 6 + row * 16
        self._started = time.monotonic()
        self.active = True
        self._show(self._group)
        return True

    def tick(self, now):
        if not self.active:
            return False
        if (now - self._started) >= SPLASH_S:
            self.finish()
            return True
        return False

    def finish(self):
        if not self.active:
            return
        self.active = False
        if self._captions is not None:
            self._show(self._captions)

    def _show(self, group):
        if self.display is None or group is None:
            return
        try:
            self.display.root_group = group
        except AttributeError:
            self.display.show(group)
