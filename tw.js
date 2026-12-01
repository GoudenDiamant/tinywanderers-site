/* Tiny Wanderers – gedeeld script. ALLE cijfers worden hier berekend, zodat elke pagina dezelfde waarden toont. */
const TW = (() => {
  // ---- Instellingen ------------------------------------------------------
  const SHEET_ID = "1hOh85pwC5XPk_brdeRLonqR1YYDOEadiHbaLAdaadmw";
  const TABS = { responses: "Formulierreacties 1", objects: "Objects" }; // exacte tabnamen controleren!
  const R = { ts: 0, code: 1, place: 2, date: 3, msg: 4, status: 5, lat: 6, lon: 7 }; // kolommen formulierreacties
  const O = { code: 0, name: 1, status: 2, start: 3, photo: 4 };                       // kolommen Objects
 
  // ---- Privacy -----------------------------------------------------------
  const TOON_PLAATS = false; // true = getypte plaats/adres van eerdere registraties tonen (alleen met toestemming van de plekhouders)
  // De huidige plek van een zwervend beeldje blijft altijd geheim; thuisverblijven worden nooit getoond.
 
  // ---- Hulpfuncties ------------------------------------------------------
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const shortCode = c => String(c || "").trim().toUpperCase().split("-").slice(0, 2).join("-"); // TW-001-KWJUP -> TW-001
  const isCode = c => /^TW-\d+$/.test(c);
  const cell = (row, i) => row.c[i]?.v ?? null;
 
  function parseDate(v) {
    if (v == null || v === "") return null;
    if (v instanceof Date) return v;
    const s = String(v).trim();
    let m = s.match(/^Date\((\d+),(\d+),(\d+)(?:,(\d+),(\d+),(\d+))?/);          // gviz: maand is 0-gebaseerd
    if (m) return new Date(+m[1], +m[2], +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0));
    if ((m = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})/))) return new Date(+m[3], +m[2] - 1, +m[1]); // dd-mm-jjjj
    if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return new Date(+m[1], +m[2] - 1, +m[3]);           // jjjj-mm-dd
    const d = new Date(s);
    return isNaN(d) ? null : d;
  }
  const fmtDate = d => d ? d.toLocaleDateString("nl-NL", { day: "numeric", month: "long", year: "numeric" }) : "Onbekend";
  const daysBetween = (a, b) => Math.max(0, Math.floor((b - a) / 864e5));
  const plural = (n, one, many) => `${n.toLocaleString("nl-NL")} ${n === 1 ? one : many}`;
 
  function km(a, b) {
    const t = x => x * Math.PI / 180, dLat = t(b.lat - a.lat), dLon = t(b.lon - a.lon);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(t(a.lat)) * Math.cos(t(b.lat)) * Math.sin(dLon / 2) ** 2;
    return 12742 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  }
 
  // Vermist telt op de site als verhuisd (zoals uitgelegd op de homepage).
  function normStatus(s) {
    s = String(s || "").toLowerCase();
    if (/zwer[fv]/.test(s)) return "zwerven";
    if (s.includes("logeer")) return "logeren";
    if (s.includes("verhuis") || s.includes("vermist")) return "verhuisd";
    return "onbekend";
  }
  const STATUS = {
    zwerven: { icon: "🌍", label: "Aan het zwerven" },
    logeren: { icon: "🏠", label: "Aan het logeren" },
    verhuisd: { icon: "🏡", label: "Verhuisd" },
    onbekend: { icon: "❔", label: "Onbekend" },
  };
 
  // ---- Mijlpalen ---------------------------------------------------------
  const MILESTONES = [
    { k: "reg", n: 2, i: "🎒", t: "Eerste reis" }, { k: "reg", n: 5, i: "📮", t: "5 registraties" }, { k: "reg", n: 10, i: "🌟", t: "10 registraties" },
    { k: "km", n: 10, i: "👟", t: "Eerste 10 km" }, { k: "km", n: 50, i: "🚲", t: "50 km gereisd" }, { k: "km", n: 100, i: "🚆", t: "100 km gereisd" }, { k: "km", n: 250, i: "✈️", t: "250 km gereisd" },
    { k: "days", n: 30, i: "🗓️", t: "30 dagen onderweg" }, { k: "days", n: 100, i: "🏅", t: "100 dagen onderweg" }, { k: "days", n: 365, i: "🎂", t: "Een jaar onderweg" },
    { k: "places", n: 5, i: "📍", t: "5 verschillende plekken" },
  ];
  function milestones(w) {
    const v = { km: w.km, days: w.days, reg: w.entries.length, places: w.places };
    const earned = MILESTONES.filter(m => v[m.k] >= m.n);
    const nk = MILESTONES.find(m => m.k === "km" && v.km < m.n);
    return { earned, nextKm: nk ? { t: nk.t, left: nk.n - v.km } : null };
  }
 
  // ---- Data laden --------------------------------------------------------
  async function fetchTab(name) {
    const url = `https://docs.google.com/spreadsheets/d/${SHEET_ID}/gviz/tq?tqx=out:json&sheet=${encodeURIComponent(name)}`;
    const text = await (await fetch(url)).text();
    const json = JSON.parse(text.slice(text.indexOf("(") + 1, text.lastIndexOf(")")));
    if (json.status === "error") throw new Error(`Tabblad "${name}": ${json.errors?.[0]?.detailed_message || "fout"}`);
    return json.table.rows || [];
  }
 
  let cache;
  function load() {
    return cache ??= Promise.all([fetchTab(TABS.responses), fetchTab(TABS.objects)]).then(([resp, objs]) => {
      const byCode = new Map();
      for (const o of objs) {
        const code = shortCode(cell(o, O.code));
        if (!isCode(code)) continue;
        byCode.set(code, { code, name: cell(o, O.name) || code, photo: cell(o, O.photo) || "", objStatus: cell(o, O.status), start: parseDate(cell(o, O.start)), entries: [] });
      }
      for (const r of resp) {
        const code = shortCode(cell(r, R.code));
        const w = byCode.get(code);              // onbekende codes worden genegeerd
        if (!w) continue;
        w.entries.push({
          ts: parseDate(cell(r, R.ts)), date: parseDate(cell(r, R.date)), place: cell(r, R.place) || "Onbekend",
          msg: cell(r, R.msg) || "", status: normStatus(cell(r, R.status)),
          lat: parseFloat(cell(r, R.lat)), lon: parseFloat(cell(r, R.lon)),
        });
      }
      const now = new Date(), list = [];
      for (const w of byCode.values()) {
        const t = e => (e.date || e.ts || 0).valueOf();
        w.entries.sort((a, b) => t(a) - t(b));           // één vaste volgorde voor alles
        const last = w.entries.at(-1);
        w.status = last ? last.status : normStatus(w.objStatus);
        w.entries.forEach((e, i) => {
          const huidig = i === w.entries.length - 1 && w.status === "zwerven";
          e.priv = e.status !== "zwerven" || huidig;
          e.shown = e.status !== "zwerven" ? "Bij iemand thuis" : huidig ? "Op dit moment een verrassing 🤫" : TOON_PLAATS ? e.place : `Plek ${i + 1}`;
        });
        w.begin = w.start || w.entries[0]?.date || w.entries[0]?.ts || null;
        const end = (w.status === "verhuisd" && last?.date) ? last.date : now; // stopt met tellen als hij niet meer zwerft
        w.days = w.begin ? daysBetween(w.begin, end) : 0;
        let dist = 0, prev = null;
        for (const e of w.entries) {
          if (!isFinite(e.lat) || !isFinite(e.lon)) continue; // ontbrekende coördinaten: sla over, maar brug naar laatst bekende
          if (prev) dist += km(prev, e);
          prev = e;
        }
        w.km = Math.round(dist);
        w.places = new Set(w.entries.filter(e => e.status === "zwerven").map(e => e.place.trim().toLowerCase())).size;
        w.badges = milestones(w);
        list.push(w);
      }
      list.sort((a, b) => a.code.localeCompare(b.code, "nl", { numeric: true }));
      return list;
    });
  }
 
  function totals(list) {
    const far = list.reduce((m, w) => (w.km > (m?.km ?? -1) ? w : m), null);
    return {
      wanderers: list.length,
      roaming: list.filter(w => w.status === "zwerven").length,
      registrations: list.reduce((s, w) => s + w.entries.length, 0),
      km: list.reduce((s, w) => s + w.km, 0),
      farthest: far && far.km > 0 ? far : null,
    };
  }
 
  // ---- Gedeelde header ---------------------------------------------------
  function header(active) {
    const link = (h, t) => `<a href="${h}"${active === h ? ' aria-current="page"' : ""}>${t}</a>`;
    document.getElementById("site-header").innerHTML = `
      <nav aria-label="Hoofdmenu">${link("/", "Home")}${link("/track", "Registreer je vondst")}${link("/gallery", "Galerij")}${link("/donations", "Donaties")}</nav>
      <form class="search" id="codeForm" role="search">
        <label for="codeInput" class="hint">Vul de code in die op je Tiny Wanderer staat</label>
        <div class="row"><input id="codeInput" placeholder="Bijv. TW-001" autocomplete="off" autocapitalize="characters" enterkeyhint="search"><button>Zoek</button></div>
        <p id="codeErr" class="err" role="alert" hidden>Gebruik een code die begint met TW- en een nummer, bijv. TW-001.</p>
      </form>`;
    document.getElementById("codeForm").addEventListener("submit", e => {
      e.preventDefault();
      const c = shortCode(document.getElementById("codeInput").value);
      if (!isCode(c)) return (document.getElementById("codeErr").hidden = false);
      location.href = "/object?code=" + encodeURIComponent(c);
    });
  }
 
  return { load, totals, header, esc, fmtDate, plural, shortCode, isCode, STATUS };
})();
 
