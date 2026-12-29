// "Check an ad": looks for common scam signs in a pasted job ad, message or link.
// It runs only in this browser, with simple rules (no AI). Nothing the user pastes is sent or saved.
// The rules and word lists are in data/scam-rules.json, so they are easy to update.
// Official websites come from data/jobs.json (each checked job's link) plus "organisations" in the rules.
var SCAMCHECK = (function () {
  // ---------- Small helpers ----------
  function txt(v) { return v == null ? "" : String(v).trim(); }

  function fill(s, values) {
    return String(s || "").replace(/\{(\w+)\}/g, function (all, k) { return values[k] != null ? values[k] : all; });
  }

  function re(src, flags) {
    try { return new RegExp(src, flags || "gi"); } catch (e) { return null; } // a bad pattern is skipped, never breaks the page
  }

  // Edit distance between two short words (for names spelled slightly wrong).
  function lev(a, b) {
    if (a === b) return 0;
    var prev = [], cur, i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      cur = [i];
      for (j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a.charAt(i - 1) === b.charAt(j - 1) ? 0 : 1));
      }
      prev = cur;
    }
    return prev[b.length];
  }

  // Close to a name but not the same: 1 letter off for short names, 2 for long ones.
  function nearName(word, name) {
    if (word === name || name.length < 5) return false;
    if (Math.abs(word.length - name.length) > 2) return false;
    return lev(word, name) <= (name.length >= 10 ? 2 : 1);
  }

  function hostIs(host, domain) {
    return host === domain || host.slice(-(domain.length + 1)) === "." + domain;
  }

  function baseDomain(host, twoPart) {
    var parts = host.split(".");
    if (parts.length <= 2) return host;
    var last2 = parts.slice(-2).join(".");
    return (twoPart || []).indexOf(last2) !== -1 ? parts.slice(-3).join(".") : last2;
  }

  function parseUrl(s) {
    try {
      var u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : "http://" + s);
      if (!/^https?:$/.test(u.protocol)) return null;
      var host = u.hostname.toLowerCase().replace(/\.$/, "").replace(/^www\./, "");
      if (!host) return null;
      return { host: host, path: u.pathname || "/", user: !!(u.username || u.password), protocol: u.protocol };
    } catch (e) { return null; }
  }

  // ---------- Official sites: built once from the rules + data/jobs.json ----------
  var SHOWN = ["pass", "pass_with_condition", "portal"]; // only jobs that passed our checks

  function buildIndex(rules, jobs) {
    var official = [];
    var two = rules.two_part_tlds || [];
    var shared = rules.shared_hosts || {};
    var boards = rules.job_boards || [];

    function addEntry(domain, path, exact, name) {
      var dup = official.some(function (o) { return o.domain === domain && o.path === path; });
      if (!dup) official.push({ domain: domain, path: path, exact: exact, name: name });
    }

    (rules.organisations || []).forEach(function (o) {
      (o.domains || []).forEach(function (d) {
        var i = d.indexOf("/");
        if (i === -1) addEntry(d.toLowerCase(), "", false, o.name);
        else addEntry(d.slice(0, i).toLowerCase(), d.slice(i), true, o.name);
      });
    });

    (jobs || []).forEach(function (j) {
      if (!j || SHOWN.indexOf(j.status) === -1) return;
      var u = parseUrl(txt(j.url));
      if (!u) return;
      if (boards.some(function (b) { return hostIs(u.host, b); })) return; // a job board is not the employer's site
      var name = txt(j.org_short) || txt(j.org);
      var base = baseDomain(u.host, two);
      if (Object.prototype.hasOwnProperty.call(shared, base)) {
        // Shared hosting (e.g. Workday): only this exact host and the employer's own path count.
        var segs = u.path.split("/").filter(Boolean).slice(0, shared[base]);
        addEntry(u.host, segs.length ? "/" + segs.join("/") : "", true, name);
      } else {
        addEntry(base, "", false, name);
      }
    });

    var orgs = (rules.organisations || []).map(function (o) {
      var res = (o.aliases || [o.name]).map(function (a) {
        var esc = a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
        var caps = a === a.toUpperCase(); // "UN", "WHO": match only in capitals
        return re("\\b" + esc + "\\b", caps ? "g" : "gi");
      }).filter(Boolean);
      return { name: o.name, res: res };
    });

    return { official: official, orgs: orgs, boards: boards };
  }

  function officialFor(index, host, path) {
    for (var i = 0; i < index.official.length; i++) {
      var o = index.official[i];
      var hostOk = o.exact ? host === o.domain : hostIs(host, o.domain);
      if (!hostOk) continue;
      if (!o.path) return o;
      var p = path.toLowerCase(), want = o.path.toLowerCase();
      if (p === want || p.indexOf(want + "/") === 0) return o;
    }
    return null;
  }

  function hostListed(host, list) {
    for (var i = 0; i < (list || []).length; i++) {
      var item = list[i];
      if (item.indexOf("/") !== -1) continue;
      if (hostIs(host, item)) return item;
    }
    return null;
  }

  // ---------- Finding things in the text ----------
  var EMAIL_RE = /[a-z0-9._%+-]+@([a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,})/gi;

  function compiled(rules) {
    if (rules._c) return rules._c;
    var tlds = (rules.bare_tlds || ["com", "org", "net"]).join("|");
    rules._c = {
      rules: (rules.rules || []).map(function (r) {
        return { r: r, res: (r.patterns || []).map(function (p) { return re(p); }).filter(Boolean) };
      }),
      before: re((rules.negation || {}).before || "\\b(no|not|never)\\b", "i"),
      after: re((rules.negation || {}).after || "^$", "i"),
      link: re("(?:https?:\\/\\/[^\\s<>\"']+|\\bwww\\.[^\\s<>\"']+|\\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+(?:" + tlds + ")\\b(?:\\/[^\\s<>\"']*)?)"),
      chat: re(rules.chat_words || "\\bwhats\\s?app\\b", "i"),
      noExp: re((rules.salary || {}).no_experience_pattern || "\\bno experience\\b", "i")
    };
    return rules._c;
  }

  // "No fee", "free of charge", "the employer covers the visa fee": not a request for money.
  function negated(text, start, end, c) {
    var before = text.slice(Math.max(0, start - 40), start);
    var cut = Math.max(before.lastIndexOf("."), before.lastIndexOf("!"), before.lastIndexOf("?"), before.lastIndexOf("\n"));
    if (cut !== -1) before = before.slice(cut + 1);
    var after = text.slice(end, end + 40);
    return !!((c.before && c.before.test(before)) || (c.after && c.after.test(after)));
  }

  function firstHit(text, item, c) {
    for (var i = 0; i < item.res.length; i++) {
      var rx = item.res[i];
      rx.lastIndex = 0;
      var m;
      while ((m = rx.exec(text))) {
        if (!m[0]) { rx.lastIndex++; continue; }
        if (item.r.negatable && negated(text, m.index, m.index + m[0].length, c)) continue;
        var hit = m[0].replace(/\s+/g, " ").trim();
        return hit.length > 50 ? hit.slice(0, 47) + "..." : hit;
      }
    }
    return null;
  }

  function findLinks(text, c) {
    var out = [];
    c.link.lastIndex = 0;
    var m;
    while ((m = c.link.exec(text))) {
      var raw = m[0].replace(/[.,;:!?)\]}'"]+$/, "");
      var u = parseUrl(raw);
      if (u) { u.raw = raw; u.http = /^http:\/\//i.test(raw); out.push(u); }
    }
    return out;
  }

  // Money amounts, turned into US dollars a month (roughly), to spot pay that is far too high.
  function monthlyUsd(text, rules) {
    var s = rules.salary || {};
    var rates = s.to_usd || {};
    var cur = "(us\\$|\\$|usd|€|eur|euros?|£|gbp|aed|qar|sar|rwf|frw|dollars?)";
    var num = "(\\d{1,3}(?:[,. ]\\d{3})+|\\d+(?:\\.\\d+)?)(\\s?k\\b)?";
    var rx = re(cur + "\\s?" + num + "|" + num + "\\s?" + cur);
    var best = 0, m;
    while (rx && (m = rx.exec(text))) {
      // Groups: 1 currency, 2 number, 3 "k" (like "$4k") | 4 number, 5 "k", 6 currency (like "4000 USD")
      var c = (m[1] || m[6] || "").toLowerCase();
      var n = m[2] || m[4], k = m[3] || m[5];
      if (!n) continue;
      if (m.index > 0 && /[a-z]/i.test(text.charAt(m.index - 1)) && /^[a-z]/i.test(m[0])) continue; // "trained 5" is not AED
      var value = /[,. ]\d{3}$/.test(n) && !/\.\d{1,2}$/.test(n) ? Number(n.replace(/[,. ]/g, "")) : Number(n.replace(/,/g, ""));
      if (k) value *= 1000;
      var rate = rates[c] != null ? rates[c] : null;
      if (rate == null || !isFinite(value)) continue;
      var after = text.slice(m.index + m[0].length, m.index + m[0].length + 25).toLowerCase();
      var mult = 1;
      if (/^\s*(\/|per|a|an|each)?\s*(hour|hr)\b|^\s*hourly/.test(after)) mult = 160;
      else if (/^\s*(\/|per|a|each)?\s*day\b|^\s*daily/.test(after)) mult = 22;
      else if (/^\s*(\/|per|a|each)?\s*week\b|^\s*weekly/.test(after)) mult = 4.3;
      else if (/^\s*(\/|per|a|each)?\s*(year|annum)\b|^\s*(yearly|annual)/.test(after)) mult = 1 / 12;
      best = Math.max(best, value * rate * mult);
    }
    return Math.round(best);
  }

  // ---------- The check ----------
  function analyse(text, rules, index) {
    var c = compiled(rules);
    var msg = rules.messages || {};
    var raw = String(text || "");
    var reasons = [], good = [], seen = {};

    function add(id, level, words) {
      if (seen[id]) return;
      seen[id] = true;
      reasons.push({ id: id, level: level, text: words });
    }
    function addGood(key, words) {
      if (seen["good:" + key]) return;
      seen["good:" + key] = true;
      good.push(words);
    }

    // 1. Word rules (money, documents, promises, pressure)
    c.rules.forEach(function (item) {
      var hit = firstHit(raw, item, c);
      if (hit) add(item.r.id, item.r.level, fill(item.r.reason, { match: hit }));
    });
    // A deposit or a money transfer is already a "pay" sign: don't list the same thing three times.
    if (seen.pay_fee || seen.pay_deposit || seen.pay_channel) {
      reasons = reasons.filter(function (r) { return r.id !== "fee_word"; });
    }
    if (seen.docs_before_interview) reasons = reasons.filter(function (r) { return r.id !== "docs_early"; });

    // 2. Organisations named in the ad
    // ("United Arab Emirates" is a country, not the airline Emirates.)
    var ign = re(rules.org_text_ignore || "united\\s+arab\\s+emirates");
    var forNames = ign ? raw.replace(ign, " ") : raw;
    var named = index.orgs.filter(function (o) {
      return o.res.some(function (rx) { rx.lastIndex = 0; return rx.test(forNames); });
    }).map(function (o) { return o.name; });

    // 3. Email addresses (full links are taken out first: "https://un.org@bad.com" is a link, not an email)
    var FULL_LINK = /https?:\/\/[^\s<>"']+/gi;
    var fullLinks = raw.match(FULL_LINK) || [];
    var rest = raw.replace(FULL_LINK, " ");
    var emails = [];
    rest.replace(EMAIL_RE, function (m, dom) { emails.push({ email: m, domain: dom.toLowerCase() }); return m; });
    var free = (rules.free_email_domains || []);
    var ownEmail = false;
    emails.forEach(function (e) {
      if (free.indexOf(e.domain) !== -1) {
        if (named.length) add("free_email_org", "danger", fill(msg.free_email_org, { email: e.email, org: named[0] }));
        else add("free_email", "careful", fill(msg.free_email, { email: e.email }));
        return;
      }
      ownEmail = true;
      var o = officialFor(index, e.domain, "/");
      if (o) addGood("mail:" + o.name, fill(msg.good_email, { email: e.email, name: o.name }));
      else checkName(e.domain);
    });

    // 4. Links
    var links = findLinks(fullLinks.join(" ") + " " + rest.replace(EMAIL_RE, " "), c);
    var websites = [];   // links that are not chat apps
    var unknown = [];    // websites that are not official and not a known job board
    var anyOfficial = false;

    function checkName(host) {
      var labels = host.split(".").slice(0, -1);
      var words = [];
      labels.forEach(function (l) { words.push(l.replace(/-/g, "")); l.split("-").forEach(function (p) { words.push(p); }); });
      for (var i = 0; i < (rules.lookalike_names || []).length; i++) {
        var name = rules.lookalike_names[i];
        var org = prettyName(name, rules);
        for (var j = 0; j < words.length; j++) {
          var w = words[j];
          if (!w) continue;
          if (w === name || (w.length > name.length && w.indexOf(name) !== -1)) {
            add("name_in_domain", "careful", fill(msg.name_in_domain, { host: host, name: org }));
            return true;
          }
          if (nearName(w, name)) {
            add("lookalike_domain", "danger", fill(msg.lookalike_domain, { host: host, name: org }));
            return true;
          }
        }
      }
      return false;
    }

    links.forEach(function (u) {
      if (u.user) { add("userinfo", "danger", fill(msg.userinfo, { host: u.host })); }
      if (hostListed(u.host, rules.chat_hosts)) return; // WhatsApp / Telegram link: counted below
      websites.push(u);
      if (/^\d{1,3}(\.\d{1,3}){3}$/.test(u.host) || u.host.charAt(0) === "[") { add("ip", "danger", fill(msg.ip, { host: u.host })); return; }
      if (u.host.indexOf("xn--") !== -1) add("punycode", "careful", fill(msg.punycode, { host: u.host }));
      var short = hostListed(u.host, rules.shorteners);
      if (short) { add("shortener", "careful", fill(msg.shortener, { host: short })); return; }
      var isForm = (rules.form_hosts || []).some(function (f) {
        var i = f.indexOf("/");
        return i === -1 ? hostIs(u.host, f) : (u.host === f.slice(0, i) && u.path.indexOf(f.slice(i)) === 0);
      });
      if (isForm) { add("form", "careful", fill(msg.form, { host: u.host })); return; }

      var o = officialFor(index, u.host, u.path);
      if (o) { anyOfficial = true; addGood("site:" + o.name, fill(msg.good_official, { name: o.name, host: u.host })); return; }
      var board = hostListed(u.host, index.boards);
      if (board) { addGood("board:" + board, fill(msg.good_board, { host: board })); return; }

      unknown.push(u);
      if (u.http) add("http", "careful", fill(msg.http, { host: u.host }));
      var tld = u.host.split(".").pop();
      if ((rules.risky_tlds || []).indexOf(tld) !== -1) add("risky_tld", "careful", fill(msg.risky_tld, { host: u.host, tld: tld }));
      checkName(u.host);
    });

    // The ad names a big employer, but its link goes somewhere else.
    if (named.length && unknown.length && !anyOfficial && !seen.name_in_domain && !seen.lookalike_domain) {
      add("org_link_mismatch", "careful", fill(msg.org_link_mismatch, { org: named[0], host: unknown[0].host }));
    }

    // 5. Only WhatsApp / Telegram to contact
    var chatLink = links.some(function (u) { return !!hostListed(u.host, rules.chat_hosts); });
    if ((chatLink || (c.chat && c.chat.test(raw))) && !websites.length && !ownEmail) {
      add("chat_only", "careful", msg.chat_only);
    }

    // 6. Names spelled slightly wrong ("Emirats", "UNlCEF", "Qatar Airwais")
    var words = raw.match(/[A-Za-z0-9]+/g) || [];
    var ignore = rules.lookalike_ignore || [];
    var candidates = words.map(function (w) { return { key: w.toLowerCase(), shown: w }; });
    for (var i = 0; i + 1 < words.length; i++) {
      candidates.push({ key: (words[i] + words[i + 1]).toLowerCase(), shown: words[i] + " " + words[i + 1] });
    }
    (rules.lookalike_names || []).some(function (name) {
      for (var k = 0; k < candidates.length; k++) {
        var w = candidates[k].key;
        if (ignore.indexOf(w) !== -1 || (rules.lookalike_names || []).indexOf(w) !== -1) continue;
        if (nearName(w, name)) {
          add("lookalike_name", "danger", fill(msg.lookalike_name, { word: candidates[k].shown, name: prettyName(name, rules) }));
          return true;
        }
      }
      return false;
    });

    // 7. Pay far too high
    var s = rules.salary || {};
    var usd = monthlyUsd(raw, rules);
    if (usd) {
      var nice = usd.toLocaleString ? usd.toLocaleString("en-US") : String(usd);
      if (c.noExp && c.noExp.test(raw) && usd >= (s.no_experience_usd_month || 3500)) {
        add("salary", "careful", fill(s.reason_no_experience, { usd: nice }));
      } else if (usd >= (s.very_high_usd_month || 10000)) {
        add("salary", "careful", fill(s.reason_very_high, { usd: nice }));
      }
    }

    // ---------- Result level ----------
    var danger = reasons.filter(function (r) { return r.level === "danger"; }).length;
    var careful = reasons.length - danger;
    var level = danger || careful >= (rules.careful_count_for_danger || 3) ? "danger" : careful ? "careful" : "clear";
    reasons.sort(function (a, b) { return (a.level === "danger" ? 0 : 1) - (b.level === "danger" ? 0 : 1); });
    return { level: level, reasons: reasons, good: good, links: links.length, emails: emails.length };
  }

  // "qatarairways" -> "Qatar Airways" (from the organisations list), else the word with a capital.
  function prettyName(key, rules) {
    var orgs = rules.organisations || [];
    for (var i = 0; i < orgs.length; i++) {
      var flat = orgs[i].name.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (flat === key) return orgs[i].name;
    }
    return key.charAt(0).toUpperCase() + key.slice(1);
  }

  var api = { analyse: analyse, buildIndex: buildIndex, parseUrl: parseUrl };
  if (typeof module !== "undefined" && module.exports) module.exports = api; // for testing with node
  if (typeof document === "undefined") return api;

  // ---------- The page (index.html#check) ----------
  function initPage() {
    var view = document.getElementById("view-check");
    if (!view || !window.HJ) return;
    var esc = HJ.esc;
    var $ = function (id) { return document.getElementById(id); };
    var input = $("check-text"), run = $("check-run"), clear = $("check-clear"), out = $("check-result"), err = $("check-error");
    if (!input || !run || !out) return;

    // Rules and official sites load once. Only these two app files are fetched; the pasted text never leaves the phone.
    var data = null;
    function load() {
      if (data) return data;
      data = Promise.all([
        fetch("data/scam-rules.json", { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error("rules " + r.status); return r.json(); }),
        fetch("data/jobs.json", { cache: "no-cache" }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
      ]).then(function (res) {
        var jobs = res[1] && Array.isArray(res[1].jobs) ? res[1].jobs : Array.isArray(res[1]) ? res[1] : [];
        return { rules: res[0], index: buildIndex(res[0], jobs) };
      });
      data.catch(function () { data = null; }); // try again next time
      return data;
    }

    // English / Kinyarwanda. The rule texts are switched in place (the compiled rules point at the same objects).
    function code() { var l = HJ.lang ? HJ.lang() : "en"; return T[l] ? l : "en"; }
    function rw() { return code() !== "en"; } // any non-English language
    function applyLang(rules) {
      var k = code();
      (rules.rules || []).forEach(function (r) {
        if (!r.reason_en) r.reason_en = r.reason;
        r.reason = r["reason_" + k] || r.reason_en;
      });
      if (!rules.messages_en) rules.messages_en = rules.messages;
      rules.messages = rules["messages_" + k] || rules.messages_en;
      var s = rules.salary || {};
      ["reason_no_experience", "reason_very_high"].forEach(function (key) {
        if (!s[key + "_en"]) s[key + "_en"] = s[key];
        s[key] = s[key + "_" + k] || s[key + "_en"];
      });
    }
    var T = {
      en: { found: "What we found", danger: "Danger: ", warn: "Warning: ", good: "Good to know",
        tip: "Tip: paste the full ad or message for a better check.", todo: "What to do now",
        todoList: [
          "<strong>Never pay</strong> anyone to apply or to get a job. Not for a visa, a medical test, training or &ldquo;processing&rdquo;.",
          "Do not send your passport, ID or bank details to anyone you have not checked.",
          "Find the same job on the employer's own website. If it is not there, it is probably not real.",
          "Ask someone you trust (family, a teacher, a friend who works abroad) before you reply.",
          "<strong>Report the ad:</strong> use &ldquo;Report&rdquo; in WhatsApp, Facebook or the website where you saw it. " +
            "If you lost money or someone puts pressure on you, call the Rwanda Investigation Bureau (RIB) on 166 (free)."],
        see: "See checked jobs on HanzeJobs",
        note: "This check uses simple rules. It cannot catch every scam, and a warning does not always mean an ad is fake.",
        empty: "Paste a job ad, a message or a link first.", run: "Check it", running: "Checking...",
        fail: "The check could not load. Check your connection and refresh the page." },
      rw: { found: "Ibyo twabonye", danger: "Akaga: ", warn: "Icyitonderwa: ", good: "Byiza kumenya",
        tip: "Inama: shyiramo itangazo ryose cyangwa ubutumwa bwose kugira ngo isuzuma rirusheho kuba ryiza.", todo: "Icyo wakora ubu",
        todoList: [
          "<strong>Ntuzigere wishyura</strong> umuntu ngo usabe cyangwa ubone akazi. Haba kuri viza, isuzuma ry'ubuzima, amahugurwa cyangwa &ldquo;processing&rdquo;.",
          "Ntiwohereze pasiporo, indangamuntu cyangwa amakuru ya banki ku muntu utagenzuye.",
          "Shaka ako kazi ku rubuga rw'umukoresha ubwe. Niba katariho, birashoboka ko atari ak'ukuri.",
          "Baza umuntu wizera (umuryango, umwarimu, inshuti ikorera mu mahanga) mbere yo gusubiza.",
          "<strong>Tanga raporo y'iri tangazo:</strong> koresha &ldquo;Report&rdquo; kuri WhatsApp, Facebook cyangwa urubuga waribonyeho. " +
            "Niba wahombye amafaranga cyangwa hari ugushyiraho igitutu, hamagara Urwego rw'Igihugu rw'Ubugenzacyaha (RIB) kuri 166 (ku buntu)."],
        see: "Reba akazi kagenzuwe kuri HanzeJobs",
        note: "Iri suzuma rikoresha amabwiriza yoroheje. Ntirishobora gufata ubutekamutwe bwose, kandi umuburo ntusobanura buri gihe ko itangazo ari irihimbano.",
        empty: "Banza ushyiremo itangazo, ubutumwa cyangwa link.", run: "Genzura", running: "Biragenzurwa...",
        fail: "Isuzuma ntiryashoboye gufunguka. Reba interineti yawe hanyuma wongere ufungure urupapuro." }
    };
    T.fr = { found: "Ce que nous avons trouvé", danger: "Danger : ", warn: "Attention : ", good: "Bon à savoir",
        tip: "Astuce : collez l'annonce ou le message en entier pour une meilleure vérification.", todo: "Que faire maintenant",
        todoList: [
          "<strong>Ne payez jamais</strong> personne pour postuler ou obtenir un emploi. Ni pour un visa, un examen médical, une formation ou un &laquo; traitement &raquo;.",
          "N'envoyez pas votre passeport, votre pièce d'identité ou vos coordonnées bancaires à quelqu'un que vous n'avez pas vérifié.",
          "Cherchez le même emploi sur le site de l'employeur. S'il n'y est pas, il n'est probablement pas réel.",
          "Demandez à quelqu'un de confiance (famille, enseignant, ami qui travaille à l'étranger) avant de répondre.",
          "<strong>Signalez l'annonce :</strong> utilisez &laquo; Signaler &raquo; sur WhatsApp, Facebook ou le site où vous l'avez vue. " +
            "Si vous avez perdu de l'argent ou si quelqu'un vous met la pression, appelez le RIB (Rwanda Investigation Bureau) au 166 (gratuit)."],
        see: "Voir les emplois vérifiés sur HanzeJobs",
        note: "Cette vérification utilise des règles simples. Elle ne peut pas détecter toutes les arnaques, et un avertissement ne veut pas toujours dire qu'une annonce est fausse.",
        empty: "Collez d'abord une annonce, un message ou un lien.", run: "Vérifier", running: "Vérification...",
        fail: "La vérification n'a pas pu se charger. Vérifiez votre connexion et actualisez la page.",
        notText: "Ceci ne ressemble pas à une annonce. Collez le texte complet de l'annonce, du message ou le lien." };
    T.sw = { found: "Tulichopata", danger: "Hatari: ", warn: "Tahadhari: ", good: "Vizuri kujua",
        tip: "Dokezo: bandika tangazo au ujumbe wote kwa ukaguzi bora.", todo: "Cha kufanya sasa",
        todoList: [
          "<strong>Usilipe kamwe</strong> mtu yeyote ili kutuma maombi au kupata kazi. Si kwa viza, uchunguzi wa afya, mafunzo au &ldquo;usindikaji&rdquo;.",
          "Usitume pasipoti, kitambulisho au taarifa za benki kwa mtu ambaye hujamkagua.",
          "Tafuta kazi hiyo hiyo kwenye tovuti ya mwajiri mwenyewe. Isipokuwepo, huenda si halisi.",
          "Muulize mtu unayemwamini (familia, mwalimu, rafiki anayefanya kazi nje) kabla ya kujibu.",
          "<strong>Ripoti tangazo:</strong> tumia &ldquo;Report&rdquo; kwenye WhatsApp, Facebook au tovuti ulipoliona. " +
            "Ukipoteza pesa au mtu akikushinikiza, piga simu RIB (Rwanda Investigation Bureau) kwa 166 (bure)."],
        see: "Ona kazi zilizokaguliwa kwenye HanzeJobs",
        note: "Ukaguzi huu unatumia kanuni rahisi. Hauwezi kugundua kila utapeli, na onyo halimaanishi kila mara kwamba tangazo ni la uongo.",
        empty: "Bandika kwanza tangazo, ujumbe au kiungo.", run: "Kagua", running: "Inakagua...",
        fail: "Ukaguzi haukuweza kupakia. Kagua muunganisho wako na upakie ukurasa upya.",
        notText: "Hii haionekani kama tangazo. Bandika maandishi yote ya tangazo, ujumbe au kiungo." };
    T.en.notText = "This does not look like an ad. Paste the full text of the ad, the message or the link.";
    T.rw.notText = "Ibi ntibisa n'itangazo. Shyiramo inyandiko yose y'itangazo, ubutumwa cyangwa link.";
    LEVELS_FR = {
      danger: { title: "Danger", lead: "Nous avons trouvé de forts signes d'arnaque. Ne payez rien. N'envoyez pas votre passeport, votre pièce d'identité ou vos coordonnées bancaires." },
      careful: { title: "Prudence", lead: "Nous avons trouvé quelques signes d'alerte. Vérifiez bien l'annonce avant de répondre ou d'envoyer quoi que ce soit." },
      clear: { title: "Aucun signe d'alerte trouvé", lead: "Nous n'avons pas trouvé de signes d'arnaque courants. Postulez quand même uniquement sur le site de l'employeur." }
    };
    LEVELS_SW = {
      danger: { title: "Hatari", lead: "Tumepata dalili kubwa za utapeli. Usilipe chochote. Usitume pasipoti, kitambulisho au taarifa za benki." },
      careful: { title: "Kuwa mwangalifu", lead: "Tumepata dalili kadhaa za onyo. Kagua tangazo kwa makini kabla ya kujibu au kutuma chochote." },
      clear: { title: "Hakuna dalili za onyo", lead: "Hatukupata dalili za kawaida za utapeli. Hata hivyo, tuma maombi kwenye tovuti ya mwajiri pekee." }
    };
    function t() { return T[code()]; }
    var LEVELS_FR, LEVELS_SW;
    var LEVELS_RW = {
      danger: { title: "Akaga", lead: "Twabonye ibimenyetso bikomeye by'ubutekamutwe. Ntiwishyure ikintu na kimwe. Ntiwohereze pasiporo, indangamuntu cyangwa amakuru ya banki." },
      careful: { title: "Witonde", lead: "Twabonye ibimenyetso bimwe biteye impungenge. Banza ugenzure neza itangazo mbere yo gusubiza cyangwa kohereza ikintu." },
      clear: { title: "Nta kimenyetso kibi twabonye", lead: "Ntitwabonye ibimenyetso bisanzwe by'ubutekamutwe. Ariko saba akazi gusa ku rubuga rw'umukoresha ubwe." }
    };

    var LEVELS = {
      danger: { cls: "danger", ico: "&#9940;", title: "Danger",
        lead: "We found strong scam signs. Do not pay anything. Do not send your passport, ID or bank details." },
      careful: { cls: "careful", ico: "&#9888;&#65039;", title: "Be careful",
        lead: "We found some warning signs. Check the ad carefully before you reply or send anything." },
      clear: { cls: "clear", ico: "&#10003;", title: "No warning signs found",
        lead: "We did not find common scam signs. Still apply only on the employer's own website." }
    };

    function contact() {
      var mail = window.HJ_CONFIG && HJ_CONFIG.contactEmail;
      if (mail && code() === "rw") return ' Ushobora no <a href="mailto:' + esc(mail) + '?subject=Scam%20ad%20report">kubimenyesha HanzeJobs</a>.';
      return mail ? ' You can also <a href="mailto:' + esc(mail) + '?subject=Scam%20ad%20report">tell HanzeJobs</a>.' : "";
    }

    function render(result, shortText) {
      var L = LEVELS[result.level];
      var LL = { rw: LEVELS_RW, fr: LEVELS_FR, sw: LEVELS_SW }[code()];
      if (LL) L = { cls: L.cls, ico: L.ico, title: LL[result.level].title, lead: LL[result.level].lead };
      var X = t();
      var html =
        '<div class="verdict ' + L.cls + '" role="status">' +
          '<span class="v-ico" aria-hidden="true">' + L.ico + "</span>" +
          "<div><h2>" + esc(L.title) + "</h2><p>" + esc(L.lead) + "</p></div>" +
        "</div>";

      if (result.reasons.length) {
        html += '<div class="help-card"><h3>' + X.found + '</h3><ul class="found">' +
          result.reasons.map(function (r) {
            return '<li class="' + r.level + '"><span class="dot" aria-hidden="true"></span><span><strong>' +
              (r.level === "danger" ? X.danger : X.warn) + "</strong>" + esc(r.text) + "</span></li>";
          }).join("") + "</ul></div>";
      }
      if (result.good.length) {
        html += '<div class="help-card"><h3>' + X.good + '</h3><ul class="found good">' +
          result.good.map(function (g) { return '<li><span class="dot" aria-hidden="true"></span><span>' + esc(g) + "</span></li>"; }).join("") +
          "</ul></div>";
      }
      if (result.level === "clear" && shortText) {
        html += '<p class="small">' + X.tip + "</p>";
      }

      html +=
        '<div class="help-card alert"><h3>' + X.todo + "</h3><ul>" +
          X.todoList.map(function (li, i) { return "<li>" + li + (i === X.todoList.length - 1 ? contact() : "") + "</li>"; }).join("") +
        "</ul>" +
        '<p><a class="btn outline small-btn" href="#jobs">' + X.see + "</a></p></div>" +
        '<p class="small">' + X.note + "</p>";

      out.innerHTML = html;
      out.hidden = false;
      var v = out.querySelector(".verdict");
      if (v && v.scrollIntoView) v.scrollIntoView({ behavior: "smooth", block: "start" });
      window.dispatchEvent(new Event("resize"));
    }

    run.addEventListener("click", function () {
      var text = input.value.trim();
      err.hidden = true;
      if (!text) { err.textContent = t().empty; err.hidden = false; input.focus(); return; }
      // Random letters (e.g. "fdjhfbcjdv") are not an ad: say so instead of "no warning signs".
      var words = text.split(/\s+/).filter(function (w) { return /[a-z\u00c0-\u024f]{2,}/i.test(w); });
      var vowels = (text.match(/[aeiouy\u00e0-\u00fc]/gi) || []).length / Math.max(1, (text.match(/[a-z\u00c0-\u024f]/gi) || []).length);
      // It must also look like a job offer: at least one job word, a link, an email or a phone number.
      var JOBWORDS = /\b(jobs?|work|working|worker|hiring|hire|vacanc|position|salary|salaries|pay|paid|wage|apply|application|interview|recruit|employ|employer|employment|visa|contract|internship|intern|training|offer|abroad|overseas|company|agency|fee|fees|deposit|passport|cv|resume|dubai|qatar|canada|europe|usd|aed|rwf|eur|\$|akazi|umushahara|gukora|isaba|gusaba|amafaranga|ikigo|kazi|mshahara|ajira|kampuni|emploi|travail|salaire|poste|recrutement|stage)/i;
      var looksLikeAd = /https?:\/\/|www\.|@|\+?\d[\d\s-]{7,}/i.test(text) || JOBWORDS.test(text);
      if (!looksLikeAd || (!/https?:\/\/|www\.|@/i.test(text) && (words.length < 4 || vowels < 0.2))) {
        out.innerHTML = ""; out.hidden = true;
        err.textContent = t().notText; err.hidden = false; input.focus(); return;
      }
      run.disabled = true;
      run.textContent = t().running;
      if (window.COUNT && COUNT.event) COUNT.event("scam_check", null, null);
      load().then(function (d) {
        applyLang(d.rules);
        var result = analyse(text, d.rules, d.index);
        render(result, !result.links && text.split(/\s+/).length < 8);
      }).catch(function () {
        err.textContent = t().fail;
        err.hidden = false;
      }).then(function () {
        run.disabled = false;
        run.textContent = t().run;
      });
    });

    if (clear) clear.addEventListener("click", function () {
      input.value = "";
      out.innerHTML = "";
      out.hidden = true;
      err.hidden = true;
      input.focus();
    });

    // Language switch above the box (same choice as the "I'm stuck" helper).
    var sw = document.getElementById("check-lang");
    function drawSwitch() { if (sw && HJ.langSwitch) { sw.innerHTML = HJ.langSwitch(); HJ.wireLang(sw); } run.textContent = t().run; }
    drawSwitch();
    window.addEventListener("hj:lang", function () {
      drawSwitch();
      if (!out.hidden && input.value.trim()) run.click(); // show the result again in the new language
    });

    load(); // get the rules ready in the background
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initPage);
  else initPage();
  return api;
})();
