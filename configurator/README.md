# JC Pro Macro 2 web configurator

Static page. Serve this folder or open `index.html` from a local web server (Web Serial is more reliable than `file://`).

Chrome or Edge only. Connect the KB2040, click **Connect**, and choose its serial port. The firmware exposes one data port, and `CIRCUITPY` appears only after **Unlock drive**. Edits send `set` immediately. **Save** writes `config.json` on the board.
