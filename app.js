/* VTC Command Center – MR + E-com fill rate (SAMBC) TV dashboard. 100% client-side. */
(() => {
  "use strict";

  /* ================= config ================= */
  const LS_KEY = "vtc_cc_data_v2";
  const TARGET = 95, AMBER = 90;
  const CHANNELS = ["MR", "Blinkit", "Other E-com"];
  const ROTATE_MS = 30000, REFRESH_MS = 15 * 60000;
  const MON = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  const PAGES = [
    { id: "summary", tab: "Summary", title: "MR + E-COM COMMAND CENTER" },
    { id: "channel", tab: "Channel", title: "CHANNEL WISE MR & E-COM SAMBC %" },
    { id: "customers", tab: "Customers", title: "CUSTOMER WISE SAMBC %" },
    { id: "categories", tab: "Categories", title: "CATEGORY WISE FILL RATE (CFR %)" },
    { id: "reasons", tab: "Loss reasons", title: "SAMBC LOSS REASONS · ACCOUNT WISE" },
    { id: "openpo", tab: "Open PO expiry", title: "OPEN PO & EXPIRY CLOCK" },
    { id: "trucks", tab: "Hub trucks", title: "HUB TRUCK LOADING · LIVE" },
  ];
  // fixed reason-code list → owner (P&G = blue, VTC / customer = orange)
  const REASONS = [
    { code: "Open PO", owner: "VTC", match: /open\s*po|not\s*supplied|pending/i },
    { code: "Allocation issue", owner: "P&G", match: /alloc/i },
    { code: "Conversion delay", owner: "VTC", match: /conver/i },
    { code: "Demand spike", owner: "VTC", match: /spike|dem[an]+d|dimnad/i },
    { code: "OOS", owner: "VTC", match: /^oos$|out\s*of\s*stock|stock\s*out/i },
    { code: "AO Exclusive", owner: "P&G", match: /\bao\b|exclusive/i },
    { code: "In-transit delay", owner: "VTC", match: /transit/i },
    { code: "Margin issue", owner: "VTC", match: /margin/i },
    { code: "Appointment issue", owner: "VTC", match: /appoint|slot/i },
    { code: "Price mismatch", owner: "VTC", match: /price|mrp|rate/i },
    { code: "Expiry / shelf life", owner: "VTC", match: /shelf|expir/i },
  ];

  const state = { data: null, page: 0, month: null, filter: { channel: null, customer: null }, rotate: null, source: "published" };
  const charts = [];
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  /* ================= formatting ================= */
  const fP = (p) => p == null || isNaN(p) ? "—" : (Math.abs(p - Math.round(p)) < 0.05 ? Math.round(p) : p.toFixed(1)) + "%";
  const fN = (n) => n == null || isNaN(n) ? "—" : Math.round(n).toLocaleString("en-IN");
  const fINR = (v) => v == null || isNaN(v) ? "—" : v >= 1e7 ? `₹${(v / 1e7).toFixed(2)} Cr` : v >= 1e5 ? `₹${(v / 1e5).toFixed(1)} L` : `₹${fN(v)}`;
  const status = (p) => p == null ? null : p >= TARGET ? "on" : p >= AMBER ? "watch" : "alert";
  const sTxt = { on: "ON TARGET", watch: "WATCH", alert: "BELOW 90%" };
  const sCol = { on: "var(--on)", watch: "var(--watch)", alert: "var(--alert)" };
  const badge = (p) => { const s = status(p); return s ? `<span class="badge ${s}">${sTxt[s]}</span>` : "—"; };
  const ownerOf = (reason) => (REASONS.find((r) => r.code === reason) || {}).owner || "VTC";
  const canonReason = (s) => { s = String(s || "").trim(); if (!s) return ""; const r = REASONS.find((x) => x.match.test(s)); return r ? r.code : s.replace(/\s+/g, " ").replace(/^./, (c) => c.toUpperCase()); };
  const monthLabel = (k) => { const [y, m] = k.split("-"); return `${MON[+m - 1]}-${y.slice(2)}`; };
  const pad = (n) => String(n).padStart(2, "0");

  /* ================= parsing helpers ================= */
  function toDate(v) {
    if (v == null || v === "") return null;
    if (v instanceof Date) return isNaN(v) ? null : v;
    if (typeof v === "number" && v > 20000 && v < 80000) return new Date(Math.round((v - 25569) * 864e5));
    const s = String(v).trim();
    let m = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})/); // dd-mm-yyyy (India)
    if (m) { let y = +m[3]; if (y < 100) y += 2000; return new Date(y, +m[2] - 1, +m[1]); }
    m = s.match(/^(\d{1,2})[-\s]([A-Za-z]{3})[a-z]*[-\s](\d{2,4})/); // 13-Nov-2026
    if (m) { const mi = MON.findIndex((x) => x.toLowerCase() === m[2].toLowerCase()); let y = +m[3]; if (y < 100) y += 2000; if (mi >= 0) return new Date(y, mi, +m[1]); }
    const d = new Date(s); return isNaN(d) ? null : d;
  }
  function monthKey(v) {
    if (v == null || v === "") return null;
    if (typeof v === "string") {
      const s = v.trim();
      let m = s.match(/^([A-Za-z]{3})[a-z]*[\s\-\/'.,]*(\d{2,4})$/);
      if (m) { const mi = MON.findIndex((x) => x.toLowerCase() === m[1].toLowerCase()); let y = +m[2]; if (y < 100) y += 2000; if (mi >= 0) return `${y}-${pad(mi + 1)}`; }
      m = s.match(/^(\d{4})[-\/.](\d{1,2})$/); if (m) return `${m[1]}-${pad(m[2])}`;
    }
    const d = toDate(v); return d ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}` : null;
  }
  const num = (v) => { if (v == null || v === "") return null; if (typeof v === "number") return v; const n = parseFloat(String(v).replace(/[₹,\s]/g, "")); return isNaN(n) ? null : n; };
  function pct(v) { if (v == null || v === "") return null; const s = String(v); const n = num(s.replace("%", "")); if (n == null) return null; return s.includes("%") ? n : n <= 2 ? n * 100 : n; }
  const norm = (h) => String(h).toLowerCase().replace(/[^a-z0-9]/g, "");
  const A = {
    month: ["month", "period"], level: ["level", "rowtype"],
    customer: ["customer", "customername", "account", "accountname", "name", "party", "partyname"],
    channel: ["channel"], branch: ["branch", "hub", "location"],
    po: ["pono", "ponumber", "po", "purchaseorder", "purchaseorderno"], line: ["line", "lineno", "poline"],
    poDate: ["podate", "orderdate"], expiry: ["expiry", "expirydate", "poexpiry", "poexpirydate", "validtill"], appt: ["appointmentdate", "appointment", "apptdate"],
    article: ["article", "articleean", "ean", "sku", "articlecode", "skucode", "material"], subbrand: ["subbrandform", "subbrand", "brandform", "brand"], category: ["category", "cat"],
    poQty: ["poqty", "orderqty", "orderedqty", "poquantity", "qtyordered"], sup: ["qtysupplied", "suppliedqty", "supplied", "fulfilledqty", "dispatchedqty", "invoicedqty"],
    rlp: ["rlp", "rate", "unitprice"], value: ["povalue", "value", "linevalue"], reason: ["reasoncode", "reason", "shortreason", "lossreason", "reasonforshort"], owner: ["owner", "reasonowner"],
    sambc: ["sambc", "sambcpct", "sambc%", "fulfilmentpct", "fillrate", "pct"],
    truck: ["truck", "truckno", "vehicle", "vehicleno"], dock: ["dock", "dockno"], person: ["dloidss", "dlo", "idss", "loader"], slot: ["slot", "time", "slottime"], tstatus: ["status", "truckstatus"],
  };
  function mapCols(headers) {
    const map = {};
    headers.forEach((h) => { const n = norm(h); for (const [k, l] of Object.entries(A)) if (!map[k] && l.includes(n)) { map[k] = h; break; } });
    return map;
  }
  function canonChannel(c) {
    const n = norm(c || ""); if (!n) return "";
    if (n === "mr" || n.includes("modern")) return "MR";
    if (n.includes("blinkit")) return "Blinkit";
    if (n.includes("ecom") || n.includes("commerce") || n.includes("other")) return "Other E-com";
    return String(c).trim();
  }
  const g = (r, map, k) => map[k] ? r[map[k]] : undefined;

  /* ================= ingest ================= */
  function sheetKind(map) {
    if (map.truck || map.dock) return "trucks";
    if (map.article || map.po || map.subbrand || (map.poQty && map.sup && (map.reason || map.expiry))) return "lines";
    if (map.customer && (map.sambc || map.poQty)) return "summary";
    return null;
  }
  function ingestLines(rows, map) {
    const byM = {}; let skipped = 0;
    rows.forEach((r) => {
      const mk = monthKey(g(r, map, "month")) || monthKey(g(r, map, "poDate"));
      const cust = String(g(r, map, "customer") ?? "").trim();
      const q = num(g(r, map, "poQty")), s = num(g(r, map, "sup")) ?? 0;
      if (!mk || !cust || !q) { skipped++; return; }
      (byM[mk] ||= []).push({ cust, ch: canonChannel(g(r, map, "channel")), po: String(g(r, map, "po") ?? "").trim(), q, s: Math.min(s, q * 10),
        exp: toDate(g(r, map, "expiry")), cat: String(g(r, map, "category") ?? "").trim() || "Uncategorised", sb: String(g(r, map, "subbrand") ?? "").trim() || "—",
        art: String(g(r, map, "article") ?? "").trim(), val: num(g(r, map, "value")), rlp: num(g(r, map, "rlp")),
        reason: canonReason(g(r, map, "reason")), owner: String(g(r, map, "owner") ?? "").trim() });
    });
    const out = {};
    for (const [m, L] of Object.entries(byM)) {
      const cm = new Map(), catm = new Map(), rs = new Map(), pom = new Map();
      let ordered = 0, supplied = 0, openValue = 0, openLines = 0, naV = 0, naL = 0;
      const pos = new Set();
      L.forEach((x) => {
        ordered += x.q; supplied += Math.min(x.s, x.q); pos.add(x.po);
        const c = cm.get(x.cust) || { name: x.cust, channel: x.ch, po: 0, sup: 0 }; c.po += x.q; c.sup += Math.min(x.s, x.q); if (x.ch) c.channel = x.ch; cm.set(x.cust, c);
        const ck = x.cat + "|" + x.sb; const cc = catm.get(ck) || { category: x.cat, subbrand: x.sb, po: 0, sup: 0, skus: new Map() }; cc.po += x.q; cc.sup += Math.min(x.s, x.q);
        if (x.s < x.q && x.art) { const sk = cc.skus.get(x.art) || { article: x.art, short: 0, reasons: new Set() }; sk.short += x.q - x.s; if (x.reason) sk.reasons.add(x.reason); cc.skus.set(x.art, sk); }
        catm.set(ck, cc);
        const short = Math.max(0, x.q - x.s);
        if (short > 0) {
          const reason = x.reason || (x.s === 0 ? "Open PO" : "Reason not captured");
          const k = x.ch + "|" + x.cust + "|" + reason; const o = rs.get(k) || { channel: x.ch, customer: x.cust, reason, units: 0, owner: x.owner || "" }; o.units += short; rs.set(k, o);
          const v = x.val != null ? x.val * (short / x.q) : x.rlp != null ? x.rlp * short : 0;
          openValue += v; openLines++;
          if (reason === "Allocation issue") { naV += v; naL++; }
          if (x.po) { const p = pom.get(x.po) || { po: x.po, customer: x.cust, channel: x.ch, lines: 0, openQty: 0, value: 0, expiry: null }; p.lines++; p.openQty += short; p.value += v; if (x.exp) p.expiry = x.exp.toISOString(); pom.set(x.po, p); }
        }
      });
      out[m] = { sample: false, fromLines: true, customers: [...cm.values()],
        kpis: { ordered, supplied, openValue, openLines, noAllocValue: naV, noAllocLines: naL, pos: pos.size, lines: L.length },
        reasons: [...rs.values()],
        categories: [...catm.values()].map((c) => ({ ...c, skus: [...c.skus.values()].sort((a, b) => b.short - a.short).slice(0, 10).map((s) => ({ ...s, reasons: [...s.reasons] })) })),
        openPOs: [...pom.values()] };
    }
    return { months: out, skipped };
  }
  function ingestSummary(rows, map) {
    const out = {}; let skipped = 0;
    rows.forEach((r) => {
      const mk = monthKey(g(r, map, "month")); let name = String(g(r, map, "customer") ?? "").trim();
      if (!mk || !name) { skipped++; return; }
      const lvl = norm(g(r, map, "level") || ""); const q = num(g(r, map, "poQty")), s = num(g(r, map, "sup")); let p = pct(g(r, map, "sambc"));
      if (p == null && q) p = ((s ?? 0) / q) * 100;
      if (p == null) { skipped++; return; }
      const M = (out[mk] ||= { customers: [], channels: {}, total: null });
      if (lvl.startsWith("tot") || /^grand\s*total$/i.test(name)) M.total = p;
      else if (lvl.startsWith("chan")) M.channels[canonChannel(name)] = p;
      else M.customers.push(q ? { name, channel: canonChannel(g(r, map, "channel")), po: q, sup: s ?? 0 } : { name, channel: canonChannel(g(r, map, "channel")), pct: p });
    });
    return { months: out, skipped };
  }
  function ingestTrucks(rows, map) {
    return { sample: false, rows: rows.filter((r) => g(r, map, "truck")).map((r) => ({ truck: String(g(r, map, "truck")), hub: String(g(r, map, "branch") ?? ""), customer: String(g(r, map, "customer") ?? ""),
      dock: String(g(r, map, "dock") ?? ""), person: String(g(r, map, "person") ?? ""), slot: (() => { const v = g(r, map, "slot"); if (typeof v === "number" && v < 1) { const mins = Math.round(v * 1440); return `${pad(Math.floor(mins / 60))}:${pad(mins % 60)}`; } return String(v ?? ""); })(),
      status: String(g(r, map, "tstatus") ?? "WAITING").toUpperCase() })) };
  }

  /* ================= data access ================= */
  const D = () => state.data;
  const months = () => Object.keys(D().months).sort();
  const M = (m = state.month) => D().months[m] || {};
  const prevMonth = (m = state.month) => { const a = months(); return a[a.indexOf(m) - 1]; };
  function customers(m = state.month) {
    return (M(m).customers || []).map((c) => ({ ...c, pct: c.po ? (c.sup / c.po) * 100 : c.pct, short: c.po ? c.po - c.sup : null }));
  }
  function agg(list) {
    if (!list.length) return null;
    if (list.every((c) => c.po)) { const po = list.reduce((a, c) => a + c.po, 0); return (list.reduce((a, c) => a + c.sup, 0) / po) * 100; }
    return list.reduce((a, c) => a + c.pct, 0) / list.length;
  }
  const chanVal = (ch, m = state.month) => { const o = (M(m).channels || {})[ch]; return o != null ? o : agg(customers(m).filter((c) => c.channel === ch)); };
  const custVal = (n, m = state.month) => { const c = customers(m).find((x) => x.name === n); return c ? c.pct : null; };
  function totalVal(m = state.month) {
    const mm = M(m); if (mm.total != null) return mm.total;
    if (mm.kpis?.ordered) return (mm.kpis.supplied / mm.kpis.ordered) * 100;
    return agg(customers(m));
  }
  function kpis(m = state.month) {
    const k = { ...(M(m).kpis || {}) }; const cs = customers(m).filter((c) => c.po);
    if (k.ordered == null && cs.length) { k.ordered = cs.reduce((a, c) => a + c.po, 0); k.supplied = cs.reduce((a, c) => a + c.sup, 0); }
    return k;
  }
  const channelsList = (m = state.month) => { const s = new Set(CHANNELS); customers(m).forEach((c) => c.channel && s.add(c.channel)); return [...s].filter((c) => chanVal(c, m) != null || CHANNELS.includes(c)); };
  function asOf(m = state.month) {
    const fixed = D().asOf?.[m]; if (fixed) return new Date(fixed);
    const now = new Date(); const [y, mo] = m.split("-").map(Number); const end = new Date(y, mo, 0, 23, 59);
    return now < end ? now : end;
  }
  function reasons(m = state.month) {
    return (M(m).reasons || []).map((r) => ({ ...r, owner: r.owner && /p\s*&?\s*g/i.test(r.owner) ? "P&G" : r.owner ? "VTC" : ownerOf(r.reason) }));
  }
  function openPOs(m = state.month) {
    const t = asOf(m).getTime();
    return (M(m).openPOs || []).map((p) => ({ ...p, hrs: p.expiry ? (new Date(p.expiry).getTime() - t) / 36e5 : null }));
  }
  function openSummary(m = state.month) {
    const s = M(m).openSummary; if (s) return s;
    const L = openPOs(m); const ex = L.filter((p) => p.hrs != null && p.hrs < 0), live = L.filter((p) => !(p.hrs != null && p.hrs < 0));
    const sum = (a) => a.reduce((x, p) => x + p.value, 0);
    return { open: L.length, openValue: sum(L), expired: ex.length, expiredValue: sum(ex), live: live.length, liveValue: sum(live) };
  }

  /* ================= small renderers ================= */
  const kpi = (lbl, val, note = "", cls = "") => `<div class="kpi"><div class="lbl">${lbl}</div><div class="val ${cls}">${val}</div><div class="note">${note || "&nbsp;"}</div></div>`;
  const card = (title, body, extra = "") => `<section class="card"><div class="card-head"><h2>${title}</h2>${extra}</div>${body}</section>`;
  function hbar(rows, { max, target, click } = {}) {
    const mx = max ?? Math.max(1, ...rows.map((r) => r.v));
    return `<div class="hb">${rows.map((r, i) => `<div class="hb-row ${click ? "click" : ""}" ${r.key ? `data-key="${esc(r.key)}"` : ""} style="animation-delay:${i * 70}ms">
      <div class="hb-top"><b>${r.label}</b><span>${r.right}</span></div>
      <div class="hb-bar"><i class="${r.cls || ""}" data-w="${Math.max(0, Math.min(100, (r.v / mx) * 100))}" style="${r.col ? `background:${r.col}` : ""}"></i>${target ? `<span class="tgt" style="left:${(target / mx) * 100}%"></span>` : ""}</div></div>`).join("")}</div>`;
  }
  function spark(vals) {
    const v = vals.filter((x) => x != null); if (v.length < 2) return "";
    const W = 84, H = 26, mn = Math.min(...v) - 2, mx = Math.max(...v) + 2;
    const pts = vals.map((x, i) => x == null ? null : [(i / (vals.length - 1)) * (W - 4) + 2, H - 3 - ((x - mn) / (mx - mn || 1)) * (H - 6)]).filter(Boolean);
    const col = v.at(-1) >= v[0] ? "#4fd69c" : "#e5534b";
    return `<svg class="spark" viewBox="0 0 ${W} ${H}"><path stroke="${col}" d="M${pts.map((p) => p.map((n) => n.toFixed(1)).join(",")).join(" L")}"/><circle cx="${pts.at(-1)[0]}" cy="${pts.at(-1)[1]}" r="2.6" fill="${col}"/></svg>`;
  }
  function trend(cur, prev) {
    if (cur == null || prev == null) return `<span class="trend flat">—</span>`;
    const d = cur - prev, t = Math.abs(d) < 0.05 ? "0" : (Math.abs(d - Math.round(d)) < 0.05 ? Math.round(d) : d.toFixed(1));
    return d > 0.05 ? `<span class="trend up">+${t} pts ▲</span>` : d < -0.05 ? `<span class="trend down">${t} pts ▼</span>` : `<span class="trend flat">0 ▬</span>`;
  }
  const sampleFlag = (m = state.month) => M(m).sample ? `<span class="sample-flag">SAMPLE DATA</span>` : "";
  const last3 = () => { const a = months(), i = a.indexOf(state.month); return a.slice(Math.max(0, i - 2), i + 1); };

  /* ================= pages ================= */
  function pageSummary() {
    const m = state.month, k = kpis(m), tot = totalVal(m), os = openPOs(m);
    const exp48 = os.filter((p) => p.hrs != null && p.hrs >= 0 && p.hrs < 48);
    const chs = channelsList(m).map((c) => ({ c, p: chanVal(c, m) })).filter((x) => x.p != null);
    const worst = customers(m).filter((c) => c.pct != null).sort((a, b) => a.pct - b.pct).slice(0, 5);
    const rs = reasons(m), lost = rs.reduce((a, r) => a + r.units, 0);
    const byR = groupSum(rs, (r) => r.reason).slice(0, 6);
    const short = k.ordered != null ? k.ordered - k.supplied : null;
    return `<section class="kpis k5">
      ${kpi("SAMBC % (target 95%)", `<span data-count="${tot ?? ""}" data-dec="1">${fP(tot)}</span>${badge(tot)}`, tot != null ? `${fP(TARGET - tot).replace("%", "")} pts below 95% target`.replace(/^-.*$/, "On / above target") : "")}
      ${kpi("Units short", fN(short), k.ordered ? `${fN(k.ordered)} ordered · ${fN(k.supplied)} supplied` : "")}
      ${kpi("Open PO value", fINR(k.openValue), k.openLines ? `${fN(k.openLines)} lines not supplied` : "")}
      ${kpi("P&G no-allocation", `<span style="color:#8cbcff">${fINR(k.noAllocValue)}</span>`, k.noAllocLines ? `${fN(k.noAllocLines)} line${k.noAllocLines === 1 ? "" : "s"} · escalate to P&G` : "")}
      ${kpi("POs expiring in 48 h", `<span style="color:${exp48.length ? "var(--watch)" : "var(--txt)"}">${exp48.length}</span>`, exp48.length ? fINR(exp48.reduce((a, p) => a + p.value, 0)) + " open value" : `as of ${fmtDT(asOf(m))}`)}
    </section>
    <section class="grid3">
      ${card("CHANNEL VS 95%", hbar(chs.map((x) => ({ key: x.c, label: `${esc(x.c)}`, right: `<strong>${fP(x.p)}</strong> · ${x.p >= TARGET ? "on target" : "below"}`, v: x.p, col: sCol[status(x.p)] })), { max: 110, target: TARGET, click: true }), sampleFlag())}
      ${card("WORST CUSTOMERS", hbar(worst.map((c) => ({ key: c.name, label: esc(c.name), right: `<strong>${fP(c.pct)}</strong>${c.short != null ? ` · ${fN(c.short)} short` : ""}`, v: c.pct, col: sCol[status(c.pct)] })), { max: 110, target: TARGET, click: true }))}
      ${card("WHY WE LOST UNITS", byR.length ? hbar(byR.map(([r, u]) => ({ label: `${esc(r)}<span class="own-tag ${ownerOf(r) === "P&G" ? "pg" : "vtc"}">${ownerOf(r)}</span>`, right: `<strong>${Math.round((u / lost) * 100)}%</strong> · ${fN(u)}`, v: u, cls: ownerOf(r) === "P&G" ? "own-pg" : "own-vtc" }))) : `<div class="empty">No reason codes uploaded for ${monthLabel(m)}</div>`)}
    </section>
    ${card(`SAMBC TREND <span class="muted">· grand total & channels vs 95%</span>`, `<div class="chart-box" style="height:240px"><canvas id="c1"></canvas></div>`)}`;
  }
  function groupSum(list, keyFn) { const m = new Map(); list.forEach((x) => m.set(keyFn(x), (m.get(keyFn(x)) || 0) + x.units)); return [...m].sort((a, b) => b[1] - a[1]); }
  const fmtDT = (d) => `${pad(d.getDate())}-${MON[d.getMonth()]} ${pad(d.getHours())}:${pad(d.getMinutes())}`;

  function pageChannel() {
    const m = state.month, vm = last3(), tot = totalVal(m), pm = prevMonth(m), pt = pm ? totalVal(pm) : null;
    const chs = channelsList(m).map((c) => ({ c, p: chanVal(c, m) }));
    const top = [...chs].filter((x) => x.p != null).sort((a, b) => b.p - a.p)[0];
    const d = tot != null && pt != null ? tot - pt : null;
    const row = (name, fn, cls = "") => { const vals = vm.map(fn), cur = vals.at(-1); return `<tr class="${cls}" ${cls ? "" : `data-key="${esc(name)}"`}><td>${esc(name)}</td>${vals.map((v, i) => `<td class="${i === vals.length - 1 ? "cur" : ""}">${fP(v)}</td>`).join("")}<td>${trend(cur, vals.at(-2))} ${spark(vals)}</td><td>${badge(cur)}</td></tr>`; };
    return `<section class="kpis k3">
      ${kpi(`Overall ${monthLabel(m)} SAMBC`, `<span data-count="${tot ?? ""}" data-dec="1">${fP(tot)}</span>${badge(tot)}`, tot != null ? (tot >= TARGET ? "On / above 95% target" : `${fP(TARGET - tot).replace("%", "")} pts below 95%`) : "")}
      ${kpi(`MoM growth${pm ? ` (vs ${monthLabel(pm)})` : ""}`, d == null ? "—" : `<span class="${d >= 0 ? "up" : "down"}">${d >= 0 ? "+" : ""}${fP(d).replace("%", "")} pts</span> <span class="arrow ${d >= 0 ? "up" : "down"}">${d >= 0 ? "↗" : "↘"}</span>`, d == null ? "" : d >= 0 ? "▲ IMPROVING" : "▼ DECLINING")}
      ${kpi("Top performing channel", top ? `<span style="color:var(--org)">${esc(top.c.toUpperCase())}</span>` : "—", top ? `${fP(top.p)} (${monthLabel(m)}) · ${top.p >= TARGET ? "on target" : "below target"}` : "")}
    </section>
    ${card(`CHANNEL WISE MR – E-COM SAMBC % ${sampleFlag()}`, `<div class="tbl-wrap"><table class="clickable"><thead><tr><th>Channel</th>${vm.map((x) => `<th>${monthLabel(x)}</th>`).join("")}<th>Trend</th><th>Status</th></tr></thead><tbody>
      ${chs.map((x) => row(x.c, (mm) => chanVal(x.c, mm))).join("")}${row("GRAND TOTAL", (mm) => totalVal(mm), "total")}</tbody></table></div>`, `<small class="muted">Tap a channel → its customers</small>`)}
    ${card("MoM TREND VS 95%", `<div class="chart-box"><canvas id="c1"></canvas></div>`)}`;
  }

  function pageCustomers() {
    const m = state.month, fc = state.filter.channel, pm = prevMonth(m);
    let cs = customers(m).filter((c) => c.pct != null);
    if (fc) cs = cs.filter((c) => c.channel === fc);
    cs.sort((a, b) => a.pct - b.pct);
    const below = cs.filter((c) => c.pct < AMBER), top = cs.filter((c) => c.pct >= TARGET);
    const gap = cs.filter((c) => c.short != null).sort((a, b) => b.short - a.short)[0];
    const hasQty = cs.some((c) => c.po);
    return `<section class="kpis k3">
      ${kpi("Customers below 90%", `<span style="color:${below.length ? "#ff8a80" : "var(--on-txt)"}">${below.length} of ${cs.length}</span>`, esc(below.map((c) => c.name).join(", ")))}
      ${kpi("Customers at 95%+", `<span class="up">${top.length}</span>`, esc(top.map((c) => c.name.toUpperCase()).join(" · ")))}
      ${kpi("Biggest gap", gap ? `<span style="color:var(--org)">${esc(gap.name.toUpperCase())}</span>` : "—", gap ? `${fN(gap.short)} units short` : "Upload PO qty to see units short")}
    </section>
    ${card(`LOWEST SAMBC FIRST · ${cs.length} CUSTOMERS${fc ? ` · ${esc(fc)}` : ""} ${sampleFlag()}`, `<div class="tbl-wrap"><table class="clickable"><thead><tr><th>Customer</th><th>Channel</th>${hasQty ? `<th class="num">PO qty</th><th class="num">Supplied</th><th class="num">Short</th>` : ""}<th>SAMBC</th><th>MoM</th><th>Status</th></tr></thead><tbody>
      ${cs.map((c) => `<tr data-key="${esc(c.name)}"><td>${esc(c.name)}</td><td>${esc(c.channel || "—")}</td>${hasQty ? `<td class="num">${fN(c.po)}</td><td class="num">${fN(c.po ? c.sup : null)}</td><td class="num gap">${c.short ? fN(c.short) : c.po ? "0" : "—"}</td>` : ""}
        <td class="cur"><span class="pct">${fP(c.pct)}<span class="mini"><i data-w="${Math.min(100, c.pct)}" style="background:${sCol[status(c.pct)]}"></i></span></span></td>
        <td>${trend(c.pct, pm ? custVal(c.name, pm) : null)}</td><td>${badge(c.pct)}</td></tr>`).join("")}
      </tbody></table></div>`, `<small class="muted">Tap a customer → its loss reasons</small>`)}`;
  }

  function pageCategories() {
    const m = state.month, mm = M(m), cats = (mm.categories || []).map((c) => ({ ...c, fill: c.po ? (c.sup / c.po) * 100 : null, short: c.po - c.sup }));
    if (!cats.length) return emptyPage("No category data for " + monthLabel(m), "Upload the daily PO tracker with Category and Sub-brand form columns to fill this page.");
    const s = mm.categorySummary || { cfr: agg(cats.map((c) => ({ po: c.po, sup: c.sup, pct: c.fill }))), below90: cats.filter((c) => c.fill < AMBER).length, total: cats.length };
    const top = [...cats].sort((a, b) => b.short - a.short).slice(0, 10);
    const sku = mm.fromLines ? top.flatMap((c) => (c.skus || []).map((x) => ({ ...x, sb: c.subbrand }))).sort((a, b) => b.short - a.short).slice(0, 10) : [];
    return `<section class="kpis k3">
      ${kpi("Overall CFR", `<span data-count="${s.cfr}" data-dec="1">${fP(s.cfr)}</span>${badge(s.cfr)}`, "Qty supplied ÷ PO qty across all sub-brands")}
      ${kpi("Sub-brands below 90%", `<span style="color:#ff8a80">${s.below90} of ${s.total}</span>`)}
      ${kpi("Biggest gap", `<span style="color:var(--org)">${esc(top[0].subbrand.toUpperCase())}</span>`, `${fN(top[0].short)} units short`)}
    </section>
    <section class="grid2">
      ${card(`TOP ${top.length} SUB-BRANDS BY UNITS SHORT`, `<div class="tbl-wrap"><table><thead><tr><th>Category</th><th>Sub-brand form</th><th class="num">PO qty</th><th>Fill %</th><th class="num">Units short</th></tr></thead><tbody>
        ${top.map((c) => `<tr><td>${esc(c.category)}</td><td>${esc(c.subbrand)}</td><td class="num">${fN(c.po)}</td><td><span class="badge ${status(c.fill)}">${fP(c.fill)}</span></td><td class="num gap">${fN(c.short)}</td></tr>`).join("")}</tbody></table></div>`)}
      ${card("UNITS SHORT BY SUB-BRAND", hbar(top.map((c) => ({ label: esc(c.subbrand), right: `<strong>${fN(c.short)}</strong> · ${fP(c.fill)}`, v: c.short, col: sCol[status(c.fill)] }))))}
    </section>
    ${sku.length ? card("TOP 10 SHORT SKUs", `<div class="tbl-wrap"><table><thead><tr><th>Article / EAN</th><th>Sub-brand</th><th class="num">Units short</th><th>Reason</th><th>P&G allocation</th></tr></thead><tbody>
      ${sku.map((x) => `<tr><td>${esc(x.article)}</td><td>${esc(x.sb)}</td><td class="num gap">${fN(x.short)}</td><td>${esc(x.reasons.join(", ") || "—")}</td><td>${x.reasons.includes("Allocation issue") ? `<span class="badge blue">NO ALLOCATION</span>` : "—"}</td></tr>`).join("")}</tbody></table></div>`) : ""}`;
  }

  function pageReasons() {
    const m = state.month, fc = state.filter.customer;
    let rs = reasons(m); const hasCust = rs.some((r) => r.customer);
    const fch = fc && !hasCust ? (customers(m).find((c) => c.name === fc) || {}).channel : null;
    if (fc && hasCust) rs = rs.filter((r) => r.customer === fc);
    if (!rs.length) return emptyPage(`No loss-reason data for ${monthLabel(m)}${fc ? ` · ${esc(fc)}` : ""}`, "Upload the daily PO tracker with a Reason code per short line to fill this page.");
    const lost = rs.reduce((a, r) => a + r.units, 0);
    const openU = rs.filter((r) => r.reason === "Open PO").reduce((a, r) => a + r.units, 0);
    const allocU = rs.filter((r) => r.reason === "Allocation issue").reduce((a, r) => a + r.units, 0);
    const chs = [...new Set(rs.map((r) => r.channel || "—"))].sort((a, b) => CHANNELS.indexOf(a) - CHANNELS.indexOf(b)).filter((c) => !fch || c === fch);
    const cols = chs.map((c) => {
      const L = rs.filter((r) => (r.channel || "—") === c), tot = L.reduce((a, r) => a + r.units, 0);
      const by = groupSum(L, (r) => r.reason), pg = L.filter((r) => r.owner === "P&G").reduce((a, r) => a + r.units, 0);
      return `<section class="card"><div class="col-head"><h3>${esc(c.toUpperCase())}</h3><span>${fN(tot)} LOST</span></div>
        ${hbar(by.map(([r, u]) => ({ label: `${esc(r)}<span class="own-tag ${ownerOf(r) === "P&G" ? "pg" : "vtc"}">${ownerOf(r)}</span>`, right: `<strong>${fN(u)}</strong>`, v: u, cls: ownerOf(r) === "P&G" ? "own-pg" : "own-vtc" })))}
        <div class="sub-total">P&G-owned (blue): ${fN(pg)} units</div></section>`;
    }).join("");
    return `<section class="kpis k3">
      ${kpi(`Units lost on cut lines${fc ? ` · ${esc(fc)}` : ""}`, `<span data-count="${lost}" data-int="1">${fN(lost)}</span>`, fch ? `Showing ${esc(fch)} channel – customer-level reasons need the PO-line upload` : "")}
      ${kpi("Open PO (not supplied)", `<span style="color:var(--org)">${fN(openU)}</span>`, `${Math.round((openU / lost) * 100)}% · VTC to chase`)}
      ${kpi("P&G allocation issue", `<span style="color:#8cbcff">${fN(allocU)}</span>`, `${Math.round((allocU / lost) * 100)}% · ESCALATE`)}
    </section>
    <section class="grid3">${cols}</section>`;
  }

  function pageOpenPO() {
    const m = state.month, s = openSummary(m), L = openPOs(m).sort((a, b) => b.value - a.value);
    if (!s.open && !L.length) return emptyPage(`No open PO data for ${monthLabel(m)}`, "Upload the daily PO tracker with PO no and Expiry date to see the expiry clock.");
    const b = (lo, hi) => L.filter((p) => p.hrs != null && p.hrs >= lo && p.hrs < hi);
    const u24 = b(0, 24), u48 = b(24, 48), u72 = b(48, 72);
    const hrsCell = (p) => p.hrs == null ? "—" : p.hrs < 0 ? `<span class="hrs over">${Math.floor(-p.hrs / 24)} DAYS OVER</span>` : `<span class="hrs ${p.hrs < 24 ? "red" : p.hrs < 48 ? "amb" : ""}">${Math.floor(p.hrs)} h left</span>`;
    const st = (p) => p.hrs == null ? `<span class="badge grey">NO EXPIRY</span>` : p.hrs < 0 ? `<span class="badge alert">EXPIRED</span>` : p.hrs < 24 ? `<span class="badge alert">UNDER 24 H</span>` : p.hrs < 48 ? `<span class="badge watch">UNDER 48 H</span>` : p.hrs < 72 ? `<span class="badge watch">UNDER 72 H</span>` : `<span class="badge on">LIVE</span>`;
    return `<section class="kpis k5">
      ${kpi("Open POs", `<span data-count="${s.open}" data-int="1">${s.open}</span>`, `${fINR(s.openValue)} PO value`)}
      ${kpi("Expired, not supplied", `<span style="color:#ff8a80">${s.expired}</span>`, `${fINR(s.expiredValue)} lost`)}
      ${kpi("Still live", `<span class="up">${s.live}</span>`, `${fINR(s.liveValue)} · supply first`)}
      ${kpi("Expiring under 24 h", `<span style="color:${u24.length ? "#ff8a80" : "var(--txt)"}">${u24.length}</span>`, fINR(u24.reduce((a, p) => a + p.value, 0)))}
      ${kpi("Under 48 h / 72 h", `<span style="color:var(--watch)">${u48.length} / ${u72.length}</span>`, `as of ${fmtDT(asOf(m))}`)}
    </section>
    ${card(`HIGHEST-VALUE OPEN POs`, `<div class="tbl-wrap"><table><thead><tr><th>PO number</th><th>Customer</th><th class="num">Lines</th><th class="num">Open qty</th><th class="num">PO value</th><th>Expiry</th><th>Time</th><th>Status</th></tr></thead><tbody>
      ${L.slice(0, 15).map((p) => `<tr><td>${esc(p.po)}</td><td>${esc(p.customer)}</td><td class="num">${fN(p.lines)}</td><td class="num">${fN(p.openQty)}</td><td class="num">${fINR(p.value)}</td><td>${p.expiry ? (() => { const d = new Date(p.expiry); return `${pad(d.getDate())}-${MON[d.getMonth()]}`; })() : "—"}</td><td>${hrsCell(p)}</td><td>${st(p)}</td></tr>`).join("")}</tbody></table></div>`,
      `<small class="muted">Red under 24 h · amber under 48 h</small>`)}`;
  }

  function pageTrucks() {
    const T = D().trucks || { rows: [] }, R = T.rows;
    if (!R.length) return emptyPage("No truck loading data", "Upload a Trucks sheet (Truck, Hub, Customer, Dock, DLO / IDSS, Slot, Status).");
    const c = (s) => R.filter((r) => r.status === s).length;
    const waiting = R.filter((r) => r.status === "WAITING").sort((a, b) => a.slot.localeCompare(b.slot));
    const sb = { DISPATCHED: "on", LOADED: "on", LOADING: "watch", WAITING: "grey", DELAYED: "alert" };
    return `<section class="kpis k5">
      ${kpi("Trucks planned today", `<span data-count="${R.length}" data-int="1">${R.length}</span>`)}
      ${kpi("Dispatched / loaded", `<span class="up">${c("DISPATCHED") + c("LOADED")}</span>`, `${c("DISPATCHED")} dispatched · ${c("LOADED")} loaded`)}
      ${kpi("Loading now", `<span style="color:var(--watch)">${c("LOADING")}</span>`)}
      ${kpi("Waiting", `${c("WAITING")}`, waiting[0] ? `Next slot ${esc(waiting[0].slot)}` : "")}
      ${kpi("Delayed", `<span style="color:${c("DELAYED") ? "#ff8a80" : "var(--txt)"}">${c("DELAYED")}</span>`)}
    </section>
    ${card(`MR HUB AND E-COM HUB · TRUCK STATUS ${T.sample ? `<span class="sample-flag">SAMPLE DATA</span>` : ""}`, `<div class="tbl-wrap"><table><thead><tr><th>Truck</th><th>Hub</th><th>Customer</th><th>Dock</th><th>DLO / IDSS</th><th>Slot</th><th>Status</th></tr></thead><tbody>
      ${[...R].sort((a, b) => a.slot.localeCompare(b.slot)).map((r) => `<tr><td>${esc(r.truck)}</td><td>${esc(r.hub)}</td><td>${esc(r.customer)}</td><td>${esc(r.dock)}</td><td>${esc(r.person || "—")}</td><td>${esc(r.slot)}</td><td><span class="badge ${sb[r.status] || "grey"}">${esc(r.status)}</span></td></tr>`).join("")}</tbody></table></div>`)}`;
  }
  const emptyPage = (t, s) => `<section class="card"><div class="empty" style="padding:80px 20px"><div style="font-size:22px;font-weight:800;color:var(--txt);margin-bottom:10px">${t}</div>${s}</div></section>`;

  /* ================= charts ================= */
  const PAL = { "MR": "#4ea1ff", "Blinkit": "#f2c230", "Other E-com": "#c792ea" };
  function trendChart(el) {
    const a = months(), i = a.indexOf(state.month), ms = a.slice(Math.max(0, i - 11), i + 1);
    const ds = channelsList().map((c, j) => ({ label: c, data: ms.map((m) => chanVal(c, m)), borderColor: PAL[c] || ["#4fd69c", "#ff6b9a", "#5ee0e0"][j % 3], backgroundColor: PAL[c] || "#4fd69c", tension: .35, borderWidth: 2.5, pointRadius: 4, spanGaps: true }));
    ds.push({ label: "Grand Total", data: ms.map((m) => totalVal(m)), borderColor: "#ff7a1a", pointBackgroundColor: "#ff7a1a", borderWidth: 3.5, pointRadius: 5, tension: .35, fill: true, spanGaps: true,
      backgroundColor: (ctx) => { const c = ctx.chart; if (!c.chartArea) return "rgba(255,122,26,.2)"; const gr = c.ctx.createLinearGradient(0, c.chartArea.top, 0, c.chartArea.bottom); gr.addColorStop(0, "rgba(255,122,26,.35)"); gr.addColorStop(1, "rgba(255,122,26,0)"); return gr; } });
    ds.push({ label: "Target 95%", data: ms.map(() => TARGET), borderColor: "rgba(79,214,156,.8)", borderDash: [6, 6], borderWidth: 1.5, pointRadius: 0 });
    const vals = ds.flatMap((d) => d.data).filter((x) => x != null);
    charts.push(new Chart(el, { type: "line", data: { labels: ms.map(monthLabel), datasets: ds }, options: {
      responsive: true, maintainAspectRatio: false, animation: { duration: 1200, easing: "easeOutQuart" }, interaction: { mode: "index", intersect: false },
      plugins: { legend: { labels: { color: "#c8d2e3", boxWidth: 12, usePointStyle: true } }, tooltip: { backgroundColor: "#1c2a44", borderColor: "#ff7a1a", borderWidth: 1, callbacks: { label: (c) => ` ${c.dataset.label}: ${fP(c.parsed.y)}` } } },
      scales: { x: { ticks: { color: "#93a1b8" }, grid: { color: "rgba(255,255,255,.05)" } },
        y: { suggestedMin: Math.max(0, Math.floor((Math.min(...vals) - 6) / 10) * 10), suggestedMax: Math.min(130, Math.ceil((Math.max(...vals) + 4) / 10) * 10), ticks: { color: "#93a1b8", callback: (v) => v + "%" }, grid: { color: "rgba(255,255,255,.06)" } } } } }));
  }

  /* ================= render ================= */
  const RENDER = { summary: pageSummary, channel: pageChannel, customers: pageCustomers, categories: pageCategories, reasons: pageReasons, openpo: pageOpenPO, trucks: pageTrucks };
  function countUp(el) {
    const to = parseFloat(el.dataset.count); if (isNaN(to)) return;
    const dec = el.dataset.dec && Math.abs(to - Math.round(to)) >= 0.05, int = el.dataset.int, t0 = performance.now(), dur = 1100;
    const step = (t) => { const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3), v = to * e; el.textContent = int ? fN(v) : (dec ? v.toFixed(1) : Math.round(v)) + "%"; if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }
  function render() {
    if (!D() || !months().length) return;
    const P = PAGES[state.page], main = $("#main");
    charts.splice(0).forEach((c) => c.destroy());
    const h1 = $("#pageTitle"); h1.classList.add("swap");
    setTimeout(() => { h1.textContent = P.title; h1.classList.remove("swap"); }, 220);
    $("#pageNo").textContent = `PAGE ${state.page + 1} OF ${PAGES.length}`;
    $("#liveMonth").textContent = monthLabel(state.month).toUpperCase();
    $$("#tabs button").forEach((b, i) => b.classList.toggle("active", i === state.page)); moveInd();
    // filter chips
    const chips = [];
    if (P.id === "customers" && state.filter.channel) chips.push(`<span class="chip" data-clear="channel">Channel: ${esc(state.filter.channel)} ✕</span>`);
    if (P.id === "reasons" && state.filter.customer) chips.push(`<span class="chip" data-clear="customer">Customer: ${esc(state.filter.customer)} ✕</span>`);
    $("#filterBar").innerHTML = chips.join("");
    $$("#filterBar .chip").forEach((c) => c.onclick = () => { state.filter[c.dataset.clear] = null; render(); });

    main.innerHTML = RENDER[P.id]();
    main.classList.remove("fade"); void main.offsetWidth; main.classList.add("fade");
    $$(".kpi", main).forEach((k, i) => k.style.animationDelay = `${i * 80}ms`);
    $$("tbody tr", main).forEach((tr, i) => tr.style.animationDelay = `${i * 40}ms`);
    $$("[data-count]", main).forEach(countUp);
    setTimeout(() => $$("[data-w]", main).forEach((el) => el.style.width = el.dataset.w + "%"), 80);
    const c1 = $("#c1", main); if (c1) trendChart(c1);
    // drill-downs
    if (P.id === "summary") {
      $$(".grid3 .card", main).forEach((cd, ci) => $$(".hb-row.click", cd).forEach((r) => r.onclick = () => ci === 0 ? go("customers", { channel: r.dataset.key }) : go("reasons", { customer: r.dataset.key })));
    }
    if (P.id === "channel") $$("tbody tr[data-key]", main).forEach((r) => r.onclick = () => go("customers", { channel: r.dataset.key }));
    if (P.id === "customers") $$("tbody tr[data-key]", main).forEach((r) => r.onclick = () => go("reasons", { customer: r.dataset.key }));
    renderTicker(); renderFooter();
  }
  function go(id, f = {}) { state.page = PAGES.findIndex((p) => p.id === id); Object.assign(state.filter, f); render(); restartRotate(); }
  function renderTicker() {
    const t = $("#ticker"), L = openPOs().filter((p) => p.hrs != null && p.hrs >= 0 && p.hrs < 48).sort((a, b) => a.hrs - b.hrs);
    const show = PAGES[state.page].id === "summary" || PAGES[state.page].id === "openpo";
    t.classList.toggle("hide", !show);
    $("#tickerMove").innerHTML = L.length ? L.map((p) => `<span><b>PO ${esc(p.po)}</b> · ${esc(p.customer)} · ${fN(p.openQty)} open · <b>${Math.floor(p.hrs)} h left</b></span>`).join("")
      : `<span>No POs expiring in the next 48 hours (as of ${fmtDT(asOf())})</span><span>Upload today's PO tracker to refresh the expiry clock</span>`;
    $("#tickerMove").style.animationDuration = Math.max(25, L.length * 8) + "s";
  }
  function renderFooter() {
    const mm = M(), src = state.source === "upload" ? "UPLOADED ON THIS BROWSER" : "PUBLISHED DATA";
    $("#footer").textContent = `VTC DADRI CONTROL TOWER • ${src} • ${mm.sample ? "SAMPLE DATA FOR " + monthLabel(state.month).toUpperCase() : monthLabel(state.month).toUpperCase() + " ACTUAL DATA"} • ${state.rotate ? "TV MODE · ROTATING EVERY 30 S" : "TAP ROWS TO DRILL DOWN"}`;
  }
  function moveInd() {
    const b = $("#tabs button.active"), ind = $(".tab-ind"); if (!b) return;
    Object.assign(ind.style, { width: b.offsetWidth + "px", height: b.offsetHeight + "px", transform: `translate(${b.offsetLeft - 4}px,${b.offsetTop - 4}px)` });
  }

  /* ================= TV rotate ================= */
  function restartRotate() {
    if (!state.rotate) return;
    clearInterval(state.rotate); state.rotate = setInterval(nextPage, ROTATE_MS);
    const rb = $("#rotBar"); rb.classList.remove("run"); void rb.offsetWidth; rb.style.animationDuration = ROTATE_MS + "ms"; rb.classList.add("run");
  }
  function nextPage() { state.page = (state.page + 1) % PAGES.length; state.filter = { channel: null, customer: null }; render(); restartRotate(); }
  function toggleRotate(on = !state.rotate) {
    if (!on) { clearInterval(state.rotate); state.rotate = null; $("#rotateBtn").classList.remove("on"); document.body.classList.remove("tv"); $("#rotBar").classList.remove("run"); renderFooter(); return; }
    state.rotate = 1; $("#rotateBtn").classList.add("on"); document.body.classList.add("tv"); restartRotate(); renderFooter();
  }

  /* ================= load / upload / persist ================= */
  function toast(msg, err = false) { const t = $("#toast"); t.textContent = msg; t.classList.toggle("err", err); t.classList.add("show"); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), 5000); }
  async function loadPublished() { const r = await fetch("data/seed.json?v=" + Date.now()); if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }
  function persist() { try { localStorage.setItem(LS_KEY, JSON.stringify(state.data)); } catch (e) { toast("Data too large to keep in this browser; it will reset on reload", true); } }
  function readWorkbook(file) {
    return new Promise((res, rej) => { const fr = new FileReader(); fr.onload = (e) => { try { res(XLSX.read(new Uint8Array(e.target.result), { type: "array", cellDates: true, raw: /\.csv$/i.test(file.name) })); } catch (er) { rej(er); } }; fr.onerror = rej; fr.readAsArrayBuffer(file); });
  }
  async function handleFile(file) {
    try {
      const wb = await readWorkbook(file); const msgs = []; let latest = null;
      for (const sn of wb.SheetNames) {
        if (/instruction|reason.?code|list/i.test(sn)) continue;
        const rows = XLSX.utils.sheet_to_json(wb.Sheets[sn], { defval: "", raw: true }); if (!rows.length) continue;
        const map = mapCols(Object.keys(rows[0])), kind = sheetKind(map); if (!kind) continue;
        if (kind === "trucks") { state.data.trucks = ingestTrucks(rows, map); msgs.push(`${state.data.trucks.rows.length} trucks`); continue; }
        const { months: got, skipped } = kind === "lines" ? ingestLines(rows, map) : ingestSummary(rows, map);
        for (const [m, v] of Object.entries(got)) {
          if (kind === "lines") state.data.months[m] = v;            // full replace from PO lines
          else state.data.months[m] = { ...(state.data.months[m] || {}), ...v, sample: false }; // summary: replace customers / channel / total only
          if (state.data.asOf) delete state.data.asOf[m];
          if (!latest || m > latest) latest = m;
        }
        const n = Object.keys(got).length;
        if (n) msgs.push(`${kind === "lines" ? "PO lines" : "summary"} for ${Object.keys(got).sort().map(monthLabel).join(", ")}${skipped ? ` (${skipped} rows skipped)` : ""}`);
      }
      if (!msgs.length) throw new Error("No recognisable sheet. Use the upload template (PO_Lines, Customer_Summary or Trucks).");
      state.source = "upload"; persist(); if (latest) state.month = latest; fillMonths(); render();
      toast("✔ Loaded " + msgs.join(" · "));
    } catch (er) { console.error(er); toast("Upload failed: " + er.message, true); }
  }

  function downloadTemplate(kind) {
    if (kind === "export") { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([JSON.stringify(state.data, null, 1)], { type: "application/json" })); a.download = "seed.json"; a.click(); toast("Saved seed.json – replace data/seed.json in the GitHub repo to publish it to every screen"); return; }
    const wb = XLSX.utils.book_new();
    const add = (name, aoa, widths) => { const ws = XLSX.utils.aoa_to_sheet(aoa); ws["!cols"] = widths.map((w) => ({ wch: w })); XLSX.utils.book_append_sheet(wb, ws, name); };
    add("PO_Lines", [["Customer", "Channel", "Branch", "PO No", "Line", "PO Date", "Expiry Date", "Appointment Date", "Article / EAN", "Sub-brand form", "Category", "PO Qty", "Qty Supplied", "RLP", "PO Value", "Reason Code", "Owner"],
      ["Blinkit", "Blinkit", "Dadri", "2576310100037", 1, "01-12-2026", "13-12-2026", "10-12-2026", "4987176012345", "VVR", "Health", 120, 90, 145.5, 17460, "Allocation issue", "P&G"],
      ["Apollo", "MR", "Dadri", "4500012345", 1, "02-12-2026", "14-12-2026", "", "4902430123456", "Tide Trial Bags", "Laundry", 300, 300, 10, 3000, "", ""]],
      [18, 12, 10, 16, 6, 12, 12, 16, 16, 18, 12, 9, 12, 8, 11, 18, 8]);
    add("Customer_Summary", [["Month", "Level", "Customer", "Channel", "PO Qty", "Qty Supplied", "SAMBC %"], ["Dec-26", "Customer", "Apollo", "MR", 43347, 36845, ""], ["Dec-26", "Customer", "Vishal", "MR", "", "", "99%"], ["Dec-26", "Channel", "MR", "MR", "", "", ""], ["Dec-26", "Total", "Grand Total", "", "", "", ""]], [10, 10, 22, 12, 10, 12, 10]);
    add("Trucks", [["Truck", "Hub", "Customer", "Dock", "DLO / IDSS", "Slot", "Status"], ["Truck 01", "E-com", "Blinkit", "Dock 1", "Name", "19:05", "DISPATCHED"], ["Truck 02", "MR", "Apollo", "Dock 2", "Name", "19:40", "WAITING"]], [10, 8, 20, 8, 14, 8, 12]);
    add("Reason_Codes", [["Reason Code", "Owner", "Use when"], ...REASONS.map((r) => [r.code, r.owner, ""])], [22, 8, 40]);
    add("Instructions", [["VTC Command Center – daily upload"], [""],
      ["1. PO_Lines (daily, by 10 am)", "One row per PO line. Month is taken from PO Date. Uploading a month's PO lines replaces that month on screen and fills every page: channel, customers, categories, loss reasons and open PO expiry."],
      ["2. Customer_Summary (optional)", "Use for months where you only have customer-level SAMBC (e.g. older months for the 3-month trend). Give PO Qty + Qty Supplied, or SAMBC %. Channel / Total rows override the calculated figure; leave SAMBC blank to auto-calculate."],
      ["3. Trucks (optional, from 7 pm)", "Status: WAITING, LOADING, LOADED, DISPATCHED or DELAYED."],
      ["Qty Supplied / PO Value", "Must be plain numbers – no formulas or #REF!."],
      ["Reason Code", "Use the fixed list in Reason_Codes. Common spellings (e.g. 'Dimnad Spike') are mapped automatically. Blank on a short line with 0 supplied = Open PO."],
      ["Dates", "dd-mm-yyyy, 13-Nov-2026 or Excel dates."],
      ["Status colours", "Green ≥ 95% · Amber 90–95% · Red < 90%"]], [32, 120]);
    XLSX.writeFile(wb, "VTC_Command_Center_Upload_Template.xlsx");
  }

  /* ================= wiring ================= */
  function fillMonths() {
    const a = months(); if (!a.includes(state.month)) state.month = a.at(-1);
    $("#monthSel").innerHTML = a.map((k) => `<option value="${k}" ${k === state.month ? "selected" : ""}>${monthLabel(k)}${D().months[k].sample ? " (sample)" : ""}</option>`).join("");
  }
  function tick() { const d = new Date(); $("#clock").textContent = `${pad(d.getDate())}-${MON[d.getMonth()].toUpperCase()}-${d.getFullYear()} • ${d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}`; }
  function wire() {
    $("#tabs").insertAdjacentHTML("beforeend", PAGES.map((p, i) => `<button data-i="${i}">${p.tab}</button>`).join(""));
    $$("#tabs button").forEach((b) => b.onclick = () => { state.page = +b.dataset.i; state.filter = { channel: null, customer: null }; render(); restartRotate(); });
    $("#monthSel").onchange = (e) => { state.month = e.target.value; render(); };
    $("#uploadBtn").onclick = () => $("#fileInput").click();
    $("#fileInput").onchange = (e) => { if (e.target.files[0]) handleFile(e.target.files[0]); e.target.value = ""; };
    $("#tplBtn").onclick = (e) => { e.stopPropagation(); $("#tplMenu").classList.toggle("open"); };
    document.addEventListener("click", () => $("#tplMenu").classList.remove("open"));
    $$("#tplMenu button").forEach((b) => b.onclick = () => downloadTemplate(b.dataset.tpl));
    $("#rotateBtn").onclick = () => toggleRotate();
    $("#fsBtn").onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.();
    $("#resetBtn").onclick = async () => { localStorage.removeItem(LS_KEY); try { state.data = await loadPublished(); state.source = "published"; state.month = null; fillMonths(); render(); toast("Reverted to published data"); } catch { toast("Couldn't load published data", true); } };
    let dc = 0;
    addEventListener("dragenter", (e) => { e.preventDefault(); dc++; $("#drop").classList.add("show"); });
    addEventListener("dragleave", () => { if (--dc <= 0) { dc = 0; $("#drop").classList.remove("show"); } });
    addEventListener("dragover", (e) => e.preventDefault());
    addEventListener("drop", (e) => { e.preventDefault(); dc = 0; $("#drop").classList.remove("show"); if (e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]); });
    addEventListener("resize", moveInd);
    addEventListener("keydown", (e) => { if (e.target.tagName === "SELECT") return; if (e.key === "ArrowRight") nextPage(); if (e.key === "ArrowLeft") { state.page = (state.page + PAGES.length - 1) % PAGES.length; render(); restartRotate(); } if (e.key === "t") toggleRotate(); });
    // auto refresh published data every 15 min (TV)
    setInterval(async () => { if (state.source !== "published") return; try { state.data = await loadPublished(); fillMonths(); render(); } catch {} }, REFRESH_MS);
  }
  async function init() {
    wire(); tick(); setInterval(tick, 15000);
    Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
    const saved = localStorage.getItem(LS_KEY);
    if (saved) { try { state.data = JSON.parse(saved); state.source = "upload"; } catch { localStorage.removeItem(LS_KEY); } }
    if (!state.data) { try { state.data = await loadPublished(); } catch (e) { console.error(e); state.data = { months: {} }; toast("Couldn't load data/seed.json – upload a file to begin", true); } }
    state.data.months ||= {};
    const p = new URLSearchParams(location.search);
    const a = months(); state.month = a.includes(p.get("month")) ? p.get("month") : (a.find((k) => !D().months[k].sample && D().months[k].kpis) ? [...a].reverse().find((k) => !D().months[k].sample) : a.at(-1));
    const pi = PAGES.findIndex((x) => x.id === p.get("page")); if (pi >= 0) state.page = pi;
    fillMonths(); render();
    if (p.get("tv") === "1") toggleRotate(true);
  }
  document.addEventListener("DOMContentLoaded", init);
})();
