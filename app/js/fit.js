// Profile, matching, saved jobs and checklists.
// Guest (not signed in): no profile, no fit badges, no saved jobs. Only checklist ticks stay in
// this browser (localStorage). Nothing is sent anywhere.
// Signed in: the same data is kept in the HanzeJobs database (Supabase), visible only to that user.
// Matching only uses each job's "needs" object from jobs.json; no requirement is ever invented.
var FIT = (function () {
  var esc = HJ.esc;
  var txt = HJ.txt;

  // ---------- Safe localStorage ----------
  function read(key, fallback) {
    try {
      var v = localStorage.getItem(key);
      return v ? JSON.parse(v) : fallback;
    } catch (e) { return fallback; }
  }
  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
  }
  function remove(key) {
    try { localStorage.removeItem(key); } catch (e) { /* ignore */ }
  }

  // ---------- Profile ----------
  var PROFILE_KEY = "hj_profile";

  function hasAnswers(p) {
    if (!p || typeof p !== "object") return false;
    return !!(p.education || p.field || (p.experience_years != null && p.experience_years !== "") ||
      (Array.isArray(p.languages) && p.languages.length) || p.age);
  }
  // ---------- Where data lives: this phone (guest) or the account (signed in) ----------
  function emptyCloud() { return { profile: null, saved: [], ticks: {}, proUntil: null, apps: {}, proRequest: null, admin: false }; }
  var cloud = emptyCloud();
  var onError = function () {};

  function signedIn() { return !!(window.AUTH && AUTH.user()); }
  var LOCAL = !!(window.HJ_CONFIG && HJ_CONFIG.localOnly);
  function canUse() { return signedIn() || LOCAL; } // test mode: guests use the fit check on this phone
  function db() { return AUTH.client(); }
  function uid() { return AUTH.user().id; }

  function check(r) {
    if (r && r.error) { onError(r.error); throw r.error; }
    return r;
  }
  function quiet(promise) { return promise.then(check).catch(function (e) { onError(e); }); }

  function fromRow(row) {
    if (!row) return null;
    return {
      education: row.education || null,
      field: row.field || null,
      experience_years: row.experience_years != null ? String(row.experience_years) : null,
      languages: Array.isArray(row.languages) && row.languages.length ? row.languages : null,
      age: row.age || null
    };
  }
  function toRow(p) {
    return {
      user_id: uid(),
      education: p.education || null,
      field: p.field || null,
      experience_years: p.experience_years != null && p.experience_years !== "" ? Number(p.experience_years) : null,
      languages: Array.isArray(p.languages) && p.languages.length ? p.languages : null,
      age: p.age ? Number(p.age) : null,
      updated_at: new Date().toISOString()
    };
  }

  // Load the signed-in user's data from the database into memory.
  // Pro tables may not exist yet (migration not applied): then they just read as empty.
  function optional(query) {
    return query.then(function (r) { return r && !r.error ? r.data : null; }, function () { return null; });
  }

  function loadCloud() {
    cloud = emptyCloud();
    if (!signedIn()) return Promise.resolve();
    var c = db();
    var pro = Promise.all([
      optional(c.from("subscriptions").select("pro_until").maybeSingle()),
      optional(c.from("applications").select("job_id,status,note")),
      // Own "I want Pro" request (pending / approved / declined) and whether the database says admin.
      optional(c.from("pro_requests").select("status").maybeSingle()),
      optional(c.rpc("is_admin"))
    ]);
    return Promise.all([
      c.from("profiles").select("*").maybeSingle(),
      c.from("saved_jobs").select("job_id"),
      c.from("checklist_ticks").select("job_id,item")
    ]).then(function (res) {
      res.forEach(check);
      cloud.profile = fromRow(res[0].data);
      cloud.saved = (res[1].data || []).map(function (r) { return r.job_id; });
      (res[2].data || []).forEach(function (r) {
        (cloud.ticks[r.job_id] = cloud.ticks[r.job_id] || []).push(r.item);
      });
    }).catch(function (e) { onError(e); }).then(function () {
      return pro;
    }).then(function (p) {
      cloud.proUntil = p[0] && p[0].pro_until ? p[0].pro_until : null;
      (p[1] || []).forEach(function (r) { cloud.apps[r.job_id] = { status: r.status, note: r.note || "" }; });
      cloud.proRequest = p[2] && p[2].status ? p[2].status : null;
      cloud.admin = p[3] === true;
    });
  }

  // ---------- HanzeJobs Pro ----------
  // Pro is read from the user's own "subscriptions" row (only the database can change it).
  function proTime() {
    var t = cloud.proUntil ? Date.parse(cloud.proUntil) : NaN;
    return isNaN(t) ? null : t;
  }
  function isPro() { var t = proTime(); return signedIn() && t !== null && t > Date.now(); }
  function proUntilText() {
    var t = proTime();
    if (t === null) return "";
    var d = new Date(t);
    return d.getDate() + " " + ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][d.getMonth()] + " " + d.getFullYear();
  }

  // Unlock Pro with a code. Resolves with the new end date text; rejects with a message for the user.
  function redeem(code) {
    if (!signedIn()) return Promise.reject(new Error("Sign in first."));
    return db().rpc("redeem_code", { p_code: String(code || "").trim() }).then(function (r) {
      if (r.error) {
        var msg = r.error.message || "";
        if (r.error.code === "PGRST202" || /could not find|does not exist/i.test(msg)) throw new Error("Unlocking is not ready yet. Please try again later.");
        if (/sign in/i.test(msg)) throw new Error("Please sign in again.");
        throw new Error("That didn’t work. Check your connection and try again.");
      }
      var d = r.data || {};
      if (d.error) throw new Error(d.error);
      if (!d.pro_until) throw new Error("That didn’t work. Please try again.");
      cloud.proUntil = d.pro_until;
      return proUntilText();
    }, function () {
      throw new Error("That didn’t work. Check your connection and try again.");
    });
  }

  // ---------- "I want Pro" requests (approved by an admin) ----------
  function proRequest() { return signedIn() ? cloud.proRequest : null; }
  function proPending() { return proRequest() === "pending" && !isPro(); }
  // Admin is decided by the database (rpc is_admin); the database checks it again on every admin call.
  function isAdmin() { return signedIn() && cloud.admin === true; }

  // Ask for Pro. Resolves with "pending" or "approved"; rejects with a message for the user.
  function requestPro() {
    if (!signedIn()) return Promise.reject(new Error("Sign in first to ask for Pro."));
    var c = db();
    return c.rpc("request_pro").then(function (r) {
      if (r.error) {
        var msg = r.error.message || "";
        if (r.error.code === "PGRST202" || /could not find|does not exist/i.test(msg)) throw new Error("Pro requests are not ready yet. Please try again later.");
        if (/sign in/i.test(msg)) throw new Error("Please sign in again.");
        throw new Error("That didn’t work. Check your connection and try again.");
      }
      var status = r.data === "approved" ? "approved" : "pending";
      cloud.proRequest = status;
      if (status !== "approved") return status;
      // Approved: read the new Pro end date.
      return optional(c.from("subscriptions").select("pro_until").maybeSingle()).then(function (s) {
        if (s && s.pro_until) cloud.proUntil = s.pro_until;
        return status;
      });
    }, function () {
      throw new Error("That didn’t work. Check your connection and try again.");
    });
  }

  // ---------- Pro jobs (pay about US$1,000/month or more) ----------
  // The public jobs list has only a teaser for these (no apply link, requirements, needs, note or
  // reasons). The full record is in "pro_jobs", which the database lets only active Pro users read.
  // Returns a NEW list where each Pro teaser is replaced by its full record (marked _proFull).
  // Never changes the list it gets, so signing out can go back to the teasers.
  // If the query fails or returns nothing, the teasers stay.
  function withProJobs(jobs) {
    if (!Array.isArray(jobs) || !isPro() || !jobs.some(HJ.isProJob)) return Promise.resolve(jobs);
    return optional(db().from("pro_jobs").select("id, data")).then(function (rows) {
      var full = {};
      (rows || []).forEach(function (r) {
        if (r && r.id && r.data && typeof r.data === "object" && !Array.isArray(r.data)) full[r.id] = r.data;
      });
      return jobs.map(function (j) {
        var f = HJ.isProJob(j) ? full[j.id] : null;
        if (!f) return j;
        var copy = {};
        Object.keys(f).forEach(function (k) { copy[k] = f[k]; });
        copy.id = j.id;
        copy.pro = true;
        copy._proFull = true;
        return copy;
      });
    }).catch(function () { return jobs; });
  }

  // ---------- Application tracker (Pro) ----------
  var STATUSES = [
    { key: "interested", label: "Interested" },
    { key: "preparing", label: "Preparing" },
    { key: "applied", label: "Applied" },
    { key: "interview", label: "Interview" },
    { key: "offer", label: "Offer" },
    { key: "not_selected", label: "Not selected" }
  ];
  var NOTE_MAX = 200;
  function statusLabel(key) {
    var s = STATUSES.filter(function (x) { return x.key === key; })[0];
    return s ? s.label : "";
  }
  function getApp(id) {
    var a = signedIn() ? cloud.apps[id] : null;
    return a && statusLabel(a.status) ? { status: a.status, note: a.note || "" } : null;
  }
  function setApp(id, status, note) {
    if (!isPro()) return Promise.reject(new Error("Pro only"));
    if (!statusLabel(status)) return Promise.reject(new Error("Pick a status first."));
    var n = String(note || "").trim().slice(0, NOTE_MAX);
    var row = { user_id: uid(), job_id: id, status: status, note: n || null, updated_at: new Date().toISOString() };
    return db().from("applications").upsert(row).then(function (r) {
      if (r.error) throw r.error;
      cloud.apps[id] = { status: status, note: n };
    });
  }
  function clearApp(id) {
    if (!signedIn()) return Promise.resolve();
    return db().from("applications").delete().eq("user_id", uid()).eq("job_id", id).then(function (r) {
      if (r.error) throw r.error;
      delete cloud.apps[id];
    });
  }

  var ready = (window.AUTH ? AUTH.ready : Promise.resolve()).then(loadCloud);

  // The 5 questions need an account. Guests have no profile: old guest answers on this
  // phone are never shown or used (they can only be moved to an account, or deleted).
  function getProfile() {
    var p = signedIn() ? cloud.profile : (LOCAL ? read(PROFILE_KEY, null) : null);
    return hasAnswers(p) ? p : null;
  }
  function saveProfile(p) {
    if (!signedIn()) { if (LOCAL) { if (hasAnswers(p)) write(PROFILE_KEY, p); else remove(PROFILE_KEY); } return Promise.resolve(); }
    if (hasAnswers(p)) { cloud.profile = p; return quiet(db().from("profiles").upsert(toRow(p))); }
    cloud.profile = null;
    return quiet(db().from("profiles").delete().eq("user_id", uid()));
  }
  function deleteProfile() {
    if (signedIn()) { cloud.profile = null; return quiet(db().from("profiles").delete().eq("user_id", uid())); }
    remove(PROFILE_KEY);
    return Promise.resolve();
  }

  function options() { return HJ.meta.profile_options || {}; }
  function optionLabel(group, key) {
    var g = options()[group];
    return g && !Array.isArray(g) ? txt(g[key]) : txt(key);
  }

  // ---------- Plain wording for each need ----------
  var EDU_SHORT = {
    secondary: "secondary school (S6) finished",
    uni_year1_2: "university year 1 or 2",
    uni_final: "university final year",
    bachelor_recent: "a recent Bachelor's (less than 1 year ago)",
    bachelor_older: "a Bachelor's finished over 1 year ago",
    masters: "a Master's"
  };
  var FIELD_SHORT = {
    social: "social sciences", law: "law", business: "business or economics", it: "IT",
    health: "health", hospitality: "hospitality", communication: "communication",
    engineering: "engineering", education: "education", other: "another field"
  };

  function joinWith(list, word) {
    list = list.filter(Boolean);
    if (list.length <= 1) return list.join("");
    return list.slice(0, -1).join(", ") + " " + word + " " + list[list.length - 1];
  }

  function eduText(list) {
    var all = Object.keys(options().education || {});
    if (all.length && all.every(function (k) { return list.indexOf(k) !== -1; })) {
      return "You need: secondary school (S6) finished or higher";
    }
    return "You need: " + joinWith(list.map(function (k) { return EDU_SHORT[k] || optionLabel("education", k); }), "or");
  }

  function years(n) { return n === 1 ? "1 year" : n + " years"; }

  // ---------- Matching ----------
  // Each row: { state: "yes" | "no" | "unknown" | "none", text }. "none" = no profile at all.
  function match(job, profile) {
    var n = job && job.needs;
    if (!n || typeof n !== "object") return null;
    var p = profile;
    var rows = [];
    function add(known, ok, text) {
      rows.push({ state: !p ? "none" : !known ? "unknown" : ok ? "yes" : "no", text: text });
    }
    var langs = p && Array.isArray(p.languages) ? p.languages : [];

    if (Array.isArray(n.education_ok) && n.education_ok.length) {
      add(p && !!p.education, p && n.education_ok.indexOf(p.education) !== -1, eduText(n.education_ok));
    }
    if (Array.isArray(n.fields_ok) && n.fields_ok.length) {
      add(p && !!p.field, p && n.fields_ok.indexOf(p.field) !== -1,
        "Field of study: " + joinWith(n.fields_ok.map(function (k) { return FIELD_SHORT[k] || optionLabel("field", k); }), "or"));
    }
    if (typeof n.experience_min_years === "number" && n.experience_min_years > 0) {
      var have = p && p.experience_years != null && p.experience_years !== "" ? parseFloat(p.experience_years) : NaN;
      add(!isNaN(have), have >= n.experience_min_years, "At least " + years(n.experience_min_years) + " of work experience");
    }
    if (Array.isArray(n.languages_all) && n.languages_all.length) {
      add(langs.length > 0, n.languages_all.every(function (l) { return langs.indexOf(l) !== -1; }),
        "You speak " + joinWith(n.languages_all, "and"));
    }
    if (Array.isArray(n.languages_any) && n.languages_any.length) {
      add(langs.length > 0, n.languages_any.some(function (l) { return langs.indexOf(l) !== -1; }),
        "You speak " + joinWith(n.languages_any, "or"));
    }
    if (typeof n.age_max === "number") {
      var age = p ? Number(p.age) : NaN;
      add(!!age, age <= n.age_max, "Age " + n.age_max + " or younger");
    }

    var fails = rows.filter(function (r) { return r.state === "no"; }).length;
    var unknown = rows.filter(function (r) { return r.state === "unknown"; }).length;
    var badge = null;
    if (p) {
      if (fails === 0 && unknown === 0) badge = { cls: "fit", text: "You fit", rank: 0 };
      else if (fails === 1) badge = { cls: "near", text: "1 thing missing", rank: 1 };
      else if (fails >= 2) badge = { cls: "nofit", text: "Not a fit yet", rank: 2 };
      // 0 missing but some answers skipped: no badge, the job page shows "?" for those.
    }
    return { rows: rows, fails: fails, unknown: unknown, badge: badge };
  }

  function extras(job) {
    var n = job && job.needs;
    return n && Array.isArray(n.extra) ? n.extra.map(txt).filter(Boolean) : [];
  }

  // One small grey tag about experience, only from needs.
  function expTag(job) {
    var n = job && job.needs;
    if (!n || typeof n !== "object") return "";
    var y = n.experience_min_years;
    if (typeof y !== "number" || y <= 0) return "No experience needed";
    return (y === 1 ? "1+ year" : y + "+ years") + " experience";
  }

  function isNew(job) {
    var d = HJ.parseISO(job.checked_on);
    if (!d) return false;
    var n = HJ.daysFromToday(d);
    return n <= 0 && n >= -3;
  }

  // ---------- Saved jobs ----------
  var SAVED_KEY = "hj_saved";
  function getSaved() {
    // Saving jobs needs an account. Guests have no saved jobs.
    var s = signedIn() ? cloud.saved : (LOCAL ? read(SAVED_KEY, []) : []);
    return Array.isArray(s) ? s.slice() : [];
  }
  function isSaved(id) { return getSaved().indexOf(id) !== -1; }
  function toggleSaved(id) {
    if (!signedIn() && !LOCAL) return null;
    var s = getSaved();
    var i = s.indexOf(id);
    if (i === -1) s.push(id); else s.splice(i, 1);
    if (!signedIn()) { write(SAVED_KEY, s); return i === -1; }
    cloud.saved = s;
    quiet(i === -1
      ? db().from("saved_jobs").upsert({ user_id: uid(), job_id: id })
      : db().from("saved_jobs").delete().eq("user_id", uid()).eq("job_id", id));
    return i === -1;
  }

  var BOOKMARK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5h12a1 1 0 0 1 1 1v16l-7-4.2-7 4.2v-16a1 1 0 0 1 1-1z"/></svg>';
  function saveButton(job, withText) {
    var on = isSaved(job.id);
    return '<button type="button" class="save-btn' + (withText ? " with-text" : "") + '" data-save="' + esc(job.id) +
      '" aria-pressed="' + on + '" aria-label="Save ' + esc(HJ.shortTitle(job)) + '">' + BOOKMARK +
      (withText ? '<span class="save-text">' + (on ? "Saved" : "Save") + "</span>" : "") + "</button>";
  }
  function syncSaveButton(btn, on) {
    btn.setAttribute("aria-pressed", on ? "true" : "false");
    var t = btn.querySelector(".save-text");
    if (t) t.textContent = on ? "Saved" : "Save";
  }

  // ---------- Checklist ticks ----------
  function getTicks(id) {
    var t = signedIn() ? cloud.ticks[id] : read("hj_checklist_" + id, []);
    return Array.isArray(t) ? t.slice() : [];
  }
  function setTicks(id, list) {
    if (!signedIn()) { write("hj_checklist_" + id, list); return; }
    var before = getTicks(id);
    cloud.ticks[id] = list.slice();
    var added = list.filter(function (t) { return before.indexOf(t) === -1; });
    var gone = before.filter(function (t) { return list.indexOf(t) === -1; });
    if (added.length) quiet(db().from("checklist_ticks").upsert(added.map(function (t) { return { user_id: uid(), job_id: id, item: t }; })));
    gone.forEach(function (t) { quiet(db().from("checklist_ticks").delete().eq("user_id", uid()).eq("job_id", id).eq("item", t)); });
  }

  // ---------- Guest data on this phone (for moving it to an account, or deleting it) ----------
  function localKeys() {
    var keys = [];
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k === PROFILE_KEY || k === SAVED_KEY || /^hj_checklist_/.test(k)) keys.push(k);
      }
    } catch (e) { /* ignore */ }
    return keys;
  }
  function localData() {
    var p = read(PROFILE_KEY, null);
    var saved = read(SAVED_KEY, []);
    var ticks = {};
    localKeys().forEach(function (k) {
      var m = /^hj_checklist_(.+)$/.exec(k);
      if (m) { var t = read(k, []); if (Array.isArray(t) && t.length) ticks[m[1]] = t; }
    });
    return { profile: hasAnswers(p) ? p : null, saved: Array.isArray(saved) ? saved : [], ticks: ticks };
  }
  function hasLocalData() {
    var d = localData();
    return !!(d.profile || d.saved.length || Object.keys(d.ticks).length);
  }
  function clearLocal() { localKeys().forEach(remove); }

  // Copy this phone's guest data into the signed-in account, then remove it from the phone.
  function moveLocalToAccount() {
    if (!signedIn()) return Promise.reject(new Error("Not signed in"));
    var d = localData();
    var c = db();
    var jobs = [];
    if (d.profile) jobs.push(c.from("profiles").upsert(toRow(d.profile)));
    if (d.saved.length) jobs.push(c.from("saved_jobs").upsert(d.saved.map(function (id) { return { user_id: uid(), job_id: id }; })));
    var rows = [];
    Object.keys(d.ticks).forEach(function (id) { d.ticks[id].forEach(function (t) { rows.push({ user_id: uid(), job_id: id, item: t }); }); });
    if (rows.length) jobs.push(c.from("checklist_ticks").upsert(rows));
    return Promise.all(jobs).then(function (res) {
      res.forEach(check);
      clearLocal();
      return loadCloud();
    });
  }

  // Signed in: delete this user's answers, saved jobs, ticks and application tracker from the database.
  // Pro time (subscriptions) is kept: it was paid for.
  function deleteAccountData() {
    if (!signedIn()) return Promise.reject(new Error("Not signed in"));
    var c = db();
    var apps = optional(c.from("applications").delete().eq("user_id", uid()));
    return Promise.all([
      c.from("profiles").delete().eq("user_id", uid()),
      c.from("saved_jobs").delete().eq("user_id", uid()),
      c.from("checklist_ticks").delete().eq("user_id", uid())
    ]).then(function (res) {
      res.forEach(check);
      return apps;
    }).then(function () {
      var keep = cloud.proUntil, req = cloud.proRequest, admin = cloud.admin;
      cloud = emptyCloud();
      cloud.proUntil = keep;
      cloud.proRequest = req;
      cloud.admin = admin;
    });
  }

  // ---------- Sorting helpers ----------
  function payNumber(job) {
    var m = /\d[\d,]*(?:\.\d+)?/.exec(txt(job.pay_short));
    return m ? parseFloat(m[0].replace(/,/g, "")) : null;
  }
  function deadlineTime(job) {
    var d = HJ.parseISO(job.deadline);
    return d ? d.getTime() : Infinity;
  }
  function checkedTime(job) {
    var d = HJ.parseISO(job.checked_on);
    return d ? d.getTime() : 0;
  }

  return {
    getProfile: getProfile, saveProfile: saveProfile, deleteProfile: deleteProfile, hasAnswers: hasAnswers,
    options: options, optionLabel: optionLabel,
    match: match, extras: extras, expTag: expTag, isNew: isNew,
    getSaved: getSaved, isSaved: isSaved, toggleSaved: toggleSaved, saveButton: saveButton, syncSaveButton: syncSaveButton,
    getTicks: getTicks, setTicks: setTicks,
    ready: ready, reload: loadCloud, signedIn: signedIn,
    canUse: canUse, localOnly: LOCAL,
    hasLocalData: hasLocalData, clearLocal: clearLocal, moveLocalToAccount: moveLocalToAccount,
    deleteAccountData: deleteAccountData, setOnError: function (fn) { onError = fn; },
    isPro: isPro, proUntilText: proUntilText, redeem: redeem, withProJobs: withProJobs,
    proRequest: proRequest, proPending: proPending, requestPro: requestPro, isAdmin: isAdmin,
    STATUSES: STATUSES, NOTE_MAX: NOTE_MAX, statusLabel: statusLabel, getApp: getApp, setApp: setApp, clearApp: clearApp,
    payNumber: payNumber, deadlineTime: deadlineTime, checkedTime: checkedTime
  };
})();
