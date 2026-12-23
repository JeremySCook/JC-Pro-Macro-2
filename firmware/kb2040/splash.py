# Boot splash: dots assemble CONFIGURE / JCPM2.COM, then fly into the captions.

import time

WIDTH = 128
HEIGHT = 64
SPLASH_S = 10.0
ASSEMBLE_S = 2.8
EXIT_AT_S = 8.0
FRAME_S = 0.03
SCALE = 2
GLYPH_W = 5
GLYPH_H = 7
GAP = 2

# 5x7 capitals, digits, and the period. Each row is five bits, left pixel in bit 4.
_GLYPHS = {
    " ": (0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00),
    ".": (0x00, 0x00, 0x00, 0x00, 0x00, 0x0C, 0x0C),
    "2": (0x0E, 0x11, 0x01, 0x06, 0x08, 0x10, 0x1F),
    "C": (0x0E, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0E),
    "E": (0x1F, 0x10, 0x10, 0x1E, 0x10, 0x10, 0x1F),
    "F": (0x1F, 0x10, 0x10, 0x1E, 0x10, 0x10, 0x10),
    "G": (0x0E, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0E),
    "I": (0x0E, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0E),
    "J": (0x01, 0x01, 0x01, 0x01, 0x11, 0x11, 0x0E),
    "M": (0x11, 0x1B, 0x15, 0x15, 0x11, 0x11, 0x11),
    "N": (0x11, 0x19, 0x15, 0x13, 0x11, 0x11, 0x11),
    "O": (0x0E, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0E),
    "P": (0x1E, 0x11, 0x11, 0x1E, 0x10, 0x10, 0x10),
    "R": (0x1E, 0x11, 0x11, 0x1E, 0x14, 0x12, 0x11),
    "U": (0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0E),
}

SPLASH_LINES = ("CONFIGURE", "JCPM2.COM")


def splash_pixels():
    line_h = GLYPH_H * SCALE
    line_w = len(SPLASH_LINES[0]) * (GLYPH_W * SCALE + GAP) - GAP
    total_h = line_h * 2 + 10
    origin_x = (WIDTH - line_w) // 2
    origin_y = (HEIGHT - total_h) // 2
    pixels = []
    for row, text in enumerate(SPLASH_LINES):
        y0 = origin_y + row * (line_h + 10)
        x = origin_x
        for char in text:
            glyph = _GLYPHS.get(char, _GLYPHS[" "])
            for gy in range(GLYPH_H):
                bits = glyph[gy]
                for gx in range(GLYPH_W):
                    if bits & (1 << (GLYPH_W - 1 - gx)):
                        pixels.append((x + gx * SCALE, y0 + gy * SCALE))
            x += GLYPH_W * SCALE + GAP
    return pixels


def _ease(t):
    if t <= 0:
        return 0.0
    if t >= 1:
        return 1.0
    return t * t * (3.0 - 2.0 * t)


def _ascent_descent(font):
    if hasattr(font, "ascent") and hasattr(font, "descent"):
        return font.ascent, font.descent
    ascent = 0
    descent = 0
    for char in "Mj'":
        glyph = font.get_glyph(ord(char))
        if glyph:
            ascent = max(ascent, glyph.height + glyph.dy)
            descent = max(descent, -glyph.dy)
    return ascent, descent


