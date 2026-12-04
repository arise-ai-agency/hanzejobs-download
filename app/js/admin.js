// Admin portal (#admin): approve or decline "I want Pro" requests.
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

  // Numbers card for the report: visits, returning users, Get Pro taps, requests, open jobs.
  function stat(n, label) {
    return '<div class="admin-stat"><strong>' + esc(String(n)) + "</strong><span>" + esc(label) + "</span></div>";
  }
  function numbersHtml(n, jobs) {
    if (!n) return "";
    return '<div class="admin-numbers"><h3>Numbers</h3><div class="admin-stats">' +
      stat(n.visitors_today, "visitors today") + stat(n.visitors_week, "visitors, last 7 days") +
      stat(n.visitors_total, "visitors in total") + stat(n.returned, "came back another day") +
      stat(n.pro_taps, "\u201cI want Pro\u201d taps") + stat(n.pro_tappers, "people who tapped it") +
      stat(n.req_pending + " / " + n.req_approved, "requests waiting / approved") +
      stat(n.accounts, "accounts") + (jobs != null ? stat(jobs, "open jobs in the app") : "") +
      "</div></div>";
  }
  function loadNumbers() {
    var nums = AUTH.client().rpc("admin_numbers").then(function (res) { return res.error ? null : res.data; }, function () { return null; });
    var jobs = HJ.loadJobs().then(function (d) {
      var a = Array.isArray(d) ? d : (d && d.jobs) || [];
      return a.filter(function (j) { return HJ.isVisible(j) && !HJ.isExpired(j); }).length;
    }, function () { return null; });
    return Promise.all([nums, jobs]).then(function (x) { return numbersHtml(x[0], x[1]); });
  }

  function load() {
    var r = root();
    if (!r) return;
    r.innerHTML = '<p class="count">Loading...</p>';
    var numbers = loadNumbers();
    AUTH.client().rpc("admin_list_pro_requests").then(function (res) {
      return numbers.then(function (h) { res.numbers = h; return res; });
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
      r.innerHTML = res.numbers +
        '<h3 class="admin-sub">Pro requests</h3>' +
        '<p class="count admin-count" role="status">' + waiting + " waiting</p>" +
        '<div class="row-btns admin-tools"><button type="button" class="btn outline small-btn" id="admin-refresh">Refresh</button></div>' +
        (list.length ? '<ul class="admin-list">' + list.map(row).join("") + "</ul>"
          : '<p class="empty">No Pro requests yet.</p>');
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
