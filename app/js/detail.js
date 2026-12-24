(function () {
  var esc = HJ.esc;
  var txt = HJ.txt;
  var root = document.getElementById("detail");
  var applybar = document.getElementById("applybar");
  var id = new URLSearchParams(location.search).get("id");

  // Where the visitor came from: the list view and filter (#jobs, #paid, #internships, #training, #sites).
  var FROM = ["jobs", "foryou", "paid", "internships", "training", "saved", "sites"];
  var from = new URLSearchParams(location.search).get("from");
  if (FROM.indexOf(from) === -1) from = null;

  // Elements may be missing if a phone still has an older cached job.html: never assume they exist.
  function setTab(tab) {
    var target = from || tab;
    var navTab = target === "sites" ? "sites" : "jobs";
    Array.prototype.forEach.call(document.querySelectorAll(".tab"), function (a) {
      if (a.getAttribute("data-tab") === navTab) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
    var back = document.getElementById("back");
    if (!back) return;
    back.setAttribute("href", "index.html#" + target);
    back.lastChild.textContent = navTab === "sites" ? "Hiring sites" : "All jobs";
  }

  // "All jobs" goes back in history when we came from the list, so the phone keeps the same
  // filter and scroll position. Opened from a shared link, it just opens the list.
  (function () {
    var back = document.getElementById("back");
    if (!back) return;
    back.addEventListener("click", function (e) {
      var ref = document.referrer;
      var cameFromList = false;
      try {
        var u = new URL(ref);
        cameFromList = u.origin === location.origin && /(\/|\/index\.html)$/.test(u.pathname);
      } catch (err) { cameFromList = false; }
      if (cameFromList && history.length > 1) { e.preventDefault(); history.back(); }
    });
  })();

  function relayout() { window.dispatchEvent(new Event("resize")); } // re-pad body for the dock

  function notFound(msg) {
    document.title = "Not available - HanzeJobs";
    root.innerHTML = '<div class="sec"><h2>This job is not available</h2><p>' + esc(msg) + "</p>" +
      '<p><a class="btn outline" href="index.html#jobs">See open jobs</a></p></div>';
    relayout();
  }

  function pointsOf(reason) {
    var m = /\(([+-]?\d+)\)\s*$/.exec(reason);
    return m ? Number(m[1]) : null;
  }

  // "Added 24 Nov 2026 · Deadline 31 Dec 2026 · 37 days left"
  function addedLine(job, dl) {
    var parts = [];
    var added = HJ.parseISO(job.checked_on) ? HJ.formatDate(job.checked_on) : "";
    if (added) parts.push("Added " + esc(added));
    var raw = txt(job.deadline);
    var d;
    if (HJ.parseISO(raw)) d = HJ.formatDate(raw) + (dl.date ? " &middot; " + esc(dl.text) : "");
    else if (/^rolling/i.test(raw)) d = "Open all year";
    else if (!raw || /not stated/i.test(raw)) d = "not stated";
    else if (/^per (vacancy|assignment)/i.test(raw)) d = "in each vacancy";
    else d = esc(raw);
    parts.push("Deadline " + d);
    return parts.join(" &middot; ");
  }

  var MARK = { yes: ["&#10003;", "Met"], no: ["&#10007;", "Not met"], unknown: ["?", "Not answered"], none: ["&bull;", ""] };

  function checklist(job, m, profile) {
    var ticks = FIT.getTicks(job.id);
    var extra = FIT.extras(job);
    var rows = m.rows.map(function (r) {
      var mk = MARK[r.state];
      return '<li class="need ' + r.state + '"><span class="mark"' + (mk[1] ? ' role="img" aria-label="' + mk[1] + '"' : ' aria-hidden="true"') + ">" + mk[0] + "</span><span>" + esc(r.text) + "</span></li>";
    }).join("");
    var extraRows = extra.map(function (t, i) {
      var on = ticks.indexOf(t) !== -1;
      return '<li><label class="tick"><input type="checkbox" data-extra="' + i + '"' + (on ? " checked" : "") + "><span>" + esc(t) + "</span></label></li>";
    }).join("");
    return '<div class="ready-row"><p class="ready" id="ready"></p><div class="ready-bar" aria-hidden="true"><span id="ready-bar"></span></div></div>' +
      (rows ? '<p class="need-sub">' + (profile ? "From your answers" : "The job asks for") + '</p><ul class="needs">' + rows + "</ul>" : "") +
      (!profile ? '<p class="need-cta">' + (FIT.canUse()
        ? '<a class="btn outline" href="index.html#q1">Answer 5 questions to check yourself</a>'
        : '<a class="btn outline" id="need-signin" href="index.html#signin">Sign in to check yourself</a>') + "</p>" : "") +
      (extra.length ? '<p class="need-sub">Get these ready <span>(tick when done)</span></p><ul class="extras">' + extraRows + "</ul>" : "");
  }

  function wireChecklist(job, m) {
    var extra = FIT.extras(job);
    var met = m.rows.filter(function (r) { return r.state === "yes"; }).length;
    var total = m.rows.length + extra.length;
    function update() {
      var ticked = FIT.getTicks(job.id).filter(function (t) { return extra.indexOf(t) !== -1; }).length;
      var n = met + ticked;
      var el = document.getElementById("ready");
      if (el) el.innerHTML = "<strong>" + n + " of " + total + "</strong> ready";
      var bar = document.getElementById("ready-bar");
      if (bar) bar.style.width = (total ? Math.round(100 * n / total) : 0) + "%";
    }
    Array.prototype.forEach.call(document.querySelectorAll("[data-extra]"), function (box) {
      box.addEventListener("change", function () {
        var t = extra[Number(box.getAttribute("data-extra"))];
        var list = FIT.getTicks(job.id).filter(function (x) { return x !== t; });
        if (box.checked) list.push(t);
        FIT.setTicks(job.id, list);
        update();
      });
    });
    update();
  }

  // Jobs without "needs" (hiring sites): show the fields from the data as they are.
  function plainNeeds(job, withCondition) {
    var reqs = Array.isArray(job.requirements) ? job.requirements.map(txt).filter(Boolean) : [];
    if (reqs.length) {
      return '<ul class="reqs">' + reqs.map(function (r) { return "<li>" + esc(r) + "</li>"; }).join("") + "</ul>" +
        (withCondition && txt(job.note) ? '<dl class="kv"><div><dt>Conditions</dt><dd>' + esc(job.note) + "</dd></div></dl>" : "");
    }
    return '<dl class="kv">' +
      "<div><dt>Education needed</dt><dd>" + esc(txt(job.education) || "Not stated") + "</dd></div>" +
      "<div><dt>Experience</dt><dd>" + esc(txt(job.experience) || "Not stated") + "</dd></div>" +
      (withCondition && txt(job.note) ? "<div><dt>Conditions</dt><dd>" + esc(job.note) + "</dd></div>" : "") +
      "</dl>";
  }

  var PRO_BADGE = '<span class="pro-badge" title="Pro job: pays about US$1,000/month or more">Pro</span>';

  // Top row: Share (the HanzeJobs page link only) + bookmark.
  function headActions(job) {
    var row = document.querySelector(".back-row");
    if (!row || row.querySelector("[data-save]")) return;
    row.insertAdjacentHTML("beforeend", '<div class="head-actions">' + (window.SHARE ? SHARE.button(job, true) : "") + FIT.saveButton(job, true) + "</div>");
    var shareBtn = row.querySelector("[data-share]");
    if (shareBtn) shareBtn.addEventListener("click", function () { SHARE.open(job); });
    row.querySelector("[data-save]").addEventListener("click", function (e) {
      if (!FIT.canUse()) {
        HJ.toast("Sign in to save jobs. It's free and takes 1 minute.");
        setTimeout(function () { location.href = "index.html#signin"; }, 900);
        return;
      }
      FIT.syncSaveButton(e.currentTarget, FIT.toggleSaved(job.id));
      if (window.TRACKER) TRACKER.refresh(); // the tracker shows only for saved jobs
    });
  }

  // Pro job without the full data (free user, guest, or the Pro data could not load):
  // title, employer, country, pay and deadline, then a calm locked box. No apply link, requirements,
  // checklist, notes, legit-score reasons, "I'm stuck" or apply bar.
  function renderLocked(job) {
    document.title = HJ.shortTitle(job) + " - HanzeJobs";
    setTab("jobs");
    var dl = HJ.deadlineInfo(job);
    var lockText = FIT.isPro()
      ? "<p>&#128274; <strong>This is a Pro job.</strong> The details could not load right now. Check your connection and refresh the page.</p>"
      : "<p>&#128274; <strong>This is a Pro job.</strong> It pays about US$1,000/month or more. " +
        "Pro shows the official apply link, what you need and the checklist.</p>" +
        '<p><a class="btn" href="index.html#pro" data-pro-src="job_locked_see">See Pro</a></p>';
    root.innerHTML =
      '<header class="job-head">' +
        "<h1>" + esc(HJ.shortTitle(job)) + "</h1>" +
        '<p class="full-name">' + esc(job.title) + "<br>" + esc(job.org) + "</p>" +
        '<p class="jc-place">' + HJ.place(job) + "</p>" +
        '<p class="jc-dl' + (dl.urgent ? " urgent" : "") + '"><span>' + addedLine(job, dl) + "</span></p>" +
        '<div class="tags">' + PRO_BADGE + '<span class="tag grey">' + esc(HJ.simpleType(job)) + "</span></div>" +
      "</header>" +
      '<section class="sec" aria-labelledby="s-pay"><h2 id="s-pay"><span class="emoji" aria-hidden="true">💰</span>Pay</h2>' +
        '<p class="pay-big">' + esc(HJ.payText(job)) +
          (HJ.isEstimate(job) ? '<span class="tag est">Estimate</span>' : "") + "</p>" +
      "</section>" +
      '<section class="sec pro-lock" aria-label="Pro job">' + lockText + "</section>";
    headActions(job);
    if (applybar) { applybar.hidden = true; applybar.innerHTML = ""; }
    relayout();
  }

  function render(job) {
    if (HJ.isLocked(job)) { renderLocked(job); return; }
    var portal = job.status === "portal";
    var withCondition = job.status === "pass_with_condition";
    var url = HJ.safeUrl(job.url);
    var host = "";
    try { host = url ? new URL(url).hostname : ""; } catch (e) { host = ""; }
    document.title = HJ.shortTitle(job) + " - HanzeJobs";
    setTab(portal ? "sites" : "jobs");

    var dl = HJ.deadlineInfo(job);
    var checked = HJ.checkedInfo(job);
    var risk = HJ.isHighRisk(job.safety);

    var profile = FIT.getProfile();
    var m = FIT.match(job, profile);

    var tagHtml = (HJ.isProJob(job) ? PRO_BADGE : "") + (m && m.badge ? '<span class="tag ' + m.badge.cls + '">' + esc(m.badge.text) + "</span>" : "") +
      '<span class="tag ok">&#10003; Checked on official site</span>' +
      '<span class="tag grey">' + esc(HJ.simpleType(job)) + "</span>";
    if (portal) tagHtml += '<span class="tag grey">Hiring site, not one job</span>';
    if (job.paid === false) tagHtml += '<span class="tag grey">No salary</span>';
    if (withCondition) tagHtml += '<span class="tag cond">Condition</span>';
    if (risk) tagHtml += '<span class="tag warn">Travel warning</span>';

    // --- Header ---
    var html =
      '<header class="job-head">' +
        "<h1>" + esc(HJ.shortTitle(job)) + "</h1>" +
        '<p class="full-name">' + esc(job.title) + "<br>" + esc(job.org) + "</p>" +
        '<p class="jc-place">' + HJ.place(job) + "</p>" +
        '<p class="jc-dl' + (dl.urgent ? " urgent" : "") + '"><span>' + addedLine(job, dl) + "</span></p>" +
        '<div class="tags">' + tagHtml + "</div>" +
      "</header>";

    // --- 1. Pay ---
    var source = txt(job.pay_source);
    html +=
      '<section class="sec" aria-labelledby="s-pay"><h2 id="s-pay"><span class="emoji" aria-hidden="true">💰</span>Pay</h2>' +
        '<p class="pay-big' + (job.paid === false ? " none" : "") + '">' + esc(HJ.payText(job)) +
          (HJ.isEstimate(job) ? '<span class="tag est">Estimate</span>' : "") + "</p>" +
        (HJ.isEstimate(job) && source ? '<p class="small">Estimate based on: ' + esc(source) + "</p>" : "") +
        (!HJ.isEstimate(job) && source ? '<p class="small">Source: ' + esc(source) + "</p>" : "") +
        (txt(job.cost_note) ? '<div class="box-yellow"><p>' + esc(job.cost_note) + "</p></div>" : "") +
      "</section>";

    // --- 2. What you need: a checklist from "needs" (never invented), else the plain fields ---
    html +=
      '<section class="sec" aria-labelledby="s-need"><h2 id="s-need"><span class="emoji" aria-hidden="true">✅</span>What you need</h2>' +
        (m ? checklist(job, m, profile) : plainNeeds(job, withCondition)) +
        (m && withCondition && txt(job.note) ? '<dl class="kv cond-note"><div><dt>Conditions</dt><dd>' + esc(job.note) + "</dd></div></dl>" : "") +
        (window.STUCK ? STUCK.block() : "") +
      "</section>";

    // --- 3. Is it safe? ---
    var reasons = (job.reasons || []).map(txt).filter(Boolean).map(function (r) {
      var pts = pointsOf(r);
      var ok = pts === null || pts > 0;
      return '<li><span class="c' + (ok ? "" : " zero") + '" aria-hidden="true">' + (ok ? "&#10003;" : "&ndash;") + "</span><span>" + esc(r) + "</span></li>";
    }).join("");
    var scoreHtml = HJ.hasScore(job)
      ? '<div class="score-row"><span class="score ' + HJ.scoreClass(job.score) + '" aria-label="Legit score ' + job.score + ' out of 100">' +
          job.score + "%<small>Legit</small></span>" +
          "<p>Legit score from our checks on the official site. 85% or more is strong.</p></div>"
      : "";
    html +=
      '<section class="sec" aria-labelledby="s-safe"><h2 id="s-safe"><span class="emoji" aria-hidden="true">🛡️</span>Is it safe?</h2>' +
        scoreHtml +
        (reasons ? '<ul class="checks">' + reasons + "</ul>" : "") +
        '<div class="safety' + (risk ? " risk" : "") + '">' +
          '<p class="plain"><strong>Travel:</strong> ' + esc(HJ.safetyPlain(job)) + "</p>" +
          (risk ? '<p class="small"><strong>Check the latest travel advice before you apply.</strong></p>' : "") +
          (txt(job.safety) ? '<p class="small">Official level: ' + esc(job.safety) + "</p>" : "") +
          (txt(HJ.meta.safety_note) ? '<p class="small">' + esc(HJ.meta.safety_note) + "</p>" : "") +
        "</div>" +
        (checked ? '<p class="checked-line' + (checked.stale ? " stale" : "") + '">' +
          (checked.stale ? "&#9888; Checked on " + esc(checked.date) + " &middot; Re-check soon" : "&#10003; Checked on " + esc(checked.date)) + "</p>" : "") +
      "</section>";

    // --- 4. How to apply ---
    html +=
      '<section class="sec" aria-labelledby="s-apply"><h2 id="s-apply"><span class="emoji" aria-hidden="true">📝</span>How to apply</h2>' +
        (!withCondition && txt(job.note) ? "<p>" + esc(job.note) + "</p>" : "") +
        '<ol class="steps">' +
          (portal
            ? "<li>Open the official careers site with the button below.</li><li>Look for a current opening that fits you, and apply there.</li>"
            : "<li>Open the official job page with the button below.</li><li>Read the full vacancy, then apply on that site.</li>") +
          "<li>Applying is free. Never pay anyone to apply or to get the job.</li>" +
        "</ol>" +
      "</section>";

    // --- 5. My application (tracker, Pro; only for saved jobs) ---
    if (window.TRACKER) html += TRACKER.block();

    root.innerHTML = html;
    if (m) wireChecklist(job, m);
    // Guests: checking yourself needs an account.
    var needSignin = document.getElementById("need-signin");
    if (needSignin) needSignin.addEventListener("click", function (e) {
      e.preventDefault();
      HJ.toast("Sign in to see which jobs fit you. It's free and takes 1 minute.");
      setTimeout(function () { location.href = "index.html#signin"; }, 900);
    });
    if (window.STUCK) STUCK.mount(job);
    if (window.TRACKER) TRACKER.mount(job);

    // Share + bookmark in the top row
    headActions(job);

    // --- Sticky apply button ---
    if (url && !applybar) {
      // Older cached page without the sticky bar: put the button at the end of the page instead.
      applybar = document.createElement("div");
      applybar.className = "applybar";
      root.appendChild(applybar);
    }
    if (url) {
      applybar.innerHTML =
        '<a class="btn" id="apply" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' +
          (portal ? "Open careers site" : "Apply on official site") +
          ' <span aria-hidden="true">&#8599;</span></a>' +
        '<p class="small">Opens ' + esc(host) + " &middot; <strong>Never pay anyone to get a job. Real employers don&rsquo;t charge you.</strong></p>" +
        (document.getElementById("stuck-open") ? '<button type="button" class="stuck-jump" id="stuck-jump">🙋 I&rsquo;m stuck? Get help</button>' : "");
      applybar.hidden = false;
      var jump = document.getElementById("stuck-jump");
      if (jump) jump.addEventListener("click", function () {
        var open = document.getElementById("stuck-open"), panel = document.getElementById("stuck-panel");
        if (open && panel && panel.hidden) open.click();
        if (open) open.scrollIntoView({ behavior: "smooth", block: "start" });
      });
      var strip = document.getElementById("strip");
      if (strip) strip.hidden = true; // the money warning is in the apply bar now
    }
    relayout();
  }

  if (!id) { setTab("jobs"); notFound("No job was selected."); return; }

  FIT.setOnError(function () { HJ.toast("Couldn’t save to your account. Check your connection."); });

  Promise.all([HJ.loadJobs(), FIT.ready]).then(function (res) {
    return FIT.withProJobs(res[0]); // Pro users: full data for Pro jobs (teasers stay if it fails)
  }).then(function (jobs) {
    var job = jobs.filter(function (j) { return j.id === id; })[0];
    setTab("jobs");
    var cat = job ? HJ.category(job) : "hidden";
    // Internal records are treated exactly like a missing id: nothing about them is shown.
    if (cat === "hidden") { notFound("This job could not be found. It may have been removed."); return; }
    if (cat === "closed") { notFound(HJ.closedReason(job)); return; }
    render(job);
  }).catch(function (err) {
    root.innerHTML = '<div class="error">Sorry, this job could not be loaded. Check your connection and refresh.<br><small>' +
      esc(err.message) + "</small></div>";
  });
})();
