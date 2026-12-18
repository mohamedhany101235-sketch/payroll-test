/* بوابة الصلاحيات — سكربت واحد لكل صفحة.
   الاستخدام: وسم script يشير للملف، ثم PortalGate.require('expenses'); */
(function () {
  var CFG = {
    url: 'https://nrimbijzgyfyupgvyjkf.supabase.co',
    key: 'sb_publishable_cVxJYXb8XvcGoaqqmj8a0w_K1I8RGJR',
    ownerUid: 'fb51ea99-9d17-44c0-9a490476fb43'.replace('-44c0-9a490476fb43', '-44c0-9a490476fb43'),
    ownerUser: 'mo7amed',
    ownerEmail: 'mohamedhany101235@gmail.com'
  };
  CFG.ownerUid = 'fb51ea99-9d17-44c0-8c04-9a490476fb43';
  function isOwner(uid, email) {
    return uid === CFG.ownerUid || String(email || '').toLowerCase() === CFG.ownerEmail;
  }
  var SK = 'portal.session';
  var ALL = ['payroll', 'expenses', 'dashboard', 'hr', 'cyber', 'glass'];
  var LABEL = { payroll: 'الرواتب', expenses: 'المصروفات', dashboard: 'الداش بورد', hr: 'الموظفين', cyber: 'سايبر', glass: 'جلاس' };
  try { localStorage.removeItem('portal.session'); localStorage.removeItem('payroll.cloud.session'); } catch (e) {}
  var state = { session: null, token: null, exp: 0, uid: null, email: '', owner: false, name: '', pages: [] };

  function authEmail(u) {
    var s = String(u || '').trim().toLowerCase();
    if (!s) return '';
    if (s === CFG.ownerUser) return 'mohamedhany101235@gmail.com';
    if (s.indexOf('@') > -1) return s;
    var clean = s.replace(/[^a-z0-9._-]/g, '');
    if (!clean) {
      var bytes = [];
      for (var i = 0; i < s.length; i++) {
        var c = s.charCodeAt(i);
        if (c < 128) bytes.push(c);
        else if (c < 2048) { bytes.push(192 | (c >> 6), 128 | (c & 63)); }
        else { bytes.push(224 | (c >> 12), 128 | ((c >> 6) & 63), 128 | (c & 63)); }
      }
      clean = 'u' + bytes.map(function (b) { return ('0' + b.toString(16)).slice(-2); }).join('').slice(0, 40);
    }
    return clean + '@payroll.local';
  }

  function load() { try { return JSON.parse(sessionStorage.getItem(SK) || 'null'); } catch (e) { return null; } }
  function store(s) { try { sessionStorage.setItem(SK, JSON.stringify(s)); } catch (e) {} }
  function drop() {
    try { sessionStorage.removeItem(SK); sessionStorage.removeItem('payroll.cloud.session'); } catch (e) {}
    try { localStorage.removeItem(SK); localStorage.removeItem('payroll.cloud.session'); } catch (e) {}
  }

  function api(path, opts) {
    opts = opts || {};
    opts.headers = Object.assign({ apikey: CFG.key, Authorization: 'Bearer ' + (state.token || CFG.key) }, opts.headers || {});
    return fetch(CFG.url + path, opts);
  }

  async function signIn(user, pass) {
    var r = await fetch(CFG.url + '/auth/v1/token?grant_type=password', {
      method: 'POST',
      headers: { apikey: CFG.key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: authEmail(user), password: pass })
    });
    var d = await r.json();
    if (!r.ok) throw new Error(d.error_description || d.msg || 'login failed');
    apply(d);
    return d;
  }

  function apply(d) {
    state.token = d.access_token;
    state.exp = Date.now() + (d.expires_in || 3600) * 1000;
    state.uid = (d.user && d.user.id) || d.user_id;
    state.email = (d.user && d.user.email) || '';
    state.owner = isOwner(state.uid, state.email);
    store({ rt: d.refresh_token, uid: state.uid, email: state.email, exp: state.exp, idToken: state.token });
    try {
      sessionStorage.setItem('payroll.cloud.session', JSON.stringify({
        rt: d.refresh_token, uid: state.uid, email: state.email,
        mode: state.owner ? 'owner' : 'member', exp: state.exp, idToken: state.token
      }));
    } catch (e) {}
  }

  async function refresh() {
    var s = load();
    if (!s || !s.rt) throw new Error('no session');
    var r = await fetch(CFG.url + '/auth/v1/token?grant_type=refresh_token', {
      method: 'POST',
      headers: { apikey: CFG.key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: s.rt })
    });
    var d = await r.json();
    if (!r.ok) { drop(); throw new Error('session expired'); }
    state.uid = s.uid;
    apply(Object.assign({}, d, { user: { id: s.uid, email: s.email } }));
  }

  async function ensure() {
    var s = load();
    if (!s || !s.rt) return false;
    state.uid = s.uid; state.email = s.email || ''; state.token = s.idToken; state.exp = s.exp || 0;
    state.owner = isOwner(s.uid, s.email);
    if (!state.token || Date.now() > state.exp - 60000) {
      try { await refresh(); } catch (e) { return false; }
    }
    return true;
  }

  async function myPages() {
    if (state.owner) return ALL.slice();
    var r = await api('/rest/v1/payroll_members?member_uid=eq.' + encodeURIComponent(state.uid) + '&select=display_name,pages,owner_uid');
    if (!r.ok) return [];
    var rows = await r.json();
    if (!rows || !rows.length) return [];
    state.name = rows[0].display_name || '';
    return Array.isArray(rows[0].pages) ? rows[0].pages : [];
  }

  function card(inner) {
    var d = document.createElement('div');
    d.id = 'portalGateLayer';
    d.setAttribute('style', 'position:fixed;inset:0;z-index:2147483600;background:#F7F3E8;display:flex;align-items:center;justify-content:center;direction:rtl;font-family:Cairo,system-ui,sans-serif;color:#0D1F16;padding:18px');
    d.innerHTML = '<div style="max-width:380px;width:100%;background:#fff;border:1px solid #E7E1D3;border-radius:20px;padding:22px;box-shadow:0 24px 50px -24px rgba(13,31,22,.5);text-align:center">' + inner + '</div>';
    document.documentElement.appendChild(d);
    return d;
  }

  function clearLayer() { var l = document.getElementById('portalGateLayer'); if (l) l.remove(); }

  function loginCard(page) {
    clearLayer();
    var d = card(
      '<div style="font-size:17px;font-weight:800;margin-bottom:4px">دخول</div>' +
      '<div style="font-size:12px;color:#5A6B60;margin-bottom:14px">اكتب اسم المستخدم والباسورد</div>' +
      '<input id="pgUser" placeholder="اسم المستخدم" autocapitalize="off" spellcheck="false" style="width:100%;font:inherit;font-size:14px;padding:10px 12px;border:1px solid #DCD6C7;border-radius:12px;background:#FFFDF8;margin:4px 0">' +
      '<input id="pgPass" type="password" placeholder="الباسورد" style="width:100%;font:inherit;font-size:14px;padding:10px 12px;border:1px solid #DCD6C7;border-radius:12px;background:#FFFDF8;margin:4px 0">' +
      '<button id="pgGo" style="width:100%;margin-top:8px;padding:11px;border-radius:13px;border:1px solid #005C41;background:#005C41;color:#FBF8F1;font:inherit;font-weight:700;cursor:pointer">دخول</button>' +
      '<div id="pgMsg" style="min-height:18px;color:#B3261E;font-size:12px;margin-top:8px"></div>'
    );
    var go = d.querySelector('#pgGo');
    function submit() {
      var u = d.querySelector('#pgUser').value.trim();
      var p = d.querySelector('#pgPass').value;
      var m = d.querySelector('#pgMsg');
      if (!u || !p) { m.textContent = 'اكتب اسم المستخدم والباسورد'; return; }
      go.disabled = true; go.textContent = '...';
      signIn(u, p).then(function () { return run(page); }).then(function (ok) {
        if (ok) location.reload();
      }, function () {
        m.textContent = 'اسم المستخدم أو الباسورد غلط';
        go.disabled = false; go.textContent = 'دخول';
      });
    }
    go.addEventListener('click', submit);
    d.querySelector('#pgPass').addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
    d.querySelector('#pgUser').addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });
  }

  function refuse(page) {
    clearLayer();
    card(
      '<div style="font-size:40px;line-height:1">\uD83D\uDD12</div>' +
      '<div style="font-size:16px;font-weight:800;margin:8px 0 6px">\u0627\u0644\u0635\u0641\u062d\u0629 \u062f\u064a \u0645\u0634 \u0645\u062a\u0627\u062d\u0629 \u0644\u0643.</div>' +
      '<div style="font-size:13px;color:#5A6B60">\u0643\u0644\u0651\u0645 \u0627\u0644\u0645\u0633\u0626\u0648\u0644.</div>' +
      '<button id="pgOut" style="width:100%;margin-top:16px;padding:10px;border-radius:12px;border:1px solid #E7E1D3;background:#fff;color:#5A6B60;font:inherit;font-weight:700;cursor:pointer">\u062e\u0631\u0648\u062c</button>'
    );
    document.getElementById('pgOut').addEventListener('click', function () { drop(); location.reload(); });
  }

  async function run(page) {
    var ok = await ensure();
    if (!ok) { state.pages = []; loginCard(page); return false; }
    state.pages = await myPages();
    if (page === 'hub' || state.owner || state.pages.indexOf(page) > -1) { clearLayer(); return true; }
    refuse(page);
    return false;
  }

  window.PortalGate = {
    require: function (page) { return run(page); },
    showRefusal: function (page) { refuse(page); },
    signIn: signIn,
    signOut: function () { drop(); location.reload(); },
    me: function () { return { uid: state.uid, email: state.email, owner: state.owner, name: state.name, pages: state.pages.slice() }; },
    token: async function () { await ensure(); return state.token; },
    config: CFG,
    allPages: ALL.slice(),
    labels: LABEL,
    allowed: async function (page) {
      var ok = await ensure();
      if (!ok) return false;
      if (page === 'hub' || state.owner) return true;
      state.pages = await myPages();
      return state.pages.indexOf(page) > -1;
    },
    page: async function (p) {
      await ensure();
      if (!state.token) return null;
      var r = await api('/rest/v1/portal_pages?page=eq.' + encodeURIComponent(p) + '&select=html');
      if (!r.ok) return null;
      var rows = await r.json();
      return rows && rows.length ? rows[0].html : null;
    },
    secret: async function (k) {
      await ensure();
      if (!state.token) return null;
      var r = await api('/rest/v1/portal_secrets?key=eq.' + encodeURIComponent(k) + '&select=value');
      if (!r.ok) return null;
      var rows = await r.json();
      return rows && rows.length ? rows[0].value : null;
    },
    authEmail: authEmail,
    ready: function () { return ensure(); }
  };
})();
