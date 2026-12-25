/* HanzeJobs language layer: English (source), Français, Kiswahili, Kinyarwanda.
   Translates every visible text, placeholder, aria-label and title on the page,
   including text added later, and switches instantly when the person picks a language. */
(function () {
  "use strict";
  var LANGS = [["en", "English"], ["fr", "Français"], ["sw", "Kiswahili"], ["rw", "Kinyarwanda"]];
  var CODES = LANGS.map(function (l) { return l[0]; });
  var dicts = {}, cur = "en", busy = false;
  var ATTRS = ["placeholder", "aria-label", "title"];
  var SKIP = { SCRIPT: 1, STYLE: 1, TEXTAREA: 1, INPUT: 1, OPTION: 0, CODE: 1 };

  function get() { try { var l = localStorage.getItem("hj_lang"); return CODES.indexOf(l) >= 0 ? l : "en"; } catch (e) { return "en"; } }
  function norm(s) { return s.replace(/\s+/g, " ").trim(); }

  function load(code) {
    if (code === "en" || dicts[code]) return Promise.resolve(dicts[code]);
    return fetch("data/i18n/" + code + ".json?v=12").then(function (r) { return r.json(); }).then(function (d) {
      d.re = (d.patterns || []).map(function (p) { return [new RegExp(p[0]), p[1]]; });
      dicts[code] = d; return d;
    }).catch(function () { return null; });
  }

  function tr(text, depth) {
    depth = depth || 0;
    var d = dicts[cur]; if (cur === "en" || !d) return null;
    var k = norm(text); if (!k) return null;
    if (d.exact[k] != null) return d.exact[k];
    for (var i = 0; i < d.re.length; i++) {
      var m = k.match(d.re[i][0]);
      if (m) return d.re[i][1].replace(/\{(\w+)\}/g, function (a, g) {
        var v = (m.groups && m.groups[g]) || ""; var x = depth < 2 ? tr(v, depth + 1) : null; return x == null ? v : x;
      });
    }
    return null;
  }

  function doText(n) {
    if (n.__en == null) n.__en = n.nodeValue;
    else if (n.nodeValue !== n.__tr) n.__en = n.nodeValue; // the app changed the text: new English source
    var src = n.__en, t = tr(src);
    var out = t == null ? src : src.match(/^\s*/)[0] + t + src.match(/\s*$/)[0];
    n.__tr = out;
    if (n.nodeValue !== out) n.nodeValue = out;
  }
  function doEl(el) {
    ATTRS.forEach(function (a) {
      if (!el.hasAttribute(a)) return;
      var key = "__en_" + a, v = el.getAttribute(a);
      if (el[key] == null || v !== el["__tr_" + a]) el[key] = v;
      var t = tr(el[key]); var out = t == null ? el[key] : t;
      el["__tr_" + a] = out; if (v !== out) el.setAttribute(a, out);
    });
  }
  function walk(root) {
    if (!root) return;
    if (root.nodeType === 3) { if (!skip(root.parentNode)) doText(root); return; }
    if (root.nodeType === 1 && (root.tagName === "INPUT" || root.tagName === "TEXTAREA") && !root.hasAttribute("data-no-tr")) doEl(root);
    if (root.nodeType !== 1 || skip(root)) return;
    doEl(root);
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode: function (n) {
        if (n.nodeType === 1 && (n.tagName === "INPUT" || n.tagName === "TEXTAREA")) { doEl(n); return NodeFilter.FILTER_REJECT; }
        return n.nodeType === 1 && skip(n) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
      }
    }), n;
    while ((n = w.nextNode())) { if (n.nodeType === 3) doText(n); else doEl(n); }
  }
  function skip(el) { return !el || el.nodeType !== 1 || SKIP[el.tagName] || (el.hasAttribute && el.hasAttribute("data-no-tr")); }

  function brand() {
    Array.prototype.forEach.call(document.querySelectorAll(".brand"), function (b) {
      var t = b.querySelector(".brand-sub");
      var name = cur !== "en" && dicts[cur] ? dicts[cur].brand.split(" · ")[1] : "";
      if (!t && name) { t = document.createElement("span"); t.className = "brand-sub"; t.setAttribute("data-no-tr", ""); b.appendChild(t); }
      if (t) { t.textContent = name; t.hidden = !name; }
    });
    document.documentElement.lang = cur;
  }
  function apply() { busy = true; try { walk(document.body); brand(); } finally { busy = false; } }

  function picker() {
    var row = document.querySelector(".top-row") || document.querySelector(".back-row"); if (!row || row.querySelector(".lang-wrap")) return;
    // Visible label shows only the short code (EN, FR, SW, RW); the real <select> sits on top, invisible,
    // so tapping it opens the full list of language names.
    var w = document.createElement("span");
    w.className = "lang-wrap"; w.setAttribute("data-no-tr", "");
    var label = document.createElement("span"); label.className = "lang-label"; label.setAttribute("aria-hidden", "true");
    var s = document.createElement("select");
    s.className = "lang-pick"; s.setAttribute("aria-label", "Language");
    s.innerHTML = LANGS.map(function (l) { return '<option value="' + l[0] + '">' + l[1] + "</option>"; }).join("");
    s.value = cur; label.textContent = "🌐 " + cur.toUpperCase() + " ▾";
    s.addEventListener("change", function () { if (window.HJ && HJ.setLang) HJ.setLang(s.value); else set(s.value); });
    w.appendChild(label); w.appendChild(s);
    var acct = row.querySelector(".acct"); row.insertBefore(w, acct || null);
  }
  function set(code) {
    cur = CODES.indexOf(code) >= 0 ? code : "en";
    load(cur).then(function () {
      apply();
      Array.prototype.forEach.call(document.querySelectorAll(".lang-pick"), function (s) { s.value = cur; });
      Array.prototype.forEach.call(document.querySelectorAll(".lang-label"), function (l) { l.textContent = "🌐 " + cur.toUpperCase() + " ▾"; });
    });
  }

  window.HJI18N = { langs: LANGS, codes: CODES, get: get, set: set, t: function (s) { var t = tr(s); return t == null ? s : t; } };

  function start() {
    cur = get(); picker();
    new MutationObserver(function (list) {
      if (busy || cur === "en") return;
      busy = true;
      try {
        list.forEach(function (m) {
          if (m.type === "characterData") { if (!skip(m.target.parentNode) && m.target.nodeValue !== m.target.__tr) doText(m.target); }
          else if (m.type === "attributes") { if (!skip(m.target) || m.target.tagName === "INPUT" || m.target.tagName === "TEXTAREA") doEl(m.target); }
          else Array.prototype.forEach.call(m.addedNodes, walk);
        });
      } finally { busy = false; }
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    window.addEventListener("hj:lang", function () { set(get()); });
    set(cur);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
