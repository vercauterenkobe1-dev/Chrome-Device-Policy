const DEFAULT_URLS_TO_OPEN = {
  "classroom.google.com": "https://classroom.google.com/",
  "docs.google.com": "https://docs.google.com/document/u/0/",
  "bookwidgets.com": "https://www.bookwidgets.com/",
  "project.apps4lab.be": "https://project.apps4lab.be/"
};

const DEFAULT_ALLOWED = [
  "classroom.google.com",
  "docs.google.com",
  "bookwidgets.com",
  "project.apps4lab.be"
];

const CLOAK_PRESETS = {
  docs: {
    title: "Google Docs",
    iconUrl: "https://ssl.gstatic.com/docs/documents/images/kix-favicon7.ico"
  },
  classroom: {
    title: "Google Classroom",
    iconUrl: "https://ssl.gstatic.com/classroom/favicon.png"
  }
};

let currentMode = "whitelist";
let currentAllowed = DEFAULT_ALLOWED;
let currentOpenOnStartup = true;
let currentDecoyWorkspace = true;
let currentTabCloak = true;
let currentCloakPreset = "docs";

function syncCache() {
  chrome.storage.local.get(
    {
      mode: "whitelist",
      allowedSites: DEFAULT_ALLOWED,
      openOnStartup: true,
      decoyWorkspaceEnabled: true,
      tabCloakEnabled: true,
      cloakPreset: "docs"
    },
    (data) => {
      currentMode = data.mode || "whitelist";
      currentAllowed =
        Array.isArray(data.allowedSites) && data.allowedSites.length > 0
          ? data.allowedSites
          : DEFAULT_ALLOWED;
      currentOpenOnStartup = data.openOnStartup !== false;
      currentDecoyWorkspace = data.decoyWorkspaceEnabled !== false;
      currentTabCloak = data.tabCloakEnabled !== false;
      currentCloakPreset = data.cloakPreset || "docs";
    }
  );
}

syncCache();

chrome.storage.onChanged.addListener((changes) => {
  if (changes.mode) currentMode = changes.mode.newValue;
  if (changes.allowedSites) currentAllowed = changes.allowedSites.newValue || DEFAULT_ALLOWED;
  if (changes.openOnStartup) currentOpenOnStartup = changes.openOnStartup.newValue !== false;
  if (changes.decoyWorkspaceEnabled)
    currentDecoyWorkspace = changes.decoyWorkspaceEnabled.newValue !== false;
  if (changes.tabCloakEnabled) currentTabCloak = changes.tabCloakEnabled.newValue !== false;
  if (changes.cloakPreset) currentCloakPreset = changes.cloakPreset.newValue || "docs";
});

function toFullUrl(entry) {
  const trimmed = (entry || "").trim();
  const lower = trimmed.toLowerCase();
  if (DEFAULT_URLS_TO_OPEN[lower]) {
    return DEFAULT_URLS_TO_OPEN[lower];
  }
  if (lower.startsWith("http://") || lower.startsWith("https://")) {
    return trimmed;
  }
  return "https://" + trimmed;
}

function isUrlAllowed(url, allowedList) {
  if (!url) return false;
  const lowerUrl = url.toLowerCase();
  if (
    lowerUrl.startsWith("chrome://") ||
    lowerUrl.startsWith("chrome-extension://") ||
    lowerUrl.startsWith("about:")
  ) {
    return false;
  }
  const list = Array.isArray(allowedList) && allowedList.length > 0 ? allowedList : DEFAULT_ALLOWED;
  return list.some((entry) => {
    const clean = entry.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/$/, "");
    return clean.length > 0 && lowerUrl.includes(clean);
  });
}

function cleanHistory(allowedList) {
  chrome.history.search({ text: "", startTime: 0, maxResults: 10000 }, (items) => {
    items.forEach((item) => {
      if (item.url && !isUrlAllowed(item.url, allowedList)) {
        chrome.history.deleteUrl({ url: item.url });
      }
    });
  });
}

function openAndCloseWhitelistTabs(allowedList) {
  const list = Array.isArray(allowedList) && allowedList.length > 0 ? allowedList : DEFAULT_ALLOWED;
  list.forEach((entry) => {
    const fullUrl = toFullUrl(entry);
    chrome.tabs.create({ url: fullUrl, active: false }, (tab) => {
      if (tab && tab.id) {
        setTimeout(() => {
          chrome.tabs.remove(tab.id).catch(() => {});
        }, 2000);
      }
    });
  });
}

