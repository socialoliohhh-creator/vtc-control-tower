# VTC Command Center – MR + E-com Fill Rate (SAMBC)

One TV screen that shows where VTC loses fill rate. Target: **SAMBC ≥ 95%** (green ≥ 95, amber 90–95, red < 90).

## Pages (rotate every 30 s in TV mode)
1. **Summary** – SAMBC, units short, open PO value, P&G no-allocation, POs expiring in 48 h; channel vs 95%, worst customers, why we lost units; expiring-PO ticker
2. **Channel** – MR / Blinkit / Other E-com, 3-month trend vs 95% (tap a channel → its customers)
3. **Customers** – worst first with PO qty, supplied, short (tap a customer → its loss reasons)
4. **Categories** – CFR by sub-brand form, top short sub-brands and SKUs, P&G no-allocation flag
5. **Loss reasons** – units lost by reason per channel, owner tagged **P&G (blue)** or **VTC (orange)**
6. **Open PO expiry** – open POs by time to expiry (expired, < 24 h, < 48 h, < 72 h)
7. **Hub trucks** – truck loading status by dock

Open `?tv=1` for kiosk mode; `?page=customers&month=2026-11` to deep-link. Arrow keys switch pages, `t` toggles TV mode.

## Daily update
1. **Template → Upload template (.xlsx)**. Fill `PO_Lines` (one row per PO line, brief fields), optionally `Customer_Summary` (customer-level SAMBC for older months) and `Trucks`.
2. **Upload**. Every sheet in the workbook is detected automatically. PO lines replace that month; uploads are kept in that browser.
3. To publish to every screen: **Template → Export current data**, then commit the file as `data/seed.json`. Published data auto-refreshes every 15 min.

Reason codes follow a fixed list (see `Reason_Codes` sheet); common misspellings such as "Dimnad Spike" are mapped automatically.

Seed data: Nov-26 = actuals from the developer brief; Oct-26 / Dec-26 and trucks are samples.

Static HTML/JS (Chart.js + SheetJS vendored in `assets/`). Phase 2: Supabase database, Vercel hosting and staff login.
