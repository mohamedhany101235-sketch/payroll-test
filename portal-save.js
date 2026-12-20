/* portal-save.js — every export saves itself to his Drive.
 *
 * Loaded by a page shell after portal-gate-9.js. It watches the page for a file
 * being handed to the browser (an <a download> click, which is how all of these
 * pages export) and, when auto-save is on for that page, pushes a copy to the
 * private `exports` bucket plus one row in `payroll_exports`. A mover picks it up
 * and drops it in the right Drive folder.
 *
 * Never blocks, never changes what the page does: the download happens either way,
 * and a failed upload is silent.
 */
(function (global) {
  'use strict';

  var CFG = (global.PortalGate && global.PortalGate.config) || {
    url: 'https://nrimbijzgyfyupgvyjkf.supabase.co',
    key: 'sb_publishable_cVxJYXb8XvcGoaqqmj8a0w_K1I8RGJR'
  };
  var BUCKET = 'exports';
  var PAGES = ['payroll', 'dashboard', 'expenses', 'expenses2', 'cyber'];
  var ALIAS = { glass: 'dashboard', hr: 'payroll' };
  // page -> { kind: the tag the mover routes on, folder: the storage folder it sits in }
  // The two expenses versions share one Drive folder but must never share a kind.
  var KIND = {
    expenses:  { kind: 'expenseslite',   folder: 'expenses', label: 'Expenses-Lite' },
    expenses2: { kind: 'expensesmodern', folder: 'expenses', label: 'Expenses-Modern' },
    dashboard: { kind: 'dashboard',      folder: 'dashboard', label: 'Dashboard-Lite' },
    cyber:     { kind: 'cyber',          folder: 'cyber',     label: 'Dashboard-Modern' }
  };

  var page = null;            // which page this shell is serving
  var settings = null;        // {page: bool}
  var blobs = {};             // objectURL -> Blob
  var installed = false;

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function stamp() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + '_' +
      pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds());
  }
  function rand4() {
    var a = 'abcdefghijkmnpqrstuvwxyz23456789', s = '';
    for (var i = 0; i < 4; i++) s += a.charAt(Math.floor(Math.random() * a.length));
    return s;
  }
  function hash8(s) {
    var h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(16).slice(0, 8);
  }
  function typeOf(name, blob) {
    var m = /\.([a-z0-9]+)$/i.exec(String(name || ''));
    var ext = m ? m[1].toLowerCase() : '';
    if (ext === 'xlsx' || ext === 'xls' || ext === 'csv') return { kind: 'excel', ext: ext };
    if (ext === 'pdf') return { kind: 'pdf', ext: 'pdf' };
    if (ext === 'json') return { kind: 'json', ext: 'json' };
    var t = (blob && blob.type) || '';
    if (t.indexOf('pdf') > -1) return { kind: 'pdf', ext: 'pdf' };
    if (t.indexOf('json') > -1) return { kind: 'json', ext: 'json' };
    if (t.indexOf('sheet') > -1 || t.indexOf('excel') > -1) return { kind: 'excel', ext: 'xlsx' };
    return { kind: 'file', ext: ext || 'bin' };
  }

  /* ---------- the switch ---------- */

  function normPage(p) {
    p = String(p || '').toLowerCase();
    return ALIAS[p] || p;
  }

  async function loadSettings() {
    if (settings) return settings;
    settings = {};
    PAGES.forEach(function (p) { settings[p] = true; });   // his default: everything on
    try {
      var tok = await global.PortalGate.token();
      if (!tok) return settings;
      var r = await fetch(CFG.url + '/rest/v1/portal_autosave?select=kind,enabled', {
        headers: { apikey: CFG.key, Authorization: 'Bearer ' + tok }
      });
      if (!r.ok) return settings;
      var rows = await r.json();
      (rows || []).forEach(function (row) {
        if (row && row.kind) settings[normPage(row.kind)] = row.enabled !== false;
      });
    } catch (e) {}
    return settings;
  }

  /* ---------- upload ---------- */

  async function save(p, name, blob) {
    p = normPage(p);
    if (!p || !blob) return null;
    var on = (await loadSettings())[p];
    if (on === false) return null;                       // switched off: just download
    try {
      var tok = await global.PortalGate.token();
      if (!tok) return null;
      var who = global.PortalGate.me ? global.PortalGate.me() : {};
      var uid = who.uid;
      if (!uid) return null;
      // always write into the owner's folder: that is the one the mover drains
      var ownerUid = (CFG && CFG.ownerUid) || uid;
      var folder = ownerUid;
      var t = typeOf(name, blob);
      var map = KIND[p] || { kind: p, folder: p };
      var safe = String(name || (p + '.' + t.ext)).replace(/[\r\n\t]+/g, ' ').trim().slice(0, 180);
      // the version goes into the name that reaches Drive, never into what the page shows him
      if (map.label) safe = map.label + ' - ' + safe;
      var key = folder + '/' + map.folder + '/' + stamp() + '_' + rand4() + '_' + map.kind + '-' + t.kind + '-' + hash8(safe) + '.' + t.ext;
      var up = await fetch(CFG.url + '/storage/v1/object/' + BUCKET + '/' + key, {
        method: 'POST',
        headers: {
          apikey: CFG.key,
          Authorization: 'Bearer ' + tok,
          'Content-Type': (blob && blob.type) || 'application/octet-stream'
        },
        body: blob
      });
      if (!up.ok) return null;
      var row = {
        user_id: uid,
        path: key,
        original_name: safe,
        kind: map.kind + '-' + t.kind,
        size_bytes: blob.size
      };
      await fetch(CFG.url + '/rest/v1/payroll_exports', {
        method: 'POST',
        headers: {
          apikey: CFG.key,
          Authorization: 'Bearer ' + tok,
          'Content-Type': 'application/json',
          Prefer: 'return=minimal'
        },
        body: JSON.stringify(row)
      });
      return key;
    } catch (e) {
      return null;
    }
  }

  /* ---------- catching the file ---------- */

  function install(p) {
    page = normPage(p || global.__portalPage || '');
    if (installed) return;
    installed = true;

    // remember every blob the page turns into an object URL
    var origCreate = URL.createObjectURL;
    if (origCreate) {
      URL.createObjectURL = function (obj) {
        var u = origCreate.apply(URL, arguments);
        try { if (obj instanceof Blob) blobs[u] = obj; } catch (e) {}
        return u;
      };
    }
    var origRevoke = URL.revokeObjectURL;
    if (origRevoke) {
      URL.revokeObjectURL = function (u) {
        try { origRevoke.apply(URL, arguments); } catch (e) {}
      };
    }

    // catch the download click
    var proto = global.HTMLAnchorElement && global.HTMLAnchorElement.prototype;
    if (proto && !proto.__portalSavePatched) {
      var origClick = proto.click;
      proto.__portalSavePatched = true;
      proto.click = function () {
        try {
          var a = this;
          var href = a && a.href ? String(a.href) : '';
          var name = (a && (a.download || '')) || '';
          if (a && a.download !== undefined && name && href) {
            var blob = blobs[href] || null;
            var p = page;
            if (blob) {
              save(p, name, blob);
            } else if (/^blob:|^data:/.test(href)) {
              fetch(href).then(function (r) { return r.blob(); })
                .then(function (b) { save(p, name, b); })
                .catch(function () {});
            }
          }
        } catch (e) {}
        return origClick.apply(this, arguments);
      };
    }

    loadSettings();
  }

  global.PortalSave = {
    install: install,
    save: save,
    settings: function () { return loadSettings(); },
    setPage: function (p) { page = normPage(p); },
    enabled: async function (p) { return (await loadSettings())[normPage(p)] !== false; }
  };

  // auto-install when the shell set the page before loading this file
  if (global.__portalPage) install(global.__portalPage);
})(window);
