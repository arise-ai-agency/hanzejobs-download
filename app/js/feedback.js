// "Tell us what you think": the 4 questions from the brief, answered once per phone.
// Anonymous: only the random device number used for visit counts. No name, no email.
(function () {
  "use strict";
  var DONE = "hj_feedback_done";
  var T = {
    en: { h: "Tell us what you think (30 seconds)", q1: "Did you trust the legit score?", q2: "Did you find at least 1 job you qualify for?", q3: "Where did you get stuck? (optional)",
      q4: "Would you pay 1,000 RWF/month for help applying (answers, CV, alerts)?", yes: "Yes", no: "No", unsure: "Not sure", maybe: "Maybe", send: "Send", thanks: "Thank you! Your answer helps us improve HanzeJobs.", err: "Not sent. Check your connection and try again.", need: "Please answer the first two questions." },
    rw: { h: "Tubwire icyo utekereza (amasegonda 30)", q1: "Wizeye amanota y'icyizere (legit score)?", q2: "Wabonye nibura akazi 1 ushobora gusaba?", q3: "Ni he wagize ikibazo? (si ngombwa)",
      q4: "Wakwishyura 1,000 RWF ku kwezi ngo ufashwe gusaba (ibisubizo, CV, kumenyeshwa)?", yes: "Yego", no: "Oya", unsure: "Simbizi neza", maybe: "Birashoboka", send: "Ohereza", thanks: "Urakoze! Igisubizo cyawe kidufasha kunoza HanzeJobs.", err: "Ntibyoherejwe. Reba interineti wongere ugerageze.", need: "Subiza nibura ibibazo bibiri bya mbere." },
    fr: { h: "Dites-nous ce que vous pensez (30 secondes)", q1: "Avez-vous fait confiance à la note de fiabilité ?", q2: "Avez-vous trouvé au moins 1 emploi qui vous correspond ?", q3: "Où avez-vous été bloqué ? (facultatif)",
      q4: "Paieriez-vous 1 000 RWF/mois pour de l'aide à postuler ?", yes: "Oui", no: "Non", unsure: "Pas sûr", maybe: "Peut-être", send: "Envoyer", thanks: "Merci ! Votre réponse nous aide à améliorer HanzeJobs.", err: "Non envoyé. Vérifiez votre connexion et réessayez.", need: "Répondez au moins aux deux premières questions." },
    sw: { h: "Tuambie unachofikiri (sekunde 30)", q1: "Uliamini alama ya uhalali?", q2: "Ulipata angalau kazi 1 unayostahili?", q3: "Ulikwama wapi? (hiari)",
      q4: "Ungelipa 1,000 RWF kwa mwezi kwa msaada wa kutuma maombi?", yes: "Ndiyo", no: "Hapana", unsure: "Sina uhakika", maybe: "Labda", send: "Tuma", thanks: "Asante! Jibu lako linatusaidia kuboresha HanzeJobs.", err: "Haikutumwa. Kagua muunganisho wako ujaribu tena.", need: "Tafadhali jibu maswali mawili ya kwanza." }
  };
  function L() { var l = window.HJ && HJ.lang ? HJ.lang() : "en"; return T[l] ? l : "en"; }
  function t() { return T[L()]; }
  function done() { try { return !!localStorage.getItem(DONE); } catch (e) { return false; } }
  function dev() { try { return localStorage.getItem("hj_device") || localStorage.getItem("hj_device_id") || "unknown"; } catch (e) { return "unknown"; } }
  function opts(name, list) {
    return '<div class="fb-opts" data-q="' + name + '">' + list.map(function (o) {
      return '<button type="button" class="opt" aria-pressed="false" data-v="' + o[0] + '">' + o[1] + "</button>"; }).join("") + "</div>";
  }
  function html() {
    var s = t();
    if (done()) return '<p class="fb-thanks">' + s.thanks + "</p>";
    return '<h3>' + s.h + "</h3>" +
      '<p class="fb-q">' + s.q1 + "</p>" + opts("trust", [["yes", s.yes], ["unsure", s.unsure], ["no", s.no]]) +
      '<p class="fb-q">' + s.q2 + "</p>" + opts("found", [["yes", s.yes], ["no", s.no]]) +
      '<p class="fb-q">' + s.q3 + '</p><textarea class="fb-stuck" maxlength="300" rows="2"></textarea>' +
      '<p class="fb-q">' + s.q4 + "</p>" + opts("pay", [["yes", s.yes], ["maybe", s.maybe], ["no", s.no]]) +
      '<p class="fb-err" hidden></p><button type="button" class="btn fb-send">' + s.send + "</button>";
  }
  function wire(card) {
    card.querySelectorAll(".fb-opts").forEach(function (g) {
      g.addEventListener("click", function (ev) {
        var b = ev.target.closest("button"); if (!b) return;
        g.querySelectorAll("button").forEach(function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
      });
    });
    var send = card.querySelector(".fb-send"); if (!send) return;
    send.addEventListener("click", function () {
      function v(q) { var b = card.querySelector('[data-q="' + q + '"] [aria-pressed="true"]'); return b ? b.getAttribute("data-v") : null; }
      var err = card.querySelector(".fb-err"), row = { device_id: dev().slice(0, 64), trust: v("trust"), found: v("found"), pay: v("pay"),
        stuck: (card.querySelector(".fb-stuck").value || "").trim().slice(0, 300) || null, lang: L() };
      if (!row.trust || !row.found) { err.textContent = t().need; err.hidden = false; return; }
      send.disabled = true;
      var c = window.AUTH && AUTH.client ? AUTH.client() : null;
      if (!c) { err.textContent = t().err; err.hidden = false; send.disabled = false; return; }
      c.from("feedback").insert(row).then(function (res) {
        if (res.error) { err.textContent = t().err; err.hidden = false; send.disabled = false; return; }
        try { localStorage.setItem(DONE, "1"); } catch (e) {}
        render();
      }, function () { err.textContent = t().err; err.hidden = false; send.disabled = false; });
    });
  }
  var cards = [];
  function render() { cards.forEach(function (c) { c.setAttribute("data-no-tr", ""); c.innerHTML = html(); wire(c); }); }
  function make(before, parent) {
    var c = document.createElement("section"); c.className = "card fb-card"; c.id = "feedback";
    if (before && before.parentNode) before.parentNode.insertBefore(c, before); else if (parent) parent.appendChild(c); else return;
    cards.push(c);
  }
  function start() {
    var closed = document.getElementById("closed-link");
    if (closed) make(closed);
    var detail = document.getElementById("detail");
    if (detail) make(null, detail.parentNode);
    render();
    window.addEventListener("hj:lang", render);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
