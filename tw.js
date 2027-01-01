/* Tiny Wanderers – gedeeld script. ALLE cijfers worden hier berekend, zodat elke pagina dezelfde waarden toont. */
const TW = (() => {
  // ---- Instellingen ------------------------------------------------------
  const CONTACT_EMAIL = "tinywanderersproject@gmail.com"; // <- invullen: wordt getoond in de footer van elke pagina
  const API_URL = "https://script.google.com/macros/s/AKfycbwMqlQGELgZuozWQy-6qRqPqud45NBj3CZSc3jVqNtPVg0LsZVEvEN9-q6OfA1eF2dT/exec"; // de /exec-URL van je Apps Script-webapp (zie webapp.gs)
 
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
 
  // ---- Data laden (opgeschoond aangeleverd door de Apps Script-webapp) -----
  let rawCache;
  const raw = () => rawCache ??= fetch(API_URL).then(r => r.json()).then(d => { if (!d.wanderers) throw new Error(d.error || "Onverwachte respons"); return d; });
  const mapPoints = () => raw().then(d => d.kaart || []);   // anonieme punten voor de hoofdkaart
  let cache;
  function load() {
    return cache ??= raw().then(data => {
      const now = new Date();
      return data.wanderers.map(w => {
        const entries = w.entries.map(e => ({ ...e, date: parseDate(e.date), lat: e.lat ?? NaN, lon: e.lon ?? NaN }));
        const last = entries.at(-1), out = { ...w, entries, begin: parseDate(w.start) || entries[0]?.date || null };
        const end = (w.status === "verhuisd" && last?.date) ? last.date : now; // stopt met tellen als hij niet meer zwerft
        out.days = out.begin ? daysBetween(out.begin, end) : 0;
        out.badges = milestones(out);
        return out;
      }).sort((a, b) => a.code.localeCompare(b.code, "nl", { numeric: true }));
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
    if (!document.getElementById("site-footer")) document.body.insertAdjacentHTML("beforeend", `
      <footer id="site-footer"><p>Vragen, een beeldje kwijt of beheer je een minibieb? Mail <a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>.<br>
      <a href="/privacy">Privacy</a> · <a href="/donations">Doneren</a> · <a href="/gallery">Galerij</a></p></footer>`);
    document.getElementById("codeForm").addEventListener("submit", e => {
      e.preventDefault();
      const c = shortCode(document.getElementById("codeInput").value);
      if (!isCode(c)) return (document.getElementById("codeErr").hidden = false);
      location.href = "/object?code=" + encodeURIComponent(c);
    });
  }
 
  return { load, mapPoints, totals, header, esc, fmtDate, plural, shortCode, isCode, STATUS };
})();
 
