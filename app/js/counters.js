// Simple counters for the team (no name, no email): a random device number per phone.
//   public.visits       : one row per device per day the app is opened -> returning users.
//   public.pro_interest : one row per tap on "I want Pro", "Get Pro" or "See Pro" (with where it was tapped).
// Insert only: the app never reads these tables. Every error is ignored, so the app never breaks.
// Any link or button with data-pro-src="<source>" is counted when tapped (see COUNT.proTap).
var COUNT = (function () {
  var DEVICE_KEY = "hj_device";
  var DAY_KEY = "hj_visit_day";
  var memId = null;

  function store(key, value) {
    try {
      if (value === undefined) return window.localStorage.getItem(key);
      window.localStorage.setItem(key, value);
    } catch (e) { /* private mode or storage off: ignore */ }
    return null;
  }

  function newId() {
    try { if (window.crypto && crypto.randomUUID) return crypto.randomUUID(); } catch (e) { /* not available */ }
    var s = "";
    try {
      var a = new Uint8Array(16);
      crypto.getRandomValues(a);
      for (var i = 0; i < a.length; i++) s += (a[i] + 256).toString(16).slice(1);
      return s;
    } catch (e2) {
      for (var j = 0; j < 32; j++) s += Math.floor(Math.random() * 16).toString(16);
      return s;
    }
  }

  // Random id saved on this phone (localStorage "hj_device"); in memory only if storage fails.
  function deviceId() {
    var id = store(DEVICE_KEY);
    if (id && id.length <= 64) return id;
    if (!memId) memId = newId();
    store(DEVICE_KEY, memId);
    return memId;
  }

  function client() { return window.AUTH && AUTH.available() ? AUTH.client() : null; }

  function add(table, row) {
    try {
      var c = client();
      if (!c) return Promise.resolve({ error: true });
      return Promise.resolve(AUTH.ready).then(function () { return c.from(table).insert(row); })
        .then(function (r) { return r || {}; }, function () { return { error: true }; });
    } catch (e) { return Promise.resolve({ error: true }); }
  }

  // One tap on "I want Pro" / "Get Pro" / "See Pro". source: e.g. "pricing_want", "templates_get".
  function proTap(source) {
    return add("pro_interest", { device_id: deviceId(), source: String(source || "unknown").slice(0, 40) });
  }

  // One visit per device per day. The day is UTC, like the database's current_date.
  function visit() {
    var day = new Date().toISOString().slice(0, 10);
    if (store(DAY_KEY) === day) return;
    add("visits", { device_id: deviceId() }).then(function (r) {
      var e = r && r.error;
      // Saved, or already counted today (duplicate key 23505): do not try again today.
      if (!e || (e && e.code === "23505")) store(DAY_KEY, day);
    });
  }

  // Count taps on anything marked data-pro-src. A link to another page waits a moment
  // (at most 800 ms) so the count can be sent before the page changes.
  document.addEventListener("click", function (ev) {
    var el = ev.target && ev.target.closest ? ev.target.closest("[data-pro-src]") : null;
    if (!el) return;
    var sent = proTap(el.getAttribute("data-pro-src"));
    var href = el.tagName === "A" ? el.getAttribute("href") : null;
    if (!href || href.charAt(0) === "#" || ev.defaultPrevented || ev.ctrlKey || ev.metaKey || ev.shiftKey || el.target === "_blank") return;
    ev.preventDefault();
    var gone = false;
    function go() { if (!gone) { gone = true; location.href = href; } }
    sent.then(go, go);
    setTimeout(go, 800);
  });

  try { visit(); } catch (e) { /* never break the app */ }

  return { deviceId: deviceId, proTap: proTap };
})();
