// Admin portal (#admin): numbers, Pro requests (approve/decline), every account and every Pro button tap.
// Who is admin is decided ONLY by the database (rpc is_admin). There is no password or email here.
// Every admin call (admin_list_pro_requests, admin_decide_pro) is checked again by the database,
// so opening #admin without being admin shows nothing but "Not allowed."
var ADMIN = (function () {
  var esc = HJ.esc;
  var MONTHS = 3;
  var MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var STATUS = { pending: "Waiting", approved: "Approved", declined: "Declined" };

  function relayout() { window.dispatchEvent(new Event("resize")); }
  function root() { return document.getElementById("admin-body"); }

  function dateText(iso) {
    var t = iso ? Date.parse(iso) : NaN;
    if (isNaN(t)) return "&mdash;";
    var d = new Date(t);
    return d.getDate() + " " + MONTH_NAMES[d.getMonth()] + " " + d.getFullYear();
  }

  function notAllowed() {
    var r = root();
    if (r) r.innerHTML = '<p class="error">Not allowed.</p>';
    relayout();
  }

  function row(x) {
    var pending = x.status === "pending";
    return '<li class="admin-row' + (pending ? " is-pending" : "") + '">' +
      '<p class="admin-email">' + esc(x.email || "") + "</p>" +
      '<p class="admin-meta"><span class="admin-status st-' + esc(x.status) + '">' + esc(STATUS[x.status] || x.status) + "</span>" +
        " Asked " + dateText(x.requested_at) + " &middot; Pro until " + dateText(x.pro_until) + "</p>" +
      (pending ? '<div class="row-btns">' +
        '<button type="button" class="btn small-btn" data-approve="' + esc(x.user_id) + '">Approve (' + MONTHS + " months)</button>" +
        '<button type="button" class="btn outline small-btn" data-decline="' + esc(x.user_id) + '">Decline</button></div>' : "") +
    "</li>";
  }

  // Numbers card for the report. Each number says exactly what it counts.
  function stat(n, label, hint) {
    return '<div class="admin-stat"><strong>' + esc(String(n)) + "</strong><span>" + esc(label) + "</span>" +
      (hint ? '<small class="admin-hint">' + esc(hint) + "</small>" : "") + "</div>";
  }
  function numbersHtml(n, jobs) {
    if (!n) return "";
    return '<div class="admin-numbers"><h3>Numbers</h3><div class="admin-stats">' +
      stat(n.visitors_today, "devices opened the app today", "Phones or computers, counted once a day. No account needed.") +
      stat(n.visitors_week, "devices, last 7 days") +
      stat(n.visitors_total, "devices in total") +
      stat(n.returned, "devices came back another day", "Opened the app on 2 or more different days.") +
      stat(n.pro_taps, "Pro button taps", "Every tap on \u201cI want Pro\u201d or \u201cGet Pro\u201d, signed in or not. See the list below.") +
      stat(n.pro_tappers, "devices that tapped a Pro button") +
      stat(n.req_pending + " / " + n.req_approved, "Pro requests waiting / approved", "Only signed-in people can send a request.") +
      stat(n.accounts, "accounts", "People who registered. See the list below.") +
      (jobs ? stat(jobs.jobs, "open jobs (Jobs tab)", "Checked jobs, not past their deadline.") +
              stat(jobs.sites, "hiring sites (Hiring sites tab)", "Official career pages of big employers, not one single job.") : "") +
      "</div></div>" + testHtml(n);
  }
  // Mission-S-001 brief: "Success in 2 weeks". Each line shows the number now against the target.
  function testHtml(n) {
    if (n.job_opens == null) return "";
    function row(label, now, target) {
      var ok = Number(now) >= target;
      return "<li><span>" + esc(label) + "</span><strong" + (ok ? ' class="ok"' : "") + ">" + esc(String(now)) + " / " + target + (ok ? " &#10003;" : "") + "</strong></li>";
    }
    return '<div class="admin-numbers"><h3>Customer test: brief targets</h3><ul class="admin-targets">' +
      row("Devices that tried it", n.visitors_total, 8) +
      row("Opened at least 3 jobs", n.opened_3_jobs, 2) +
      row("Clicked Apply on a real job", n.appliers, 3) +
      row("Came back on another day", n.returned, 1) +
      row("Shared a job", n.sharers, 1) +
      "</ul>" +
      '<p class="admin-meta">Also: ' + esc(String(n.job_opens)) + " job pages opened, " + esc(String(n.apply_clicks)) + " apply clicks, " +
        esc(String(n.shares)) + " shares, " + esc(String(n.helper_uses)) + " &ldquo;I&rsquo;m stuck&rdquo; uses, " + esc(String(n.scam_checks)) +
        " scam checks. &ldquo;Paid or said they would pay&rdquo; (target 1) comes from your calls with testers.</p></div>";
  }
  function loadNumbers() {
    var nums = AUTH.client().rpc("admin_numbers").then(function (res) { return res.error ? null : res.data; }, function () { return null; });
    var jobs = HJ.loadJobs().then(function (d) {
      var a = Array.isArray(d) ? d : (d && d.jobs) || [];
      var open = a.filter(function (j) { return HJ.isVisible(j) && !HJ.isExpired(j); });
      var sites = open.filter(function (j) { return HJ.category(j) === "portal"; }).length;
      return { jobs: open.length - sites, sites: sites };
    }, function () { return null; });
    return Promise.all([nums, jobs]).then(function (x) { return numbersHtml(x[0], x[1]); });
  }

  // Accounts and Pro button taps (admin_accounts, admin_pro_taps). Empty string if the database has no such function yet.
  var SOURCES = {
    pricing_want: "\u201cI want Pro\u201d (signed in)",
    pricing_want_guest: "\u201cI want Pro\u201d (not signed in \u2192 sent to Sign in)",
    templates_get: "\u201cGet Pro\u201d on CV templates",
    tracker_get: "\u201cGet Pro\u201d on the application tracker",
    job_locked_see: "\u201cSee Pro\u201d on a locked Pro job"
  };
  var REQ = { pending: "Pro request waiting", approved: "Pro request approved", declined: "Pro request declined" };
  function timeText(iso) {
    var t = iso ? Date.parse(iso) : NaN;
    if (isNaN(t)) return "&mdash;";
    var d = new Date(t);
    return dateText(iso) + " " + ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2);
  }
  function accountsHtml(list) {
    if (!list) return "";
    return '<h3 class="admin-sub">Accounts (' + list.length + ")</h3>" +
      (list.length ? '<ul class="admin-list">' + list.map(function (a) {
        var pro = a.pro_until && Date.parse(a.pro_until) > Date.now() ? "Pro until " + dateText(a.pro_until) : "No Pro";
        return '<li class="admin-row"><p class="admin-email">' + esc(a.email || "(no email)") + "</p>" +
          '<p class="admin-meta">Registered ' + dateText(a.created_at) + " with " + esc(a.provider === "google" ? "Google" : "email code") +
          " &middot; Last sign-in " + timeText(a.last_sign_in_at) + "</p>" +
          '<p class="admin-meta">' + pro + " &middot; " + esc(REQ[a.request_status] || "No Pro request") +
          " &middot; " + esc(String(a.pro_taps)) + " Pro button tap" + (a.pro_taps == 1 ? "" : "s") + "</p></li>";
      }).join("") + "</ul>" : '<p class="empty">No accounts yet.</p>');
  }
  function tapsHtml(list) {
    if (!list) return "";
    var guests = list.filter(function (t) { return !t.email; }).length;
    return '<h3 class="admin-sub">Pro button taps (' + list.length + ")</h3>" +
      '<p class="admin-meta">' + (list.length - guests) + " by signed-in people, " + guests +
      " by people who were not signed in (no email; shown by device code).</p>" +
      (list.length ? '<ul class="admin-list">' + list.map(function (t) {
        return '<li class="admin-row"><p class="admin-email">' + (t.email ? esc(t.email) : "Not signed in &middot; device " + esc(t.device || "")) + "</p>" +
          '<p class="admin-meta">' + timeText(t.tapped_at) + " &middot; " + esc(SOURCES[t.source] || t.source) + "</p></li>";
      }).join("") + "</ul>" : '<p class="empty">No taps yet.</p>');
  }
  // ---------- Job finder: new jobs waiting for approval ----------
  function candidateHtml(c) {
    var d = c.data || {};
    var pending = c.status === "pending";
    var link = HJ.safeUrl ? HJ.safeUrl(d.url) : d.url;
    var bits = [d.type_simple || d.type, d.country, d.deadline ? "Deadline " + d.deadline : "", d.pay_short || d.pay_text].filter(Boolean);
    return '<li class="admin-row' + (pending ? " is-pending" : "") + '">' +
      '<p class="admin-email">' + esc(d.title || "") + " &middot; " + esc(d.org || "") + "</p>" +
      '<p class="admin-meta">' + esc(bits.join(" \u00b7 ")) + "</p>" +
      (d.why ? '<p class="admin-meta">' + esc(d.why) + "</p>" : "") +
      '<p class="admin-meta"><a href="' + esc(link || "#") + '" target="_blank" rel="noopener">Open the official page &#8599;</a>' +
      " &middot; Found " + dateText(c.found_at) + (c.job_id ? " &middot; Published as " + esc(c.job_id) : "") + "</p>" +
      (pending ? '<div class="row-btns">' +
        '<button type="button" class="btn small-btn" data-cand-ok="' + esc(String(c.id)) + '">Approve &amp; publish</button>' +
        '<button type="button" class="btn outline small-btn" data-cand-no="' + esc(String(c.id)) + '">Reject</button></div>'
        : '<p class="admin-meta"><span class="admin-status st-' + (c.status === "approved" ? "approved" : "declined") + '">' +
          (c.status === "approved" ? "Published" : "Rejected") + "</span></p>") +
      "</li>";
  }
  function candidatesHtml(list) {
    if (!list) return "";
    var waiting = list.filter(function (c) { return c.status === "pending"; });
    var done = list.filter(function (c) { return c.status !== "pending"; }).slice(0, 15);
    return '<h3 class="admin-sub">New jobs to review (' + waiting.length + ")</h3>" +
      '<p class="admin-meta">Found by the daily job finder on official websites. Open the link, check it, then Approve. ' +
      "Approved jobs appear in the app at once.</p>" +
      (waiting.length ? '<ul class="admin-list">' + waiting.map(candidateHtml).join("") + "</ul>" : '<p class="empty">Nothing to review right now.</p>') +
      (done.length ? '<details class="admin-more"><summary>Recently decided (' + done.length + ")</summary><ul class=\"admin-list\">" +
        done.map(candidateHtml).join("") + "</ul></details>" : "");
  }
  function closedLinksHtml(list) {
    if (!list) return "";
    return '<h3 class="admin-sub">Closed automatically (' + list.length + ")</h3>" +
      '<p class="admin-meta">Every morning at 04:00 the link checker opens every job link. Jobs whose official page is gone ' +
      "(\u201cpage not found\u201d) are removed from the app automatically.</p>" +
      (list.length ? '<ul class="admin-list">' + list.map(function (x) {
        return '<li class="admin-row"><p class="admin-email">' + esc(x.title || x.job_id) + "</p>" +
          '<p class="admin-meta">' + esc(x.job_id) + " &middot; removed " + timeText(x.removed_at) + " &middot; page answered " + esc(String(x.http_status)) + "</p></li>";
      }).join("") + "</ul>" : '<p class="empty">No dead links found yet.</p>');
  }
  function decideCandidate(btn, id, approve) {
    var r = root();
    Array.prototype.forEach.call(r.querySelectorAll("[data-cand-ok],[data-cand-no]"), function (b) { b.disabled = true; });
    btn.textContent = approve ? "Publishing..." : "Rejecting...";
    AUTH.client().rpc("admin_decide_candidate", { p_id: Number(id), p_approve: approve }).then(function (res) {
      if (res.error) throw res.error;
      try { localStorage.removeItem("hj_jobs_cache_v1"); } catch (e) {}
      HJ.toast(approve ? "Published as " + res.data + ". It is in the app now." : "Rejected.");
      load();
    }).catch(function (e) {
      HJ.toast((e && e.message) || "That didn\u2019t work. Try again.");
      load();
    });
  }

  // Tester answers to the brief's 4 questions (anonymous).
  function feedbackHtml(list) {
    if (!list) return "";
    function n(k, v) { return list.filter(function (r) { return r[k] === v; }).length; }
    var words = list.filter(function (r) { return r.stuck; }).map(function (r) {
      return "<li>" + HJ.esc(r.stuck) + ' <span class="small">(' + HJ.esc(String(r.created_at).slice(0, 10)) + ")</span></li>"; }).join("");
    return '<h3 class="admin-sub">Tester answers (' + list.length + ")</h3>" +
      '<p class="admin-hint">Trusted the score: yes ' + n("trust", "yes") + " · not sure " + n("trust", "unsure") + " · no " + n("trust", "no") +
      "<br>Found a job they qualify for: yes " + n("found", "yes") + " · no " + n("found", "no") +
      "<br><strong>Would pay 1,000 RWF/month: yes " + n("pay", "yes") + " · maybe " + n("pay", "maybe") + " · no " + n("pay", "no") + "</strong></p>" +
      (words ? '<p class="admin-hint">Where they got stuck:</p><ul class="admin-list">' + words + "</ul>" : "");
  }

  function loadLists() {
    function call(fn) {
      return AUTH.client().rpc(fn).then(function (res) { return res.error ? null : res.data || []; }, function () { return null; });
    }
    return Promise.all([call("admin_accounts"), call("admin_pro_taps"), call("admin_list_candidates"), call("admin_link_checks"), call("admin_feedback")]).then(function (x) {
      return { top: feedbackHtml(x[4]) + candidatesHtml(x[2]) + closedLinksHtml(x[3]), bottom: accountsHtml(x[0]) + tapsHtml(x[1]) };
    });
  }

  function load() {
    var r = root();
    if (!r) return;
    r.innerHTML = '<p class="count">Loading...</p>';
    var numbers = loadNumbers();
    var lists = loadLists();
    AUTH.client().rpc("admin_list_pro_requests").then(function (res) {
      return Promise.all([numbers, lists]).then(function (h) { res.numbers = h[0]; res.lists = h[1]; return res; });
    }).then(function (res) {
      if (res.error) {
        if (/not allowed/i.test(res.error.message || "")) { notAllowed(); return; }
        throw res.error;
      }
      var list = Array.isArray(res.data) ? res.data.slice() : [];
      // Pending first, then newest (the database already sorts; this keeps it if that changes).
      list.sort(function (a, b) {
        var p = (b.status === "pending") - (a.status === "pending");
        return p || (Date.parse(b.requested_at) || 0) - (Date.parse(a.requested_at) || 0);
      });
      var waiting = list.filter(function (x) { return x.status === "pending"; }).length;
      r.innerHTML = res.numbers + res.lists.top +
        '<h3 class="admin-sub">Pro requests</h3>' +
        '<p class="count admin-count" role="status">' + waiting + " waiting</p>" +
        '<div class="row-btns admin-tools"><button type="button" class="btn outline small-btn" id="admin-refresh">Refresh</button></div>' +
        (list.length ? '<ul class="admin-list">' + list.map(row).join("") + "</ul>"
          : '<p class="empty">No Pro requests yet.</p>') + res.lists.bottom;
      wire();
      relayout();
    }).catch(function () {
      r.innerHTML = '<p class="error">The list could not load. Check your connection and try again.</p>' +
        '<p><button type="button" class="btn outline small-btn" id="admin-refresh">Try again</button></p>';
      wire();
      relayout();
    });
  }

  function decide(btn, userId, approve) {
    var r = root();
    Array.prototype.forEach.call(r.querySelectorAll("[data-approve],[data-decline]"), function (b) { b.disabled = true; });
    btn.textContent = approve ? "Approving..." : "Declining...";
    AUTH.client().rpc("admin_decide_pro", { p_user: userId, p_approve: approve, p_months: MONTHS }).then(function (res) {
      if (res.error) throw res.error;
      HJ.toast(approve ? "Approved. Pro is on for " + MONTHS + " months." : "Declined.");
      load();
    }).catch(function (e) {
      HJ.toast(/not allowed/i.test((e && e.message) || "") ? "Not allowed." : "That didn’t work. Check your connection and try again.");
      load();
    });
  }

  function wire() {
    var r = root();
    var refresh = document.getElementById("admin-refresh");
    if (refresh) refresh.addEventListener("click", load);
    Array.prototype.forEach.call(r.querySelectorAll("[data-approve]"), function (b) {
      b.addEventListener("click", function () { decide(b, b.getAttribute("data-approve"), true); });
    });
    Array.prototype.forEach.call(r.querySelectorAll("[data-cand-ok]"), function (b) {
      b.addEventListener("click", function () { decideCandidate(b, b.getAttribute("data-cand-ok"), true); });
    });
    Array.prototype.forEach.call(r.querySelectorAll("[data-cand-no]"), function (b) {
      b.addEventListener("click", function () { decideCandidate(b, b.getAttribute("data-cand-no"), false); });
    });
    Array.prototype.forEach.call(r.querySelectorAll("[data-decline]"), function (b) {
      b.addEventListener("click", function () { decide(b, b.getAttribute("data-decline"), false); });
    });
  }

  function render() {
    var r = root();
    if (!r) return;
    r.innerHTML = '<p class="count">Loading...</p>';
    FIT.ready.then(function () {
      if (!FIT.isAdmin()) { notAllowed(); return; }
      load();
    });
  }

  return { render: render };
})();