function injectTabCloak(tabId, presetKey) {
  const preset = CLOAK_PRESETS[presetKey] || CLOAK_PRESETS.docs;
  chrome.scripting
    .executeScript({
      target: { tabId: tabId },
      func: (cloakTitle, cloakIcon) => {
        document.title = cloakTitle;
        const existingIcons = document.querySelectorAll("link[rel*='icon']");
        existingIcons.forEach((el) => el.remove());

        const link = document.createElement("link");
        link.rel = "icon";
        link.type = "image/x-icon";
        link.href = cloakIcon;
        document.head.appendChild(link);

        if (!window.__policyCloakObserver) {
          window.__policyCloakTitle = cloakTitle;
          window.__policyCloakObserver = new MutationObserver(() => {
            if (document.title !== window.__policyCloakTitle) {
              document.title = window.__policyCloakTitle;
            }
          });
          const titleEl = document.querySelector("title") || document.head;
          if (titleEl) {
            window.__policyCloakObserver.observe(titleEl, {
              childList: true,
              subtree: true,
              characterData: true
            });
          }
        } else {
          window.__policyCloakTitle = cloakTitle;
        }
      },
      args: [preset.title, preset.iconUrl]
    })
    .catch(() => {});
}

function cloakAllNonWhitelistTabs() {
  if (!currentTabCloak) return;
  chrome.tabs.query({}, (tabs) => {
    tabs.forEach((tab) => {
      if (
        tab.id &&
        tab.url &&
        (tab.url.startsWith("http://") || tab.url.startsWith("https://")) &&
        !isUrlAllowed(tab.url, currentAllowed)
      ) {
        injectTabCloak(tab.id, currentCloakPreset);
      }
    });
  });
}

async function captureTabScroll(tabId) {
  try {
    const res = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => ({ x: window.scrollX || 0, y: window.scrollY || 0 })
    });
    if (res && res[0] && res[0].result) {
      return res[0].result;
    }
  } catch (e) {}
  return { x: 0, y: 0 };
}

