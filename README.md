# Cookie Overlay (Chrome MV3)

A minimal-permission Chrome extension that injects a content script into **every page** but only shows an overlay when you click the toolbar icon. With runtime permission, it can display and live‑update cookies for the current site, and optionally revoke permission or clear cookies.

## Features
- Content script runs on every page; overlay UI appears only when toggled by the action button.
- Shows page URL, domain and HTTPS status.
- **Runtime permissions** for `cookies` + per‑origin host access (requested only when the user clicks "Grant Cookie Access").
- Fetch cookies asynchronously via background service worker.
- Live updates using `chrome.cookies.onChanged`.
- Bonus: Revoke permission, clear all cookies for current URL.

## Why runtime permission?
- The extension does **not** declare `cookies` in the manifest. Instead, it calls `chrome.permissions.request()` at runtime for both `cookies` and the **current origin pattern** (e.g. `https://example.com/*`). This keeps permission scope as small as possible at the time of use.

## Architecture
- **content.js** injects an overlay (in a Shadow DOM to avoid page CSS collisions). It never exposes cookie data to `window`.
- **background.js** (service worker) owns privileged APIs:
  - Handles permission requests/removals
  - Fetches cookies via `chrome.cookies.getAll({ url })`
  - Listens to `chrome.cookies.onChanged` and pushes new lists to subscribed tabs
- **Messaging**:
  - Content → Background: `REQUEST_COOKIES_PERMISSION`, `CHECK_COOKIES_PERMISSION`, `FETCH_COOKIES`, `REVOKE_COOKIES_PERMISSION`, `CLEAR_DOMAIN_COOKIES`, `UNSUBSCRIBE_COOKIES_UPDATES`
  - Background → Content: `COOKIES_UPDATED`, `TOGGLE_OVERLAY` (relayed from `chrome.action.onClicked`)

## Security Considerations
- **Isolated World**: Content script runs in an isolated environment; the overlay uses **Shadow DOM** to reduce style/script interference.
- **Least privilege**: No `cookies` permission in the manifest; requested per‑origin, on demand.
- **No `eval`**, no dynamic script execution; strict separation of concerns.
- Sensitive cookie data stays in the extension context; it is never injected into the page environment.