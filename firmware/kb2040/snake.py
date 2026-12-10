import time

try:
    import random
except ImportError:
    random = None

COLS = 16
ROWS = 8
CELL = 8
TICK_S = 0.1
# Heading: 0 right, 1 down, 2 left, 3 up
DELTAS = ((1, 0), (0, 1), (-1, 0), (0, -1))
# key index -> (oled row, col); rows match caption lines 1-3 (line 0 is the header)
KEY_SLOTS = (
    (1, 0),
    (1, 2),
    (1, 3),
    (2, 0),
    (2, 2),
    (2, 3),
    (3, 0),
    (3, 1),
    (3, 2),
    (3, 3),
)


class SnakeGame:
    def __init__(self):
        self.active = False
        self.display = None
        self._captions = None
        self._group = None
        self._bitmap = None
        self._status = None
        self._exit_label = None
        self.exit_index = None
        self.body = []
        self.heading = 0
        self.pending = None
        self.food = None
        self.paused = False
        self.dead = False
        self.high = 0
        self._last_tick = 0.0

    def setup(self, display, captions):
        import displayio
        import terminalio
        from adafruit_display_text import label

        self.display = display
        self._captions = captions
        try:
            from store import load_snake_high

            self.high = load_snake_high()
        except Exception:
            self.high = 0
        self._bitmap = displayio.Bitmap(128, 64, 2)
        palette = displayio.Palette(2)
        palette[0] = 0x000000
        palette[1] = 0xFFFFFF
        tile = displayio.TileGrid(self._bitmap, pixel_shader=palette)
        self._group = displayio.Group()
        self._group.append(tile)
        self._status = label.Label(terminalio.FONT, text=" ", color=0xFFFFFF)
        try:
            self._status.anchor_point = (0.0, 0.0)
            self._status.anchored_position = (2, 0)
        except (AttributeError, TypeError):
            self._status.x = 2
            self._status.y = 6
        self._group.append(self._status)
        self._exit_label = label.Label(terminalio.FONT, text=" ", color=0xFFFFFF)
        try:
            self._exit_label.anchor_point = (0.0, 0.0)
            self._exit_label.anchored_position = (0, 48)
        except (AttributeError, TypeError):
            self._exit_label.x = 0
            self._exit_label.y = 54
        self._group.append(self._exit_label)

    def enter(self, exit_index=None):
        if self.display is None or self._group is None:
            return False
        self.exit_index = exit_index
        self.reset()
        self.active = True
        self._place_exit_label()
        self._show(self._group)
        self._draw()
        return True

    def exit(self):
        self.active = False
        if self._captions is not None:
            self._show(self._captions)

    def blank(self):
        if self._bitmap is None:
            return
        self._clear()
        if self._status is not None:
            self._status.text = " "
        if self._exit_label is not None:
            self._exit_label.text = " "

    def redraw(self):
        if self.active:
            self._draw()

    def turn(self, direction):
        if not self.active or self.dead or self.paused:
            return
        if direction not in (-1, 1):
            return
        heading = self.heading
        if self.pending is not None:
            heading = self.pending
        nxt = (heading + direction) % 4
        if len(self.body) > 1 and nxt == (self.heading + 2) % 4:
            return
        self.pending = nxt

    def click(self):
        if not self.active:
            return
        if self.dead:
            self.reset()
            self._draw()
            return
        self.paused = not self.paused
        self._draw()

    def tick(self, now):
        if not self.active or self.paused or self.dead:
            return
        if now - self._last_tick < TICK_S:
            return
        self._last_tick = now
        if self.pending is not None:
            self.heading = self.pending
            self.pending = None
        hx, hy = self.body[0]
        dx, dy = DELTAS[self.heading]
        nx = (hx + dx) % COLS
        ny = (hy + dy) % ROWS
        if (nx, ny) in self.body:
            self.dead = True
            self._commit_high()
            self._draw()
            return
        ate = self.food == (nx, ny)
        tail = self.body[-1]
        self.body.insert(0, (nx, ny))
        self._cell(nx, ny, True)
        if ate:
            self._place_food()
            if self.food is not None:
                self._cell(self.food[0], self.food[1], True, inset=2)
        else:
            self.body.pop()
            if tail != (nx, ny):
                self._cell(tail[0], tail[1], False)

    def reset(self):
        self.body = [(4, 4), (3, 4), (2, 4)]
        self.heading = 0
        self.pending = None
        self.paused = False
        self.dead = False
        self._last_tick = time.monotonic()
        self._place_food()

    def _place_food(self):
        occupied = set(self.body)
        if len(occupied) >= COLS * ROWS:
            self.food = None
            return
        if random is None:
            self.food = ((self.body[0][0] + 5) % COLS, (self.body[0][1] + 3) % ROWS)
            if self.food in occupied:
                self.food = None
            return
        for _ in range(64):
            cell = (random.randrange(COLS), random.randrange(ROWS))
            if cell not in occupied:
                self.food = cell
                return
        self.food = None

    def _show(self, group):
        if self.display is None or group is None:
            return
        try:
            self.display.root_group = group
        except AttributeError:
            self.display.show(group)

    def _clear(self):
        bitmap = self._bitmap
        if bitmap is None:
            return
        try:
            bitmap.fill(0)
        except AttributeError:
            for i in range(bitmap.width * bitmap.height):
                bitmap[i] = 0

    def _cell(self, cx, cy, on, inset=0):
        bitmap = self._bitmap
        if bitmap is None:
            return
        x0 = cx * CELL + inset
        y0 = cy * CELL + inset
        x1 = (cx + 1) * CELL - inset
        y1 = (cy + 1) * CELL - inset
        value = 1 if on else 0
        for y in range(y0, y1):
            for x in range(x0, x1):
                bitmap[x, y] = value

    def _draw(self):
        if self._bitmap is None:
            return
        self._clear()
        for cell in self.body:
            self._cell(cell[0], cell[1], True)
        if self.food is not None:
            self._cell(self.food[0], self.food[1], True, inset=2)
        score = self._score()
        if self._status is not None:
            if self.dead:
                self._status.text = "SCORE " + str(score) + "  HI " + str(self.high)
            elif self.paused:
                self._status.text = "PAUSE " + str(score) + "  HI " + str(self.high)
            else:
                self._status.text = " "
        if self._exit_label is not None:
            if self.dead or self.paused:
                self._place_exit_label()
                self._exit_label.text = "EXIT"
            else:
                self._exit_label.text = " "

    def _score(self):
        return max(0, len(self.body) - 3)

    def _commit_high(self):
        score = self._score()
        if score <= self.high:
            return
        self.high = score
        try:
            from store import save_snake_high

            save_snake_high(self.high)
        except OSError:
            pass

    def _place_exit_label(self):
        lab = self._exit_label
        if lab is None:
            return
        index = self.exit_index
        if index is None or index < 0 or index >= len(KEY_SLOTS):
            lab.text = " "
            return
        row, col = KEY_SLOTS[index]
        x = col * 32
        y = row * 16
        try:
            lab.anchored_position = (x, y)
        except (AttributeError, TypeError):
            lab.x = x
            lab.y = y + 6