def _glyph_on(glyph, gx, gy):
    width = glyph.width
    height = glyph.height
    if width <= 0 or height <= 0:
        return False
    bitmap = glyph.bitmap
    columns = bitmap.width // width
    if columns <= 0:
        columns = 1
    tile = glyph.tile_index
    ox = (tile % columns) * width
    oy = (tile // columns) * height
    return bitmap[ox + gx, oy + gy] != 0


def caption_pixels(font, rows):
    ascent, _descent = _ascent_descent(font)
    y_offset = ascent // 2
    points = []
    for row, raw in enumerate(rows):
        text = (raw or " ")[:21]
        left = None
        top = 0
        right = 0
        bottom = 0
        cursor = 0
        placed = []
        for char in text:
            glyph = font.get_glyph(ord(char))
            if not glyph:
                continue
            bottom = max(bottom, -glyph.dy + y_offset)
            top = min(top, -glyph.height - glyph.dy + y_offset)
            right = max(right, cursor + glyph.shift_x, cursor + glyph.width + glyph.dx)
            if left is None:
                left = 0
            else:
                left = min(left, glyph.dx)
            placed.append((cursor + glyph.dx, -glyph.height - glyph.dy + y_offset, glyph))
            cursor += glyph.shift_x
        if left is None:
            left = 0
        label_x = 0 - left
        label_y = row * 16 - top
        for px, py, glyph in placed:
            for gy in range(glyph.height):
                for gx in range(glyph.width):
                    if _glyph_on(glyph, gx, gy):
                        x = label_x + px + gx
                        y = label_y + py + gy
                        if 0 <= x < WIDTH and 0 <= y < HEIGHT:
                            points.append((x, y))
    return points


class Splash:
    def __init__(self):
        self.active = False
        self.display = None
        self._captions = None
        self._group = None
        self._bitmap = None
        self._font = None
        self._caption_rows = None
        self._started = 0.0
        self._last_frame = 0.0
        self._phase = "assemble"
        self._particles = []
        self._targets = splash_pixels()

    def setup(self, display, captions, font):
        import displayio

        self.display = display
        self._captions = captions
        self._font = font
        self._bitmap = displayio.Bitmap(WIDTH, HEIGHT, 2)
        palette = displayio.Palette(2)
        palette[0] = 0x000000
        palette[1] = 0xFFFFFF
        tile = displayio.TileGrid(self._bitmap, pixel_shader=palette)
        self._group = displayio.Group()
        self._group.append(tile)

    def start(self, caption_rows):
        if self.display is None or self._group is None:
            return False
        self._caption_rows = caption_rows
        self._targets = splash_pixels()
        self._particles = []
        count = len(self._targets)
        for index, target in enumerate(self._targets):
            side = index % 4
            span = (index * 17) % 64
            if side == 0:
                x, y = -6, span
            elif side == 1:
                x, y = WIDTH + 5, (span * 3) % HEIGHT
            elif side == 2:
                x, y = (index * 13) % WIDTH, -6
            else:
                x, y = (index * 29) % WIDTH, HEIGHT + 5
            delay = (index % 12) * 0.05
            self._particles.append([float(x), float(y), float(x), float(y), target[0], target[1], delay])
        self._started = time.monotonic()
        self._last_frame = 0.0
        self._phase = "assemble"
        self.active = True
        self._show(self._group)
        self._draw(self._started)
        return True

    def set_captions(self, caption_rows):
        self._caption_rows = caption_rows

    def tick(self, now):
        if not self.active:
            return False
        elapsed = now - self._started
        if elapsed >= SPLASH_S:
            self.finish()
            return True
        if elapsed >= EXIT_AT_S and self._phase != "exit":
            self._begin_exit()
        if (now - self._last_frame) < FRAME_S:
            return False
        self._last_frame = now
        self._draw(now)
        return False

    def finish(self):
        if not self.active:
            return
        self.active = False
        self._particles = []
        if self._captions is not None:
            self._show(self._captions)

    def _begin_exit(self):
        self._phase = "exit"
        destinations = []
        if self._font is not None and self._caption_rows is not None:
            try:
                destinations = caption_pixels(self._font, self._caption_rows)
            except Exception:
                destinations = []
        if not destinations:
            destinations = [(WIDTH // 2, HEIGHT // 2)]
        sources = self._targets
        particles = []
        total = max(len(sources), len(destinations))
        for index in range(total):
            if index < len(sources):
                sx, sy = sources[index]
            else:
                sx = -4 if index % 2 == 0 else WIDTH + 3
                sy = (index * 11) % HEIGHT
            if index < len(destinations):
                tx, ty = destinations[index]
            else:
                tx = -8 if index % 2 == 0 else WIDTH + 7
                ty = (index * 19) % HEIGHT
            delay = (index % 10) * 0.04
            particles.append([float(sx), float(sy), float(sx), float(sy), tx, ty, delay])
        self._particles = particles

    def _draw(self, now):
        bitmap = self._bitmap
        if bitmap is None:
            return
        bitmap.fill(0)
        elapsed = now - self._started
        if self._phase == "assemble" and elapsed >= ASSEMBLE_S:
            self._paint_blocks(self._targets)
            return
        span = ASSEMBLE_S if self._phase == "assemble" else (SPLASH_S - EXIT_AT_S)
        origin = 0.0 if self._phase == "assemble" else EXIT_AT_S
        block = 2 if self._phase == "assemble" else 1
        for particle in self._particles:
            delay = particle[6]
            local = (elapsed - origin - delay) / max(0.2, span - delay)
            t = _ease(local)
            x = particle[2] + (particle[4] - particle[2]) * t
            y = particle[3] + (particle[5] - particle[3]) * t
            particle[0] = x
            particle[1] = y
            self._plot(int(x + 0.5), int(y + 0.5), block)

    def _paint_blocks(self, points):
        for x, y in points:
            self._plot(x, y, 2)

    def _plot(self, x, y, size):
        bitmap = self._bitmap
        for dy in range(size):
            py = y + dy
            if py < 0 or py >= HEIGHT:
                continue
            for dx in range(size):
                px = x + dx
                if 0 <= px < WIDTH:
                    bitmap[px, py] = 1

    def _show(self, group):
        if self.display is None or group is None:
            return
        try:
            self.display.root_group = group
        except AttributeError:
            self.display.show(group)
