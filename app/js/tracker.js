// Application tracker on the job page (HanzeJobs Pro).
// Shown only for a SAVED job of a signed-in user. Pro users set a status
// (Interested -> Preparing -> Applied -> Interview -> Offer / Not selected) and a short note (max 200 characters).
// Free users see it locked, with a "Get Pro" link. Data: table "applications" (own rows only).
var TRACKER = (function () {
  var esc = HJ.esc;
  var job = null;
  var picked = null;

  function relayout() { window.dispatchEvent(new Event("resize")); }
  function box() { return document.getElementById("tracker"); }

  function block() {
    return '<section class="sec tracker" id="tracker" aria-labelledby="s-track" hidden></section>';
  }

  var HEAD = '<h2 id="s-track"><span class="emoji" aria-hidden="true">&#128203;</span>My application</h2>';

  function locked() {
    var app = FIT.getApp(job.id);
    return HEAD +
      '<div class="tracker-locked">' +
        "<p>&#128274; <strong>Track this application with Pro.</strong> Mark it " +
          FIT.STATUSES.map(function (s) { return s.label; }).join(", ").replace(/, ([^,]*)$/, " or $1") +
          ", and add a short note.</p>" +
        (app ? '<p class="small">Your last status: <span class="tag st st-' + esc(app.status) + '">' + esc(FIT.statusLabel(app.status)) + "</span></p>" : "") +
        '<p><a class="btn outline small-btn" href="index.html#pro" data-pro-src="tracker_get">Get Pro &middot; ' + (window.PRO ? PRO.PRICE : "5,000 RWF") + " / 3 months</a></p>" +
        '<p class="small">Applying is free. You never need Pro to apply.</p>' +
      "</div>";
  }

  function editor() {
    var app = FIT.getApp(job.id) || { status: null, note: "" };
    picked = app.status;
    return HEAD +
      '<p class="small tracker-q" id="track-q">Where are you with this job?</p>' +
      '<div class="st-opts" role="radiogroup" aria-labelledby="track-q">' +
        FIT.STATUSES.map(function (s) {
          return '<button type="button" class="st-opt" role="radio" aria-checked="' + (s.key === app.status) + '" data-st="' + s.key + '">' + esc(s.label) + "</button>";
        }).join("") +
      "</div>" +
      '<label class="field-label" for="track-note">Note <span class="small">(optional)</span></label>' +
      '<textarea class="text-input track-note" id="track-note" rows="2" maxlength="' + FIT.NOTE_MAX + '" placeholder="e.g. Sent CV on 2 Dec. Interview on Zoom, 10 Dec.">' + esc(app.note) + "</textarea>" +
      '<p class="small counter"><span id="track-count">' + app.note.length + "</span> / " + FIT.NOTE_MAX + "</p>" +
      '<p class="field-error" id="track-error" role="alert" hidden></p>' +
      '<div class="row-btns"><button type="button" class="btn small-btn" id="track-save">Save</button>' +
      (app.status ? '<button type="button" class="link-btn" id="track-clear">Remove status</button>' : "") + "</div>" +
      '<p class="small" id="track-msg" role="status"></p>';
  }

  function refresh() {
    var el = box();
    if (!el || !job) return;
    if (!FIT.signedIn() || !FIT.isSaved(job.id)) { el.hidden = true; el.innerHTML = ""; relayout(); return; }
    el.hidden = false;
    if (!FIT.isPro()) { el.innerHTML = locked(); relayout(); return; }
    el.innerHTML = editor();
    wire(el);
    relayout();
  }

  function wire(el) {
    var err = document.getElementById("track-error");
    var msg = document.getElementById("track-msg");
    var note = document.getElementById("track-note");
    Array.prototype.forEach.call(el.querySelectorAll("[data-st]"), function (b) {
      b.addEventListener("click", function () {
        picked = b.getAttribute("data-st");
        err.hidden = true;
        msg.textContent = "";
        Array.prototype.forEach.call(el.querySelectorAll("[data-st]"), function (o) { o.setAttribute("aria-checked", o === b ? "true" : "false"); });
      });
    });
    note.addEventListener("input", function () {
      document.getElementById("track-count").textContent = note.value.length;
      msg.textContent = "";
    });
    var save = document.getElementById("track-save");
    save.addEventListener("click", function () {
      if (!picked) { err.textContent = "Pick a status first."; err.hidden = false; return; }
      save.disabled = true;
      save.textContent = "Saving...";
      FIT.setApp(job.id, picked, note.value).then(function () {
        refresh();
        var m = document.getElementById("track-msg");
        if (m) m.textContent = "Saved. You see this status on your Saved jobs.";
      }).catch(function () {
        save.disabled = false;
        save.textContent = "Save";
        err.textContent = "Couldn’t save. Check your connection and try again.";
        err.hidden = false;
      });
    });
    var clear = document.getElementById("track-clear");
    if (clear) clear.addEventListener("click", function () {
      clear.disabled = true;
      FIT.clearApp(job.id).then(refresh).catch(function () {
        clear.disabled = false;
        err.textContent = "Couldn’t remove it. Check your connection and try again.";
        err.hidden = false;
      });
    });
  }

  function mount(j) { job = j; refresh(); }

  return { block: block, mount: mount, refresh: refresh };
})();
