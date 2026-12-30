// Keymap library picker. The catalog lives in keymaps/index.json and is
// checked by scripts/check-keymaps.mjs.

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

// onLoad(config, entry) returns an error string, or null once loaded.
export function createLibrary({ isConnected, onLoad }) {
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

  const setStatus = (text, isError = false) => {
    status.textContent = text;
    status.classList.toggle("error", isError);
  };

  const load = async (entry, actions) => {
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
      error = onLoad(config, entry);
    } catch (err) {
      error = err.message;
    }
    if (current !== session) {
      return;
    }
    filter.disabled = false;
    if (!error) {
      dialog.close();
      return;
    }
    setStatus(`Could not load ${entry.name}: ${error}`, true);
    for (const control of list.querySelectorAll("button")) {
      control.disabled = false;
    }
    showLoad(entry, actions);
  };

  const showLoad = (entry, actions) => {
    actions.classList.remove("confirming");
    actions.replaceChildren(button("Load", () => showConfirm(entry, actions)));
  };

  const showConfirm = (entry, actions) => {
    for (const other of list.querySelectorAll(".library-actions.confirming")) {
      other.reset();
    }
    setStatus("");
    const replace = button("Replace", () => load(entry, actions), "primary");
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

  return async function open() {
    const current = ++session;
    note.textContent = isConnected()
      ? "Loading a keymap replaces your layout and keeps your OLED type. Click Save afterward to store it on the pad."
      : "Connect your pad first if you want to use a keymap on it. Connecting replaces this layout with the one on the pad.";
    filter.disabled = false;
    dialog.showModal();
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
  };
}
