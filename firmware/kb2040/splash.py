# Boot splash: plain CONFIGURE / JCPM2.COM for two seconds.

import time

SPLASH_S = 2.0
SPLASH_LINES = ("CONFIGURE", "JCPM2.COM")
FONT_WIDTH = 6


class Splash:
    def __init__(self):
        self.active = False
        self.display = None
        self._captions = None
        self._group = None
        self._started = 0.0

    def setup(self, display, captions, font):
        import displayio
        from adafruit_display_text import label

        self.display = display
        self._captions = captions
        group = displayio.Group()
        for row, text in enumerate(SPLASH_LINES):
            lab = label.Label(font, text=text, color=0xFFFFFF)
            x = max(0, (128 - len(text) * FONT_WIDTH) // 2)
            y = 16 + row * 16
            try:
                lab.anchor_point = (0.0, 0.0)
                lab.anchored_position = (x, y)
            except (AttributeError, TypeError):
                lab.x = x
                lab.y = 6 + y
            group.append(lab)
        self._group = group

    def start(self):
        if self.display is None or self._group is None:
            return False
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
