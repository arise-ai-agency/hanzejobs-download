// Profile: 5 questions, one per screen (#q1 ... #q5), and the Profile tab summary (#profile).
// The 5 questions need an account: answers are saved in the user's HanzeJobs account (only they can see them).
// Guests see a "Sign in" card. Old guest answers on this phone (localStorage "hj_profile") are never
// shown or used: after sign-in they can be moved to the account, or deleted.
var PROFILE = (function () {
  var esc = HJ.esc;
  var draft = null;        // answers being edited
  var onChange = function () {};

  var PRIVACY = (window.HJ_CONFIG && HJ_CONFIG.localOnly) ? "Your answers stay on this phone only. Nothing is sent to our server." : "Your answers are saved in your HanzeJobs account. Only you can see them.";
  function setTitle() {
    var h = document.querySelector("#view-profile .view-title");
    if (h) h.textContent = "Profile";
  }

  var STEPS = [
    { key: "education", q: "What is your education?", type: "one", group: "education" },
    { key: "field", q: "What did you study?", hint: "Pick the closest one.", type: "one", group: "field" },
    { key: "experience_years", q: "How much work experience do you have?", type: "one", group: "experience_years" },
    { key: "languages", q: "Which languages do you speak well?", hint: "Pick all that apply.", type: "many", group: "languages" },
    { key: "age", q: "How old are you?", hint: "Some programmes have an age limit.", type: "age" }
  ];

  function choices(group) {
    var g = FIT.options()[group];
    if (Array.isArray(g)) return g.map(function (v) { return { value: v, label: v }; });
    return Object.keys(g || {}).map(function (k) { return { value: k, label: g[k] }; });
  }

  function startDraft() {
    var p = FIT.getProfile() || {};
    draft = {
      education: p.education || null,
      field: p.field || null,
      experience_years: p.experience_years != null ? String(p.experience_years) : null,
      languages: Array.isArray(p.languages) ? p.languages.slice() : [],
      age: p.age || null
    };
  }

  function dots(n) {
    var h = '<div class="dots" aria-hidden="true">';
    for (var i = 1; i <= STEPS.length; i++) h += '<span class="' + (i < n ? "done" : i === n ? "on" : "") + '"></span>';
    return h + "</div>";
  }

  // ---------- One question per screen ----------
  function showStep(n) {
    var root = document.getElementById("quiz-body");
    if (!FIT.canUse()) { root.innerHTML = ""; return; } // guests are sent to Sign in by the router
    n = n >= 1 && n <= STEPS.length ? n : 1;
    if (!draft || n === 1 && !root.getAttribute("data-open")) startDraft();
    root.setAttribute("data-open", "1");
    var step = STEPS[n - 1];
    var value = draft[step.key];

    var body = "";
    if (step.type === "one" || step.type === "many") {
      body = '<div class="opts" role="' + (step.type === "one" ? "radiogroup" : "group") + '" aria-labelledby="quiz-q">' +
        choices(step.group).map(function (c) {
          var on = step.type === "one" ? value === c.value : (value || []).indexOf(c.value) !== -1;
          return '<button type="button" class="opt" role="' + (step.type === "one" ? "radio" : "checkbox") +
            '" aria-checked="' + on + '" data-value="' + esc(c.value) + '"><span class="box" aria-hidden="true"></span><span>' + esc(c.label) + "</span></button>";
        }).join("") + "</div>";
    } else {
      body = '<label class="age-field"><span class="sr-only">Your age</span>' +
        '<input id="age" type="number" inputmode="numeric" min="18" max="60" placeholder="e.g. 24" value="' + esc(value || "") + '"></label>' +
        '<p class="age-error" id="age-error" hidden>Please enter an age from 18 to 60.</p>';
    }

    root.innerHTML =
      '<div class="quiz">' +
        '<div class="quiz-top">' +
          '<a class="quiz-close" href="#profile" aria-label="Close questions">&#10005;</a>' +
          dots(n) +
          '<span class="quiz-step">' + n + " of " + STEPS.length + "</span>" +
        "</div>" +
        (n === 1 ? '<p class="privacy">&#128274; ' + esc(PRIVACY) + "</p>" : "") +
        '<h1 class="quiz-q" id="quiz-q">' + esc(step.q) + "</h1>" +
        (step.hint ? '<p class="quiz-hint">' + esc(step.hint) + "</p>" : "") +
        body +
        '<div class="quiz-actions">' +
          '<button type="button" class="btn" id="q-next">' + (n === STEPS.length ? "Finish" : "Next") + "</button>" +
          '<button type="button" class="link-btn" id="q-skip">Skip</button>' +
        "</div>" +
      "</div>";

    Array.prototype.forEach.call(root.querySelectorAll(".opt"), function (b) {
      b.addEventListener("click", function () {
        var v = b.getAttribute("data-value");
        if (step.type === "one") {
          draft[step.key] = v;
          Array.prototype.forEach.call(root.querySelectorAll(".opt"), function (o) {
            o.setAttribute("aria-checked", o === b ? "true" : "false");
          });
        } else {
          var list = draft[step.key] || [];
          var i = list.indexOf(v);
          if (i === -1) list.push(v); else list.splice(i, 1);
          draft[step.key] = list;
          b.setAttribute("aria-checked", i === -1 ? "true" : "false");
        }
      });
    });

    document.getElementById("q-next").addEventListener("click", function () {
      if (step.type === "age") {
        var raw = document.getElementById("age").value.trim();
        if (raw === "") { draft.age = null; }
        else {
          var a = Number(raw);
          if (!(a >= 18 && a <= 60) || Math.floor(a) !== a) { document.getElementById("age-error").hidden = false; return; }
          draft.age = a;
        }
      }
      next(n);
    });
    document.getElementById("q-skip").addEventListener("click", function () {
      draft[step.key] = step.type === "many" ? [] : null;
      next(n);
    });
    var first = root.querySelector(".opt, #age");
    if (first && step.type === "age") first.focus();
  }

  function next(n) {
    if (n < STEPS.length) { location.hash = "#q" + (n + 1); return; }
    // Finish: save in the account.
    var p = {
      education: draft.education || null,
      field: draft.field || null,
      experience_years: draft.experience_years != null ? draft.experience_years : null,
      languages: draft.languages && draft.languages.length ? draft.languages.slice() : null,
      age: draft.age || null
    };
    FIT.saveProfile(p);
    draft = null;
    document.getElementById("quiz-body").removeAttribute("data-open");
    onChange();
    location.hash = FIT.getProfile() ? "#foryou" : "#profile";
  }

  // ---------- Profile tab ----------
  function answerText(step, p) {
    var v = p[step.key];
    if (step.type === "many") return Array.isArray(v) && v.length ? v.join(", ") : "";
    if (step.type === "age") return v ? String(v) : "";
    return v != null && v !== "" ? FIT.optionLabel(step.group, v) : "";
  }

  // Top of the Profile tab (signed in): who you are signed in as.
  function accountBlock() {
    if (!FIT.signedIn()) return "";
    return '<div class="acct-card"><span class="avatar" aria-hidden="true">' + esc((AUTH.email() || "?").charAt(0).toUpperCase()) + "</span>" +
      '<div><p class="acct-who">Signed in as <strong>' + esc(AUTH.email()) + "</strong></p>" +
      '<p class="small">Your answers and saved jobs are kept in your account, on any phone.</p></div>' +
      '<button type="button" class="link-btn" id="sign-out">Sign out</button></div>' +
      // Admin only (the database decides, rpc is_admin): a clear way into the admin portal.
      (FIT.isAdmin() ? '<div class="help-card"><h3>Admin</h3><p>Approve or decline Pro requests.</p><p><a class="btn" href="#admin">Open admin portal</a></p></div>' : "");
  }

  // Profile tab for guests: one simple card that leads to Sign in.
  function guestBlock() {
    return '<div class="help-card">' +
        "<h3>See which jobs fit you</h3>" +
        "<p>Sign in, answer 5 short questions, and each job shows what you have and what is missing.</p>" +
        '<p><a class="btn" href="#signin">Sign in</a></p>' +
      "</div>";
  }

  // "HanzeJobs Pro" card: link to the pricing page, or "Pro until ..." (js/pro.js).
  function proBlock() {
    return window.PRO ? '<div class="pro-slot">' + PRO.profileCard() + "</div>" : "";
  }

  // "Move your answers to your account?" after signing in with guest data on this phone.
  function moveBlock() {
    if (!FIT.signedIn() || !FIT.hasLocalData()) return "";
    return '<div class="move-card" id="move-card"><h3>Move your answers and saved jobs to your account?</h3>' +
      "<p>You answered questions or saved jobs on this phone before signing in.</p>" +
      '<div class="row-btns"><button type="button" class="btn" id="move-yes">Yes, move them</button>' +
      '<button type="button" class="btn outline" id="move-no">No, delete them from this phone</button></div>' +
      '<p class="small" id="move-msg" role="status"></p></div>';
  }

  // Delete with a confirm step inside the page (browser pop-ups can be blocked).
  // Signed in: delete the account's data. Guest: delete old answers left on this phone.
  function deleteBlock() {
    var signed = FIT.signedIn();
    return '<div class="delete-zone">' +
      '<button type="button" class="link-btn danger" id="delete-profile">' + (signed ? "Delete my data" : "Delete old answers on this phone") + "</button>" +
      '<div class="confirm-box" id="confirm-delete" hidden role="alertdialog" aria-labelledby="confirm-text">' +
        '<p id="confirm-text"><strong>' + (signed
          ? "Delete your answers, saved jobs, checklist ticks and application statuses from your account? (Your Pro time is kept.)"
          : "Delete the old answers, saved jobs and checklist ticks on this phone?") + "</strong> This can’t be undone.</p>" +
        '<div class="row-btns"><button type="button" class="btn danger-btn" id="confirm-yes">Yes, delete</button>' +
        '<button type="button" class="btn outline" id="confirm-no">Cancel</button></div>' +
      "</div>" +
      (signed && HJ_CONFIG.contactEmail ? '<p class="small">To delete your whole account, <a href="mailto:' + esc(HJ_CONFIG.contactEmail) +
        '?subject=Delete%20my%20HanzeJobs%20account">contact us</a>.</p>' : "") +
      '<p class="small" id="delete-msg" role="status"></p>' +
    "</div>";
  }

  function renderSummary() {
    var root = document.getElementById("profile-body");
    document.getElementById("quiz-body").removeAttribute("data-open");
    draft = null;
    setTitle();
    if (!FIT.canUse()) {
      // Guest: no quiz. Only a way to delete old guest data if some is still on this phone.
      root.innerHTML = guestBlock() + proBlock() + (FIT.hasLocalData() ? deleteBlock() : "");
      wire(root);
      return;
    }
    var p = FIT.getProfile();
    var hasAny = !!p || FIT.getSaved().length > 0;
    var body;
    if (!p) {
      body =
        '<div class="help-card">' +
          "<h3>See which jobs fit you</h3>" +
          "<p>Answer 5 short questions (about 1 minute). Each job then shows what you already have and what is missing.</p>" +
          '<p class="privacy">&#128274; ' + esc(PRIVACY) + "</p>" +
          '<p><a class="btn" href="#q1">Start the 5 questions</a></p>' +
        "</div>";
    } else {
      body =
        '<p class="view-intro">&#128274; ' + esc(PRIVACY) + "</p>" +
        '<div class="help-card"><dl class="kv answers">' +
          STEPS.map(function (s) {
            var t = answerText(s, p);
            return "<div><dt>" + esc(s.q) + "</dt><dd" + (t ? "" : ' class="skipped"') + ">" + esc(t || "Skipped") + "</dd></div>";
          }).join("") +
        "</dl></div>" +
        '<div class="profile-actions">' +
          '<a class="btn" href="#foryou">See jobs for you</a>' +
          '<a class="btn outline" href="#q1">Edit</a>' +
        "</div>";
    }
    root.innerHTML = accountBlock() + moveBlock() + body + proBlock() + (hasAny ? deleteBlock() : "");
    wire(root);
  }

  function wire(root) {
    var out = document.getElementById("sign-out");
    if (out) out.addEventListener("click", function () {
      out.disabled = true;
      AUTH.signOut().then(function () { location.hash = "#profile"; });
    });

    var yes = document.getElementById("move-yes");
    if (yes) yes.addEventListener("click", function () {
      yes.disabled = true;
      document.getElementById("move-msg").textContent = "Moving...";
      FIT.moveLocalToAccount().then(function () { onChange(); renderSummary(); })
        .catch(function () { yes.disabled = false; document.getElementById("move-msg").textContent = "That didn’t work. Check your connection and try again."; });
    });
    var no = document.getElementById("move-no");
    if (no) no.addEventListener("click", function () { FIT.clearLocal(); renderSummary(); });

    var del = document.getElementById("delete-profile");
    if (!del) return;
    var box = document.getElementById("confirm-delete");
    del.addEventListener("click", function () { box.hidden = false; del.hidden = true; document.getElementById("confirm-yes").focus(); });
    document.getElementById("confirm-no").addEventListener("click", function () { box.hidden = true; del.hidden = false; del.focus(); });
    document.getElementById("confirm-yes").addEventListener("click", function () {
      var btn = document.getElementById("confirm-yes");
      btn.disabled = true;
      var job = FIT.signedIn() ? FIT.deleteAccountData() : Promise.resolve(FIT.clearLocal());
      job.then(function () {
        onChange();
        renderSummary();
        HJ.toast(FIT.signedIn() ? "Your data was deleted from your account." : "Old answers were deleted from this phone.");
      }).catch(function () {
        btn.disabled = false;
        document.getElementById("delete-msg").textContent = "That didn’t work. Check your connection and try again.";
      });
    });
  }

  // ---------- Sign in (email link) ----------
  // Sign in / Register. Google = one tap. Email = 6-digit code (Register creates the account,
  // Sign in only works for an email that already has an account).
  var signinMode = "signin";
  var GOOGLE_ICON = '<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>';

  function renderSignin(prefillEmail) {
    var root = document.getElementById("signin-body");
    if (FIT.signedIn()) {
      root.innerHTML = '<div class="help-card"><p>You’re signed in as <strong>' + esc(AUTH.email()) + "</strong>.</p>" +
        '<p><a class="btn" href="#profile">Go to my profile</a></p></div>';
      return;
    }
    if (!AUTH.available()) {
      root.innerHTML = '<div class="help-card"><p>Sign-in is not available right now. Check your connection and refresh.</p></div>';
      return;
    }
    var reg = signinMode === "register";
    root.innerHTML =
      '<div class="help-card">' +
        '<div class="auth-tabs" role="tablist">' +
          '<button type="button" role="tab" class="auth-tab' + (reg ? "" : " on") + '" aria-selected="' + !reg + '" data-mode="signin">Sign in</button>' +
          '<button type="button" role="tab" class="auth-tab' + (reg ? " on" : "") + '" aria-selected="' + reg + '" data-mode="register">Register</button>' +
        "</div>" +
        "<h3>" + (reg ? "Create your HanzeJobs account" : "Welcome back") + "</h3>" +
        '<button type="button" class="btn google-btn" id="google-btn">' + GOOGLE_ICON + "<span>Continue with Google</span></button>" +
        '<p class="auth-or"><span>or with your email</span></p>' +
        '<form id="signin-form" novalidate>' +
          '<label class="field-label" for="signin-email">Your email</label>' +
          '<input class="text-input" id="signin-email" type="email" inputmode="email" autocomplete="email" placeholder="name@gmail.com" required>' +
          '<p class="field-error" id="signin-error" hidden></p>' +
          '<button type="submit" class="btn outline" id="signin-send">' + (reg ? "Send activation code" : "Send sign-in code") + "</button>" +
        "</form>" +
        '<div id="signin-sent" hidden></div>' +
        '<p class="small">' + (reg ? "We email you a 6-digit code once to activate your account. After that you stay signed in on this phone."
          : "You stay signed in on this phone until you sign out. New here? Tap <strong>Register</strong>.") + "</p>" +
      "</div>";
    Array.prototype.forEach.call(root.querySelectorAll(".auth-tab"), function (t) {
      t.addEventListener("click", function () {
        var keep = document.getElementById("signin-email").value.trim();
        signinMode = t.getAttribute("data-mode");
        renderSignin(keep);
      });
    });
    var form = document.getElementById("signin-form");
    var input = document.getElementById("signin-email");
    var err = document.getElementById("signin-error");
    if (prefillEmail) input.value = prefillEmail;
    document.getElementById("google-btn").addEventListener("click", function () {
      var g = this;
      g.disabled = true;
      AUTH.googleSignIn().catch(function (e) { g.disabled = false; err.textContent = e.message; err.hidden = false; });
      setTimeout(function () { g.disabled = false; }, 8000);
    });
    input.addEventListener("input", function () { err.hidden = true; });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var email = input.value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { err.textContent = "Enter a valid email, like name@gmail.com."; err.hidden = false; return; }
      var send = document.getElementById("signin-send");
      var label = send.textContent;
      send.disabled = true;
      send.textContent = "Sending...";
      AUTH.sendLink(email, signinMode).then(function () {
        form.hidden = true;
        var sent = document.getElementById("signin-sent");
        sent.innerHTML = '<div class="box-green"><p><strong>Check your email.</strong> We sent a 6-digit ' + (reg ? "activation" : "sign-in") + " code to <strong>" + esc(email) + "</strong>.</p>" +
          "<p>If you don’t see it in a minute, check Spam or Promotions.</p></div>" +
          '<form id="code-form" novalidate>' +
            '<label class="field-label" for="signin-code">Code from the email</label>' +
            '<input class="text-input code-input" id="signin-code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="10" placeholder="123456" required>' +
            '<p class="field-error" id="code-error" hidden></p>' +
            '<button type="submit" class="btn" id="code-send">' + (reg ? "Activate my account" : "Sign in") + "</button>" +
          "</form>" +
          '<button type="button" class="link-btn" id="signin-again">Use a different email or send a new code</button>';
        sent.hidden = false;
        document.getElementById("signin-again").addEventListener("click", function () { renderSignin(email); });
        var codeForm = document.getElementById("code-form");
        var codeIn = document.getElementById("signin-code");
        var codeErr = document.getElementById("code-error");
        codeIn.focus();
        codeIn.addEventListener("input", function () { codeErr.hidden = true; });
        codeForm.addEventListener("submit", function (ev) {
          ev.preventDefault();
          var code = codeIn.value.replace(/\D/g, "");
          if (code.length < 6) { codeErr.textContent = "Type the 6-digit code from the email."; codeErr.hidden = false; return; }
          var btn = document.getElementById("code-send");
          var bl = btn.textContent;
          btn.disabled = true;
          btn.textContent = "Checking...";
          AUTH.verifyCode(email, code).then(function () {
            signinMode = "signin";
            location.hash = "#profile";
          }).catch(function (e3) {
            btn.disabled = false;
            btn.textContent = bl;
            codeErr.textContent = e3.message;
            codeErr.hidden = false;
          });
        });
      }).catch(function (e2) {
        send.disabled = false;
        send.textContent = label;
        if (e2.code === "no_account") {
          err.innerHTML = esc(e2.message) + ' <button type="button" class="link-btn" id="go-register">Register with this email</button>';
          err.hidden = false;
          document.getElementById("go-register").addEventListener("click", function () { signinMode = "register"; renderSignin(email); });
          return;
        }
        err.textContent = e2.message;
        err.hidden = false;
      });
    });
  }

  return {
    showStep: showStep,
    renderSummary: renderSummary,
    renderSignin: renderSignin,
    setOnChange: function (fn) { onChange = fn; }
  };
})();
