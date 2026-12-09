export class BoardLink {
  constructor() {
    this.port = null;
    this.reader = null;
    this.writer = null;
    this.buffer = "";
    this.pending = [];
    this.onDisconnected = null;
  }

  get connected() {
    return this.port != null;
  }

  async connect() {
    if (!("serial" in navigator)) {
      throw new Error("Web Serial needs Chrome or Edge");
    }
    const port = await navigator.serial.requestPort({
      filters: [{ usbVendorId: 0x239a }],
    });
    await port.open({ baudRate: 115200 });
    this.port = port;
    this.writer = port.writable.getWriter();
    this.reader = port.readable.getReader();
    this._readLoop();
    port.addEventListener("disconnect", () => this._closed());
  }

  async disconnect() {
    try {
      if (this.reader) {
        await this.reader.cancel();
      }
    } catch {
      /* ignore */
    }
    try {
      if (this.writer) {
        this.writer.releaseLock();
      }
    } catch {
      /* ignore */
    }
    if (this.port) {
      try {
        await this.port.close();
      } catch {
        /* ignore */
      }
    }
    this._closed();
  }

  _closed() {
    this.port = null;
    this.reader = null;
    this.writer = null;
    this.buffer = "";
    const waiters = this.pending.splice(0);
    for (const waiter of waiters) {
      waiter.reject(new Error("disconnected"));
    }
    if (this.onDisconnected) {
      this.onDisconnected();
    }
  }

  async _readLoop() {
    const decoder = new TextDecoder();
    try {
      while (this.reader) {
        const { value, done } = await this.reader.read();
        if (done) {
          break;
        }
        this.buffer += decoder.decode(value, { stream: true });
        let nl = this.buffer.indexOf("\n");
        while (nl >= 0) {
          const line = this.buffer.slice(0, nl).trim();
          this.buffer = this.buffer.slice(nl + 1);
          if (line) {
            this._onLine(line);
          }
          nl = this.buffer.indexOf("\n");
        }
      }
    } catch {
      /* port closed */
    }
    this._closed();
  }

  _onLine(line) {
    let message;
    try {
      message = JSON.parse(line);
    } catch {
      return;
    }
    const waiter = this.pending.shift();
    if (!waiter) {
      return;
    }
    waiter.resolve(message);
  }

  async send(payload, timeoutMs = 2500) {
    if (!this.writer) {
      throw new Error("not connected");
    }
    const body = JSON.stringify(payload) + "\n";
    await this.writer.write(new TextEncoder().encode(body));
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const index = this.pending.findIndex((item) => item.reject === reject);
        if (index >= 0) {
          this.pending.splice(index, 1);
        }
        reject(new Error("timeout waiting for board"));
      }, timeoutMs);
      this.pending.push({
        resolve: (message) => {
          clearTimeout(timer);
          resolve(message);
        },
        reject: (error) => {
          clearTimeout(timer);
          reject(error);
        },
      });
    });
  }

  hello() {
    return this.send({ cmd: "hello" });
  }

  get() {
    return this.send({ cmd: "get" });
  }

  set(config) {
    return this.send({ cmd: "set", config });
  }

  save() {
    return this.send({ cmd: "save" }, 4000);
  }

  unlock() {
    return this.send({ cmd: "unlock" });
  }
}
