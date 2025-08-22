// content.js
(() => {
  // Create a Shadow DOM overlay to avoid clashing with page styles.
  const host = document.createElement('div');
  host.id = 'cookie-overlay-root';
  host.style.all = 'initial'; // reduce inherited styles
  host.style.position = 'fixed';
  host.style.top = '16px';
  host.style.right = '16px';
  host.style.zIndex = '2147483647';
  host.style.display = 'none'; // hidden until toggled
  host.attachShadow({ mode: 'open' });
  document.documentElement.appendChild(host);

  const shadow = host.shadowRoot;

  // Basic UI template
  const container = document.createElement('div');
  container.className = 'co-card';
  container.innerHTML = `
    <div class="co-header">
      <div class="co-title">Cookie Overlay</div>
      <button class="co-close" title="Hide">×</button>
    </div>
    <div class="co-body">
      <div class="co-row"><strong>URL:</strong> <span id="co-url"></span></div>
      <div class="co-row"><strong>Domain:</strong> <span id="co-domain"></span></div>
      <div class="co-row"><strong>HTTPS:</strong> <span id="co-https"></span></div>

      <div class="co-actions">
        <button id="co-perm-btn">Grant Cookie Access</button>
        <button id="co-show-btn" disabled>Show Cookies</button>
        <button id="co-revoke-btn" disabled>Revoke Access</button>
        <button id="co-clear-btn" disabled>Clear All Cookies</button>
      </div>

      <div id="co-status" class="co-status"></div>
      <div id="co-list" class="co-list"></div>
    </div>
  `;

  // Inject stylesheet into shadow root (scoped)
  const style = document.createElement('style');
  style.textContent = `
    .co-card { font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Ubuntu, Cantarell;
      width: 360px; max-height: 70vh; overflow: auto; background: #111; color: #f5f5f5;
      border: 1px solid #333; border-radius: 12px; box-shadow: 0 10px 28px rgba(0,0,0,.45); }
    .co-header { display:flex; align-items:center; justify-content:space-between; padding: 10px 12px; border-bottom: 1px solid #2a2a2a; }
    .co-title { font-weight: 700; }
    .co-close { background: transparent; border: none; color: #bbb; font-size: 20px; cursor: pointer; }
    .co-body { padding: 12px; }
    .co-row { margin: 6px 0; word-break: break-all; }
    .co-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 12px 0; }
    .co-actions button { padding: 8px; border-radius: 8px; border: 1px solid #2a2a2a; background: #1a1a1a; color: #eee; cursor: pointer; }
    .co-actions button:disabled { opacity: .5; cursor: not-allowed; }
    .co-status { font-size: 12px; color: #a0aec0; margin-top: 6px; }
    .co-list { margin-top: 10px; background: #0d0d0d; border: 1px solid #222; border-radius: 8px; padding: 8px; }
    .co-cookie { padding: 6px; border-bottom: 1px dashed #2a2a2a; font-size: 12px; }
    .co-cookie:last-child { border-bottom: none; }
    .co-key { color: #9ae6b4; }
    .co-val { color: #e2e8f0; }
    .co-meta { color: #a0aec0; font-size: 11px; }
  `;

  shadow.append(style, container);

  const $ = (sel) => shadow.querySelector(sel);
  const url = location.href;
  const domain = location.hostname;
  const isHttps = location.protocol === 'https:';

  $('#co-url').textContent = url;
  $('#co-domain').textContent = domain;
  $('#co-https').textContent = isHttps ? 'Yes' : 'No';

  const statusEl = $('#co-status');
  const listEl = $('#co-list');
  const permBtn = $('#co-perm-btn');
  const showBtn = $('#co-show-btn');
  const revokeBtn = $('#co-revoke-btn');
  const clearBtn = $('#co-clear-btn');
  const closeBtn = shadow.querySelector('.co-close');

  let permissionGranted = false;
  let visible = false;

  function setStatus(msg) { statusEl.textContent = msg || ''; }
  function setButtons() {
    showBtn.disabled = !permissionGranted;
    revokeBtn.disabled = !permissionGranted;
    clearBtn.disabled = !permissionGranted;
    permBtn.textContent = permissionGranted ? 'Cookie Access Granted' : 'Grant Cookie Access';
    permBtn.disabled = permissionGranted; // if granted, disable to prevent redundant requests
  }

  function renderCookies(cookies) {
    if (!cookies || cookies.length === 0) {
      listEl.innerHTML = '<div class="co-cookie">No cookies found for this URL.</div>';
      return;
    }
    listEl.innerHTML = cookies.map(c => {
      const meta = [
        c.domain ? `domain=${c.domain}` : '',
        c.path ? `path=${c.path}` : '',
        c.secure ? 'secure' : '',
        c.httpOnly ? 'httpOnly' : '',
        c.sameSite ? `sameSite=${c.sameSite}` : '',
        typeof c.expirationDate === 'number' ? `exp=${new Date(c.expirationDate*1000).toISOString()}` : 'session'
      ].filter(Boolean).join(' · ');
      return `<div class="co-cookie"><span class="co-key">${c.name}</span>=<span class="co-val">${c.value}</span><div class="co-meta">${meta}</div></div>`;
    }).join('');
  }

  async function checkPermission() {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage({ type: "CHECK_COOKIES_PERMISSION", url }, (res) => {
        permissionGranted = !!(res && res.ok);
        setButtons();
        resolve(permissionGranted);
      });
    });
  }

  async function requestPermission() {
    setStatus('Requesting cookie permission…');
    chrome.runtime.sendMessage({ type: "REQUEST_COOKIES_PERMISSION", url }, (res) => {
      if (res && res.ok) {
        permissionGranted = true;
        setButtons();
        setStatus('Permission granted. You can now view cookies.');
      } else {
        permissionGranted = false;
        setButtons();
        setStatus('Access Denied. You can try again.');
      }
    });
  }

  function fetchCookies() {
    setStatus('Fetching cookies…');
    chrome.runtime.sendMessage({ type: "FETCH_COOKIES", url }, (res) => {
      if (res && res.ok) {
        renderCookies(res.cookies);
        setStatus('');
      } else {
        setStatus('Failed to fetch cookies.' + (res?.error ? ` (${res.error})` : ''));
      }
    });
  }

  function revokePermission() {
    setStatus('Revoking permission…');
    chrome.runtime.sendMessage({ type: "REVOKE_COOKIES_PERMISSION", url }, (res) => {
      if (res && res.ok) {
        permissionGranted = false;
        setButtons();
        listEl.innerHTML = '';
        setStatus('Permission revoked.');
        // Also unsubscribe from updates
        chrome.runtime.sendMessage({ type: "UNSUBSCRIBE_COOKIES_UPDATES" }, () => {});
      } else {
        setStatus('Failed to revoke permission.');
      }
    });
  }

  function clearCookies() {
    if (!permissionGranted) return;
    setStatus('Clearing cookies…');
    chrome.runtime.sendMessage({ type: "CLEAR_DOMAIN_COOKIES", url }, (res) => {
      if (res && res.ok) {
        setStatus('All cookies cleared for this URL.');
        // Refresh list
        fetchCookies();
      } else {
        setStatus('Failed to clear cookies.' + (res?.error ? ` (${res.error})` : ''));
      }
    });
  }

  // Button handlers
  permBtn.addEventListener('click', requestPermission);
  showBtn.addEventListener('click', fetchCookies);
  revokeBtn.addEventListener('click', revokePermission);
  clearBtn.addEventListener('click', clearCookies);
  closeBtn.addEventListener('click', () => {
    visible = false;
    host.style.display = 'none';
  });

  // Toggle overlay on action click
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === "TOGGLE_OVERLAY") {
      visible = !visible;
      host.style.display = visible ? 'block' : 'none';
      if (visible) {
        checkPermission();
      } else {
        // optional: unsubscribe when hidden
        chrome.runtime.sendMessage({ type: "UNSUBSCRIBE_COOKIES_UPDATES" }, () => {});
      }
    } else if (msg?.type === "COOKIES_UPDATED") {
      // Live update
      renderCookies(msg.cookies || []);
    }
  });

  // Pre-check permission in case user already granted earlier
  checkPermission();
})();
