(function () {
  'use strict';

  var JSON_ENDPOINTS = {
    '/otp/send': { success: true, message: 'OTP sent (demo mode)' },
    '/forgot-password': { success: true, message: 'OTP sent (demo mode)' },
    '/forgot-password/send-otp': { success: true, message: 'OTP sent (demo mode)' },
    '/forgot-password/reset': { success: true, message: 'Password updated (demo mode)' }
  };
  var TEXT_ENDPOINTS = {
    '/login': 'Login successfully',
    '/register': 'Registered Successfully'
  };

  function pathOf(u) {
    try { return new URL(u, window.location.origin).pathname.replace(/\/+$/, '') || '/'; }
    catch (e) { return String(u || ''); }
  }

  function response(text, type) {
    return {
      ok: true, status: 200, statusText: 'OK', url: '',
      headers: { get: function (k) { return String(k).toLowerCase() === 'content-type' ? type : null; } },
      text: function () { return Promise.resolve(text); },
      json: function () { return Promise.resolve(JSON.parse(text)); },
      clone: function () { return this; }
    };
  }

  function markAuth() {
    try { localStorage.setItem('clone_auth', '1'); } catch (e) {}
  }

  var nativeFetch = window.fetch;
  if (nativeFetch) {
    window.fetch = function (input, init) {
      var url = typeof input === 'string' ? input : (input && input.url) || '';
      var method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
      var p = pathOf(url);
      if (JSON_ENDPOINTS[p]) return Promise.resolve(response(JSON.stringify(JSON_ENDPOINTS[p]), 'application/json'));
      if (TEXT_ENDPOINTS[p] && method === 'POST') {
        markAuth();
        return Promise.resolve(response(TEXT_ENDPOINTS[p], 'text/plain'));
      }
      return nativeFetch.apply(this, arguments);
    };
  }

  function patchJQuery() {
    var $ = window.jQuery;
    if (!$ || $.ajax.__demoPatched) return;
    var nativeAjax = $.ajax;
    var demoAjax = function (opts) {
      var isStr = typeof opts === 'string';
      var url = isStr ? opts : (opts && opts.url) || '';
      var method = String((!isStr && opts.type) || 'GET').toUpperCase();
      var p = pathOf(url);
      var fake = {
        abort: function () {},
        done: function () { return this; },
        fail: function () { return this; },
        always: function () { return this; }
      };
      if (TEXT_ENDPOINTS[p] && method === 'POST') {
        markAuth();
        setTimeout(function () {
          if (opts.beforeSend) opts.beforeSend();
          if (opts.success) opts.success(TEXT_ENDPOINTS[p], 'success', fake);
          if (opts.complete) opts.complete(fake, 'success');
        }, 350);
        return fake;
      }
      if (JSON_ENDPOINTS[p]) {
        setTimeout(function () {
          if (opts.success) opts.success(JSON_ENDPOINTS[p], 'success', fake);
          if (opts.complete) opts.complete(fake, 'success');
        }, 350);
        return fake;
      }
      return nativeAjax.apply(this, arguments);
    };
    demoAjax.__demoPatched = true;
    $.ajax = demoAjax;
  }

  if (window.jQuery) patchJQuery();
  document.addEventListener('DOMContentLoaded', patchJQuery);
  setTimeout(patchJQuery, 300);
  setTimeout(patchJQuery, 1200);

  try {
    var here = window.location.pathname.replace(/\/+$/, '') || '/';
    if (here === '/login' && localStorage.getItem('clone_auth') === '1') {
      window.location.replace('/');
    }
  } catch (e) {}
})();
