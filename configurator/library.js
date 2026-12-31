// Keymap library picker. The catalog lives in keymaps/index.json and is
// checked by scripts/check-keymaps.mjs.

import { MAX_LAYERS, groupLayers, mergeLayers } from "./layers.js";

export const CATALOG_FIELDS = ["name", "category", "os", "description", "author", "file"];
// category/name-os.json, lowercase, so paths stay inside keymaps/.
export const KEYMAP_PATH = /^[a-z0-9-]+\/[a-z0-9-]+\.json$/;

export function catalogEntryError(entry) {
  if (!entry || typeof entry !== "object") {
    return "entry must be an object";
  }
  for (const field of CATALOG_FIELDS) {
    if (typeof entry[field] !== "string" || !entry[field].trim()) {
      return `missing "${field}"`;
    }
  }
  if (!KEYMAP_PATH.test(entry.file)) {
    return `file "${entry.file}" must look like category/name-os.json`;
  }
  if (entry.kind !== undefined && entry.kind !== "keymap" && entry.kind !== "layer") {
    return `kind "${entry.kind}" must be "keymap" or "layer"`;
  }
  return null;
}

async function fetchJson(path) {
  let response;
  try {
    response = await fetch("keymaps/" + path, { cache: "no-cache" });
  } catch {
    throw new Error("network error");
  }
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  try {
    return await response.json();
  } catch {
    throw new Error("the file is not valid JSON");
  }
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

function button(text, onClick, className) {
  const node = el("button", className, text);
  node.type = "button";
  node.onclick = onClick;
  return node;
}

function checkbox(text, checked, onChange, className = "") {
  const label = el("label", ("library-check " + className).trim());
  const box = el("input");
  box.type = "checkbox";
  box.checked = checked;
  box.onchange = () => onChange(box.checked);
  label.append(box, el("span", "", text));
  return { label, box };
}

const controlName = (where) =>
  where === "ccw" || where === "cw"
    ? "knob turn"
    : where === 0
      ? "knob press"
      : where === 3
        ? "side button"
        : "key " + where;

// onLoad(config, entry) and onAdd(config, index, entry) return an error string,
// or null on success. validate(config) returns an error string or null.
// onReplace(config, entry) replaces the whole layout. It defaults to onLoad.
export function createLibrary({ isConnected, onLoad, onReplace = onLoad, onAdd, getConfig, validate, describe }) {
  const dialog = el("dialog", "library");
  dialog.setAttribute("aria-labelledby", "library-title");

  const head = el("div", "library-head");
  const title = el("h2", "", "Keymap library");
  title.id = "library-title";
  head.append(title, button("Close", () => dialog.close()));

  const note = el("p", "library-note");
  const filterRow = el("label", "library-filter", "Operating system");
  const filter = el("select");
  filterRow.append(filter);
  const status = el("p", "library-status");
  status.setAttribute("role", "status");
  const list = el("div", "library-list");
  dialog.append(head, note, filterRow, status, list);
  document.body.append(dialog);

  let catalog = null;
  let session = 0;
  let pickerBack = null;

  const setStatus = (text, isError = false) => {
    status.textContent = text;
    status.classList.toggle("error", isError);
  };

  const load = async (entry, actions, then, keepOpen = false) => {
    const current = session;
    for (const control of list.querySelectorAll("button")) {
      control.disabled = true;
    }
    filter.disabled = true;
    setStatus(`Loading ${entry.name}…`);
    let error;
    try {
      const config = await fetchJson(entry.file);
      if (current !== session) {
        return;
      }
      error = then(config, entry);
    } catch (err) {
      error = err.message;
    }
    if (current !== session) {
      return;
    }
    filter.disabled = false;
    if (!error) {
      if (!keepOpen) {
        dialog.close();
      }
      return;
    }
    setStatus(`Could not load ${entry.name}: ${error}`, true);
    for (const control of list.querySelectorAll("button")) {
      control.disabled = false;
    }
    showLoad(entry, actions);
  };

  const showPicker = (source, entry) => {
    const error = validate(source);
    if (error) {
      return error;
    }
    const groups = groupLayers(source.layers);
    // Preselect as many groups as fit, or everything so the limit is explained.
    const chosen = new Set();
    const room = MAX_LAYERS - getConfig().layers.length;
    for (const { layer, companions } of groups) {
      if (chosen.size + 1 + companions.length <= room) {
        [layer, ...companions].forEach((l) => chosen.add(l.id));
      }
    }
    if (!chosen.size) {
      source.layers.forEach((layer) => chosen.add(layer.id));
    }
    let cycle;
    filterRow.hidden = true;
    setStatus("");

    const choices = el("div", "library-choices");
    const summary = el("div", "library-summary");
    summary.setAttribute("aria-live", "polite");
    const cycleBox = checkbox("Use the side button to switch between layers", true, (on) => {
      cycle = on;
      update();
    });
    const add = button("Add", () => {
      const result = mergeLayers(getConfig(), source, chosen, { cycle });
      const problem = result.error || onAdd(result.config, result.firstAdded, entry);
      if (problem) {
        setStatus(problem, true);
      } else {
        dialog.close();
      }
    }, "primary");
    const back = button("Back", () => {
      if (pickerBack) {
        pickerBack();
        return;
      }
      filterRow.hidden = false;
      renderList();
    });

    const update = () => {
      const result = mergeLayers(getConfig(), source, chosen, { cycle });
      summary.replaceChildren();
      add.disabled = Boolean(result.error);
      cycleBox.label.hidden = Boolean(result.error);
      const count = result.config ? result.config.layers.length - getConfig().layers.length : 0;
      add.textContent = count ? `Add ${count} layer${count === 1 ? "" : "s"}` : "Add";
      if (result.error) {
        summary.append(el("p", "library-warning", result.error));
        return;
      }
      cycleBox.box.checked = result.cycling;
      const nameOf = (id) =>
        (result.config.layers.find((layer) => layer.id === id) || {}).name || id;
      const lines = [];
      for (const c of result.conflicts) {
        lines.push(
          el("li", "library-warning", result.cycling
            ? `${c.layer}: switching replaces ${describe(c.action)} on the side button.`
            : `${c.layer}: the side button is set to ${describe(c.action)}. Turn on switching to replace it.`)
        );
      }
      for (const c of result.changes) {
        lines.push(el("li", "", c.kind === "promoted"
          ? `${c.layer}: ${nameOf(c.action.layer)} joins the cycle.`
          : `${c.layer}: ${controlName(c.where)} is cleared because it no longer has a layer to open.`));
      }
      summary.append(el("p", "", result.cycling
        ? `Side button: ${[...result.cycle, result.cycle[0]].join(" → ")}`
        : "Your existing keys stay the same. You may need to assign a key to reach the new layers."));
      if (lines.length) {
        const notes = el("ul");
        notes.append(...lines);
        summary.append(notes);
      }
    };

    for (const { layer, companions } of groups) {
      const group = el("div", "library-group");
      const children = companions.map((companion) =>
        checkbox(`${companion.name} (goes with ${layer.name})`, chosen.has(companion.id), (on) => {
          on ? chosen.add(companion.id) : chosen.delete(companion.id);
          update();
        }, "companion")
      );
      children.forEach((child) => (child.box.disabled = !chosen.has(layer.id)));
      const main = checkbox(layer.name, chosen.has(layer.id), (on) => {
        on ? chosen.add(layer.id) : chosen.delete(layer.id);
        children.forEach((child, i) => {
          child.box.disabled = !on;
          child.box.checked = on;
          on ? chosen.add(companions[i].id) : chosen.delete(companions[i].id);
        });
        update();
      });
      group.append(main.label, ...children.map((child) => child.label));
      choices.append(group);
    }

    const footer = el("div", "library-actions");
    footer.append(add, back);
    list.replaceChildren(
      el("h3", "", "Add layers from " + entry.name),
      choices,
      cycleBox.label,
      summary,
      footer
    );
    update();
    choices.querySelector("input").focus();
    return null;
  };

  const showLoad = (entry, actions) => {
    actions.classList.remove("confirming");
    const addLayers = button("Add layers", () => load(entry, actions, showPicker, true));
    if (entry.kind === "layer") {
      actions.replaceChildren(addLayers);
    } else {
      actions.replaceChildren(addLayers, button("Load keymap", () => showConfirm(entry, actions)));
    }
  };

  const showConfirm = (entry, actions) => {
    for (const other of list.querySelectorAll(".library-actions.confirming")) {
      other.reset();
    }
    setStatus("");
    const replace = button("Replace", () => load(entry, actions, onLoad), "primary");
    const cancel = button("Cancel", () => {
      showLoad(entry, actions);
      actions.firstChild.focus();
    });
    actions.classList.add("confirming");
    actions.reset = () => showLoad(entry, actions);
    actions.replaceChildren(
      el("span", "", "Replace your current layout?"),
      replace,
      cancel
    );
    cancel.focus();
  };

  const renderList = () => {
    list.replaceChildren();
    const shown = catalog.filter((entry) => !filter.value || entry.os === filter.value);
    setStatus(shown.length ? "" : "No keymaps match this filter.");
    const groups = new Map();
    for (const entry of shown) {
      if (!groups.has(entry.category)) {
        groups.set(entry.category, []);
      }
      groups.get(entry.category).push(entry);
    }
    for (const [category, entries] of groups) {
      list.append(el("h3", "", category));
      for (const entry of entries) {
        const item = el("div", "library-item");
        const text = el("div", "library-text");
        text.append(
          el("strong", "", entry.name),
          el("p", "", entry.description),
          el("small", "", `${entry.os} · ${entry.author}`)
        );
        const actions = el("div", "library-actions");
        showLoad(entry, actions);
        item.append(text, actions);
        list.append(item);
      }
    }
  };
  filter.onchange = renderList;

  dialog.addEventListener("close", () => {
    session++;
  });

  const openDialog = () => {
    title.textContent = "Keymap library";
    note.hidden = false;
    note.textContent = isConnected()
      ? "Load keymap replaces your layout and keeps your OLED type. Add layers keeps your layout and adds to it. Click Save afterward to store it on the pad."
      : "Connect your pad first if you want to use a keymap on it. Connecting replaces this layout with the one on the pad.";
    filter.disabled = false;
    dialog.showModal();
  };

  // An imported layout: replace the whole layout, or add some of its layers.
  const importLayout = (source, name) => {
    session++;
    pickerBack = () => importLayout(source, name);
    title.textContent = "Import " + name;
    note.hidden = true;
    filterRow.hidden = true;
    setStatus("");
    const replace = button("Replace layout", () => {
      const error = onReplace(structuredClone(source), { name });
      if (error) {
        setStatus("Import rejected: " + error, true);
      } else {
        dialog.close();
      }
    }, "primary");
    const addLayers = button("Add layers", () => showPicker(source, { name }));
    const footer = el("div", "library-actions");
    footer.append(replace, addLayers);
    list.replaceChildren(
      el("p", "library-note", "Replace layout swaps your whole layout for this file. Add layers keeps your layout and adds the layers you choose."),
      footer
    );
    if (!dialog.open) {
      dialog.showModal();
    }
    replace.focus();
  };

  return {
    open: async function open() {
      const current = ++session;
      pickerBack = null;
      openDialog();
      if (!catalog) {
        filterRow.hidden = true;
        list.replaceChildren();
        setStatus("Loading keymaps…");
        try {
          const data = await fetchJson("index.json");
          if (!Array.isArray(data)) {
            throw new Error("unexpected catalog format");
          }
          catalog = data.filter((entry) => !catalogEntryError(entry));
        } catch (err) {
          if (current === session) {
            setStatus(`Could not load the keymap library: ${err.message}`, true);
          }
          return;
        }
        if (current !== session) {
          return;
        }
      }
      const systems = [...new Set(catalog.map((entry) => entry.os))].sort();
      filter.replaceChildren(new Option("All", ""), ...systems.map((os) => new Option(os, os)));
      filterRow.hidden = catalog.length === 0;
      renderList();
      if (!catalog.length) {
        setStatus("The keymap library is empty.");
      }
    },
    importLayout,
  };
}
