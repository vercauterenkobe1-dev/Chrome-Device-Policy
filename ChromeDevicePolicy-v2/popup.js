const DEFAULT_ALLOWED = [
  "classroom.google.com",
  "docs.google.com",
  "bookwidgets.com",
  "project.apps4lab.be"
];

const THEMES = [
  {
    id: "theme-google",
    name: "Simple Google Settings",
    desc: "Clean, official grey Chrome Settings look",
    colors: ["#292a2d", "#202124", "#8ab4f8"]
  },
  {
    id: "theme-hacker",
    name: "Matrix Terminal",
    desc: "Classic neon green hacker console",
    colors: ["#050805", "#0a120a", "#00ff41"]
  },
  {
    id: "theme-cyberpunk",
    name: "Cyberpunk Neon",
    desc: "Electric cyan and magenta night city",
    colors: ["#120822", "#ff2a85", "#00f0ff"]
  },
  {
    id: "theme-ocean",
    name: "Midnight Ocean",
    desc: "Deep slate blue with crisp sky accents",
    colors: ["#0b192c", "#112540", "#38bdf8"]
  },
  {
    id: "theme-sunset",
    name: "Sunset Vaporwave",
    desc: "Warm rose dark mode with golden highlights",
    colors: ["#1f1118", "#fb7185", "#fbbf24"]
  }
];

let currentSites = [...DEFAULT_ALLOWED];
let selectedTheme = "theme-google";
let panicHotkey = { ctrl: false, alt: true, shift: true, meta: false, key: "X" };
let restoreHotkey = { ctrl: false, alt: true, shift: true, meta: false, key: "R" };
let activeRecorder = null;

const managedView = document.getElementById("managedView");
const secretMenu = document.getElementById("secretMenu");
const secretTrigger = document.getElementById("secretTrigger");
const backBtn = document.getElementById("backBtn");
const saveBtn = document.getElementById("saveBtn");
const restoreBtn = document.getElementById("restoreBtn");
const testPanicBtn = document.getElementById("testPanicBtn");
const statusDiv = document.getElementById("status");
const shadowStatusBadge = document.getElementById("shadowStatusBadge");

const modeRadios = document.querySelectorAll('input[name="mode"]');
const openOnStartupCheckbox = document.getElementById("openOnStartup");
const decoyWorkspaceCheckbox = document.getElementById("decoyWorkspaceEnabled");
const tabCloakEnabledCheckbox = document.getElementById("tabCloakEnabled");
const cloakPresetSelect = document.getElementById("cloakPreset");

const panicHotkeyRecorder = document.getElementById("panicHotkeyRecorder");
const restoreHotkeyRecorder = document.getElementById("restoreHotkeyRecorder");

const newSiteInput = document.getElementById("newSiteInput");
const addSiteBtn = document.getElementById("addSiteBtn");
const siteListDiv = document.getElementById("siteList");
const themeGridDiv = document.getElementById("themeGrid");

function formatHotkey(hk, fallbackText) {
  if (!hk || !hk.key) return fallbackText;
  const parts = [];
  if (hk.ctrl) parts.push("Ctrl");
  if (hk.alt) parts.push("Alt");
  if (hk.shift) parts.push("Shift");
  if (hk.meta) parts.push("Win/Cmd");
  const displayKey = hk.key === " " ? "Space" : hk.key.length === 1 ? hk.key.toUpperCase() : hk.key;
  parts.push(displayKey);
  return parts.join(" + ");
}

