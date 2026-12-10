let panicHotkey = {
  ctrl: false,
  alt: true,
  shift: true,
  meta: false,
  key: "X"
};

let restoreHotkey = {
  ctrl: false,
  alt: true,
  shift: true,
  meta: false,
  key: "R"
};

function syncHotkeys() {
  chrome.storage.local.get({ panicHotkey: panicHotkey, restoreHotkey: restoreHotkey }, (data) => {
    if (data.panicHotkey && data.panicHotkey.key) {
      panicHotkey = data.panicHotkey;
    }
    if (data.restoreHotkey && data.restoreHotkey.key) {
      restoreHotkey = data.restoreHotkey;
    }
  });
}

syncHotkeys();

chrome.storage.onChanged.addListener((changes) => {
  if (changes.panicHotkey && changes.panicHotkey.newValue) {
    panicHotkey = changes.panicHotkey.newValue;
  }
  if (changes.restoreHotkey && changes.restoreHotkey.newValue) {
    restoreHotkey = changes.restoreHotkey.newValue;
  }
});

function matchesHotkey(e, hk) {
  if (!hk || !hk.key) return false;
  const pressedKey = e.key.length === 1 ? e.key.toUpperCase() : e.key;
  const targetKey = hk.key.length === 1 ? hk.key.toUpperCase() : hk.key;
  return (
    Boolean(e.ctrlKey) === Boolean(hk.ctrl) &&
    Boolean(e.altKey) === Boolean(hk.alt) &&
    Boolean(e.shiftKey) === Boolean(hk.shift) &&
    Boolean(e.metaKey) === Boolean(hk.meta) &&
    pressedKey === targetKey
  );
}

window.addEventListener(
  "keydown",
  (e) => {
    if (["Control", "Alt", "Shift", "Meta"].includes(e.key)) return;

    const activeEl = document.activeElement;
    const isTyping =
      activeEl &&
      (activeEl.tagName === "INPUT" ||
        activeEl.tagName === "TEXTAREA" ||
        activeEl.isContentEditable);

    const hasModifier = e.ctrlKey || e.altKey || e.metaKey;
    if (isTyping && !hasModifier && e.key.length === 1) {
      return;
    }

    if (matchesHotkey(e, panicHotkey)) {
      e.preventDefault();
      e.stopPropagation();
      chrome.runtime.sendMessage({ action: "panicNow" });
    } else if (matchesHotkey(e, restoreHotkey)) {
      e.preventDefault();
      e.stopPropagation();
      chrome.runtime.sendMessage({ action: "restoreNow" });
    }
  },
  true
);
