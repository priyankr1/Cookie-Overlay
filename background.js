
const tabSubscriptions = new Map();

chrome.action.onClicked.addListener(async (tab) => {
  if (!tab || !tab.id) return;
  chrome.tabs.sendMessage(tab.id, { type: "TOGGLE_OVERLAY" });
});

function originPatternFromUrl(urlStr) {
  try {
    const u = new URL(urlStr);
    return `${u.origin}/*`;
  } catch (e) {
    return null;
  }
}


chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    switch (message?.type) {
      case "REQUEST_COOKIES_PERMISSION": {
        const originPattern = originPatternFromUrl(message.url);
        if (!originPattern) {
          sendResponse({ ok: false, error: "Invalid URL" });
          return;
        }
        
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
        break;
    }
  })();
  return true;
});

chrome.cookies.onChanged.addListener(async (changeInfo) => {
  for (const [tabId, url] of tabSubscriptions.entries()) {
    try {
      const cookies = await chrome.cookies.getAll({ url });
      chrome.tabs.sendMessage(tabId, { type: "COOKIES_UPDATED", cookies });
    } catch (e) {
      tabSubscriptions.delete(tabId);
    }
  }
});
chrome.tabs.onRemoved.addListener((tabId) => {
  tabSubscriptions.delete(tabId);
});
