// "I'm stuck" helper on the job page.
// Step 1 (no AI): the user picks what is hard and sees short help from data/help.json.
// Step 2 (AI, optional): signed-in users can ask a question. It goes to the "stuck" Supabase Edge
// Function (HJ_CONFIG.stuckUrl), which sends only this job's public details and the question to the AI.
// No profile data is sent. When stuckUrl is empty, the box shows "Coming soon".
var STUCK = (function () {
  var esc = HJ.esc;
  var MAX = 500;
  var helpData = null;
  var job = null;
  var watching = false;

  function loadHelp() {
    if (!helpData) {
      helpData = fetch("data/help.json", { cache: "no-cache" }).then(function (r) {
        if (!r.ok) throw new Error("help " + r.status);
        return r.json();
      });
      helpData.catch(function () { helpData = null; });
    }
    return helpData;
  }

  function host() {
    var url = HJ.safeUrl(job.url);
    try { return url ? new URL(url).hostname.replace(/^www\./, "") : "the employer's website"; } catch (e) { return "the employer's website"; }
  }

  function fill(s) {
    return String(s || "").replace(/\{(org|job|host)\}/g, function (all, k) {
      return k === "org" ? HJ.shortOrg(job) : k === "job" ? HJ.shortTitle(job) : host();
    });
  }

  // English or Kinyarwanda text of a help item (falls back to English).
  function tr(o, key) { var l = HJ.lang ? HJ.lang() : "en"; return (l !== "en" && o[key + "_" + l]) || o[key]; }

  function linkHtml(l) {
    var href = l.href === "{url}" ? HJ.safeUrl(job.url) : l.href;
    if (!href) return "";
    var external = /^https:\/\//i.test(href);
    if (!external && !/^(index\.html|#)/.test(href)) return ""; // only app pages or https sites
    return '<a class="btn outline small-btn" href="' + esc(href) + '"' + (external ? ' target="_blank" rel="noopener noreferrer"' : "") + ">" +
      esc(fill(tr(l, "text"))) + (external ? ' <span aria-hidden="true">&#8599;</span>' : "") + "</a>";
  }

  // ---------- Step 1: topics ----------
  function renderTopics(panel) {
    panel.innerHTML = '<p class="count">Loading...</p>';
    loadHelp().then(function (data) {
      var topics = (data && data.topics) || [];
      var Q = { en: "What is hard?", fr: "Qu'est-ce qui est difficile ?", sw: "Nini kigumu?", rw: "Ni iki kikugoye?" };
      panel.innerHTML =
        (HJ.langSwitch ? HJ.langSwitch() : "") +
        '<h3 class="stuck-q">' + (Q[HJ.lang ? HJ.lang() : "en"] || Q.en) + "</h3>" +
        '<div class="stuck-topics">' +
          topics.map(function (t, i) {
            return '<button type="button" class="opt stuck-topic" aria-pressed="false" data-topic="' + i + '">' + esc(tr(t, "label")) + "</button>";
          }).join("") +
        "</div>" +
        '<div class="stuck-help" id="stuck-help" aria-live="polite"></div>' +
        '<div class="stuck-ask" id="stuck-ask"></div>';
      if (HJ.wireLang) HJ.wireLang(panel);
      Array.prototype.forEach.call(panel.querySelectorAll("[data-topic]"), function (b) {
        b.addEventListener("click", function () {
          if (window.COUNT && COUNT.event) COUNT.event("helper_use", job && job.id, topics[Number(b.getAttribute("data-topic"))].id);
          Array.prototype.forEach.call(panel.querySelectorAll("[data-topic]"), function (o) { o.setAttribute("aria-pressed", o === b ? "true" : "false"); });
          showTopic(topics[Number(b.getAttribute("data-topic"))]);
        });
      });
      renderAsk();
      relayout();
    }).catch(function () {
      panel.innerHTML = '<p class="small">Help could not load. Check your connection and try again.</p>';
    });
  }

  function showTopic(t) {
    var box = document.getElementById("stuck-help");
    if (!box || !t) return;
    var links = (t.links || []).map(linkHtml).filter(Boolean).join("");
    box.innerHTML =
      '<div class="stuck-card">' +
        "<h4>" + esc(fill(tr(t, "title"))) + "</h4>" +
        "<ul>" + (tr(t, "points") || []).map(function (p) { return "<li>" + esc(fill(p)) + "</li>"; }).join("") + "</ul>" +
        (links ? '<div class="stuck-links">' + links + "</div>" : "") +
      "</div>";
    relayout();
  }

  // ---------- Step 2: ask a question (AI) ----------
  function signedIn() { return !!(window.AUTH && AUTH.user()); }

  function renderAsk() {
    var box = document.getElementById("stuck-ask");
    if (!box) return;
    var url = window.HJ_CONFIG && HJ_CONFIG.stuckUrl;
    var head = '<h4>Still stuck? Ask a question</h4>';
    if (!url) {
      box.innerHTML = head + '<p class="small soon">Coming soon.</p>';
      return;
    }
    if (!signedIn()) {
      box.innerHTML = head + "<p>Sign in to ask a question.</p>" +
        (window.AUTH && AUTH.available() ? '<a class="btn outline small-btn" href="index.html#signin">Sign in</a>' : "");
      return;
    }
    box.innerHTML = head +
      '<label class="field-label" for="stuck-question">Your question about this job</label>' +
      '<textarea class="text-input stuck-input" id="stuck-question" rows="3" maxlength="' + MAX + '" placeholder="e.g. What does &quot;working knowledge of French&quot; mean?"></textarea>' +
      '<p class="small counter"><span id="stuck-count">0</span> / ' + MAX + "</p>" +
      '<p class="small">Your question and this job\'s public details are sent to an AI (Google Gemini) to write an answer. ' +
        "Do not write your name, phone number or ID number. Up to 10 questions a day.</p>" +
      '<p class="field-error" id="stuck-error" hidden></p>' +
      '<button type="button" class="btn" id="stuck-send">Ask</button>' +
      '<div id="stuck-answer" aria-live="polite"></div>';
    var q = document.getElementById("stuck-question");
    q.addEventListener("input", function () { document.getElementById("stuck-count").textContent = q.value.length; });
    document.getElementById("stuck-send").addEventListener("click", send);
  }

  function showError(t) {
    var e = document.getElementById("stuck-error");
    if (e) { e.textContent = t; e.hidden = false; }
  }

  function send() {
    var q = document.getElementById("stuck-question");
    var btn = document.getElementById("stuck-send");
    var out = document.getElementById("stuck-answer");
    var text = q.value.trim();
    document.getElementById("stuck-error").hidden = true;
    if (!text) { showError("Write your question first."); q.focus(); return; }
    if (text.length > MAX) { showError("Please keep your question under " + MAX + " characters."); return; }
    btn.disabled = true;
    btn.textContent = "Asking...";
    AUTH.client().auth.getSession().then(function (r) {
      var token = r && r.data && r.data.session ? r.data.session.access_token : null;
      if (!token) throw { msg: "Please sign in again." };
      return fetch(HJ_CONFIG.stuckUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + token, "apikey": HJ_CONFIG.supabaseKey },
        body: JSON.stringify({ job_id: job.id, question: text }) // only the job id and the question
      });
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) throw { msg: data.error || "Sorry, that didn't work. Please try again later." };
        return data;
      });
    }).then(function (data) {
      out.innerHTML =
        '<div class="ai-answer">' +
          '<p class="ai-label">AI answer &middot; it can make mistakes. Check the official page.</p>' +
          '<div class="ai-text"></div>' +
          (typeof data.left === "number" ? '<p class="small">You can ask ' + data.left + " more " + (data.left === 1 ? "question" : "questions") + " today.</p>" : "") +
        "</div>";
      out.querySelector(".ai-text").textContent = data.answer || "";
      relayout();
    }).catch(function (e) {
      showError(e && e.msg ? e.msg : "Sorry, that didn't work. Check your connection and try again.");
    }).then(function () {
      btn.disabled = false;
      btn.textContent = "Ask";
    });
  }

  function relayout() { window.dispatchEvent(new Event("resize")); }

  // ---------- Button + panel ----------
  function block() {
    return '<div class="stuck">' +
      '<button type="button" class="btn outline stuck-btn" id="stuck-open" aria-expanded="false" aria-controls="stuck-panel">' +
        '<span aria-hidden="true">&#128587;</span> I&rsquo;m stuck &middot; Nkeneye ubufasha</button>' +
      '<div class="stuck-panel" id="stuck-panel" hidden></div>' +
    "</div>";
  }

  function mount(j) {
    job = j;
    var openBtn = document.getElementById("stuck-open");
    var panel = document.getElementById("stuck-panel");
    if (!openBtn || !panel) return;
    openBtn.addEventListener("click", function () {
      var show = panel.hidden;
      panel.hidden = !show;
      openBtn.setAttribute("aria-expanded", show ? "true" : "false");
      if (show && !panel.childNodes.length) renderTopics(panel);
      relayout();
    });
    window.addEventListener("hj:lang", function () { if (!panel.hidden) renderTopics(panel); });
    if (!watching && window.AUTH) {
      watching = true;
      AUTH.onChange(function () { renderAsk(); });
    }
  }

  return { block: block, mount: mount };
})();
