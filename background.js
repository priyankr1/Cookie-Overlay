// background.js (service worker)

// Keep track of which tabs have subscribed to cookie change updates and for which URL.
const tabSubscriptions = new Map(); // tabId -> url

// Toggle overlay when user clicks the toolbar icon.
chrome.action.onClicked.addListener(async (tab) => {
  if (!tab || !tab.id) return;
  chrome.tabs.sendMessage(tab.id, { type: "TOGGLE_OVERLAY" });
});

// Utility: get origin pattern (for runtime host permission) from a URL.
function originPatternFromUrl(urlStr) {
  try {
    const u = new URL(urlStr);
    // Permissions API expects patterns like https://example.com/*
    return `${u.origin}/*`;
  } catch (e) {
    return null;
  }
}

// Messaging from content script
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    switch (message?.type) {
      case "REQUEST_COOKIES_PERMISSION": {
        const originPattern = originPatternFromUrl(message.url);
        if (!originPattern) {
          sendResponse({ ok: false, error: "Invalid URL" });
          return;
        }
        // Request both "cookies" api and the specific origin as a host permission (least-privilege).
        const granted = await chrome.permissions.request({
          permissions: ["cookies"],
          origins: [originPattern],
        });
        sendResponse({ ok: granted });
        break;
      }

      case "CHECK_COOKIES_PERMISSION": {
        const originPattern = originPatternFromUrl(message.url);
        const has = await chrome.permissions.contains({
          permissions: ["cookies"],
          origins: originPattern ? [originPattern] : [],
        });
        sendResponse({ ok: has });
        break;
      }

      case "FETCH_COOKIES": {
        try {
          const cookies = await chrome.cookies.getAll({ url: message.url });
          // Remember this tab wants live updates for this url.
          if (sender?.tab?.id) {
            tabSubscriptions.set(sender.tab.id, message.url);
          }
          sendResponse({ ok: true, cookies });
        } catch (e) {
          sendResponse({ ok: false, error: String(e) });
        }
        break;
      }

      case "REVOKE_COOKIES_PERMISSION": {
        const originPattern = originPatternFromUrl(message.url);
        if (!originPattern) {
          sendResponse({ ok: false, error: "Invalid URL" });
          return;
        }
        const removed = await chrome.permissions.remove({
          permissions: ["cookies"],
          origins: [originPattern],
        });
        // Also stop live updates for this tab if applicable
        if (sender?.tab?.id) {
          tabSubscriptions.delete(sender.tab.id);
        }
        sendResponse({ ok: removed });
        break;
      }

      case "CLEAR_DOMAIN_COOKIES": {
        try {
          const cookies = await chrome.cookies.getAll({ url: message.url });
          await Promise.all(
            cookies.map(c => chrome.cookies.remove({ url: message.url, name: c.name }))
          );
          sendResponse({ ok: true });
        } catch (e) {
          sendResponse({ ok: false, error: String(e) });
        }
        break;
      }

      case "UNSUBSCRIBE_COOKIES_UPDATES": {
        if (sender?.tab?.id) {
          tabSubscriptions.delete(sender.tab.id);
        }
        sendResponse({ ok: true });
        break;
      }

      default:
        // no-op
        break;
    }
  })();
  // Indicate we will respond asynchronously
  return true;
});

// Listen for real-time cookie changes and push updates to subscribed tabs.
chrome.cookies.onChanged.addListener(async (changeInfo) => {
  // For each subscribed tab, refetch cookies for that URL and send an update.
  for (const [tabId, url] of tabSubscriptions.entries()) {
    try {
      const cookies = await chrome.cookies.getAll({ url });
      chrome.tabs.sendMessage(tabId, { type: "COOKIES_UPDATED", cookies });
    } catch (e) {
      // If we can't reach the tab, remove subscription.
      tabSubscriptions.delete(tabId);
    }
  }
});

// Clean up subscription map when tabs are closed.
chrome.tabs.onRemoved.addListener((tabId) => {
  tabSubscriptions.delete(tabId);
});
