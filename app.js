/* VTC Control Tower – PO fulfilment / SAMBC % dashboard (100% client-side) */
(() => {
  "use strict";

  const LS_KEY = "vtc_ct_data_v1";
  const CHANNELS = ["MR", "Blinkit", "Other Ecom"];
  const TARGET = 92, WATCH = 85;
  const MON = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

  const state = { rows: [], view: "account", month: null, span: 3, focus: null, rotate: null, source: "published" };
  let chart = null;

  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));

  /* ---------- status helpers ---------- */
  const status = (p) => p == null ? null : p >= TARGET ? "on" : p >= WATCH ? "watch" : "alert";
  const statusTxt = { on: "ON TRACK", watch: "WATCH", alert: "ALERT" };
  const critTxt = { on: "≥ 92%", watch: "85% - 91%", alert: "< 85%" };
  const fmt = (p) => p == null ? "—" : `${Math.round(p)}%`;

  /* ---------- month parsing ---------- */
  function monthKey(v) {
    if (v == null || v === "") return null;
    if (v instanceof Date && !isNaN(v)) return `${v.getFullYear()}-${String(v.getMonth()+1).padStart(2,"0")}`;
    if (typeof v === "number" && v > 20000 && v < 80000) { // Excel serial date
      const d = new Date(Math.round((v - 25569) * 864e5));
      return `${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,"0")}`;
    }
    const s = String(v).trim();
    let m = s.match(/^(\d{4})[-\/.](\d{1,2})/);
    if (m) return `${m[1]}-${m[2].padStart(2,"0")}`;
    m = s.match(/^(\d{1,2})[-\/.](\d{4})$/);
    if (m) return `${m[2]}-${m[1].padStart(2,"0")}`;
    m = s.match(/([A-Za-z]{3,9})[\s\-\/'.,]*(\d{2,4})/);
    if (m) {
      const mi = MON.findIndex((x) => x.toLowerCase() === m[1].slice(0,3).toLowerCase());
      if (mi >= 0) { let y = +m[2]; if (y < 100) y += 2000; return `${y}-${String(mi+1).padStart(2,"0")}`; }
    }
    const d = new Date(s);
    if (!isNaN(d)) return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`;
    return null;
  }
  const monthLabel = (k) => { const [y, m] = k.split("-"); return `${MON[+m-1]}-${y.slice(2)}`; };

  /* ---------- row normalisation ---------- */
  const norm = (h) => String(h).toLowerCase().replace(/[^a-z0-9%]/g, "");
  const ALIASES = {
    month: ["month","period","monthyear","date"],
    level: ["level","type","rowtype"],
    name: ["name","account","accountname","customer","customername","party"],
    channel: ["channel","channelname"],
    po: ["poqty","po","poquantity","povalue","orderqty","orderedqty","poamount"],
    ful: ["fulfilledqty","fulfilled","suppliedqty","supplied","dispatchedqty","invoicedqty","fulfilledvalue","shippedqty"],
    pct: ["fulfilmentpct","fulfillmentpct","fulfilment%","fulfillment%","fulfilment","fulfillment","sambc","sambc%","sambcpct","pct","%","fillrate","pofulfilment%","pofulfillment%"],
    reason: ["shortreason","reason","reasonforshort","reasonforshortpofulfilment","reasonforshortpofulfillment","shortfallreason","reasons"],
    remarks: ["remarks","remark","comments","comment","notes","actionplan"],
  };
  function mapHeaders(headers) {
    const map = {};
    headers.forEach((h) => {
      const n = norm(h);
      for (const [k, list] of Object.entries(ALIASES)) if (!map[k] && list.includes(n)) { map[k] = h; break; }
    });
    return map;
  }
  function parsePct(v) {
    if (v == null || v === "") return null;
    if (typeof v === "number") return v <= 2 ? v * 100 : v;
    const s = String(v).replace(/,/g, "").trim();
    const n = parseFloat(s);
    if (isNaN(n)) return null;
    if (s.includes("%")) return n;
    return n <= 2 ? n * 100 : n;
  }
  const num = (v) => { if (v == null || v === "") return null; const n = parseFloat(String(v).replace(/,/g, "")); return isNaN(n) ? null : n; };
  function canonChannel(c) {
    const s = String(c || "").trim(); if (!s) return "";
    const n = norm(s);
    if (n === "mr" || n.includes("modern")) return "MR";
    if (n.includes("blinkit")) return "Blinkit";
    if (n.includes("ecom") || n.includes("commerce") || n.includes("other")) return "Other Ecom";
    return s;
  }
  function normaliseRows(raw) {
    if (!raw.length) throw new Error("File has no rows.");
    const map = mapHeaders(Object.keys(raw[0]));
    if (!map.month) throw new Error("Couldn't find a 'Month' column. Please use the template.");
    if (!map.name && !map.channel) throw new Error("Couldn't find a 'Name' / 'Account' column.");
    const out = []; let skipped = 0;
    raw.forEach((r) => {
      const mk = monthKey(r[map.month]);
      let level = String(map.level ? r[map.level] : "Account").trim().toLowerCase();
      level = level.startsWith("chan") ? "Channel" : (level.startsWith("tot") || level.startsWith("grand")) ? "Total" : "Account";
      let name = String(map.name ? r[map.name] ?? "" : "").trim();
      const channel = canonChannel(map.channel ? r[map.channel] : "");
      if (/^grand\s*total$/i.test(name)) level = "Total";
      if (level === "Channel") name = canonChannel(name || channel);
      if (level === "Total") name = "Grand Total";
      const po = num(map.po && r[map.po]), ful = num(map.ful && r[map.ful]);
      let pct = parsePct(map.pct && r[map.pct]);
      if (pct == null && po && ful != null) pct = (ful / po) * 100;
      if (!mk || !name || pct == null) { skipped++; return; }
      out.push({ m: mk, level, name, channel: level === "Channel" ? name : channel, po, ful, pct,
        reason: String(map.reason ? r[map.reason] ?? "" : "").trim(),
        remarks: String(map.remarks ? r[map.remarks] ?? "" : "").trim() });
    });
    if (!out.length) throw new Error("No valid rows found (need Month, Name and Fulfilment % or PO/Fulfilled qty).");
    return { rows: out, skipped };
  }

  /* ---------- data access ---------- */
  const months = () => [...new Set(state.rows.map((r) => r.m))].sort();
  const visMonths = () => { const all = months(); const i = all.indexOf(state.month); return all.slice(Math.max(0, i - state.span + 1), i + 1); };

  function aggregate(list) {
    if (!list.length) return null;
    const w = list.filter((r) => r.po && r.ful != null);
    if (w.length === list.length) { const po = w.reduce((a, r) => a + r.po, 0); return po ? (w.reduce((a, r) => a + r.ful, 0) / po) * 100 : null; }
    return list.reduce((a, r) => a + r.pct, 0) / list.length;
  }
  function accountVal(name, m) { const r = state.rows.find((x) => x.m === m && x.level === "Account" && x.name === name); return r ? r.pct : null; }
  function channelVal(ch, m) {
    const r = state.rows.find((x) => x.m === m && x.level === "Channel" && x.name === ch);
    if (r) return r.pct;
    return aggregate(state.rows.filter((x) => x.m === m && x.level === "Account" && x.channel === ch));
  }
  function totalVal(m) {
    const r = state.rows.find((x) => x.m === m && x.level === "Total");
    if (r) return r.pct;
    return aggregate(state.rows.filter((x) => x.m === m && x.level === "Account"));
  }
  function entities() {
    if (state.view === "account") {
      const seen = new Map();
      state.rows.filter((r) => r.level === "Account").forEach((r) => { if (!seen.has(r.name)) seen.set(r.name, r.channel); else if (r.channel) seen.set(r.name, r.channel); });
      // keep accounts that have data in visible months
      const vm = visMonths();
      return [...seen].filter(([n]) => vm.some((m) => accountVal(n, m) != null)).map(([name, channel]) => ({ name, channel, val: (m) => accountVal(name, m) }));
    }
    const chs = new Set(CHANNELS);
    state.rows.forEach((r) => { if (r.level === "Channel") chs.add(r.name); else if (r.level === "Account" && r.channel) chs.add(r.channel); });
    const vm = visMonths();
    return [...chs].filter((c) => vm.some((m) => channelVal(c, m) != null)).map((name) => ({ name, val: (m) => channelVal(name, m) }));
  }
  const reasonRow = (name, m) => state.rows.find((x) => x.m === m && x.level === "Account" && x.name === name);

  /* ---------- rendering ---------- */
  function countUp(el, to, suffix = "%", dur = 1100) {
    const t0 = performance.now();
    const step = (t) => { const k = Math.min(1, (t - t0) / dur); const e = 1 - Math.pow(1 - k, 3); el.textContent = Math.round(to * e) + suffix; if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }
  function spark(vals) {
    const v = vals.filter((x) => x != null); if (v.length < 2) return "";
    const W = 84, H = 26, mn = Math.min(...v) - 2, mx = Math.max(...v) + 2;
    const pts = vals.map((x, i) => x == null ? null : [ (i / (vals.length - 1)) * (W - 4) + 2, H - 3 - ((x - mn) / (mx - mn || 1)) * (H - 6) ]).filter(Boolean);
    const col = v[v.length - 1] >= v[0] ? "#4fd69c" : "#e5534b";
    return `<svg class="spark" viewBox="0 0 ${W} ${H}"><path stroke="${col}" d="M${pts.map((p) => p.map((n) => n.toFixed(1)).join(",")).join(" L")}"/><circle cx="${pts.at(-1)[0]}" cy="${pts.at(-1)[1]}" r="2.6" fill="${col}"/></svg>`;
  }
  function trendBadge(cur, prev) {
    if (cur == null || prev == null) return `<span class="trend flat">—</span>`;
    const d = Math.round(cur - prev);
    if (d === 0) return `<span class="trend flat">0% ▬</span>`;
    return d > 0 ? `<span class="trend up">+${d}% ▲</span>` : `<span class="trend down">${d}% ▼</span>`;
  }
  const barCol = (p) => ({ on: "var(--on)", watch: "var(--watch)", alert: "var(--alert)" }[status(p)] || "transparent");

  function renderHeader() {
    const acc = state.view === "account";
    const h1 = $("#pageTitle");
    h1.classList.add("swap");
    setTimeout(() => { h1.innerHTML = acc ? "ACCOUNT WISE MR &amp; E-COMMERCE SAMBC %" : "CHANNEL WISE MR &amp; E-COMMERCE SAMBC %"; h1.classList.remove("swap"); }, 250);
    $("#screenLabel").textContent = acc ? "TV SCREEN 2" : "TV SCREEN 1";
    $("#tableTitle").textContent = acc ? "ACCOUNT WISE MR - ECOME SAMBC %" : "CHANNEL WISE MR - ECOME SAMBC %";
    $("#liveMonth").textContent = state.month ? monthLabel(state.month).toUpperCase() : "—";
    const src = state.source === "upload" ? "UPLOADED DATA (THIS BROWSER)" : "PUBLISHED DATA";
    $("#footer").textContent = `VTC DADRI CONTROL TOWER • LIVE PERFORMANCE DASHBOARD • ${src} • ${months().length} MONTHS LOADED`;
  }

  function renderKPIs(ents) {
    const m = state.month, vm = visMonths(), all = months(), prevM = all[all.indexOf(m) - 1];
    const tot = totalVal(m), prevTot = prevM ? totalVal(prevM) : null;
    const cur = ents.map((e) => ({ ...e, p: e.val(m) })).filter((e) => e.p != null);
    const top = [...cur].sort((a, b) => b.p - a.p)[0];
    const low = [...cur].sort((a, b) => a.p - b.p)[0];
    const onT = cur.filter((e) => e.p >= TARGET);
    const acc = state.view === "account";
    const ml = monthLabel(m).toUpperCase();
    const hist = vm.slice(0, -1).map((x) => `${MON[+x.split("-")[1]-1]}: ${fmt(totalVal(x))}`).join(" • ");
    const delta = tot != null && prevTot != null ? Math.round(tot - prevTot) : null;
    const st = status(tot);

    const tiles = [
      { lbl: `Grand Total ${ml}`, val: `<span data-count="${tot ?? 0}">${fmt(tot)}</span>${st ? `<span class="badge ${st}">${statusTxt[st]}</span>` : ""}`, note: hist || "&nbsp;" },
      acc
        ? { lbl: "Top Account", val: top ? `${esc(top.name.toUpperCase())} (${fmt(top.p)}) <span class="arrow" style="color:var(--org)">↑</span>` : "—", note: top?.channel ? `Channel: ${esc(top.channel)}` : "&nbsp;" }
        : { lbl: `MoM Growth${prevM ? ` (vs ${monthLabel(prevM)})` : ""}`, val: delta == null ? "—" : `<span class="${delta >= 0 ? "up" : "down"}">${delta >= 0 ? "+" : ""}${delta}%</span> <span class="arrow ${delta >= 0 ? "up" : "down"}">${delta >= 0 ? "↗" : "↘"}</span>`, note: prevTot != null ? `${fmt(prevTot)} → ${fmt(tot)}` : "&nbsp;" },
      acc
        ? { lbl: "Accounts ≥ 92%", val: `${onT.length} OF ${cur.length} ON TRACK`, note: esc(onT.map((e) => e.name).join(", ")) || "&nbsp;" }
        : { lbl: "Top Performing Channel", val: top ? `<span style="color:var(--org)">${esc(top.name.toUpperCase())}</span>` : "—", note: top ? `${fmt(top.p)} (${monthLabel(m)})` : "&nbsp;" },
      { lbl: "Focus Alert", val: low ? `<span style="color:${low.p < WATCH ? "#ff8a80" : low.p < TARGET ? "var(--watch)" : "var(--on-txt)"}">${esc(low.name.toUpperCase())} (${fmt(low.p)})</span>` : "—",
        note: low ? (() => { const r = acc ? reasonRow(low.name, m) : null; const gap = Math.max(0, TARGET - low.p); return `${gap ? `${Math.round(gap)} pts below 92% target` : "All on target"}${r?.reason ? ` • ${esc(r.reason)}` : ""}`; })() : "&nbsp;" },
    ];
    $("#kpis").innerHTML = tiles.map((t, i) => `<div class="kpi" style="animation-delay:${i * 90}ms"><div class="lbl">${t.lbl}</div><div class="val">${t.val}</div><div class="note">${t.note}</div></div>`).join("");
    const c = $("#kpis [data-count]"); if (c && tot != null) countUp(c, Math.round(tot));
  }

  function renderTable(ents) {
    const vm = visMonths(), m = state.month, acc = state.view === "account";
    const head = `<thead><tr><th>${acc ? "Customer Name" : "Channel"}</th>${vm.map((x) => `<th>${monthLabel(x)}</th>`).join("")}<th>Trend</th><th>Status</th><th>Criteria</th></tr></thead>`;
    const rowHtml = (name, valFn, i, cls = "", tag = "") => {
      const vals = vm.map(valFn), cur = vals.at(-1), prev = vals.at(-2) ?? null, st = status(cur);
      return `<tr class="${cls} ${state.focus === name ? "sel" : ""}" data-name="${esc(name)}" style="animation-delay:${i * 45}ms">
        <td>${esc(name)}${tag}</td>
        ${vals.map((v, j) => `<td class="${j === vals.length - 1 ? "cur" : ""}"><span class="pct">${fmt(v)}${j === vals.length - 1 && v != null ? `<span class="mini"><i data-w="${Math.min(100, v)}" style="background:${barCol(v)}"></i></span>` : ""}</span></td>`).join("")}
        <td>${trendBadge(cur, prev)} ${spark(vals)}</td>
        <td>${st ? `<span class="badge ${st}">${statusTxt[st]}</span>` : "—"}</td>
        <td class="crit">${cls === "total" ? `${fmt(cur)} OVERALL` : st ? critTxt[st] : "—"}</td></tr>`;
    };
    const body = ents.map((e, i) => rowHtml(e.name, e.val, i, "", acc && e.channel ? `<span class="chan-tag">${esc(e.channel)}</span>` : "")).join("")
      + rowHtml("GRAND TOTAL", totalVal, ents.length, "total");
    $("#tbl").innerHTML = head + `<tbody>${body}</tbody>`;
    requestAnimationFrame(() => setTimeout(() => document.querySelectorAll("#tbl .mini i").forEach((el) => el.style.width = el.dataset.w + "%"), 60));
    document.querySelectorAll("#tbl tbody tr").forEach((tr) => tr.addEventListener("click", () => {
      const n = tr.dataset.name; state.focus = state.focus === n || n === "GRAND TOTAL" ? null : n;
      document.querySelectorAll("#tbl tbody tr").forEach((x) => x.classList.toggle("sel", x.dataset.name === state.focus));
      renderChart(entities());
    }));
  }

  const PALETTE = ["#4ea1ff", "#4fd69c", "#c792ea", "#f2c230", "#ff6b9a", "#5ee0e0", "#a3be5c", "#ff9f68", "#8c9eff", "#e0a3ff", "#7fd1b9", "#ffd166"];
  function renderChart(ents) {
    const all = months(), idx = all.indexOf(state.month), ms = all.slice(Math.max(0, idx - 11), idx + 1);
    const labels = ms.map(monthLabel);
    const ds = [];
    const focusEnt = ents.find((e) => e.name === state.focus);
    const show = focusEnt ? [focusEnt] : state.view === "channel" ? ents : [];
    show.forEach((e) => {
      const i = ents.indexOf(e);
      ds.push({ label: e.name, data: ms.map(e.val), borderColor: PALETTE[i % PALETTE.length], backgroundColor: PALETTE[i % PALETTE.length], tension: .35, borderWidth: 2.5, pointRadius: 4, spanGaps: true });
    });
    ds.push({ label: "Grand Total", data: ms.map(totalVal), borderColor: "#ff7a1a", backgroundColor: (ctx) => {
      const { chart: c } = ctx; if (!c.chartArea) return "rgba(255,122,26,.2)";
      const g = c.ctx.createLinearGradient(0, c.chartArea.top, 0, c.chartArea.bottom); g.addColorStop(0, "rgba(255,122,26,.35)"); g.addColorStop(1, "rgba(255,122,26,0)"); return g; },
      fill: true, tension: .35, borderWidth: 3.5, pointRadius: 5, pointBackgroundColor: "#ff7a1a", spanGaps: true });
    ds.push({ label: "Target 92%", data: ms.map(() => TARGET), borderColor: "rgba(79,214,156,.7)", borderDash: [6, 6], borderWidth: 1.5, pointRadius: 0, fill: false });
    $("#trendSub").textContent = focusEnt ? `· ${focusEnt.name}` : state.view === "channel" ? "· all channels" : "· grand total";
    const vals = ds.flatMap((d) => d.data).filter((x) => x != null);
    const opts = {
      responsive: true, maintainAspectRatio: false, animation: { duration: 1200, easing: "easeOutQuart" },
      interaction: { mode: "index", intersect: false },
      plugins: { legend: { labels: { color: "#c8d2e3", boxWidth: 12, usePointStyle: true } },
        tooltip: { backgroundColor: "#1c2a44", borderColor: "#ff7a1a", borderWidth: 1, callbacks: { label: (c) => ` ${c.dataset.label}: ${c.parsed.y == null ? "—" : Math.round(c.parsed.y) + "%"}` } } },
      scales: { x: { ticks: { color: "#93a1b8" }, grid: { color: "rgba(255,255,255,.05)" } },
        y: { suggestedMin: Math.max(0, Math.floor((Math.min(...vals) - 8) / 10) * 10), suggestedMax: Math.min(130, Math.ceil((Math.max(...vals) + 5) / 10) * 10), ticks: { color: "#93a1b8", callback: (v) => v + "%" }, grid: { color: "rgba(255,255,255,.06)" } } },
    };
    if (chart) chart.destroy();
    chart = new Chart($("#trendChart"), { type: "line", data: { labels, datasets: ds }, options: opts });
  }

  function shortfallStreak(name, isChannel) {
    const all = months(); let n = 0;
    for (let i = all.indexOf(state.month); i >= 0; i--) { const v = isChannel ? channelVal(name, all[i]) : accountVal(name, all[i]); if (v != null && v < TARGET) n++; else break; }
    return n;
  }
  function renderReasons() {
    const m = state.month, acc = state.view === "account";
    const short = state.rows.filter((r) => r.m === m && r.level === "Account" && r.pct < TARGET);
    $("#reasonSub").textContent = `· ${monthLabel(m)}`;
    // group reasons
    const g = new Map();
    short.forEach((r) => {
      const key = r.reason || "Reason not captured";
      const k = acc ? key : key;
      if (!g.has(k)) g.set(k, { n: 0, gap: 0, who: [] });
      const o = g.get(k); o.n++; o.gap += TARGET - r.pct; o.who.push(acc ? r.name : `${r.name} (${r.channel || "—"})`);
    });
    const list = [...g].sort((a, b) => b[1].gap - a[1].gap);
    const maxGap = Math.max(1, ...list.map((x) => x[1].gap));
    $("#reasons").innerHTML = list.length ? list.map(([k, o], i) => `<div class="rs" style="animation-delay:${i * 80}ms">
      <div class="rs-top"><b>${esc(k)}</b><span>${o.n} account${o.n > 1 ? "s" : ""} • ${Math.round(o.gap)} pts gap</span></div>
      <div class="rs-bar"><i data-w="${(o.gap / maxGap) * 100}"></i></div>
      <div class="rs-who">${esc(o.who.join(", "))}</div></div>`).join("")
      : `<div class="empty">🎉 All accounts at or above 92% in ${monthLabel(m)}</div>`;
    setTimeout(() => document.querySelectorAll("#reasons .rs-bar i").forEach((el) => el.style.width = el.dataset.w + "%"), 80);

    // detail table
    const rows = [...short].sort((a, b) => a.pct - b.pct);
    if (!acc) rows.sort((a, b) => (a.channel || "").localeCompare(b.channel || "") || a.pct - b.pct);
    $("#shortSub").textContent = `· accounts below 92% in ${monthLabel(m)}`;
    $("#shortTbl").innerHTML = rows.length ? `<thead><tr><th>Account</th><th>Channel</th><th>SAMBC %</th><th>Gap to 92%</th><th>Reason for short PO fulfilment</th><th>Months below target</th><th>Status</th></tr></thead><tbody>` +
      rows.map((r, i) => { const s = shortfallStreak(r.name); const st = status(r.pct);
        return `<tr style="animation-delay:${i * 45}ms"><td>${esc(r.name)}</td><td>${esc(r.channel || "—")}</td><td class="cur">${fmt(r.pct)}</td><td class="gap">-${Math.round(TARGET - r.pct)} pts</td>
        <td>${esc(r.reason || "—")}${r.remarks ? `<br><small class="muted">${esc(r.remarks)}</small>` : ""}${r.po != null ? `<br><small class="muted">PO ${r.po.toLocaleString("en-IN")} • Fulfilled ${r.ful?.toLocaleString("en-IN") ?? "—"}</small>` : ""}</td>
        <td>${s}${s >= 3 ? ` <span class="streak">⚠ persistent</span>` : ""}</td><td><span class="badge ${st}">${statusTxt[st]}</span></td></tr>`; }).join("") + "</tbody>"
      : `<tbody><tr><td class="empty" colspan="7">No shortfall this month.</td></tr></tbody>`;
  }

  function render(animate = true) {
    if (!state.rows.length) return;
    const ents = entities();
    if (state.focus && !ents.some((e) => e.name === state.focus)) state.focus = null;
    renderHeader(); renderKPIs(ents); renderTable(ents); renderChart(ents); renderReasons();
    if (animate) { const mn = $("#main"); mn.classList.remove("fade"); void mn.offsetWidth; mn.classList.add("fade"); }
  }

  function fillMonths() {
    const all = months(), sel = $("#monthSel");
    if (!all.includes(state.month)) state.month = all.at(-1);
    sel.innerHTML = all.map((k) => `<option value="${k}" ${k === state.month ? "selected" : ""}>${monthLabel(k)}</option>`).join("");
  }

  /* ---------- toggle ---------- */
  function setView(v) {
    state.view = v; state.focus = null;
    document.querySelectorAll("#viewToggle button").forEach((b) => b.classList.toggle("active", b.dataset.view === v));
    moveInd(); render();
  }
  function moveInd() {
    const b = $("#viewToggle button.active"), ind = $(".seg-ind");
    ind.style.width = b.offsetWidth + "px"; ind.style.transform = `translateX(${b.offsetLeft - 4}px)`;
  }

  /* ---------- load / upload ---------- */
  function toast(msg, err = false) { const t = $("#toast"); t.textContent = msg; t.classList.toggle("err", err); t.classList.add("show"); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove("show"), 4200); }

  function readFile(file) {
    return new Promise((res, rej) => {
      const fr = new FileReader();
      fr.onload = (e) => {
        try {
          const wb = XLSX.read(new Uint8Array(e.target.result), { type: "array", cellDates: true });
          const name = wb.SheetNames.find((n) => /data|sambc|upload/i.test(n)) || wb.SheetNames[0];
          res(XLSX.utils.sheet_to_json(wb.Sheets[name], { defval: "", raw: true }));
        } catch (er) { rej(er); }
      };
      fr.onerror = rej; fr.readAsArrayBuffer(file);
    });
  }
  async function handleFile(file) {
    try {
      const { rows, skipped } = normaliseRows(await readFile(file));
      const up = new Set(rows.map((r) => r.m));
      state.rows = state.rows.filter((r) => !up.has(r.m)).concat(rows); // uploaded months replace existing ones
      state.source = "upload";
      localStorage.setItem(LS_KEY, JSON.stringify(state.rows));
      state.month = [...up].sort().at(-1);
      fillMonths(); render();
      toast(`✔ Loaded ${rows.length} rows for ${[...up].sort().map(monthLabel).join(", ")}${skipped ? ` (${skipped} rows skipped)` : ""}`);
    } catch (er) { console.error(er); toast("Upload failed: " + er.message, true); }
  }
  async function loadPublished() {
    const res = await fetch("data/sambc.csv?v=" + Date.now());
    const txt = await res.text();
    const wb = XLSX.read(txt, { type: "string", raw: true });
    return normaliseRows(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "", raw: true })).rows;
  }

  /* ---------- templates ---------- */
  const TPL_HEAD = ["Month", "Level", "Name", "Channel", "PO_Qty", "Fulfilled_Qty", "Fulfilment_Pct", "Short_Reason", "Remarks"];
  function downloadTemplate(kind) {
    const nextM = (() => { const l = months().at(-1); if (!l) return "Jan-27"; let [y, m] = l.split("-").map(Number); m++; if (m > 12) { m = 1; y++; } return monthLabel(`${y}-${String(m).padStart(2, "0")}`); })();
    const accts = [...new Map(state.rows.filter((r) => r.level === "Account").map((r) => [r.name, r.channel])).entries()];
    const sample = accts.map(([n, c]) => [nextM, "Account", n, c, "", "", "", "", ""]);
    if (kind === "csv") {
      const csv = [TPL_HEAD, ...sample].map((r) => r.map((x) => /[",]/.test(x) ? `"${String(x).replace(/"/g, '""')}"` : x).join(",")).join("\n");
      return save(new Blob([csv], { type: "text/csv" }), "VTC_SAMBC_Upload_Template.csv");
    }
    const wb = XLSX.utils.book_new();
    let dataRows;
    if (kind === "export") dataRows = [...state.rows].sort((a, b) => a.m.localeCompare(b.m)).map((r) => [monthLabel(r.m), r.level, r.name, r.channel, r.po ?? "", r.ful ?? "", Math.round(r.pct * 10) / 10, r.reason, r.remarks]);
    else dataRows = sample;
    const ws = XLSX.utils.aoa_to_sheet([TPL_HEAD, ...dataRows]);
    ws["!cols"] = [10, 10, 26, 12, 10, 13, 14, 36, 30].map((w) => ({ wch: w }));
    XLSX.utils.book_append_sheet(wb, ws, "Data");
    const ins = [
      ["VTC Control Tower – Monthly SAMBC / PO fulfilment upload"], [""],
      ["Column", "Required?", "What to enter"],
      ["Month", "Yes", "e.g. Dec-26, Dec 2026 or 2026-12. One upload can hold one or many months; uploaded months replace the same months already on screen."],
      ["Level", "No", "Account (default), Channel or Total. Add Channel / Total rows only if you want to override the auto-calculated figures."],
      ["Name", "Yes", "Account name (e.g. Apollo). For Channel rows: MR, Blinkit or Other Ecom. For Total rows: Grand Total."],
      ["Channel", "Yes for accounts", "MR, Blinkit or Other Ecom – used for the Channel-wise view."],
      ["PO_Qty", "Optional", "PO quantity / value. If PO_Qty and Fulfilled_Qty are given for every account, channel & total % are PO-weighted."],
      ["Fulfilled_Qty", "Optional", "Fulfilled / supplied quantity or value."],
      ["Fulfilment_Pct", "Yes*", "SAMBC / fulfilment %. Enter 92, 92% or 0.92. *Can be left blank if PO_Qty and Fulfilled_Qty are filled."],
      ["Short_Reason", "If < 92%", "Reason for short PO fulfilment, e.g. Stock shortage at DC, PO received late, Appointment slot not available, Price mismatch, Transport delay."],
      ["Remarks", "No", "Action plan / comments – shown in the shortfall detail."],
      [""], ["Status rules", "", "ON TRACK ≥ 92% • WATCH 85–91% • ALERT < 85%"],
    ];
    const wi = XLSX.utils.aoa_to_sheet(ins); wi["!cols"] = [{ wch: 16 }, { wch: 16 }, { wch: 110 }];
    XLSX.utils.book_append_sheet(wb, wi, "Instructions");
    const lists = XLSX.utils.aoa_to_sheet([["Channels", "Accounts", "Channel of account"], ...Array.from({ length: Math.max(3, accts.length) }, (_, i) => [CHANNELS[i] || "", accts[i]?.[0] || "", accts[i]?.[1] || ""])]);
    XLSX.utils.book_append_sheet(wb, lists, "Lists");
    XLSX.writeFile(wb, kind === "export" ? `VTC_SAMBC_Data_${months().at(-1) || ""}.xlsx` : "VTC_SAMBC_Upload_Template.xlsx");
  }
  function save(blob, name) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }

  /* ---------- wiring ---------- */
  function tick() {
    const d = new Date();
    $("#clock").textContent = `${String(d.getDate()).padStart(2, "0")}-${MON[d.getMonth()].toUpperCase()}-${d.getFullYear()} • ${d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`;
  }
  function wire() {
    document.querySelectorAll("#viewToggle button").forEach((b) => b.addEventListener("click", () => setView(b.dataset.view)));
    $("#monthSel").addEventListener("change", (e) => { state.month = e.target.value; render(); });
    $("#spanSel").addEventListener("change", (e) => { state.span = +e.target.value; render(); });
    $("#uploadBtn").addEventListener("click", () => $("#fileInput").click());
    $("#fileInput").addEventListener("change", (e) => { if (e.target.files[0]) handleFile(e.target.files[0]); e.target.value = ""; });
    $("#tplBtn").addEventListener("click", (e) => { e.stopPropagation(); $("#tplMenu").classList.toggle("open"); });
    document.addEventListener("click", () => $("#tplMenu").classList.remove("open"));
    document.querySelectorAll("#tplMenu button").forEach((b) => b.addEventListener("click", () => downloadTemplate(b.dataset.tpl)));
    $("#rotateBtn").addEventListener("click", () => {
      const btn = $("#rotateBtn");
      if (state.rotate) { clearInterval(state.rotate); state.rotate = null; btn.classList.remove("on"); document.body.classList.remove("tv"); toast("TV rotate off"); return; }
      state.rotate = setInterval(() => setView(state.view === "account" ? "channel" : "account"), 20000);
      btn.classList.add("on"); document.body.classList.add("tv"); toast("TV rotate on – switching views every 20 seconds");
    });
    $("#fsBtn").addEventListener("click", () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.());
    $("#resetBtn").addEventListener("click", async () => {
      localStorage.removeItem(LS_KEY);
      try { state.rows = await loadPublished(); state.source = "published"; state.month = null; fillMonths(); render(); toast("Reverted to published data"); } catch (er) { toast("Couldn't load published data", true); }
    });
    // drag & drop
    let dc = 0;
    window.addEventListener("dragenter", (e) => { e.preventDefault(); dc++; $("#drop").classList.add("show"); });
    window.addEventListener("dragleave", () => { if (--dc <= 0) { dc = 0; $("#drop").classList.remove("show"); } });
    window.addEventListener("dragover", (e) => e.preventDefault());
    window.addEventListener("drop", (e) => { e.preventDefault(); dc = 0; $("#drop").classList.remove("show"); const f = e.dataTransfer.files[0]; if (f) handleFile(f); });
    window.addEventListener("resize", moveInd);
    // keyboard: A / C to switch, R rotate
    window.addEventListener("keydown", (e) => { if (e.target.tagName === "SELECT") return; if (e.key === "a") setView("account"); if (e.key === "c") setView("channel"); });
    const p = new URLSearchParams(location.search);
    if (p.get("view") === "channel") state.view = "channel";
    if (p.get("tv") === "1") setTimeout(() => $("#rotateBtn").click(), 500);
  }

  async function init() {
    wire(); tick(); setInterval(tick, 1000);
    Chart.defaults.font.family = getComputedStyle(document.body).fontFamily;
    const saved = localStorage.getItem(LS_KEY);
    if (saved) { try { state.rows = JSON.parse(saved); state.source = "upload"; } catch { localStorage.removeItem(LS_KEY); } }
    if (!state.rows.length) { try { state.rows = await loadPublished(); } catch (er) { toast("Couldn't load data/sambc.csv – upload a file to begin", true); console.error(er); } }
    fillMonths();
    document.querySelectorAll("#viewToggle button").forEach((b) => b.classList.toggle("active", b.dataset.view === state.view));
    moveInd(); render();
  }
  document.addEventListener("DOMContentLoaded", init);
})();
