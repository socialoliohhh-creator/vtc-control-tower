# VTC Control Tower – SAMBC % / PO Fulfilment Dashboard

TV-style dashboard tracking PO fulfilment (SAMBC %) **account-wise** and **channel-wise** (MR, Blinkit, Other Ecom), month on month, with reasons for short PO fulfilment.

**Live:** https://OWNER.github.io/vtc-control-tower/

## Features
- Toggle **Account wise / Channel wise** (or press `A` / `C`), month picker, 3/6/12-month window
- KPI tiles: Grand total, top account / channel, accounts ≥ 92%, MoM growth, focus alert
- Status: **ON TRACK ≥ 92%**, **WATCH 85–91%**, **ALERT < 85%**
- MoM trend chart (click any row to focus it), sparklines and MoM change badges
- Reasons for short PO fulfilment (grouped by points of gap) + shortfall detail with "months below target" streak
- **Upload** monthly Excel/CSV (button or drag & drop) – parsed in the browser, nothing leaves the PC
- **TV rotate** mode (switches views every 20 s) – or open `?tv=1`; fullscreen button

## Monthly update
1. Click **Template → Excel template**, fill one row per account (Month, Name, Channel, Fulfilment_Pct or PO_Qty + Fulfilled_Qty, Short_Reason).
2. Click **Upload data**. Uploaded months replace the same months on screen and are saved in that browser.
3. To publish for **every screen**, export via **Template → Export current data** and save it as CSV over `data/sambc.csv` in this repo (or edit `data/sambc.csv` directly on GitHub). The 🗑 button discards local uploads and reloads the published file.

Channel and Grand Total figures are calculated automatically (PO-weighted when PO quantities are given, otherwise a simple average) unless you add `Level = Channel` / `Total` rows to override them.

Pure static HTML/JS – Chart.js and SheetJS are vendored in `assets/`.
