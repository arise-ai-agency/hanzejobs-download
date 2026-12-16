// Shared helpers for HanzeJobs pages.
// data/jobs.json is the master copy from the Obsidian vault: it is never edited by hand.
// Anything the app needs that is not in the data is worked out here, in code.
var HJ = (function () {
  var meta = { checked_on: null, safety_note: "", scoring: "", pay_rule: "", profile_options: null };

  // Jobs come from the HanzeJobs database (Supabase). data/jobs.json is still loaded for the
  // settings (profile questions, scoring text) and is used for the jobs too if the database
  // can't be reached (offline).
  function loadFile() {
    return fetch("data/jobs.json", { cache: "no-cache" }).then(function (res) {
      if (!res.ok) throw new Error("Could not load jobs (" + res.status + ")");
      return res.json();
    }).then(function (data) {
      if (Array.isArray(data)) return data;
      meta.checked_on = data.checked_on || null;
      meta.safety_note = data.safety_note || "";
      meta.scoring = data.scoring || "";
      meta.pay_rule = data.pay_rule || "";
      meta.profile_options = data.profile_options || null;
      return data.jobs || [];
    });
  }

  // Last jobs from the database are kept on the phone: they open instantly, work offline, and
  // the database is asked again only every few minutes (less traffic when many people use the app).
  var CACHE_KEY = "hj_jobs_cache_v1";
  var CACHE_FRESH_MS = 5 * 60 * 1000;
  function readCache() {
    try { var c = JSON.parse(localStorage.getItem(CACHE_KEY) || "null"); return c && Array.isArray(c.jobs) ? c : null; } catch (e) { return null; }
  }
  function writeCache(jobs) {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({ at: Date.now(), jobs: jobs })); } catch (e) {}
  }

  function loadFromDatabase() {
    var c = window.AUTH && AUTH.client();
    if (!c) return Promise.resolve(null);
    return c.from("jobs").select("data").then(function (r) {
      if (r.error || !r.data || !r.data.length) return null;
      var jobs = r.data.map(function (row) { return row.data; });
      writeCache(jobs);
      return jobs;
    }).catch(function () { return null; });
  }

  function loadJobs(force) {
    var file = loadFile();
    var cache = readCache();
    var fresh = !force && cache && Date.now() - cache.at < CACHE_FRESH_MS;
    var db = fresh ? Promise.resolve(null) : loadFromDatabase();
    return Promise.all([file.catch(function () { return null; }), db]).then(function (res) {
      if (res[1]) { meta.source = "database"; return res[1]; }
      if (cache) { meta.source = fresh ? "database" : "saved"; return cache.jobs; }
      if (res[0]) { meta.source = "file"; return res[0]; }
      return file; // all failed: report the file error
    });
  }

  // ---------- App update check (Android app only) ----------
  // The download page publishes version.json. If it is newer than this app, show a small banner.
  function checkAppUpdate() {
    var cfg = window.HJ_CONFIG || {};
    var native = window.Capacitor && Capacitor.isNativePlatform && Capacitor.isNativePlatform();
    if (!native || !cfg.appVersion || !cfg.updateUrl) return;
    // The installed app's own version (Android versionName). The screens load from the website,
    // so only a change to the app itself (icon, sign-in link...) ever needs this bar.
    var app = window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.App;
    Promise.resolve(app && app.getInfo ? app.getInfo().catch(function () { return null; }) : null).then(function (info) {
      var mine = (info && info.version) || cfg.appVersion;
      return fetch(cfg.updateUrl + "version.json?t=" + Date.now(), { cache: "no-store" }).then(function (r) { return r.ok ? r.json() : null; })
      .then(function (v) {
        if (!v || !v.version || !newer(v.version, mine)) return;
        var bar = document.createElement("div");
        bar.className = "update-bar";
        bar.innerHTML = "<span><strong>New version of HanzeJobs.</strong> " + esc(v.note || "Update to get the latest features.") + '</span><button type="button" class="btn small-btn">Update</button>';
        bar.querySelector("button").addEventListener("click", function () {
          var b = window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.Browser;
          if (b) b.open({ url: cfg.updateUrl }); else location.href = cfg.updateUrl;
        });
        document.body.appendChild(bar);
      });
    }).catch(function () {});
  }
  function newer(a, b) {
    var x = String(a).split("."), y = String(b).split(".");
    for (var i = 0; i < Math.max(x.length, y.length); i++) {
      var d = (parseInt(x[i], 10) || 0) - (parseInt(y[i], 10) || 0);
      if (d) return d > 0;
    }
    return false;
  }
  // ---------- Language for help texts (English / Kinyarwanda) ----------
  // Used by the "I'm stuck" helper and the scam check. Saved on this phone.
  var LANG_CODES = ["en", "fr", "sw", "rw"];
  function lang() {
    try { var l = localStorage.getItem("hj_lang"); return LANG_CODES.indexOf(l) >= 0 ? l : "en"; } catch (e) { return "en"; }
  }
  function setLang(l) {
    try { localStorage.setItem("hj_lang", LANG_CODES.indexOf(l) >= 0 ? l : "en"); } catch (e) {}
    window.dispatchEvent(new Event("hj:lang"));
  }
  // The language picker now lives in the header (js/i18n.js), so no extra switch is needed here.
  function langSwitch() { return ""; }
  function wireLang(root) {
    Array.prototype.forEach.call((root || document).querySelectorAll(".lang-btn"), function (b) {
      b.addEventListener("click", function () { setLang(b.getAttribute("data-lang")); });
    });
  }

  // "HanzeJobs version ..." under Help, so we can tell which copy a phone has.
  function showVersion() {
    var el = document.getElementById("app-version");
    var cfg = window.HJ_CONFIG || {};
    if (!el || !cfg.appVersion) return;
    el.textContent = "HanzeJobs version " + cfg.appVersion;
    // Hidden admin door for the phone app (no address bar there): tap the version line 5 times.
    var taps = 0, timer = null;
    el.addEventListener("click", function () {
      taps++; clearTimeout(timer); timer = setTimeout(function () { taps = 0; }, 2000);
      if (taps >= 5) { taps = 0; location.hash = (window.AUTH && AUTH.user && AUTH.user()) ? "#admin" : "#staff"; }
    });
    var app = window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.App;
    if (app && app.getInfo) app.getInfo().then(function (i) { if (i && i.version) el.textContent += " \u00b7 phone app " + i.version; }).catch(function () {});
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", showVersion); else showVersion();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", function () { setTimeout(checkAppUpdate, 1500); });
  else setTimeout(checkAppUpdate, 1500);

  // Small message at the bottom of the screen.
  var toastTimer = null;
  function toast(msg) {
    var el = document.getElementById("hj-toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "hj-toast";
      el.className = "toast";
      el.setAttribute("role", "status");
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add("on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove("on"); }, 3500);
  }

  // ---------- Text helpers ----------
  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  // A field's text, or "" for null / undefined / blank / the words "null" or "undefined".
  function txt(value) {
    if (value == null) return "";
    var s = String(value).trim();
    return /^(null|undefined)$/i.test(s) ? "" : s;
  }

  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  function parseISO(d) {
    var m = /^\s*(\d{4})-(\d{2})-(\d{2})/.exec(d || "");
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
  }

  function formatDate(d) {
    var date = parseISO(d);
    return date ? date.getDate() + " " + MONTHS[date.getMonth()] + " " + date.getFullYear() : txt(d);
  }

  function today() {
    var t = new Date();
    t.setHours(0, 0, 0, 0);
    return t;
  }

  function daysFromToday(date) {
    return Math.round((date - today()) / 86400000);
  }

  function safeUrl(url) {
    return /^https?:\/\//i.test(url || "") ? url : null;
  }

  // ---------- Short names (fall back to the full ones) ----------
  function shortTitle(job) { return txt(job.title_short) || txt(job.title); }
  function shortOrg(job) { return txt(job.org_short) || txt(job.org); }

  // ---------- Type, region, country (derived in code) ----------
  var SIMPLE_TYPES = ["Job", "Internship", "Training", "Volunteer", "Hiring site"];

  function simpleType(job) {
    var t = txt(job.type);
    if (SIMPLE_TYPES.indexOf(t) !== -1) return t;
    if (SIMPLE_TYPES.indexOf(job.type_simple) !== -1) return job.type_simple;
    if (job.status === "portal" || /portal|hiring site/i.test(t)) return "Hiring site";
    if (/intern/i.test(t)) return "Internship";
    if (/volunt/i.test(t)) return "Volunteer";
    if (/training|ausbildung|apprentic/i.test(t)) return "Training";
    if (/job/i.test(t)) return "Job";
    return t || "Other";
  }

  var COUNTRY_CODES = [
    [/^(usa|united states)\b/i, "US"], [/^(uae|united arab emirates)\b/i, "AE"], [/^qatar\b/i, "QA"],
    [/^(france|paris)\b/i, "FR"], [/^(italy|rome)\b/i, "IT"], [/^germany\b/i, "DE"], [/^hungary\b/i, "HU"],
    [/^maldives\b/i, "MV"], [/^(cote d.ivoire|côte d.ivoire|ivory coast)\b/i, "CI"], [/^saudi arabia\b/i, "SA"],
    [/^oman\b/i, "OM"], [/^kuwait\b/i, "KW"], [/^bahrain\b/i, "BH"], [/^(uk|united kingdom)\b/i, "GB"],
    [/^canada\b/i, "CA"], [/^kenya\b/i, "KE"], [/^rwanda\b/i, "RW"], [/^ghana\b/i, "GH"],
    [/^morocco\b/i, "MA"], [/^ethiopia\b/i, "ET"], [/^switzerland\b/i, "CH"]
  ];

  function countryCode(job) {
    if (job.country_code && /^[A-Za-z]{2}$/.test(job.country_code)) return job.country_code.toUpperCase();
    var c = txt(job.country);
    for (var i = 0; i < COUNTRY_CODES.length; i++) {
      if (COUNTRY_CODES[i][0].test(c)) return COUNTRY_CODES[i][1];
    }
    return null;
  }

  var REGION_BY_CODE = { AE: "Gulf", QA: "Gulf", SA: "Gulf", OM: "Gulf", KW: "Gulf", BH: "Gulf",
    FR: "Europe", IT: "Europe", DE: "Europe", HU: "Europe", GB: "Europe", CH: "Europe",
    US: "Americas", CA: "Americas", CI: "Africa", KE: "Africa", RW: "Africa", GH: "Africa",
    MA: "Africa", ET: "Africa", MV: "Asia" };

  function region(job) {
    if (txt(job.region)) return job.region;
    if (/cruise|ship/i.test(job.country || "")) return "Cruise ships";
    if (/^AU\b|african union|africa\b/i.test(job.country || "")) return "Africa";
    return REGION_BY_CODE[countryCode(job)] || "Worldwide";
  }

  // "UAE (Dubai)" -> "Dubai, UAE"; "USA (New York) / remote" -> "New York, USA / remote".
  // Only for a real country; "Cruise ships (worldwide)" and the like stay as written.
  function placeName(job) {
    var c = txt(job.country);
    var m = /^([^(]+)\(([^)]+)\)\s*(.*)$/.exec(c);
    if (!m || !countryCode(job)) return c || "Location not stated";
    return m[2].trim() + ", " + m[1].trim() + (m[3] ? " " + m[3].trim() : "");
  }

  var GLOBE = '<svg class="place-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M2.5 12h19M12 2.5c2.6 2.7 3.9 5.9 3.9 9.5s-1.3 6.8-3.9 9.5c-2.6-2.7-3.9-5.9-3.9-9.5S9.4 5.2 12 2.5z" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';
  var SHIP = '<svg class="place-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 14V9h14v5M8 9V6h8v3M12 3v3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M3 14h18l-2.5 5h-13z" fill="currentColor"/><path d="M2 21.5c2 0 2-1 4-1s2 1 4 1 2-1 4-1 2 1 4 1 2-1 4-1" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>';

  function placeIcon(job) {
    var code = String(countryCode(job) || "").toLowerCase();
    if (/^[a-z]{2}$/.test(code)) {
      return '<span class="fi fi-' + code + ' flag" role="img" aria-label="Flag of ' + esc(code.toUpperCase()) + '"></span>';
    }
    return region(job) === "Cruise ships" ? SHIP : GLOBE;
  }

  function place(job) {
    return '<span class="place">' + placeIcon(job) + "<span>" + esc(placeName(job)) + "</span></span>";
  }

  // ---------- Where each entry belongs ----------
  // "job"    -> Jobs tab: status pass / pass_with_condition, deadline not passed
  // "portal" -> Hiring sites tab: status portal
  // "closed" -> pass / pass_with_condition whose deadline date has passed
  // "hidden" -> internal research records (removed, excluded, watchlist, needs_check, anything else):
  //             never shown anywhere in the app.
  var JOB_STATUSES = ["pass", "pass_with_condition"];

  function isExpired(job) {
    var d = parseISO(job.deadline);
    return !!d && d < today();
  }

  function category(job) {
    if (job.notice) return "hidden"; // update notice for old app copies only (they don't know this flag)
    if (JOB_STATUSES.indexOf(job.status) !== -1) return isExpired(job) ? "closed" : "job";
    if (job.status === "portal" && !isExpired(job)) return "portal";
    return "hidden";
  }

  function isVisible(job) {
    var c = category(job);
    return c === "job" || c === "portal";
  }

  function statusLabel() {
    return "Deadline passed";
  }

  function closedReason(job) {
    return "The deadline passed on " + formatDate(job.deadline) + ". You can no longer apply.";
  }

  // ---------- Deadline in plain words ----------
  function deadlineInfo(job) {
    var raw = txt(job.deadline);
    var date = parseISO(raw);
    if (date) {
      var n = daysFromToday(date);
      if (n < 0) return { text: "Closed on " + formatDate(raw), urgent: false };
      if (n === 0) return { text: "Last day today", urgent: true };
      return { text: n + (n === 1 ? " day left" : " days left"), urgent: n <= 7, date: formatDate(raw) };
    }
    if (/^rolling/i.test(raw)) return { text: "Open all year", urgent: false };
    if (!raw || /not stated/i.test(raw)) return { text: "Deadline not stated", urgent: false };
    if (/^per (vacancy|assignment)/i.test(raw)) return { text: "Deadline in each vacancy", urgent: false };
    return { text: raw, urgent: false };
  }

  // ---------- Pay (only what jobs.json says; never invent amounts) ----------
  // "Not published" alone looked like a job status, so always say it is the pay (tester feedback, 16 Dec).
  function payWords(t) { return /^not published\.?$/i.test(t) ? "Salary not published" : t; }
  function payText(job) {
    var t = txt(job.pay_text) || txt(job.pay_note);
    if (t) return payWords(t);
    if (job.paid === false) return "No salary";
    if (job.paid === true) return "Paid – amount on the official site";
    return "Pay: check the job page";
  }

  // Short pay for cards: pay_short, else a plain word from "paid". Never an invented amount.
  function payShort(job) {
    var t = txt(job.pay_short);
    if (t) return payWords(t);
    if (job.paid === false) return "No salary";
    if (job.paid === true) return "Paid";
    return "Pay: see details";
  }

  function isEstimate(job) {
    return job.pay_is_estimate === true;
  }

  // ---------- Pro jobs ----------
  // A Pro job pays about US$1,000/month or more ("pro": true in the data).
  // Locked = we only have the teaser (title, employer, country, pay, deadline): no apply link,
  // requirements, checklist, note or reasons. FIT.withProJobs() swaps in the full record for Pro users.
  function isProJob(job) { return !!job && job.pro === true; }
  function isLocked(job) { return isProJob(job) && job._proFull !== true; }
  var PRO_LOCKED_TEXT = "Pro job — details in Pro";

  // ---------- Score, safety, checked-on ----------
  function hasScore(job) {
    return typeof job.score === "number" && isFinite(job.score);
  }

  function scoreClass(score) {
    if (score >= 85) return "good";
    if (score >= 70) return "ok";
    return "low";
  }

  function isHighRisk(safety) {
    return /Level\s*[34]\b/i.test(safety || "");
  }

  // Travel safety level in plain words.
  function safetyPlain(job) {
    var s = txt(job.safety);
    var m = /Level\s*([1-4])/i.exec(s);
    if (m) {
      return {
        1: "Normal risk. Take the usual care.",
        2: "Be more careful than usual.",
        3: "Serious risks. Think carefully before you go.",
        4: "Do not travel there now."
      }[m[1]];
    }
    if (/home/i.test(s)) return "This is in Rwanda.";
    if (/ship/i.test(s)) return "You live and work on a ship. Check the advice for the ports in your contract.";
    if (/varies/i.test(s)) return "It depends on the country. Check the travel advice for the country you are offered.";
    if (/not rated/i.test(s)) return "No travel level is given for this country.";
    if (/not checked/i.test(s) || !s) return "Not checked yet. Look up the latest travel advice before you go.";
    return s;
  }

  var STALE_DAYS = 7;

  function checkedInfo(job) {
    var raw = txt(job.checked_on) || txt(meta.checked_on);
    var date = parseISO(raw);
    if (!date) return null;
    return { date: formatDate(raw), stale: -daysFromToday(date) > STALE_DAYS };
  }

  return {
    lang: lang, setLang: setLang, langSwitch: langSwitch, wireLang: wireLang,
    meta: meta, loadJobs: loadJobs, toast: toast, esc: esc, txt: txt, formatDate: formatDate, safeUrl: safeUrl,
    parseISO: parseISO, daysFromToday: daysFromToday,
    SIMPLE_TYPES: SIMPLE_TYPES, simpleType: simpleType, countryCode: countryCode, region: region,
    place: place, placeIcon: placeIcon, placeName: placeName, shortTitle: shortTitle, shortOrg: shortOrg,
    category: category, isVisible: isVisible, isExpired: isExpired, statusLabel: statusLabel, closedReason: closedReason,
    deadlineInfo: deadlineInfo, payText: payText, payShort: payShort, isEstimate: isEstimate,
    isProJob: isProJob, isLocked: isLocked, PRO_LOCKED_TEXT: PRO_LOCKED_TEXT,
    hasScore: hasScore, scoreClass: scoreClass, isHighRisk: isHighRisk, safetyPlain: safetyPlain, checkedInfo: checkedInfo
  };
})();

// Keep page content clear of the fixed bottom dock (tab bar, apply bar), whatever its height.
(function () {
  function pad() {
    var dock = document.querySelector(".dock");
    if (dock) document.body.style.paddingBottom = (dock.offsetHeight + 20) + "px";
  }
  window.addEventListener("load", pad);
  window.addEventListener("resize", pad);
  if (document.readyState !== "loading") pad();
  else document.addEventListener("DOMContentLoaded", pad);
})();
