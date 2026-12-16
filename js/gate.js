/* Licence unlock (Lemon Squeezy), first-run setup, app install and backup reminders.
   Everything here runs in the browser: there is no server of ours. */
'use strict';
(() => {
  const P = window.PRODUCT || {};
  const LIC_KEY = 'webPlannerPE.license';
  const LS_API = 'https://api.lemonsqueezy.com/v1/licenses/';
  const configured = !!P.lsStoreId;
  const devHost = location.protocol === 'file:' || ['localhost', '127.0.0.1'].includes(location.hostname);
  const REVALIDATE_MS = 7 * 864e5;
  let installPrompt = null;

  const lic = () => { try { return JSON.parse(localStorage.getItem(LIC_KEY)); } catch (e) { return null; } };
  const setLic = (v) => { try { v ? localStorage.setItem(LIC_KEY, JSON.stringify(v)) : localStorage.removeItem(LIC_KEY); } catch (e) { /* ignore */ } };
  const mask = (k) => (k ? k.slice(0, 4) + '••••-••••-' + k.slice(-4) : '');

  function device() {
    const u = navigator.userAgent;
    const os = /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) || (/Mac/.test(u) && navigator.maxTouchPoints > 1) ? 'iPad'
      : /Android/.test(u) ? 'Android' : /Mac/.test(u) ? 'Mac' : /Windows/.test(u) ? 'Windows' : /Linux/.test(u) ? 'Linux' : 'Device';
    return `${os} · ${new Date().toISOString().slice(0, 10)}`;
  }
  async function api(path, fields) {
    const body = new URLSearchParams(fields);
    const r = await fetch(LS_API + path, { method: 'POST', headers: { Accept: 'application/json' }, body });
    let data = {};
    try { data = await r.json(); } catch (e) { /* ignore */ }
    return data;
  }
  const rightProduct = (m) => m && +m.store_id === +P.lsStoreId && (!P.lsProductId || +m.product_id === +P.lsProductId);

  /* ---------- overlay ---------- */
  function overlay(html) {
    let o = $('#gate');
    if (!o) { o = document.createElement('div'); o.id = 'gate'; o.className = 'gate'; document.body.appendChild(o); }
    o.innerHTML = `<div class="gate-card">${html}</div>`;
    document.body.classList.add('gated');
    return o;
  }
  function closeOverlay() { $('#gate')?.remove(); document.body.classList.remove('gated'); }
  const logo = `<div class="gate-logo">${$('.logo')?.innerHTML || ''}</div>`;

  function licenceScreen(msg = '') {
    overlay(`${logo}
      <h1 class="big">${esc(P.name || 'Planner 2027').toUpperCase()}</h1>
      <p class="gate-tag">your friendly neighborhood planner</p>
      <p class="sub">Enter the licence key from your purchase email to unlock this device. Your planner stays private on this device — nothing is uploaded.</p>
      <div class="gate-row"><input class="in" id="licIn" placeholder="XXXXXXXX-XXXX-XXXX-XXXX-XXXXXXXXXXXX" autocomplete="off" autocapitalize="characters" spellcheck="false" data-enter="lic-go">
      <button class="btn primary" data-act="lic-go" id="licBtn">Unlock</button></div>
      <p class="gate-msg" id="licMsg">${esc(msg)}</p>
      ${!configured ? `<p class="gate-warn">Seller setup: add your Lemon Squeezy store ID in <b>js/product.js</b>.${devHost ? ' You’re on a local copy, so you can preview without a key.' : ''}</p>` : ''}
      <div class="gate-links">${P.buyUrl ? `<a class="btn" href="${esc(P.buyUrl)}" target="_blank" rel="noopener">Buy a licence</a>` : ''}
      ${!configured && devHost ? '<button class="btn ghost" data-act="lic-dev">Preview without a key →</button>' : ''}
      ${P.supportEmail ? `<a class="btn ghost" href="mailto:${esc(P.supportEmail)}">Help</a>` : ''}</div>`);
    setTimeout(() => $('#licIn')?.focus(), 50);
  }

  function setupScreen() {
    overlay(`${logo}
      <h1 class="big">WELCOME</h1>
      <p class="gate-tag">your friendly neighborhood planner</p>
      <p class="sub">Let’s make it yours. You can change any of this later in the Me tab.</p>
      <label class="gate-l">Your name<input class="in" id="suName" maxlength="30" placeholder="e.g. Priya" data-enter="su-go"></label>
      <label class="gate-l"><span>Word of the year <span class="muted">(optional)</span></span><input class="in" id="suWord" maxlength="16" placeholder="e.g. STEADY" data-enter="su-go"></label>
      <div class="gate-opts">
        <label class="opt"><input type="radio" name="suStart" value="sample" checked><span><b>Start with example data</b><small>See how everything works, then clear it in Me → Clear sample data.</small></span></label>
        <label class="opt"><input type="radio" name="suStart" value="fresh"><span><b>Start fresh</b><small>An empty planner with four starter habits.</small></span></label>
      </div>
      <p class="gate-msg" id="suMsg"></p>
      <button class="btn primary gate-go" data-act="su-go">Let’s go →</button>`);
    setTimeout(() => $('#suName')?.focus(), 50);
  }

  /* ---------- flow ---------- */
  function unlocked() { return !!lic() || (!configured && devHost && sessionStorage.getItem('pe-dev') === '1'); }
  function check() {
    if (!unlocked()) return licenceScreen();
    if (!S.setupDone) return setupScreen();
    closeOverlay();
    show(ui.tab);
    backupCheck();
    revalidate();
  }

  async function activate() {
    const key = ($('#licIn')?.value || '').trim();
    const msg = $('#licMsg'), btn = $('#licBtn');
    if (!key) { msg.textContent = 'Paste the licence key from your purchase email.'; return; }
    if (!configured) { msg.textContent = 'This copy isn’t connected to a store yet (seller: see js/product.js).'; return; }
    btn.disabled = true; btn.textContent = 'Checking…'; msg.textContent = '';
    try {
      const d = await api('activate', { license_key: key, instance_name: device() });
      if (d.activated && rightProduct(d.meta)) {
        setLic({ key, instance: d.instance?.id, at: Date.now(), checked: Date.now() });
        toast('Unlocked. Welcome!');
        check();
        return;
      }
      if (d.activated && d.instance?.id) api('deactivate', { license_key: key, instance_id: d.instance.id }); // key from another product: give the slot back
      msg.textContent = d.activated ? 'That key is for a different product.'
        : /limit/i.test(d.error || '') ? 'This key is already active on the maximum number of devices. Deactivate an old device (Me tab there) or contact support.'
        : /not found|invalid/i.test(d.error || '') ? 'That key wasn’t recognised. Check it matches your purchase email exactly.'
        : (d.error || 'Couldn’t unlock. Please try again.');
    } catch (e) {
      msg.textContent = 'Couldn’t reach the licence server. Check your internet connection and try again.';
    }
    btn.disabled = false; btn.textContent = 'Unlock';
  }

  // Re-check about once a week (refunds / disabled keys); stays unlocked when offline.
  async function revalidate() {
    const l = lic();
    if (!l || !configured || !navigator.onLine || Date.now() - (l.checked || 0) < REVALIDATE_MS) return;
    try {
      const d = await api('validate', { license_key: l.key, instance_id: l.instance || '' });
      const status = d.license_key?.status;
      const revoked = d.valid === false && (status === 'disabled' || status === 'expired' || /not found/i.test(d.error || ''));
      if (revoked || (d.meta && !rightProduct(d.meta))) {
        setLic(null);
        licenceScreen('This device’s licence is no longer active. Your planner data is still here — enter a valid key to continue.');
        return;
      }
      if (d.valid) setLic({ ...l, checked: Date.now() });
    } catch (e) { /* offline or blocked: try again next launch */ }
  }

  function finishSetup() {
    const name = ($('#suName')?.value || '').trim();
    if (!name) { $('#suMsg').textContent = 'What should we call you?'; $('#suName').focus(); return; }
    const word = ($('#suWord')?.value || '').trim().toUpperCase() || 'STEADY';
    const fresh = $('input[name="suStart"]:checked')?.value === 'fresh';
    const base = fresh ? normalize({}) : sample();
    if (fresh) {
      base.habits = [{ id: uid(), name: 'Move for 30 minutes' }, { id: uid(), name: 'Read before bed' }, { id: uid(), name: 'Phone down by 10' }, { id: uid(), name: 'Plan tomorrow' }];
      base.goal = { title: '', milestones: [] };
    }
    base.name = name; base.word = word; base.setupDone = true;
    S = normalize(base);
    save(); flush();
    setMeta({ setupAt: Date.now() });
    check();
    toast(`Hi ${name}! Tip: install it as an app — see Me → Install.`);
  }

  /* ---------- backup reminder ---------- */
  function backupCheck() {
    const m = meta(), now = Date.now();
    const last = m.lastExport || m.setupAt || now;
    if (now - last < 14 * 864e5 || (m.snooze || 0) > now || $('#backupBar')) return;
    const bar = document.createElement('div');
    bar.id = 'backupBar'; bar.className = 'backup-bar';
    bar.innerHTML = `<span>💾 Your planner lives only on this device. It’s been a while since your last backup.</span><button class="btn sm primary" data-act="export">Back up now</button><button class="btn sm ghost" data-act="bk-later">Later</button>`;
    document.body.appendChild(bar);
  }
  function hideBackup() { $('#backupBar')?.remove(); }

  /* ---------- Me tab cards ---------- */
  const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  function installSteps() {
    const u = navigator.userAgent;
    if (/iPhone|iPad/.test(u) || (/Mac/.test(u) && navigator.maxTouchPoints > 1)) return 'In Safari, tap <b>Share</b> → <b>Add to Home Screen</b>. (On iPhone this also protects your data — Safari can clear data of sites that aren’t added.)';
    if (/Android/.test(u)) return 'In Chrome, tap <b>⋮</b> → <b>Install app</b> (or <b>Add to Home screen</b>).';
    if (/Safari/.test(u) && !/Chrome|Chromium|Edg|Brave/.test(u)) return 'In Safari, choose <b>File → Add to Dock</b>.';
    return 'Click the <b>install icon</b> at the right end of the address bar (Chrome, Brave or Edge), or the browser menu → <b>Install</b>.';
  }
  function renderCards() {
    const c = $('#licCard');
    if (c) {
      const l = lic();
      c.innerHTML = head('star', 'Licence') + (l
        ? `<p style="margin:0 0 4px">Unlocked on this device</p><p class="sub" style="margin:0 0 12px">Key ${esc(mask(l.key))} · since ${fmtShort(keyOf(new Date(l.at)))}</p>
           <button class="btn danger" data-act="lic-off">Deactivate this device</button><p class="sub" style="margin:8px 0 0">Frees this device’s slot so you can use the key elsewhere. Export a backup first if you’re moving.</p>`
        : `<p class="sub" style="margin:0">Preview mode (no licence).</p>`);
    }
    const i = $('#installCard');
    if (i) {
      i.innerHTML = head('grid', 'Install as an app') + (standalone()
        ? '<p style="margin:0">✓ Installed. It opens like an app and works offline.</p>'
        : `<p class="sub" style="margin:0 0 10px">Get an icon on your home screen or dock, open it like an app, and use it offline.</p>
           ${installPrompt ? '<button class="btn primary" data-act="install">Install app</button>' : `<p style="margin:0">${installSteps()}</p>`}`);
    }
  }

  /* ---------- actions ---------- */
  A['lic-go'] = activate;
  ENTER['lic-go'] = activate;
  A['lic-dev'] = () => { sessionStorage.setItem('pe-dev', '1'); check(); };
  A['su-go'] = finishSetup;
  ENTER['su-go'] = finishSetup;
  A['bk-later'] = () => { setMeta({ snooze: Date.now() + 7 * 864e5 }); hideBackup(); };
  A['lic-off'] = async () => {
    const l = lic();
    if (!l || !confirm('Deactivate this device? You’ll need your licence key to unlock it again. Your planner data stays here.')) return;
    try { await api('deactivate', { license_key: l.key, instance_id: l.instance || '' }); } catch (e) { /* still remove locally */ }
    setLic(null); check();
  };
  A.install = async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice;
    installPrompt = null; renderCards();
  };
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; renderCards(); });
  window.addEventListener('appinstalled', () => { installPrompt = null; renderCards(); toast('Installed!'); });

  /* ---------- offline support ---------- */
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
  }

  window.Gate = { check, renderCards, hideBackup };
  check();
})();
