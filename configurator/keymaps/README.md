# JCPM2 Keymap Library

A collection of downloadable keymaps for the **JC Pro Macro 2 (JCPM2)** programmable mechanical macropad by JC Devices.

These keymaps provide application-specific keyboard shortcuts, macros, and rotary encoder assignments for video editing, CAD, streaming, programming, media control, and general productivity. Use them as-is or as a starting point for your own custom configurations.

## How to Use

1. Open the [JCPM2 online configurator](https://jcpm2.com) and connect your JCPM2.
2. Click **Library** and choose a keymap.
3. Customize the key and rotary encoder assignments as desired.
4. Click **Save** to store the configuration on your JCPM2.

**Load keymap** replaces your whole layout and keeps your OLED type setting. You can also download a keymap below and open it with the configurator's **Import** button, which asks whether to replace your layout or add layers from the file.

To mix keymaps, click **Add layers** in the Library, or import a file and choose **Add layers**, then pick the layers you want. Your current layers and settings stay in place. The small side button can then cycle through your layers. A layout can hold up to 8 layers this way.

No dedicated desktop configuration software is required.

## Keymaps for download and import

Keymaps will be added to this library as they are developed. Note that keyboard shortcuts may vary  
depending on your operating system, application version, and personal settings.

<!-- keymap-table:start -->

| Application | Category | OS | Description | Author | Download |
|---|---|---|---|---|---|
| Media control | Media | macOS | Basic media control | JC Devices | [Download](./media/media-macos.json?raw=true) |
| Media control | Media | Windows | Basic media control | JC Devices | [Download](./media/media-windows.json?raw=true) |
| Media control | Media | Linux | Basic media control | JC Devices | [Download](./media/media-linux.json?raw=true) |
| Media control + Final Cut Pro | Video | macOS | Media + Video editing and timeline controls | JC Devices | [Download](./video/media-final-cut-macos.json?raw=true) |
| Grok Build | AI | macOS | Agent controls and ready-made prompts for the Grok Build desktop app. Uses default shortcuts. Focus the chat input before typing a prompt. | JC Devices | [Download](./ai/grok-build-macos.json?raw=true) |

<!-- keymap-table:end -->

* If new browser page with text pops up after clicking download,  
right-click and select save as, save the file & import with configurator

## Contribute Your Own Keymaps

Have a useful JCPM2 configuration? Community contributions via GitHub pull requests are welcome!

1. Export your configuration from the configurator.
2. Save it in a category folder, such as `media/` or `video/`, or create a new one. Use lowercase names ending with the operating system, for example `cad/fusion-windows.json`.
3. Add an entry to [`index.json`](./index.json) with a `name`, `category`, `os`, `description` (including any special setup instructions), `author`, and `file`. For layers meant only to be added to an existing layout, also include `"kind": "layer"`.
4. Run `node scripts/check-keymaps.mjs --write` from the repository root. This checks the library and updates the table above. Then run `node scripts/test-layers.mjs` to confirm your layers can be combined with the others.

OR email hi@jeremyscook.com with the keymap file as well as the descriptive items outlined above.

## About the JC Pro Macro 2

The JCPM2 is a customizable USB-C macropad featuring eight hot-swappable mechanical keys, a clickable  
rotary encoder, RGB lighting, and OLED display support. Its browser-based configurator allows users to  
customize key assignments without installing dedicated configuration software.

The JCPM2 is available as a standalone PCB, DIY kit, or fully assembled device.

- [Purchase the JC Pro Macro 2](https://smallrun.net/shop/jc-devices/jc-pro-macro-2-keypad)
- [Online Configurator](https://jcpm2.com)
- [JCPM2 Documentation and Source Files](https://github.com/JeremySCook/JC-Pro-Macro-2)
