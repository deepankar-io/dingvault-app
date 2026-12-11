/*
 * DingVault Diagnostics v2
 * MUST be the FIRST <script> in <head> (before tailwind.js and every other script),
 * so it can see load failures and crashes in all the other files.
 *
 * What it does:
 *  - Captures uncaught errors, promise rejections, failed script/CSS/image loads,
 *    CSP violations, console.error/warn, and failed network requests.
 *  - Shows a full-screen report on launch if the app can't start, a script is
 *    missing, or buttons call functions that don't exist.
 *  - Works even if Tailwind, styles.css or Settings are broken (inline styles only).
 *  - Opens without Settings: tap the page title 5 times, add #diag to the URL,
 *    or tap the red badge that appears after a crash.
 *  - Hides access tokens before anything is saved or copied.
 */
(function () {
  'use strict';
  if (window.DVDiag) return;

  var APP_VERSION = '0.9-pre';
  var LOG_KEY = 'dingvault_error_log';
  var SESSION_KEY = 'dingvault_boot_session';
  var MAX_LOG = 80;
  var MAX_MSG = 600;
  var BOOT_TIMEOUT_MS = window.__DV_BOOT_TIMEOUT || 8000;
  var T0 = Date.now();

  // One or two functions each script must define. If missing, that file didn't load/run.
  var REQUIRED = {
    'core.js': ['saveLocalState', 'loadLocalState'],
    'api.js': ['aniListGraphQL', 'flushSyncQueue'],
    'auth.js': ['syncAuthenticatedUserList', 'loginWithAniListToken'],
    'foryou.js': ['runTasteRecommendationEngine'],
    'search.js': ['fetchSearchAnime'],
    'domains.js': ['getMediaDomain', 'openAppSettingsSheet', 'mergeGuestScratchpadToAniList', 'removeSavedAniListAccount'],
    'mylist.js': ['openDetailSheet', 'renderMyListCards'],
    'exports.js': ['exportListJSON', 'resolveMalIdsOnAniList']
  };

  // ---------- safe storage ----------
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }

  // ---------- helpers ----------
  function redact(s) {
    return String(s)
      .replace(/access_token=[^&\s"']+/gi, 'access_token=[hidden]')
      .replace(/Bearer\s+[\w.\-]+/gi, 'Bearer [hidden]')
      .replace(/eyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]*/g, '[token hidden]');
  }
  function shortUrl(u) {
    try {
      var x = new URL(u, location.href);
      var same = x.origin === location.origin;
      return (same ? '' : x.host) + x.pathname;
    } catch (e) { return String(u).split('?')[0].slice(0, 80); }
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function fmt(ts) {
    if (!ts) return '??-?? ??:??:??';
    var d = new Date(ts);
    return pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  }
  function ready(fn) {
    if (document.body) fn(); else document.addEventListener('DOMContentLoaded', fn);
  }

  // ---------- log store ----------
  var log = [];
  try {
    var raw = JSON.parse(lsGet(LOG_KEY) || '[]');
    if (Array.isArray(raw)) {
      log = raw.map(function (e) {
        if (!e) return null;
        if (e.m !== undefined) return e;
        return { ts: Date.parse(e.time) || 0, l: 'OLD', m: String(e.message || ''), c: 1 };
      }).filter(Boolean);
    }
  } catch (e) { log = []; }

  function persist() { lsSet(LOG_KEY, JSON.stringify(log)); }

  function crashLines() {
    return log.filter(function (e) { return e.l === 'CRASH' && e.ts >= T0; });
  }

  function add(level, msg) {
    try {
      msg = redact(msg);
      if (msg.length > MAX_MSG) msg = msg.slice(0, MAX_MSG) + '…';
      var last = log[log.length - 1];
      if (last && last.l === level && last.m === msg) {
        last.c = (last.c || 1) + 1;
        last.ts = Date.now();
      } else {
        log.push({ ts: Date.now(), l: level, m: msg, c: 1 });
        while (log.length > MAX_LOG) log.shift();
      }
      persist();
      saveSession();
      refresh();
    } catch (e) { /* never let diagnostics break the app */ }
  }

  // ---------- session / boot tracking ----------
  var prev = null;
  try { prev = JSON.parse(lsGet(SESSION_KEY) || 'null'); } catch (e) { prev = null; }
  var prevFailed = !!(prev && prev.ready === false && (prev.crashes > 0 || prev.watchdog));
  var sess = { start: T0, ready: false, crashes: 0, watchdog: false, bootMs: null };
  var booted = false;
  var checks = { missing: [], dead: {}, noTailwind: false, ran: false };
  var dismissedSig = null;

  function saveSession() {
    sess.crashes = crashLines().length;
    lsSet(SESSION_KEY, JSON.stringify(sess));
  }
  saveSession();
  add('INFO', '—— launch v' + APP_VERSION + ' ——');

  function bootDone() {
    if (booted) return;
    booted = true;
    sess.ready = true;
    sess.bootMs = Date.now() - T0;
    saveSession();
    refresh();
  }

  // ---------- capture everything ----------
  window.addEventListener('error', function (ev) {
    try {
      var t = ev.target;
      if (t && t !== window && t.tagName) {
        var tag = t.tagName;
        var src = t.src || t.href || '';
        if (tag === 'SCRIPT' || tag === 'LINK') {
          add('CRASH', '[LOAD FAILED] <' + tag.toLowerCase() + '> ' + shortUrl(src));
          onProblem('A required file failed to load.');
        } else if (tag === 'IMG') {
          add('INFO', '[IMG FAILED] ' + shortUrl(src));
        }
        return;
      }
      var where = (ev.filename ? shortUrl(ev.filename) : '?') + ':' + ev.lineno + ':' + ev.colno;
      var stack = ev.error && ev.error.stack ? '\n' + String(ev.error.stack).split('\n').slice(0, 4).join('\n') : '';
      add('CRASH', '[UNCAUGHT] ' + where + ' ' + (ev.message || '') + stack);
      onProblem(booted ? null : 'An error stopped the app from starting.');
    } catch (e) { /* ignore */ }
  }, true);

  window.addEventListener('unhandledrejection', function (ev) {
    try {
      var r = ev.reason;
      var m = r && r.message ? r.message : String(r);
      var stack = r && r.stack ? '\n' + String(r.stack).split('\n').slice(0, 3).join('\n') : '';
      if (/Failed to fetch|NetworkError|Load failed|network/i.test(m)) {
        add('WARN', '[PROMISE/NET] ' + m);
      } else {
        add('CRASH', '[PROMISE] ' + m + stack);
        onProblem(booted ? null : 'An error stopped the app from starting.');
      }
    } catch (e) { /* ignore */ }
  });

  document.addEventListener('securitypolicyviolation', function (ev) {
    add('ERROR', '[CSP BLOCKED] ' + (ev.violatedDirective || '') + ' ' + shortUrl(ev.blockedURI || ''));
  });

  (function hookConsole() {
    var oe = console.error, ow = console.warn;
    function join(args) {
      return Array.prototype.map.call(args, function (a) {
        if (a && a.message) return a.message;
        if (typeof a === 'object') { try { return JSON.stringify(a); } catch (e) { return String(a); } }
        return String(a);
      }).join(' ');
    }
    console.error = function () { add('ERROR', '[console.error] ' + join(arguments)); oe.apply(console, arguments); };
    console.warn = function () {
      var m = join(arguments);
      if (!/tailwindcss\.com/.test(m)) add('WARN', '[console.warn] ' + m);
      ow.apply(console, arguments);
    };
  })();

  (function hookFetch() {
    if (!window.fetch) return;
    var of = window.fetch.bind(window);
    window.fetch = function (input, init) {
      var u = typeof input === 'string' ? input : (input && input.url) || '';
      return of(input, init).then(function (res) {
        if (!res.ok) add('WARN', '[HTTP ' + res.status + '] ' + shortUrl(u));
        return res;
      }, function (err) {
        add('INFO', '[NET] ' + ((err && err.message) || err) + ' → ' + shortUrl(u));
        throw err;
      });
    };
  })();

  // ---------- startup checks ----------
  var KEYWORDS = { 'if': 1, 'for': 1, 'while': 1, 'switch': 1, 'catch': 1, 'function': 1, 'return': 1, 'typeof': 1, 'new': 1 };
  var ATTRS = ['onclick', 'onchange', 'oninput', 'onkeydown', 'onsubmit'];

  function labelOf(el) {
    return el.id || (el.textContent || '').trim().slice(0, 24) || el.tagName.toLowerCase();
  }

  function scanHandlers() {
    var bad = {};
    var els = document.querySelectorAll('[onclick],[onchange],[oninput],[onkeydown],[onsubmit]');
    for (var i = 0; i < els.length; i++) {
      for (var j = 0; j < ATTRS.length; j++) {
        var code = els[i].getAttribute(ATTRS[j]);
        if (!code) continue;
        var stripped = code.replace(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"/g, "''");
        var re = /(^|[^.\w$])([A-Za-z_$][\w$]*)\s*\(/g;
        var m;
        while ((m = re.exec(stripped))) {
          var n = m[2];
          if (KEYWORDS[n]) continue;
          if (typeof window[n] !== 'function') (bad[n] = bad[n] || []).push(labelOf(els[i]));
        }
      }
    }
    return bad;
  }

  function signature() {
    return JSON.stringify([checks.missing, Object.keys(checks.dead).sort(), checks.noTailwind]);
  }

  function runChecks() {
    var missing = [];
    Object.keys(REQUIRED).forEach(function (file) {
      var miss = REQUIRED[file].filter(function (n) { return typeof window[n] !== 'function'; });
      if (miss.length) missing.push(file + ' → ' + miss.join(', '));
    });
    checks.missing = missing;
    checks.noTailwind = typeof window.tailwind === 'undefined';
    checks.dead = scanHandlers();
    checks.ran = true;

    var dead = Object.keys(checks.dead);
    if (missing.length) add('CRASH', '[MISSING CODE] Did not load/run: ' + missing.join(' | '));
    if (dead.length) add('CRASH', '[DEAD BUTTONS] ' + dead.length + ' handler(s) call undefined functions: ' + dead.slice(0, 8).join(', '));
    if (checks.noTailwind) add('CRASH', '[STYLES] vendor/tailwind.js did not load — the UI will look broken');

    if ((missing.length || dead.length || checks.noTailwind) && signature() !== dismissedSig) {
      show('Startup check found problems.');
    }
  }

  function onProblem(reason) {
    if (!booted && reason && signature() !== dismissedSig) show(reason);
    refresh();
  }

  // ---------- report text ----------
  function storageKb() {
    try {
      var total = 0;
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        total += (k.length + (localStorage.getItem(k) || '').length) * 2;
      }
      return Math.round(total / 1024);
    } catch (e) { return -1; }
  }
  function storageWritable() {
    try { localStorage.setItem('dv_probe', '1'); localStorage.removeItem('dv_probe'); return true; } catch (e) { return false; }
  }
  function queueLen() {
    try { var p = lsGet('dingvault_active_profile') || 'guest'; var q = JSON.parse(lsGet('dingvault_p_' + p + '_syncqueue') || '[]'); return Array.isArray(q) ? q.length : '?'; } catch (e) { return '?'; }
  }

  function header() {
    var cap = window.Capacitor;
    var platform = cap && cap.getPlatform ? cap.getPlatform() : (cap ? 'capacitor' : 'web');
    var prof = lsGet('dingvault_active_profile');
    var dead = Object.keys(checks.dead);
    var kb = storageKb();
    var L = [];
    L.push('DingVault diagnostics — v' + APP_VERSION);
    L.push('Time: ' + new Date().toLocaleString());
    L.push('Platform: ' + platform + ' | Online: ' + (navigator.onLine ? 'yes' : 'no'));
    L.push('Screen: ' + window.innerWidth + 'x' + window.innerHeight + ' @' + (window.devicePixelRatio || 1) + 'x');
    L.push('UA: ' + navigator.userAgent);
    L.push('Storage: ~' + (kb >= 0 ? kb + ' KB used' : 'unreadable') + ' | writable: ' + (storageWritable() ? 'yes' : 'NO'));
    L.push('Profile: ' + (!prof || prof === 'guest' ? 'guest' : 'account') + ' | Domain: ' + (lsGet('dingvault_media_domain') || '?') + ' | Queue: ' + queueLen() + ' pending');
    L.push('Boot: ' + (booted ? 'OK in ' + sess.bootMs + ' ms' : 'NOT FINISHED'));
    L.push('Code files: ' + (!checks.ran ? 'not checked yet' : checks.missing.length ? 'MISSING → ' + checks.missing.join(' | ') : 'all 8 loaded'));
    L.push('Buttons: ' + (!checks.ran ? 'not checked yet' : dead.length ? dead.length + ' DEAD → ' + dead.join(', ') : 'all handlers found'));
    L.push('Crashes this launch: ' + crashLines().length);
    if (prevFailed) L.push('NOTE: the previous launch did not finish starting.');
    return L.join('\n');
  }

  function logText() {
    if (!log.length) return 'No entries.';
    return log.map(function (e) {
      return '[' + fmt(e.ts) + '] ' + (e.l || '?') + ' ' + e.m + (e.c > 1 ? '  (x' + e.c + ')' : '');
    }).join('\n');
  }

  function report() {
    return header() + '\n\n--- Log (oldest first) ---\n' + logText();
  }

  // ---------- overlay UI (inline styles only; no Tailwind needed) ----------
  var ui = null;
  var toastTimer = null;

  function css(el, s) { el.style.cssText = s; return el; }
  function mk(tag, s, text) {
    var el = document.createElement(tag);
    if (s) css(el, s);
    if (text) el.textContent = text;
    return el;
  }
  function btn(label, color, fn) {
    var b = mk('button', 'background:' + color + ';color:#fff;border:0;border-radius:10px;padding:10px 12px;font:700 12px sans-serif;margin:0 6px 6px 0;', label);
    b.addEventListener('click', function (e) { e.stopPropagation(); try { fn(); } catch (x) { /* ignore */ } });
    return b;
  }

  function ensureUI() {
    if (ui || !document.body) return ui;
    var root = mk('div', 'position:fixed;top:0;right:0;bottom:0;left:0;z-index:2147483647;display:none;flex-direction:column;background:#0b0e14;color:#e2e8f0;font:12px/1.5 ui-monospace,Menlo,Consolas,monospace;padding:calc(env(safe-area-inset-top,0px) + 12px) 12px calc(env(safe-area-inset-bottom,0px) + 12px);box-sizing:border-box;-webkit-user-select:text;user-select:text;');
    root.id = 'dv-diag-overlay';

    var head = mk('div', 'display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;');
    head.appendChild(mk('div', 'font:800 15px sans-serif;color:#3db4f2;', 'DingVault Diagnostics'));
    var x = mk('button', 'background:#1e293b;color:#fff;border:0;border-radius:999px;width:32px;height:32px;font:700 14px sans-serif;', '✕');
    x.addEventListener('click', function () { hide(); });
    head.appendChild(x);

    var reason = mk('div', 'color:#fbbf24;font:700 12px sans-serif;margin-bottom:6px;');
    var summary = mk('pre', 'margin:0 0 8px;white-space:pre-wrap;word-break:break-word;font:11px/1.45 ui-monospace,Menlo,Consolas,monospace;color:#94a3b8;max-height:34vh;overflow:auto;');
    var row = mk('div', 'display:flex;flex-wrap:wrap;');
    var toast = mk('span', 'color:#34d399;font:700 11px sans-serif;align-self:center;margin-left:4px;');
    var logPre = mk('pre', 'flex:1;margin:0;white-space:pre-wrap;word-break:break-word;overflow:auto;background:#141923;border:1px solid #1e293b;border-radius:12px;padding:10px;font:11px/1.45 ui-monospace,Menlo,Consolas,monospace;color:#3db4f2;min-height:80px;');

    function say(t) {
      toast.textContent = t;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(function () { toast.textContent = ''; }, 2500);
    }
    row.appendChild(btn('Copy report', '#0ea5e9', function () {
      copyText(report()).then(function (ok) { say(ok ? 'Copied ✓' : 'Copy blocked — select the text below'); });
    }));
    row.appendChild(btn('Rescan', '#8b5cf6', function () { runChecks(); render(); say('Rescanned'); }));
    row.appendChild(btn('Clear log', '#be123c', function () { clearLog(); say('Cleared'); }));
    row.appendChild(btn('Reload app', '#475569', function () { location.reload(); }));
    row.appendChild(btn('Continue anyway', '#16a34a', function () { dismissedSig = signature(); hide(); }));
    row.appendChild(toast);

    root.appendChild(head);
    root.appendChild(reason);
    root.appendChild(summary);
    root.appendChild(row);
    root.appendChild(logPre);

    var badge = mk('button', 'position:fixed;left:10px;bottom:calc(env(safe-area-inset-bottom,0px) + 84px);z-index:2147483000;display:none;background:#be123c;color:#fff;border:0;border-radius:999px;padding:6px 11px;font:800 11px sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.5);');
    badge.addEventListener('click', function () { show('Opened from the red badge.'); });

    document.body.appendChild(root);
    document.body.appendChild(badge);
    ui = { root: root, reason: reason, summary: summary, log: logPre, badge: badge };
    return ui;
  }

  function render() {
    if (!ui) return;
    ui.summary.textContent = header();
    ui.log.textContent = logText();
    ui.log.scrollTop = ui.log.scrollHeight;
  }

  function show(reason) {
    ready(function () {
      if (!ensureUI()) return;
      ui.reason.textContent = reason || '';
      render();
      ui.root.style.display = 'flex';
    });
  }
  function hide() {
    if (ui) ui.root.style.display = 'none';
  }

  function updateBadge() {
    if (!ui) return;
    var n = crashLines().length;
    ui.badge.style.display = n > 0 ? 'block' : 'none';
    ui.badge.textContent = '⚠ ' + n;
  }

  function refresh() {
    try {
      if (document.body && crashLines().length && !ui) ensureUI();
      updateBadge();
      if (ui && ui.root.style.display === 'flex') render();
      renderDiagnosticsPanel();
    } catch (e) { /* ignore */ }
  }

  function copyText(text) {
    function fallback() {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.style.cssText = 'position:fixed;opacity:0;';
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        return ok;
      } catch (e) { return false; }
    }
    return new Promise(function (resolve) {
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(function () { resolve(true); }, function () { resolve(fallback()); });
          return;
        }
      } catch (e) { /* fall through */ }
      resolve(fallback());
    });
  }

  function clearLog() {
    log = [];
    try { localStorage.removeItem(LOG_KEY); } catch (e) { /* ignore */ }
    add('INFO', 'Log cleared');
  }

  // ---------- old API kept for the existing Settings → Diagnostics panel ----------
  function renderDiagnosticsPanel() {
    var panel = document.getElementById('diagnostics-panel');
    if (!panel) return;
    var visible = log.filter(function (e) { return e.l !== 'INFO'; });
    panel.textContent = visible.length ? visible.map(function (e) {
      return '[' + fmt(e.ts) + '] ' + e.l + ' ' + e.m + (e.c > 1 ? ' (x' + e.c + ')' : '');
    }).join('\n') : 'No issues detected so far. System stable.';
    panel.scrollTop = panel.scrollHeight;
  }
  window.getErrorLog = function () { return log.slice(); };
  window.addErrorToLog = function (message) { add('ERROR', message); };
  window.renderDiagnosticsPanel = renderDiagnosticsPanel;
  window.clearDiagnosticsReport = function () { clearLog(); };
  window.copyDiagnosticsReport = function () { copyText(report()); };

  // ---------- ways to open it without Settings ----------
  var taps = [];
  document.addEventListener('click', function (ev) {
    var t = ev.target;
    if (!t || !t.closest || !t.closest('#header-title')) return;
    var now = Date.now();
    taps = taps.filter(function (x) { return now - x < 3000; });
    taps.push(now);
    if (taps.length >= 5) { taps = []; show('Opened with 5 taps on the title.'); }
  }, true);

  function checkHash() {
    if (location.hash === '#diag') {
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* ignore */ }
      show('Opened with #diag.');
    }
  }
  checkHash();
  window.addEventListener('hashchange', checkHash);

  // ---------- startup flow ----------
  document.addEventListener('DOMContentLoaded', function () {
    ensureUI();
    // setTimeout 0 so every other DOMContentLoaded handler (the app's boot) runs first
    setTimeout(function () {
      runChecks();
      if (prevFailed) show('The previous launch did not finish starting. Details are below.');
      setTimeout(runChecks, 3000); // second pass catches buttons rendered after boot
    }, 0);
  });

  function bootWatchdog() {
    if (booted || sess.watchdog) return;
    sess.watchdog = true;
    add('CRASH', '[BOOT] The app did not finish starting.');
    if (!(ui && ui.root.style.display === 'flex')) show('The app did not finish starting.');
  }
  window.addEventListener('load', function () { setTimeout(bootWatchdog, 1500); });
  setTimeout(bootWatchdog, BOOT_TIMEOUT_MS);

  window.addEventListener('pagehide', function () { persist(); saveSession(); });

  window.DVDiag = { add: add, show: show, hide: hide, bootDone: bootDone, report: report, version: APP_VERSION };
})();