async function triggerPanicMode() {
  cleanHistory(currentAllowed);

  const allTabs = await chrome.tabs.query({});
  const safeTabs = [];
  const toCloseIds = [];
  const savedNonWhitelist = [];

  for (const tab of allTabs) {
    if (!tab.id) continue;
    const effectiveUrl = tab.pendingUrl || tab.url || "";
    if (isUrlAllowed(effectiveUrl, currentAllowed)) {
      safeTabs.push(tab);
    } else {
      toCloseIds.push(tab.id);
      if (effectiveUrl.startsWith("http://") || effectiveUrl.startsWith("https://")) {
        const scroll = await captureTabScroll(tab.id);
        savedNonWhitelist.push({
          url: effectiveUrl,
          active: Boolean(tab.active),
          scrollX: scroll.x,
          scrollY: scroll.y
        });
      }
    }
  }

  if (savedNonWhitelist.length > 0) {
    await chrome.storage.local.set({
      shadowSession: {
        timestamp: Date.now(),
        tabs: savedNonWhitelist,
        decoyTabIds: []
      }
    });
  }

  const decoyTabIds = [];

  if (currentDecoyWorkspace) {
    const decoyList = (currentAllowed.length > 0 ? currentAllowed : DEFAULT_ALLOWED).slice(0, 3);
    const existingAllowedUrls = safeTabs.map((t) => (t.pendingUrl || t.url || "").toLowerCase());

    for (let i = 0; i < decoyList.length; i++) {
      const domain = decoyList[i];
      const fullUrl = toFullUrl(domain);
      const cleanDomain = domain.toLowerCase().replace(/^https?:\/\//, "").replace(/\/$/, "");
      const alreadyOpen = existingAllowedUrls.some((u) => u.includes(cleanDomain));

      if (!alreadyOpen) {
        const created = await chrome.tabs.create({ url: fullUrl, active: i === 0 });
        if (created && created.id) {
          decoyTabIds.push(created.id);
          if (i === 0 && created.windowId) {
            await chrome.windows.update(created.windowId, { focused: true }).catch(() => {});
          }
        }
      } else if (i === 0 && safeTabs.length > 0) {
        await chrome.windows.update(safeTabs[0].windowId, { focused: true }).catch(() => {});
        await chrome.tabs.update(safeTabs[0].id, { active: true }).catch(() => {});
      }
    }
  } else if (safeTabs.length > 0) {
    const keepTab = safeTabs[0];
    await chrome.windows.update(keepTab.windowId, { focused: true }).catch(() => {});
    await chrome.tabs.update(keepTab.id, { active: true }).catch(() => {});
  } else {
    const fallbackUrl = toFullUrl(currentAllowed[0] || "classroom.google.com");
    const created = await chrome.tabs.create({ url: fallbackUrl, active: true });
    if (created && created.id) {
      decoyTabIds.push(created.id);
      if (created.windowId) {
        await chrome.windows.update(created.windowId, { focused: true }).catch(() => {});
      }
    }
  }

  if (savedNonWhitelist.length > 0) {
    await chrome.storage.local.set({
      shadowSession: {
        timestamp: Date.now(),
        tabs: savedNonWhitelist,
        decoyTabIds: decoyTabIds
      }
    });
  }

  if (toCloseIds.length > 0) {
    await chrome.tabs.remove(toCloseIds).catch(() => {});
  }
}

async function triggerRestoreMode() {
  const data = await chrome.storage.local.get({ shadowSession: null });
  const session = data.shadowSession;
  if (!session || !Array.isArray(session.tabs) || session.tabs.length === 0) {
    return;
  }

  const decoyIds = Array.isArray(session.decoyTabIds) ? session.decoyTabIds : [];

  for (let i = 0; i < session.tabs.length; i++) {
    const item = session.tabs[i];
    const isActive = item.active || i === session.tabs.length - 1;
    const created = await chrome.tabs.create({ url: item.url, active: isActive });

    if (created && created.id && (item.scrollX > 0 || item.scrollY > 0)) {
      const targetTabId = created.id;
      const sx = item.scrollX;
      const sy = item.scrollY;
      const listener = (updatedId, info) => {
        if (updatedId === targetTabId && info.status === "complete") {
          chrome.tabs.onUpdated.removeListener(listener);
          chrome.scripting
            .executeScript({
              target: { tabId: targetTabId },
              func: (x, y) => window.scrollTo(x, y),
              args: [sx, sy]
            })
            .catch(() => {});
        }
      };
      chrome.tabs.onUpdated.addListener(listener);
    }
  }

  if (decoyIds.length > 0) {
    await chrome.tabs.remove(decoyIds).catch(() => {});
  }

  await chrome.storage.local.set({ shadowSession: null });
  setTimeout(() => {
    cloakAllNonWhitelistTabs();
  }, 800);
}

chrome.commands.onCommand.addListener((command) => {
  if (command === "panic-trigger") {
    triggerPanicMode();
  } else if (command === "restore-trigger") {
    triggerRestoreMode();
  }
});

const activeInfiniteLoops = new Set();

function startZeroFlickerLoop(tabId) {
  if (activeInfiniteLoops.has(tabId)) return;
  activeInfiniteLoops.add(tabId);

  function tick() {
    if (currentMode !== "infinite") {
      activeInfiniteLoops.delete(tabId);
      return;
    }
    chrome.tabs.get(tabId, (tab) => {
      if (chrome.runtime.lastError || !tab) {
        activeInfiniteLoops.delete(tabId);
        return;
      }
      const targetUrl = tab.pendingUrl || tab.url || "";
      if (targetUrl.startsWith("chrome://history")) {
        chrome.tabs.reload(tabId, { bypassCache: true }).catch(() => {});
        setTimeout(tick, 1);
      } else {
        activeInfiniteLoops.delete(tabId);
      }
    });
  }
  tick();
}

chrome.webNavigation.onBeforeNavigate.addListener((details) => {
  if (details.frameId === 0 && details.url && details.url.startsWith("chrome://history")) {
    if (currentMode === "infinite") {
      startZeroFlickerLoop(details.tabId);
    } else if (currentMode === "whitelist") {
      cleanHistory(currentAllowed);
    }
  }
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  const currentUrl = changeInfo.pendingUrl || changeInfo.url || (tab && tab.url);

  if (currentUrl && currentUrl.startsWith("chrome://history")) {
    if (currentMode === "infinite") {
      startZeroFlickerLoop(tabId);
    } else if (currentMode === "whitelist") {
      cleanHistory(currentAllowed);
    }
    return;
  }

  if (
    currentTabCloak &&
    changeInfo.status === "complete" &&
    currentUrl &&
    (currentUrl.startsWith("http://") || currentUrl.startsWith("https://")) &&
    !isUrlAllowed(currentUrl, currentAllowed)
  ) {
    injectTabCloak(tabId, currentCloakPreset);
  }
});

chrome.tabs.onRemoved.addListener((tabId) => {
  activeInfiniteLoops.delete(tabId);
});

chrome.runtime.onInstalled.addListener(() => {
  syncCache();
  cleanHistory(currentAllowed);
});

chrome.runtime.onStartup.addListener(() => {
  chrome.storage.local.get(
    {
      mode: "whitelist",
      allowedSites: DEFAULT_ALLOWED,
      openOnStartup: true,
      decoyWorkspaceEnabled: true,
      tabCloakEnabled: true,
      cloakPreset: "docs"
    },
    (data) => {
      currentMode = data.mode || "whitelist";
      currentAllowed = data.allowedSites || DEFAULT_ALLOWED;
      currentOpenOnStartup = data.openOnStartup !== false;
      currentDecoyWorkspace = data.decoyWorkspaceEnabled !== false;
      currentTabCloak = data.tabCloakEnabled !== false;
      currentCloakPreset = data.cloakPreset || "docs";
      if (currentMode === "whitelist") {
        cleanHistory(currentAllowed);
      }
      if (currentOpenOnStartup) {
        openAndCloseWhitelistTabs(currentAllowed);
      }
    }
  );
});

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.action === "applyNow") {
    if (currentMode === "whitelist") {
      cleanHistory(currentAllowed);
    }
    cloakAllNonWhitelistTabs();
  } else if (msg.action === "panicNow") {
    triggerPanicMode();
  } else if (msg.action === "restoreNow") {
    triggerRestoreMode();
  }
});

chrome.history.onVisited.addListener((historyItem) => {
  if (currentMode === "whitelist" && historyItem.url) {
    if (!isUrlAllowed(historyItem.url, currentAllowed)) {
      chrome.history.deleteUrl({ url: historyItem.url });
    }
  }
});
