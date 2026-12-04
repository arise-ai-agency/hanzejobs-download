// Share a job: the phone's share sheet when it has one, else a small panel with WhatsApp and Copy link.
// The shared text has only the job's public details and its HanzeJobs link. Never any personal data.
var SHARE = (function () {
  var esc = HJ.esc;

  var ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="2.6"/><circle cx="6" cy="12" r="2.6"/><circle cx="18" cy="19" r="2.6"/><path d="M8.3 10.8l7.4-4.3M8.3 13.2l7.4 4.3"/></svg>';

  function jobLink(job) {
    var dir = location.origin + location.pathname.replace(/[^\/]*$/, "");
    return dir + "job.html?id=" + encodeURIComponent(job.id);
  }

  function deadlineLine(job) {
    var raw = HJ.txt(job.deadline);
    if (HJ.parseISO(raw)) return "Deadline: " + HJ.formatDate(raw);
    return HJ.deadlineInfo(job).text;
  }

  // Short job name, organisation, pay, deadline. The link is added separately.
  function shareText(job) {
    return HJ.shortTitle(job) + " – " + HJ.shortOrg(job) + "\n" +
      "Pay: " + HJ.payShort(job) + "\n" +
      deadlineLine(job) + "\n" +
      "Checked by HanzeJobs. Never pay anyone to apply.";
  }

  function button(job, withText) {
    return '<button type="button" class="save-btn share-btn' + (withText ? " with-text" : "") + '" data-share="' + esc(job.id) +
      '" aria-label="Share ' + esc(HJ.shortTitle(job)) + '">' + ICON +
      (withText ? '<span class="share-text">Share</span>' : "") + "</button>";
  }

  // ---------- Copy link ----------
  function copy(value) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(value).catch(function () { return oldCopy(value); });
    }
    return oldCopy(value);
  }
  function oldCopy(value) {
    return new Promise(function (resolve, reject) {
      var t = document.createElement("textarea");
      t.value = value;
      t.setAttribute("readonly", "");
      t.style.position = "fixed";
      t.style.opacity = "0";
      document.body.appendChild(t);
      t.select();
      var ok = false;
      try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
      document.body.removeChild(t);
      if (ok) resolve(); else reject(new Error("copy failed"));
    });
  }

  // ---------- Fallback panel ----------
  var lastFocus = null;

  function close() {
    var sheet = document.getElementById("share-sheet");
    if (!sheet) return;
    sheet.parentNode.removeChild(sheet);
    document.removeEventListener("keydown", onKey);
    if (lastFocus && lastFocus.focus) lastFocus.focus();
  }
  function onKey(e) { if (e.key === "Escape") close(); }

  function panel(job) {
    close();
    lastFocus = document.activeElement;
    var link = jobLink(job);
    var text = shareText(job);
    var wa = "https://wa.me/?text=" + encodeURIComponent(text + "\n" + link);
    var box = document.createElement("div");
    box.id = "share-sheet";
    box.className = "sheet-wrap";
    box.innerHTML =
      '<div class="sheet-backdrop" data-close></div>' +
      '<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="share-title">' +
        '<h2 id="share-title">Share this job</h2>' +
        '<p class="share-preview">' + esc(text).replace(/\n/g, "<br>") + "</p>" +
        '<div class="sheet-btns">' +
          '<a class="btn wa-btn" href="' + esc(wa) + '" target="_blank" rel="noopener noreferrer">WhatsApp</a>' +
          '<button type="button" class="btn outline" id="share-copy">Copy link</button>' +
        "</div>" +
        '<input class="text-input share-link" id="share-link" type="text" readonly value="' + esc(link) + '" aria-label="Job link" hidden>' +
        '<button type="button" class="link-btn" data-close>Close</button>' +
      "</div>";
    document.body.appendChild(box);
    Array.prototype.forEach.call(box.querySelectorAll("[data-close]"), function (el) { el.addEventListener("click", close); });
    box.querySelector(".wa-btn").addEventListener("click", function () { setTimeout(close, 300); });
    var copyBtn = document.getElementById("share-copy");
    copyBtn.addEventListener("click", function () {
      copy(link).then(function () {
        HJ.toast("Link copied. Paste it in a chat.");
        close();
      }).catch(function () {
        // Copy is blocked: show the link so it can be copied by hand.
        var input = document.getElementById("share-link");
        input.hidden = false;
        input.focus();
        input.select();
        copyBtn.textContent = "Select the link and copy it";
      });
    });
    document.addEventListener("keydown", onKey);
    box.querySelector(".wa-btn").focus();
  }

  // ---------- Share ----------
  function open(job) {
    if (!job) return;
    var data = { title: HJ.shortTitle(job) + " – HanzeJobs", text: shareText(job), url: jobLink(job) };
    var can = navigator.share && (!navigator.canShare || navigator.canShare(data));
    if (!can) { panel(job); return; }
    navigator.share(data).catch(function (e) {
      if (e && e.name === "AbortError") return; // the user closed the share sheet
      panel(job);
    });
  }

  return { button: button, open: open, text: shareText, link: jobLink };
})();
