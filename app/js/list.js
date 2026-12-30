(function () {
  var esc = HJ.esc;
  var $ = function (id) { return document.getElementById(id); };

  var REGIONS = ["Gulf", "Europe", "Africa", "Americas", "Asia", "Worldwide", "Cruise ships"];
  var VIEWS = ["jobs", "sites", "check", "help", "closed", "profile", "quiz", "signin", "pro", "templates", "admin"];

  // Filters live in the address (#paid, #saved, ...), so the phone's back button steps back
  // through them. "#jobs" (or no hash) means All.
  var FILTERS = {
    foryou: { label: "For you" },
    // Type filters do not overlap: Jobs + Internships + Training + Volunteer = All.
    work: { label: "Jobs", test: function (j) { return HJ.simpleType(j) === "Job"; } },
    internships: { label: "Internships", test: function (j) { return HJ.simpleType(j) === "Internship"; } },
    training: { label: "Training", test: function (j) { return HJ.simpleType(j) === "Training"; } },
    // Hands-on trades testers asked for (warehouse, building, cooking, hotel, electrician, driving, care).
    manual: { label: "Manual work", test: function (j) {
      return /warehouse|logistic|bricklay|construct|builder|cook|kitchen|chef|hotel|restaurant|electric|driver|nursing|care|clean|factory|mechanic|plumb|bak|butcher|farm|hearing aid|craft/i
        .test([j.title_short, j.title, j.type].join(" ")); } },
    volunteer: { label: "Volunteer", test: function (j) { return HJ.simpleType(j) === "Volunteer"; } },
    saved: { label: "Saved" }
  };

  var state = { q: "", filter: "", region: "", sort: "closing", paid: false };
  var jobs = [];
  var sites = [];
  var loaded = false;
  var profile = FIT.getProfile();

  var CLOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';

  // Thin coloured strip on top of each card, by region.
  var STRIP = { Gulf: "r-gulf", Europe: "r-europe", Africa: "r-africa", Americas: "r-americas" };
  function stripClass(job) { return STRIP[HJ.region(job)] || "r-world"; }

  // ---------- Cards: pay, title + employer, place, deadline, one small tag line ----------
  function tagLine(job) {
    var t = [];
    // Saved tab: the application tracker status (Pro), first.
    var app = state.filter === "saved" ? FIT.getApp(job.id) : null;
    if (app) t.push('<span class="tag st st-' + esc(app.status) + '">' + esc(FIT.statusLabel(app.status)) + "</span>");
    // Pro job teaser: no "needs" to match against, so no fit badge or experience tag.
    if (HJ.isLocked(job)) {
      t.push('<span class="tag grey">' + esc(HJ.PRO_LOCKED_TEXT) + "</span>");
      if (FIT.isNew(job)) t.push('<span class="tag new">New</span>');
      return '<div class="tags card-tags">' + t.join("") + "</div>";
    }
    var m = profile ? FIT.match(job, profile) : null;
    if (m && m.badge) t.push('<span class="tag ' + m.badge.cls + '">' + esc(m.badge.text) + "</span>");
    var ex = FIT.expTag(job);
    if (ex) t.push('<span class="tag grey">' + esc(ex) + "</span>");
    if (FIT.isNew(job)) t.push('<span class="tag new">New</span>');
    return t.length ? '<div class="tags card-tags">' + t.join("") + "</div>" : "";
  }

  function cardBody(job) {
    var pay = HJ.payShort(job);
    var none = job.paid === false || /^no salary$/i.test(pay);
    var d = HJ.deadlineInfo(job);
    var proBadge = HJ.isProJob(job) ? ' <span class="pro-badge" title="Pro job: pays about US$1,000/month or more">Pro</span>' : "";
    return "<h3>" + esc(HJ.shortTitle(job)) + "</h3>" +
      '<p class="jc-pay' + (none ? " none" : "") + '">' + esc(pay) + proBadge + "</p>" +
      '<p class="jc-org">' + esc(HJ.shortOrg(job)) + "</p>" +
      '<p class="jc-place">' + HJ.place(job) + "</p>" +
      '<p class="jc-dl' + (d.urgent ? " urgent" : (d.date || d.text === "Open all year" ? " open" : "")) + '">'  + CLOCK + "<span>" + esc(d.text) + "</span></p>" +
      tagLine(job);
  }

  function jobHref(job, from) {
    return "job.html?id=" + encodeURIComponent(job.id) + (from ? "&from=" + encodeURIComponent(from) : "");
  }

  function jobCard(job) {
    var from = job.status === "portal" ? "sites" : (state.filter || "jobs");
    return '<li class="card-wrap"><a class="jobcard ' + stripClass(job) + '" href="' + jobHref(job, from) + '">' +
      cardBody(job) + "</a>" + shareButton(job) + FIT.saveButton(job) + "</li>";
  }

  function shareButton(job) { return window.SHARE ? SHARE.button(job) : ""; }

  function siteCard(job) {
    var url = HJ.safeUrl(job.url);
    return '<li class="jobcard site-card ' + stripClass(job) + '">' +
      '<a class="site-link" href="' + jobHref(job, "sites") + '">' + cardBody(job) + "</a>" +
      shareButton(job) + FIT.saveButton(job) +
      (url ? '<a class="btn" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">Open careers site <span aria-hidden="true">&#8599;</span></a>' : "") +
      "</li>";
  }

  function closedCard(job) {
    return '<li class="closed-item">' +
      "<h3>" + esc(HJ.shortTitle(job)) + "</h3>" +
      "<p>" + esc(HJ.shortOrg(job)) + " &middot; " + esc(HJ.placeName(job)) + "</p>" +
      '<div class="tags"><span class="tag grey">' + esc(HJ.statusLabel(job)) + "</span></div>" +
      '<p class="why">' + esc(HJ.closedReason(job)) + "</p>" +
      "</li>";
  }

  // ---------- Filtering, counting, sorting ----------
  function matches(job, q) {
    if (!q) return true;
    var hay = [job.title, job.org, job.title_short, job.org_short, job.country, HJ.region(job), HJ.simpleType(job), HJ.payShort(job), HJ.payText(job)]
      .map(HJ.txt).join(" ").toLowerCase();
    return q.split(/\s+/).every(function (w) { return hay.indexOf(w) !== -1; });
  }

  function base(list) {
    var q = state.q.trim().toLowerCase();
    return list.filter(function (j) {
      if (state.region && HJ.region(j) !== state.region) return false;
      if (state.paid && j.paid !== true) return false;
      return matches(j, q);
    });
  }

  function fitRank(job) {
    var m = profile ? FIT.match(job, profile) : null;
    return m && m.badge ? m.badge.rank : 9;
  }

  function listFor(filter) {
    if (filter === "saved") {
      var saved = FIT.getSaved();
      return base(jobs.concat(sites)).filter(function (j) { return saved.indexOf(j.id) !== -1; });
    }
    var b = base(jobs);
    if (filter === "foryou") return profile ? b.filter(function (j) { return fitRank(j) <= 1; }) : [];
    var f = FILTERS[filter];
    return f && f.test ? b.filter(f.test) : b;
  }

  function byScore(a, b) {
    return (HJ.hasScore(b) ? b.score : -1) - (HJ.hasScore(a) ? a.score : -1);
  }

  var SORTS = {
    closing: function (a, b) { return FIT.deadlineTime(a) - FIT.deadlineTime(b) || byScore(a, b); },
    newest: function (a, b) { return FIT.checkedTime(b) - FIT.checkedTime(a) || byScore(a, b); },
    pay: function (a, b) {
      var pa = FIT.payNumber(a), pb = FIT.payNumber(b);
      if (pa === null && pb === null) return byScore(a, b);
      if (pa === null) return 1;
      if (pb === null) return -1;
      return pb - pa || byScore(a, b);
    }
  };

  // Jobs with a published pay amount first, then estimates, then stipend/unknown, then unpaid.
  function payRank(job) {
    if (job.paid === false) return 3;
    var t = String(job.pay_short || "");
    if (!/\d/.test(t)) return 2;
    return HJ.isEstimate(job) ? 1 : 0;
  }

  function sorted(list) {
    var s = SORTS[state.sort] || SORTS.closing;
    return list.slice().sort(function (a, b) {
      if (state.filter === "foryou") { var r = fitRank(a) - fitRank(b); if (r) return r; }
      if (state.sort !== "pay") { var p = payRank(a) - payRank(b); if (p) return p; }
      return s(a, b);
    });
  }

  // ---------- Rendering ----------
  function renderChips() {
    Array.prototype.forEach.call(document.querySelectorAll(".chip[data-filter]"), function (chip) {
      var f = chip.getAttribute("data-filter");
      if (f === "foryou") chip.hidden = !profile;
      if (f === "volunteer") chip.hidden = !(loaded && listFor(f).length) && state.filter !== f;
      var on = f === state.filter;
      var label = f ? FILTERS[f].label : "All";
      var count = loaded ? '<span class="n">' + listFor(f).length + "</span>" : "";
      chip.setAttribute("aria-current", on ? "true" : "false");
      if (f && on) {
        // Active filter: orange chip with a cross; tapping it returns to All.
        chip.innerHTML = esc(label) + count + ' <span class="x" aria-hidden="true">&#10005;</span>';
        chip.setAttribute("href", "#jobs");
        chip.setAttribute("aria-label", "Remove filter: " + label);
      } else {
        chip.innerHTML = esc(label) + count;
        chip.setAttribute("href", f ? "#" + f : "#jobs");
        chip.removeAttribute("aria-label");
      }
    });
  }

  function renderJobs() {
    renderChips();
    $("profile-cta").hidden = !!profile;
    if (!loaded) return;
    var shown = sorted(listFor(state.filter));
    $("count").textContent = countText();
    var empty = state.filter === "saved"
      ? (FIT.canUse() ? "No saved jobs yet. Tap the bookmark on a job to save it." : "Sign in to save jobs. Tap Sign in at the top.")
      : state.filter === "foryou"
        ? "No jobs fit your answers yet. Check “All” or edit your profile."
        : 'No jobs match. Try "All" or a different search.';
    $("jobs").innerHTML = trackerHint(shown) + (shown.length ? shown.map(jobCard).join("") : '<li class="empty">' + esc(empty) + "</li>");
  }

  // The line under "Find work abroad": always the total of everything open (same number as "All").
  function countText() {
    var n = jobs.length;
    return n + (n === 1 ? " open opportunity" : " open opportunities") + " (jobs, internships and training)";
  }

  // Saved tab: one line about the application tracker (Pro).
  function trackerHint(shown) {
    if (state.filter !== "saved" || !FIT.canUse() || !shown.length) return "";
    if (FIT.isPro()) return '<li class="pro-hint">Open a saved job to set its status: Interested, Applied, Interview&hellip;</li>';
    return '<li class="pro-hint">&#128274; Track each application (Applied, Interview, Offer&hellip;) with <a href="#pro">HanzeJobs Pro</a>.</li>';
  }

  function renderSites() {
    if (!loaded) return;
    $("sites").innerHTML = sites.length ? sites.map(siteCard).join("") : '<li class="empty">No hiring sites right now.</li>';
  }

  // ---------- Views + filters (hash routing) ----------
  var lastView = null;

  // Guests who try to open the 5 questions go to Sign in instead.
  function askToSignIn() {
    HJ.toast("Sign in to see which jobs fit you. It's free and takes 1 minute.");
    location.replace("#signin"); // replace, so the back button does not return to the questions
  }

  function route() {
    // Hidden admin door while sign-up is closed: open .../app/#staff to see the sign-in page.
    if (location.hash === "#staff") { try { sessionStorage.setItem("hj_staff", "1"); } catch (e) {} location.replace("#signin"); return; }
    var h = location.hash.replace("#", "");
    if (h === "paid") h = "work"; // old "Paid jobs" link opens Jobs
    var view = h, filter = "", step = 0;
    if (FILTERS[h]) { view = "jobs"; filter = h; }
    var q = /^q([1-5])$/.exec(h);
    if (q) { view = "quiz"; step = Number(q[1]); }
    if (VIEWS.indexOf(view) === -1) view = "jobs";
    if (view === "quiz" && !step) step = 1; // "#quiz" alone opens the first question
    if (filter === "foryou" && !profile) filter = "";

    // The 5 questions need an account. Wait until we know if the person is signed in.
    if (view === "quiz" && loaded && !FIT.canUse()) {
      askToSignIn();
      return;
    }

    VIEWS.forEach(function (v) { $("view-" + v).hidden = v !== view; });
    var tab = view === "closed" ? "jobs" : (view === "quiz" || view === "signin" || view === "pro" || view === "templates" || view === "admin") ? "profile" : view;
    Array.prototype.forEach.call(document.querySelectorAll(".tab"), function (a) {
      if (a.getAttribute("data-tab") === tab) a.setAttribute("aria-current", "page");
      else a.removeAttribute("aria-current");
    });
    document.body.classList.toggle("in-quiz", view === "quiz");

    if (view === "jobs") {
      state.filter = filter;
      renderJobs();
    }
    if (loaded && view === "profile") PROFILE.renderSummary();
    if (view === "signin" && FIT.localOnly && !FIT.signedIn() && !(function () { try { return sessionStorage.getItem("hj_staff"); } catch (e) { return null; } })()) { location.replace("#profile"); return; }
    if (view === "signin") PROFILE.renderSignin();
    if (view === "pro") PRO.renderPricing();
    if (view === "templates") PRO.renderTemplates();
    if (view === "admin") ADMIN.render();
    if (loaded && view === "quiz") PROFILE.showStep(step);
    if (!loaded && (view === "profile" || view === "quiz")) $(view === "quiz" ? "quiz-body" : "profile-body").innerHTML = '<p class="count">Loading...</p>';

    // Scroll to the top when the screen changes, not when a filter chip changes the list.
    if ((view !== lastView || view === "quiz") && lastView !== null) window.scrollTo(0, 0);
    lastView = view;
    window.dispatchEvent(new Event("resize")); // dock height may change
  }

  // ---------- Controls ----------
  $("q").addEventListener("input", function (e) { state.q = e.target.value; renderJobs(); });
  $("region").addEventListener("change", function (e) { state.region = e.target.value; renderJobs(); });
  $("sort").addEventListener("change", function (e) { state.sort = e.target.value; renderJobs(); });
  REGIONS.forEach(function (r) {
    var o = document.createElement("option");
    o.value = r;
    o.textContent = r;
    $("region").appendChild(o);
  });

  // Share buttons on cards.
  document.addEventListener("click", function (e) {
    var btn = e.target.closest ? e.target.closest("[data-share]") : null;
    if (!btn || !window.SHARE) return;
    e.preventDefault();
    var id = btn.getAttribute("data-share");
    SHARE.open(jobs.concat(sites).filter(function (j) { return j.id === id; })[0]);
  });

  // Bookmark buttons (cards are links, so the button sits beside the link, not inside it).
  document.addEventListener("click", function (e) {
    var btn = e.target.closest ? e.target.closest("[data-save]") : null;
    if (!btn) return;
    e.preventDefault();
    if (!FIT.canUse()) {
      HJ.toast("Sign in to save jobs. It's free and takes 1 minute.");
      location.hash = "#signin";
      return;
    }
    var on = FIT.toggleSaved(btn.getAttribute("data-save"));
    FIT.syncSaveButton(btn, on);
    if (state.filter === "saved") renderJobs(); else renderChips();
  });

  PROFILE.setOnChange(function () {
    profile = FIT.getProfile();
    renderJobs();
    renderSites();
  });

  // ---------- Account button in the header ----------
  function renderAccount() {
    var box = $("acct");
    if (!box) return;
    if (FIT.signedIn()) {
      var email = AUTH.email();
      var pro = FIT.isPro();
      box.innerHTML =
        '<details class="acct-menu"><summary class="avatar" aria-label="Account menu for ' + esc(email) + (pro ? ", Pro" : "") + '">' + esc((email || "?").charAt(0).toUpperCase()) +
          (pro ? '<span class="avatar-pro" aria-hidden="true">Pro</span>' : "") + "</summary>" +
          '<div class="menu" role="menu"><p class="menu-email">' + esc(email) + "</p>" +
          (pro ? '<p class="menu-pro"><span class="pro-badge">Pro</span> Pro until ' + esc(FIT.proUntilText()) + "</p>" : "") +
          '<a role="menuitem" href="#profile">My profile</a>' +
          '<a role="menuitem" href="#saved">Saved jobs</a>' +
          (pro ? '<a role="menuitem" href="#templates">CV and letter templates</a>' : "") +
          '<a role="menuitem" href="#pro">HanzeJobs Pro</a>' +
          (FIT.isAdmin() ? '<a role="menuitem" href="#admin">Admin</a>' : "") + // only when the database says admin
          '<button type="button" role="menuitem" id="menu-signout">Sign out</button></div></details>';
      $("menu-signout").addEventListener("click", function () { AUTH.signOut().then(function () { location.hash = "#jobs"; }); });
      Array.prototype.forEach.call(box.querySelectorAll(".menu a"), function (a) {
        a.addEventListener("click", function () { box.querySelector("details").open = false; });
      });
    } else {
      box.innerHTML = AUTH.available() && !FIT.localOnly ? '<a class="signin-btn" href="#signin">Sign in</a>' : "";
    }
  }

  FIT.setOnError(function () { HJ.toast("Couldn’t save to your account. Check your connection."); });

  // Signed in or out: load that person's data (and, with Pro, the full Pro jobs), then redraw everything.
  AUTH.onChange(function () {
    FIT.reload().then(refreshProJobs).then(function () {
      profile = FIT.getProfile();
      renderAccount();
      renderJobs();
      renderSites();
      if (FIT.signedIn() && FIT.hasLocalData()) location.hash = "#profile";
      route();
    });
  });

  // Pro was just unlocked: show the badge and the tracker hint, and load the full Pro jobs.
  window.addEventListener("hj:pro", function () {
    renderAccount();
    renderJobs();
    refreshProJobs().then(function () { renderJobs(); renderSites(); });
  });

  window.addEventListener("hashchange", route);
  // Coming back to this page (phone back button): saved jobs or profile may have changed on a job page.
  window.addEventListener("pageshow", function (e) {
    // (Application statuses too: reload them from the account first.)
    if (e.persisted) FIT.reload().then(refreshProJobs).then(function () { profile = FIT.getProfile(); renderAccount(); renderJobs(); renderSites(); });
  });
  route();

  // ---------- Load ----------
  // rawAll = the jobs as loaded (Pro jobs only as teasers). The lists are always rebuilt from it,
  // so signing out (or Pro ending) goes back to the teasers.
  var rawAll = null;

  function setJobs(all) {
    jobs = all.filter(function (j) { return HJ.category(j) === "job"; });
    sites = all.filter(function (j) { return HJ.category(j) === "portal"; }).sort(byScore);
    var closed = all.filter(function (j) { return HJ.category(j) === "closed"; });
    $("closed").innerHTML = closed.length
      ? closed.map(closedCard).join("")
      : '<li class="empty">No closed jobs right now. A job moves here when its deadline passes.</li>';
    $("closed-title").textContent = "Closed jobs (" + closed.length + ")";
    $("closed-link-text").textContent = "Closed jobs (" + closed.length + ")";
  }

  function refreshProJobs() {
    if (!rawAll) return Promise.resolve();
    return FIT.withProJobs(rawAll).then(setJobs);
  }

  Promise.all([HJ.loadJobs(), FIT.ready]).then(function (res) {
    rawAll = res[0];
    return FIT.withProJobs(rawAll);
  }).then(function (all) {
    profile = FIT.getProfile();
    renderAccount();
    setJobs(all);
    loaded = true;

    renderSites();

    // Help tab: scoring and safety notes come from jobs.json
    $("scoring-list").innerHTML = HJ.txt(HJ.meta.scoring).split(/\s*,\s*/).filter(Boolean).map(function (s) {
      return "<li>" + esc(s.charAt(0).toUpperCase() + s.slice(1)) + "</li>";
    }).join("");
    $("safety-note").textContent = HJ.txt(HJ.meta.safety_note);
    $("safety-note").hidden = !HJ.txt(HJ.meta.safety_note);

    route();
  }).catch(function (err) {
    $("count").textContent = "";
    $("jobs").innerHTML = '<li class="error">Sorry, jobs could not be loaded. Check your connection and refresh.<br><small>' +
      esc(err.message) + "</small></li>";
  });
})();
