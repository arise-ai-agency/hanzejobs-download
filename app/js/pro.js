// HanzeJobs Pro: the pricing page (#pro) and the templates page (#templates).
// Most jobs, their links, checklists, the scam check and sharing are FREE forever. Pro adds high-pay jobs
// (about US$1,000/month or more: apply link, requirements, checklist) and extra tools.
// There is no payment in the app yet (the company has not decided its payment policy).
// During testing Pro is free: testers get an unlock code from the team and type it here.
// "I want Pro", "Get Pro" and "See Pro" taps are counted by js/counters.js (data-pro-src).
// "I want Pro" needs an account: it sends a request (rpc request_pro) that an admin approves in #admin (js/admin.js).
// When Pro changes (code unlocked), the event "hj:pro" is sent so the header and lists can redraw.
var PRO = (function () {
  var esc = HJ.esc;
  var PRICE = "5,000 RWF";
  var MONTHS = 3;
  var CHECK = '<span class="pl-ico" aria-hidden="true">&#10003;</span>';

  function relayout() { window.dispatchEvent(new Event("resize")); }
  // HJ_CONFIG.proSales: false = test period (Pro is free; testers get a code from the team).
  function salesOpen() { return !(window.HJ_CONFIG && HJ_CONFIG.proSales === false); }

  // ---------- Pricing page ----------
  function promise() {
    return '<div class="help-card alert">' +
        "<h3>&#9989; Jobs are free. Always.</h3>" +
        "<ul>" +
          "<li>Most jobs, their apply links, checklists, the scam check and sharing are <strong>free forever</strong>. High-pay jobs are part of Pro.</li>" +
          "<li>HanzeJobs <strong>never</strong> charges you to apply or to get a job.</li>" +
          "<li>We are not an agent. We never take a placement fee.</li>" +
          "<li>Pro pays for HanzeJobs&rsquo; checking work, not for the job itself.</li>" +
          "<li>Pro is optional. You never need it to apply for a job.</li>" +
        "</ul>" +
      "</div>";
  }

  function plans() {
    var free = [
      "All other checked jobs and hiring sites",
      "Official apply links",
      "Legit score and travel safety",
      "&ldquo;What you need&rdquo; checklist",
      "Check an ad (scam check)",
      "Share jobs on WhatsApp",
      "Save jobs and &ldquo;For you&rdquo; (free account)",
      "&ldquo;I&rsquo;m stuck&rdquo; help"
    ];
    var pro = [
      { t: "High-pay jobs (about US$1,000/month or more): apply link, requirements and checklist" },
      { t: "Application tracker: Interested, Applied, Interview&hellip; with a short note" },
      { t: "CV and cover letter templates in simple English" },
      { t: "Deadline reminders on WhatsApp", soon: true },
      { t: "Unlimited &ldquo;Ask a question&rdquo; in I&rsquo;m stuck", soon: true }
    ];
    return '<div class="plans">' +
      '<div class="plan">' +
        '<h2 class="plan-name">Free</h2>' +
        '<p class="plan-price">0 RWF <span>always</span></p>' +
        '<ul class="plan-list">' + free.map(function (t) { return "<li>" + CHECK + "<span>" + t + "</span></li>"; }).join("") + "</ul>" +
      "</div>" +
      '<div class="plan pro">' +
        '<h2 class="plan-name">Pro <span class="pro-badge">Pro</span></h2>' +
        '<p class="plan-price">' + (salesOpen() ? PRICE + " <span>/ " + MONTHS + " months</span>" : "Free <span>during testing</span>") + "</p>" +
        '<p class="small">' + (salesOpen() ? "One payment. It does not renew by itself." : "There is no payment yet.") + "</p>" +
        '<p class="plan-plus">Everything in Free, plus:</p>' +
        '<ul class="plan-list">' + pro.map(function (p) {
          return '<li class="' + (p.soon ? "soon" : "") + '">' + (p.soon ? '<span class="pl-ico" aria-hidden="true">&#9675;</span>' : CHECK) +
            "<span>" + p.t + (p.soon ? ' <span class="soon-tag">Coming soon</span>' : "") + "</span></li>";
        }).join("") + "</ul>" +
        '<div class="want-pro" id="want-pro">' + wantPro() + "</div>" +
      "</div>" +
    "</div>";
  }

  function statusBox() {
    if (!FIT.isPro()) return "";
    return '<div class="box-green pro-on"><p><strong>&#11088; You have Pro until ' + esc(FIT.proUntilText()) + ".</strong></p>" +
      '<div class="row-btns"><a class="btn small-btn" href="#templates">CV and letter templates</a>' +
      '<a class="btn outline small-btn" href="#saved">Track my saved jobs</a></div></div>';
  }

  // No payment in the app: a calm note. Testers get a code from the team ("I have a code" below).
  function testingBox() {
    return '<div class="help-card"><p><strong>Pro is free during testing.</strong> There is no payment yet.</p>' +
      '<p class="small">Testers: ask the HanzeJobs team for a tester code and type it below.</p></div>';
  }

  var MSG_PENDING = "&#9203; Request sent. The HanzeJobs team will turn on your free Pro soon.";
  var MSG_ON = "&#9989; Pro is on, free during testing.";
  var MSG_WAITING = "&#9203; Pro request sent &mdash; waiting for approval";

  // The "I want Pro" area: Pro already on, a pending request, or the button.
  // Guests' taps are counted as "pricing_want_guest", signed-in taps as "pricing_want" (js/counters.js).
  function wantPro() {
    if (FIT.isPro()) return '<p class="small want-pro-ok" role="status">' + MSG_ON + "</p>";
    if (FIT.proPending()) return '<p class="small want-pro-wait" role="status">' + MSG_WAITING + "</p>";
    return '<button type="button" class="btn" id="want-pro-btn" data-pro-src="' + (FIT.signedIn() ? "pricing_want" : "pricing_want_guest") + '">I want Pro</button>' +
      '<p class="small want-pro-ok" id="want-pro-ok" role="status" hidden></p>';
  }

  // "I want Pro" needs an account. Signed in: send a request (an admin approves it in #admin).
  function wireWant() {
    var btn = document.getElementById("want-pro-btn");
    var ok = document.getElementById("want-pro-ok");
    if (!btn || !ok) return;
    btn.addEventListener("click", function () {
      if (!FIT.signedIn()) {
        HJ.toast("Sign in first to ask for Pro.");
        location.hash = "#signin";
        return;
      }
      btn.disabled = true;
      btn.textContent = "Sending...";
      FIT.requestPro().then(function (status) {
        ok.innerHTML = status === "approved" ? MSG_ON : MSG_PENDING;
        ok.hidden = false;
        btn.hidden = true;
        if (status === "approved") window.dispatchEvent(new Event("hj:pro"));
        relayout();
      }).catch(function (e) {
        btn.disabled = false;
        btn.textContent = "I want Pro";
        HJ.toast(e.message);
      });
    });
  }

  function codeBox() {
    var head = '<div class="help-card" id="pro-code"><h3>I have a code</h3>';
    if (!FIT.signedIn()) {
      return head + "<p>Sign in first. Pro is linked to your account, so it works on any phone.</p>" +
        (AUTH.available() ? '<p><a class="btn outline" href="#signin">Sign in</a></p>' : "") + "</div>";
    }
    return head +
      '<form id="code-form" novalidate>' +
        '<label class="field-label" for="code-input">Your unlock code</label>' +
        '<input class="text-input code-input" id="code-input" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="24" placeholder="HJ-XXXX-XXXX">' +
        '<p class="field-error" id="code-error" role="alert" hidden></p>' +
        '<button type="submit" class="btn" id="code-send">Unlock Pro</button>' +
      "</form>" +
      '<div id="code-ok" role="status"></div>' +
    "</div>";
  }

  function faq() {
    return '<div class="help-card faq"><h3>Questions</h3>' +
      "<dl>" +
        "<dt>Is it a subscription?</dt><dd>" + (salesOpen() ? "No. It is one price for " + MONTHS + " months, and it does not renew by itself." : "No. During testing, Pro is free. There is no payment.") + "</dd>" +
        "<dt>Do I need Pro to apply for a job?</dt><dd>No. You apply on the employer&rsquo;s own site for free. Pro only shows you our checked list of high-pay jobs and extra tools.</dd>" +
      "</dl></div>";
  }

  function renderPricing() {
    var root = document.getElementById("pro-body");
    if (!root) return;
    root.innerHTML = '<p class="count">Loading...</p>';
    FIT.ready.then(function () {
      root.innerHTML = '<p class="view-intro">Extra tools to help you apply. Optional, and shown with the price first.</p>' +
        statusBox() + promise() + plans() + testingBox() + codeBox() + faq();
      wireWant();
      wireCode();
      relayout();
    });
  }

  function wireCode() {
    var form = document.getElementById("code-form");
    if (!form) return;
    var input = document.getElementById("code-input");
    var err = document.getElementById("code-error");
    var send = document.getElementById("code-send");
    input.addEventListener("input", function () { err.hidden = true; });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var code = input.value.trim().toUpperCase();
      if (!code) { err.textContent = "Type your code first, like HJ-7K3M-Q9TX."; err.hidden = false; input.focus(); return; }
      send.disabled = true;
      send.textContent = "Unlocking...";
      FIT.redeem(code).then(function (until) {
        HJ.toast("Pro is on until " + until + ".");
        window.dispatchEvent(new Event("hj:pro"));
        renderPricing();
      }).catch(function (e2) {
        send.disabled = false;
        send.textContent = "Unlock Pro";
        err.textContent = e2.message;
        err.hidden = false;
      });
    });
  }

  // ---------- Templates page (Pro only; others see a short preview) ----------
  var templates = null;
  function loadTemplates() {
    if (!templates) {
      templates = fetch("data/templates.json", { cache: "no-cache" }).then(function (r) {
        if (!r.ok) throw new Error("templates " + r.status);
        return r.json();
      });
      templates.catch(function () { templates = null; });
    }
    return templates;
  }

  function textOf(t) { return (t.body || []).join("\n"); }

  function fullCard(t, i) {
    return '<article class="help-card tpl-card" id="tpl-' + esc(t.id) + '">' +
      "<h3>" + esc(t.icon || "") + " " + esc(t.title) + "</h3>" +
      '<p class="small">Use it for: ' + esc(t.use_for) + "</p>" +
      '<details class="tpl-tips"><summary>Tips before you start</summary><ul>' +
        (t.tips || []).map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul></details>" +
      '<pre class="tpl-text">' + esc(textOf(t)) + "</pre>" +
      '<button type="button" class="btn outline small-btn" data-copy="' + i + '">Copy text</button>' +
    "</article>";
  }

  function preview(list) {
    var first = list[0];
    var lines = first ? (first.body || []).slice(0, 9).join("\n") : "";
    return '<div class="help-card">' +
        "<h3>CV and letter templates <span class=\"pro-badge\">Pro</span></h3>" +
        "<p>Ready-to-fill templates in simple English. Replace the words in [brackets] with your own true information.</p>" +
        '<ul class="plan-list">' + list.map(function (t) {
          return "<li>" + CHECK + "<span><strong>" + esc(t.title) + "</strong><br><span class=\"small\">" + esc(t.use_for) + "</span></span></li>";
        }).join("") + "</ul>" +
        (lines ? '<div class="tpl-preview" aria-hidden="true"><pre class="tpl-text">' + esc(lines) + "</pre></div>" : "") +
        '<p><a class="btn" href="#pro" data-pro-src="templates_get">Get Pro &middot; ' + PRICE + " / " + MONTHS + " months</a></p>" +
        '<p class="small">Jobs and apply links stay free. You do not need Pro to apply.</p>' +
      "</div>";
  }

  function renderTemplates() {
    var root = document.getElementById("templates-body");
    if (!root) return;
    root.innerHTML = '<p class="count">Loading...</p>';
    Promise.all([loadTemplates(), FIT.ready]).then(function (res) {
      var list = (res[0] && res[0].templates) || [];
      if (!FIT.isPro()) { root.innerHTML = preview(list); relayout(); return; }
      root.innerHTML =
        '<p class="view-intro">Pro until ' + esc(FIT.proUntilText()) + ". Replace everything in [brackets] with your own true information. Never invent facts.</p>" +
        '<nav class="tpl-index" aria-label="Templates">' + list.map(function (t) {
          return '<a class="chip" href="#templates" data-jump="tpl-' + esc(t.id) + '">' + esc(t.title) + "</a>";
        }).join("") + "</nav>" +
        list.map(fullCard).join("");
      Array.prototype.forEach.call(root.querySelectorAll("[data-jump]"), function (a) {
        a.addEventListener("click", function (e) {
          e.preventDefault();
          var el = document.getElementById(a.getAttribute("data-jump"));
          if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
        });
      });
      Array.prototype.forEach.call(root.querySelectorAll("[data-copy]"), function (b) {
        b.addEventListener("click", function () { copy(textOf(list[Number(b.getAttribute("data-copy"))]), b); });
      });
      relayout();
    }).catch(function () {
      root.innerHTML = '<p class="error">Templates could not load. Check your connection and try again.</p>';
    });
  }

  function copy(text, btn) {
    function done(ok) {
      HJ.toast(ok ? "Copied. Paste it in your document." : "Could not copy. Select the text and copy it.");
      if (ok) { btn.textContent = "Copied"; setTimeout(function () { btn.textContent = "Copy text"; }, 2000); }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () { done(true); }, function () { done(fallbackCopy(text)); });
    } else {
      done(fallbackCopy(text));
    }
  }
  function fallbackCopy(text) {
    var ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }

  // Profile tab card: "HanzeJobs Pro" (link to #pro), or "Pro until ..." with the Pro tools.
  function profileCard() {
    if (FIT.isPro()) {
      return '<div class="help-card pro-card"><h3>&#11088; HanzeJobs Pro <span class="pro-badge">Pro</span></h3>' +
        "<p>Pro until <strong>" + esc(FIT.proUntilText()) + "</strong>.</p>" +
        '<div class="row-btns"><a class="btn outline small-btn" href="#templates">CV and letter templates</a>' +
        '<a class="btn outline small-btn" href="#saved">Track my saved jobs</a></div>' +
        '<p class="small"><a href="#pro">About Pro</a></p></div>';
    }
    if (FIT.proPending()) {
      return '<a class="profile-cta pro-cta" href="#pro">' +
        '<span class="cta-ico" aria-hidden="true">&#11088;</span>' +
        "<span><strong>" + MSG_WAITING + "</strong></span>" +
        '<span class="cta-arrow" aria-hidden="true">&rarr;</span></a>';
    }
    if (!salesOpen()) {
      return '<a class="profile-cta pro-cta" href="#pro">' +
        '<span class="cta-ico" aria-hidden="true">&#11088;</span>' +
        "<span><strong>Pro &mdash; in testing (free for testers)</strong></span>" +
        '<span class="cta-arrow" aria-hidden="true">&rarr;</span></a>';
    }
    return '<a class="profile-cta pro-cta" href="#pro">' +
      '<span class="cta-ico" aria-hidden="true">&#11088;</span>' +
      "<span><strong>HanzeJobs Pro</strong> &ndash; high-pay jobs, application tracker and CV templates." + PRICE + " for " + MONTHS + " months. " +
      '<span class="cta-time">Jobs stay free.</span></span>' +
      '<span class="cta-arrow" aria-hidden="true">&rarr;</span></a>';
  }

  return { renderPricing: renderPricing, renderTemplates: renderTemplates, profileCard: profileCard, PRICE: PRICE, MONTHS: MONTHS };
})();
