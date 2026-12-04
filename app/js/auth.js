// Sign in with Google, or with a 6-digit email code (Supabase Auth). No passwords.
// If the Supabase library or the network is not available, the app keeps working in guest mode.
var AUTH = (function () {
  var client = null;
  var user = null;
  var listeners = [];

  try {
    if (window.supabase && window.HJ_CONFIG && HJ_CONFIG.supabaseKey) {
      client = window.supabase.createClient(HJ_CONFIG.supabaseUrl, HJ_CONFIG.supabaseKey, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "implicit" }
      });
    }
  } catch (e) { client = null; }

  // The link in the email brings the user back with "#access_token=..." in the address.
  var cameFromEmail = /access_token=|error_description=/.test(location.hash);
  var linkError = /error_description=/.test(location.hash);

  var ready = !client ? Promise.resolve() : client.auth.getSession().then(function (r) {
    user = r && r.data && r.data.session ? r.data.session.user : null;
  }).catch(function () { user = null; }).then(function () {
    if (cameFromEmail) {
      // Clean the tokens out of the address and open the profile.
      history.replaceState(null, "", location.pathname + location.search + (user ? "#profile" : "#signin"));
      if (!user && linkError) {
        // Tell the user why sign-in did not work (old or already-used link).
        setTimeout(function () {
          if (window.HJ && HJ.toast) HJ.toast("That sign-in link has expired or was already used. Send a new one.");
        }, 600);
      }
    }
  });

  if (client) {
    client.auth.onAuthStateChange(function (event, session) {
      var next = session ? session.user : null;
      var changed = (next && next.id) !== (user && user.id);
      user = next;
      if (changed) ready.then(function () { listeners.forEach(function (fn) { fn(event); }); });
    });
  }

  // Where the email link returns: this app's index.html.
  function homeUrl() {
    return location.origin + location.pathname.replace(/[^\/]*$/, "") + "index.html";
  }

  // mode "register": creates the account and emails an activation code.
  // mode "signin": only for existing accounts. If there is no account, the error has code "no_account".
  function sendLink(email, mode) {
    if (!client) return Promise.reject(new Error("Sign-in is not available right now. Check your connection."));
    var create = mode !== "signin";
    return client.auth.signInWithOtp({ email: email, options: { emailRedirectTo: homeUrl(), shouldCreateUser: create } })
      .then(function (r) {
        if (r.error) {
          var msg = r.error.message || "";
          if (!create && /signups? not allowed|user not found|not allowed for otp/i.test(msg)) {
            var e = new Error("You don't have an account with this email yet. Register with this email first.");
            e.code = "no_account";
            throw e;
          }
          if (/rate|too many|seconds/i.test(msg)) throw new Error("Too many emails were sent. Please wait a few minutes and try again.");
          throw new Error(msg || "The email could not be sent. Please try again.");
        }
      });
  }

  // ---------- Continue with Google ----------
  // In the Android app Google can't open inside the app, so it opens in the phone's browser and
  // comes back to the app through the link rw.hanzejobs.app://login (see AndroidManifest.xml).
  var APP_LINK = "rw.hanzejobs.app://login";
  function isApp() { return !!(window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform()); }
  function plugin(name) { return window.Capacitor && Capacitor.Plugins ? Capacitor.Plugins[name] : null; }

  function googleSignIn() {
    if (!client) return Promise.reject(new Error("Sign-in is not available right now. Check your connection."));
    if (!isApp()) {
      return client.auth.signInWithOAuth({ provider: "google", options: { redirectTo: homeUrl() } }).then(function (r) {
        if (r.error) throw new Error(r.error.message || "Google sign-in could not start.");
      });
    }
    return client.auth.signInWithOAuth({ provider: "google", options: { redirectTo: APP_LINK, skipBrowserRedirect: true } })
      .then(function (r) {
        if (r.error || !r.data || !r.data.url) throw new Error((r.error && r.error.message) || "Google sign-in could not start.");
        var browser = plugin("Browser");
        if (browser) return browser.open({ url: r.data.url });
        location.href = r.data.url;
      });
  }

  // The app was opened from rw.hanzejobs.app://login#access_token=...&refresh_token=...
  function finishAppLogin(url) {
    if (!client || !url || url.indexOf(APP_LINK) !== 0) return;
    var browser = plugin("Browser");
    if (browser && browser.close) browser.close().catch(function () {});
    var frag = url.split("#")[1] || url.split("?")[1] || "";
    var q = {};
    frag.split("&").forEach(function (kv) { var i = kv.indexOf("="); if (i > 0) q[decodeURIComponent(kv.slice(0, i))] = decodeURIComponent(kv.slice(i + 1)); });
    if (q.access_token && q.refresh_token) {
      client.auth.setSession({ access_token: q.access_token, refresh_token: q.refresh_token }).then(function () {
        location.hash = "#profile";
      });
    } else if (q.error_description && window.HJ && HJ.toast) {
      HJ.toast("Google sign-in did not finish. Please try again.");
    }
  }
  if (isApp() && plugin("App")) {
    plugin("App").addListener("appUrlOpen", function (ev) { finishAppLogin(ev && ev.url); });
  }

  // Sign in with the code from the email (works inside the phone app, where links can't open the app).
  function verifyCode(email, code) {
    if (!client) return Promise.reject(new Error("Sign-in is not available right now. Check your connection."));
    return client.auth.verifyOtp({ email: email, token: code, type: "email" }).then(function (r) {
      if (r.error) {
        var msg = r.error.message || "";
        if (/expired|invalid/i.test(msg)) throw new Error("That code is wrong or has expired. Check the newest email, or send a new code.");
        throw new Error(msg || "The code could not be checked. Please try again.");
      }
    });
  }

  function signOut() {
    return client ? client.auth.signOut() : Promise.resolve();
  }

  return {
    available: function () { return !!client; },
    client: function () { return client; },
    user: function () { return user; },
    email: function () { return user ? user.email || "" : ""; },
    ready: ready,
    cameFromEmail: cameFromEmail,
    onChange: function (fn) { listeners.push(fn); },
    sendLink: sendLink,
    googleSignIn: googleSignIn,
    verifyCode: verifyCode,
    signOut: signOut
  };
})();