function setupHotkeyRecorder(el, getObj, setObj, fallbackText) {
  el.addEventListener("click", () => {
    activeRecorder = { el, getObj, setObj, fallbackText };
    panicHotkeyRecorder.classList.remove("recording");
    restoreHotkeyRecorder.classList.remove("recording");
    el.classList.add("recording");
    el.textContent = "Press keys...";
    el.focus();
  });

  el.addEventListener("blur", () => {
    if (activeRecorder && activeRecorder.el === el) {
      activeRecorder = null;
      el.classList.remove("recording");
      el.textContent = formatHotkey(getObj(), fallbackText);
    }
  });

  el.addEventListener("keydown", (e) => {
    if (!activeRecorder || activeRecorder.el !== el) return;
    e.preventDefault();
    e.stopPropagation();

    if (["Control", "Alt", "Shift", "Meta"].includes(e.key)) {
      const temp = [];
      if (e.ctrlKey) temp.push("Ctrl");
      if (e.altKey) temp.push("Alt");
      if (e.shiftKey) temp.push("Shift");
      if (e.metaKey) temp.push("Win/Cmd");
      el.textContent = temp.join(" + ") + " + ...";
      return;
    }

    const updated = {
      ctrl: e.ctrlKey,
      alt: e.altKey,
      shift: e.shiftKey,
      meta: e.metaKey,
      key: e.key.length === 1 ? e.key.toUpperCase() : e.key
    };
    setObj(updated);
    activeRecorder = null;
    el.classList.remove("recording");
    el.textContent = formatHotkey(updated, fallbackText);
  });
}

setupHotkeyRecorder(
  panicHotkeyRecorder,
  () => panicHotkey,
  (val) => {
    panicHotkey = val;
  },
  "Alt + Shift + X"
);

setupHotkeyRecorder(
  restoreHotkeyRecorder,
  () => restoreHotkey,
  (val) => {
    restoreHotkey = val;
  },
  "Alt + Shift + R"
);

function updateShadowBadge(session) {
  const count = session && Array.isArray(session.tabs) ? session.tabs.length : 0;
  if (count > 0) {
    shadowStatusBadge.textContent = count + (count === 1 ? " hidden tab saved" : " hidden tabs saved");
    restoreBtn.disabled = false;
  } else {
    shadowStatusBadge.textContent = "No hidden session";
    restoreBtn.disabled = true;
  }
}

function applyThemeClass(themeId, isMenuOpen) {
  THEMES.forEach((t) => document.body.classList.remove(t.id));
  if (isMenuOpen) {
    document.body.classList.add("menu-active");
    document.body.classList.add(themeId || "theme-google");
  } else {
    document.body.classList.remove("menu-active");
    document.body.classList.add("theme-google");
  }
}

function renderSiteList() {
  siteListDiv.innerHTML = "";
  currentSites.forEach((site, index) => {
    const item = document.createElement("div");
    item.className = "site-item";

    const label = document.createElement("span");
    label.textContent = site;

    const removeBtn = document.createElement("button");
    removeBtn.className = "site-remove";
    removeBtn.textContent = "×";
    removeBtn.title = "Remove";
    removeBtn.addEventListener("click", () => {
      currentSites.splice(index, 1);
      renderSiteList();
    });

    item.appendChild(label);
    item.appendChild(removeBtn);
    siteListDiv.appendChild(item);
  });
}

function renderThemeCards() {
  themeGridDiv.innerHTML = "";
  THEMES.forEach((theme) => {
    const card = document.createElement("div");
    card.className = "theme-card" + (selectedTheme === theme.id ? " selected" : "");

    const info = document.createElement("div");
    info.className = "row-info";
    const title = document.createElement("span");
    title.className = "row-label";
    title.textContent = theme.name;
    const desc = document.createElement("span");
    desc.className = "row-desc";
    desc.textContent = theme.desc;
    info.appendChild(title);
    info.appendChild(desc);

    const swatches = document.createElement("div");
    swatches.className = "theme-swatches";
    theme.colors.forEach((c) => {
      const dot = document.createElement("span");
      dot.className = "swatch";
      dot.style.backgroundColor = c;
      swatches.appendChild(dot);
    });

    card.appendChild(info);
    card.appendChild(swatches);

    card.addEventListener("click", () => {
      selectedTheme = theme.id;
      applyThemeClass(selectedTheme, true);
      renderThemeCards();
    });

    themeGridDiv.appendChild(card);
  });
}

