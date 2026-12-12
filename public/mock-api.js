(function () {
  'use strict';

  var USERS = 'photon_users_v1';
  var SESSION = 'photon_session_v1';
  var LAST_EMAIL = 'photon_last_email';
  var DASH = '/dashboard';

  function setRaw(key, val) {
    try { localStorage.setItem(key, val); return; } catch (e) {}
    try {
      document.cookie = key + '=' + encodeURIComponent(val) + '; path=/; max-age=604800; SameSite=Lax';
    } catch (e) {}
  }
  function getRaw(key) {
    try {
      var v = localStorage.getItem(key);
      if (v !== null) return v;
    } catch (e) {}
    try {
      var m = document.cookie.match(new RegExp('(?:^|; )' + key + '=([^;]*)'));
      return m ? decodeURIComponent(m[1]) : null;
    } catch (e) { return null; }
  }
  function delRaw(key) {
    try { localStorage.removeItem(key); } catch (e) {}
    try { document.cookie = key + '=; path=/; max-age=0; SameSite=Lax'; } catch (e) {}
  }
  function readUsers() {
    try { var v = getRaw(USERS); return v ? JSON.parse(v) : []; } catch (e) { return []; }
  }
  function writeUsers(users) { setRaw(USERS, JSON.stringify(users)); }
  function session() { return getRaw(SESSION) || ''; }
  function currentUser() {
    var email = session();
    if (!email) return null;
    return readUsers().find(function (u) { return u.email === email; }) || null;
  }

  function pathOf(u) {
    try { return new URL(u, location.origin).pathname.replace(/\/+$/, '') || '/'; }
    catch (e) { return String(u || ''); }
  }

  async function hash(text) {
    if (window.crypto && crypto.subtle && crypto.subtle.digest) {
      var data = new TextEncoder().encode(text);
      var buf = await crypto.subtle.digest('SHA-256', data);
      return Array.prototype.map.call(new Uint8Array(buf), function (b) {
        return ('0' + b.toString(16)).slice(-2);
      }).join('');
    }
    return 'plain:' + text;
  }

  function formToObject(formData) {
    var out = {};
    formData.forEach(function (v, k) {
      if (out[k] !== undefined) {
        if (!Array.isArray(out[k])) out[k] = [out[k]];
        out[k].push(v);
      } else out[k] = v;
    });
    return out;
  }

  var handlers = {};

  handlers['/register'] = async function (d) {
    var email = String(d.email || '').trim().toLowerCase();
    var pass = String(d.password || '');
    var confirm = String(d.password_confirmation || '');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, msg: 'Please enter a valid email address.' };
    if (pass.length < 6) return { ok: false, msg: 'Password must be at least 6 characters.' };
    if (confirm && pass !== confirm) return { ok: false, msg: 'Passwords do not match.' };

    var users = readUsers();
    if (users.some(function (u) { return u.email === email; })) {
      return { ok: false, msg: 'An account with this email already exists. Please log in.' };
    }
    users.push({
      email: email,
      name: String(d.name || '').trim() || 'Photographer',
      phone: (d.country_code ? '+' + d.country_code + ' ' : '') + String(d.phone || '').trim(),
      profession: String(d.profession || ''),
      hash: await hash(pass),
      createdAt: new Date().toISOString()
    });
    writeUsers(users);
    try { sessionStorage.setItem(LAST_EMAIL, email); sessionStorage.setItem('photon_flash', 'Account created successfully. Please log in.'); } catch (e) {}
    return { ok: true, msg: 'Registered Successfully' };
  };

  handlers['/login'] = async function (d) {
    var email = String(d.email || '').trim().toLowerCase();
    var pass = String(d.password || '');
    var user = readUsers().find(function (u) { return u.email === email; });
    if (!user) return { ok: false, msg: 'No account found with this email. Please sign up first.' };
    if (user.hash !== await hash(pass)) return { ok: false, msg: 'Invalid email or password.' };
    setRaw(SESSION, email);
    try { sessionStorage.setItem('photon_flash', 'Login successfully. Welcome back, ' + (user.name || 'Photographer') + '!'); } catch (e) {}
    return { ok: true, msg: 'Login successfully' };
  };

  function fakeXhr() {
    return { abort: function () {}, done: function () { return this; }, fail: function () { return this; }, always: function () { return this; } };
  }

  function patchJQuery() {
    var $ = window.jQuery;
    if (!$ || $.ajax.__authPatched) return;
    var nativeAjax = $.ajax;
    var wrapped = function (opts) {
      var isStr = typeof opts === 'string';
      var url = isStr ? opts : (opts && opts.url) || '';
      var method = String((!isStr && opts.type) || 'GET').toUpperCase();
      var p = pathOf(url);
      if (!handlers[p] || method !== 'POST') return nativeAjax.apply(this, arguments);

      var xhr = fakeXhr();
      var body = (!isStr && opts.data) || new FormData();
      var data = body instanceof FormData ? formToObject(body) : (body || {});
      setTimeout(function () {
        if (opts.beforeSend) opts.beforeSend(xhr);
        handlers[p](data).then(function (res) {
          if (opts.success) opts.success(res.msg, 'success', xhr);
          if (opts.complete) opts.complete(xhr, 'success');
        }).catch(function () {
          if (opts.success) opts.success('Something went wrong. Please try again.', 'error', xhr);
          if (opts.complete) opts.complete(xhr, 'error');
        });
      }, 200);
      return xhr;
    };
    wrapped.__authPatched = true;
    $.ajax = wrapped;
  }

  function toast(msg) {
    var el = document.createElement('div');
    el.textContent = msg;
    el.setAttribute('role', 'alert');
    el.style.cssText = 'position:fixed;left:50%;top:22px;transform:translateX(-50%);z-index:99999;background:#0f172a;color:#fff;' +
      'padding:12px 18px;border-radius:12px;font:600 13px/1.4 -apple-system,BlinkMacSystemFont,Segoe UI,sans-serif;' +
      'box-shadow:0 10px 30px rgba(15,23,42,.25);opacity:0;transition:opacity .25s,top .25s;max-width:92vw;text-align:center';
    document.body.appendChild(el);
    requestAnimationFrame(function () { el.style.opacity = '1'; el.style.top = '30px'; });
    setTimeout(function () { el.style.opacity = '0'; el.style.top = '18px'; }, 3600);
    setTimeout(function () { el.remove(); }, 4000);
  }

  function applyNavState() {
    if (!session()) return;
    document.querySelectorAll('a.nav-login, #mobileMenu a[href="/login"]').forEach(function (a) {
      a.setAttribute('href', '/logout');
      a.textContent = 'Logout';
      a.classList.add('is-logout');
    });
  }

  function seed() {
    if (readUsers().length) return;
    hash('demo123').then(function (h) {
      writeUsers([{
        email: 'demo@photon.in',
        name: 'Demo Studio',
        phone: '',
        profession: 'photographer',
        hash: h,
        createdAt: new Date().toISOString()
      }]);
    });
  }
  seed();

  window.PhotonAuth = {
    session: session,
    user: currentUser,
    users: readUsers,
    logout: function () { delRaw(SESSION); location.href = '/'; }
  };

  if (window.jQuery) patchJQuery();
  document.addEventListener('DOMContentLoaded', patchJQuery);
  setTimeout(patchJQuery, 300);
  setTimeout(patchJQuery, 1200);

  try {
    var flash = sessionStorage.getItem('photon_flash');
    if (flash) {
      sessionStorage.removeItem('photon_flash');
      if (document.body) toast(flash);
      else document.addEventListener('DOMContentLoaded', function () { toast(flash); });
    }
  } catch (e) {}

  var here = (location.pathname.replace(/\/+$/, '') || '/');
  if (session() && (here === '/login' || here === '/register')) {
    location.replace(DASH);
  }

  if (here === '/login') {
    try {
      var email = null;
      try { email = sessionStorage.getItem(LAST_EMAIL) || localStorage.getItem(LAST_EMAIL); } catch (e) {}
      var input = document.querySelector('form input[name=email], #loginModal input[name=email]');
      if (email && input && !input.value) {
        input.value = email;
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }
    } catch (e) {}
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', applyNavState);
  else applyNavState();
  setTimeout(applyNavState, 700);
  setTimeout(applyNavState, 1500);
})();