document.querySelectorAll(".nav-tab").forEach((tabBtn) => {
  tabBtn.addEventListener("click", () => {
    document.querySelectorAll(".nav-tab").forEach((b) => b.classList.remove("active"));
    document.querySelectorAll(".tab-content").forEach((c) => c.classList.remove("active"));
    tabBtn.classList.add("active");
    document.getElementById("tab-" + tabBtn.dataset.tab).classList.add("active");
  });
});

function handleAddSite() {
  const raw = newSiteInput.value.trim().toLowerCase();
  if (!raw) return;
  const cleaned = raw.replace(/^https?:\/\//, "").replace(/\/$/, "");
  if (cleaned && !currentSites.includes(cleaned)) {
    currentSites.push(cleaned);
    renderSiteList();
  }
  newSiteInput.value = "";
}

addSiteBtn.addEventListener("click", handleAddSite);
newSiteInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") handleAddSite();
});

chrome.storage.local.get(
  {
    mode: "whitelist",
    allowedSites: DEFAULT_ALLOWED,
    openOnStartup: true,
    decoyWorkspaceEnabled: true,
    tabCloakEnabled: true,
    cloakPreset: "docs",
    panicHotkey: panicHotkey,
    restoreHotkey: restoreHotkey,
    theme: "theme-google",
    shadowSession: null
  },
  (data) => {
    currentSites =
      Array.isArray(data.allowedSites) && data.allowedSites.length > 0
        ? [...data.allowedSites]
        : [...DEFAULT_ALLOWED];
    selectedTheme = data.theme || "theme-google";
    if (data.panicHotkey && data.panicHotkey.key) panicHotkey = data.panicHotkey;
    if (data.restoreHotkey && data.restoreHotkey.key) restoreHotkey = data.restoreHotkey;

    panicHotkeyRecorder.textContent = formatHotkey(panicHotkey, "Alt + Shift + X");
    restoreHotkeyRecorder.textContent = formatHotkey(restoreHotkey, "Alt + Shift + R");

    openOnStartupCheckbox.checked = data.openOnStartup !== false;
    decoyWorkspaceCheckbox.checked = data.decoyWorkspaceEnabled !== false;
    tabCloakEnabledCheckbox.checked = data.tabCloakEnabled !== false;
    cloakPresetSelect.value = data.cloakPreset || "docs";
    modeRadios.forEach((r) => {
      r.checked = r.value === data.mode;
    });

    updateShadowBadge(data.shadowSession);
    renderSiteList();
    renderThemeCards();
  }
);

chrome.storage.onChanged.addListener((changes) => {
  if (changes.shadowSession) {
    updateShadowBadge(changes.shadowSession.newValue);
  }
});

secretTrigger.addEventListener("click", () => {
  managedView.style.display = "none";
  secretMenu.style.display = "flex";
  applyThemeClass(selectedTheme, true);
});

backBtn.addEventListener("click", () => {
  secretMenu.style.display = "none";
  managedView.style.display = "flex";
  applyThemeClass("theme-google", false);
  statusDiv.textContent = "";
});

saveBtn.addEventListener("click", () => {
  const selectedMode = document.querySelector('input[name="mode"]:checked').value;
  if (currentSites.length === 0) {
    currentSites = [...DEFAULT_ALLOWED];
    renderSiteList();
  }

  chrome.storage.local.set(
    {
      mode: selectedMode,
      allowedSites: currentSites,
      openOnStartup: openOnStartupCheckbox.checked,
      decoyWorkspaceEnabled: decoyWorkspaceCheckbox.checked,
      tabCloakEnabled: tabCloakEnabledCheckbox.checked,
      cloakPreset: cloakPresetSelect.value,
      panicHotkey: panicHotkey,
      restoreHotkey: restoreHotkey,
      theme: selectedTheme
    },
    () => {
      statusDiv.textContent = "Settings saved and applied.";
      setTimeout(() => {
        statusDiv.textContent = "";
      }, 2500);
      chrome.runtime.sendMessage({ action: "applyNow" });
    }
  );
});

testPanicBtn.addEventListener("click", () => {
  chrome.runtime.sendMessage({ action: "panicNow" });
});

restoreBtn.addEventListener("click", () => {
  chrome.runtime.sendMessage({ action: "restoreNow" });
});
