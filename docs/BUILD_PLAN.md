# DLMI Spare Parts System: Build Plan

A mobile-first web app with the dashboard built in. It runs alongside Dutch Lady's SAP system and does not replace it.
Scope: everything in *DLMI To Build*, delivered in phases so there is a working demo early.

## 1. Stack

| Layer | Choice | Why |
|---|---|---|
| Frontend | Next.js (App Router) + TypeScript + Tailwind + shadcn/ui, installable as a PWA | Mobile-first, one codebase for technician screens and the admin dashboard |
| Hosting | Vercel, auto-deploying from `main` on GitHub. Each PR gets a preview URL | Free, zero config |
| Database | Supabase Postgres | Real relational data. Power BI can connect to it directly through a read-only user |
| Auth | Supabase Auth. Users sign in with name + password (the name maps to an internal email such as `faizal@dlmi.local`) | Matches the briefing's "Name and Password" login |
| Live stock | Supabase Realtime on `parts` and `stock_movements` | A take on one phone updates every screen right away |
| Photos | Supabase Storage (private bucket) | About 1,400 images, kept out of GitHub |
| Alerts | Postgres trigger → Edge Function → Microsoft Teams webhook + in-app notifications (+ email) | Matches the briefing's Teams alert mock-up |
| Scheduled jobs | `pg_cron` + Edge Functions | Nightly prediction, end-of-shift pending-log reminder, weekly report |
| Chat logging | Claude API (`claude-haiku-5-5`) parses free text into a draft movement, with a rule-based fallback | Technicians confirm the result before it is saved |
| Data pipeline | Python (pandas, openpyxl), run locally | Cleaning plus import of the Master List, LogBook and images |

## 2. Keeping DLMI data out of GitHub

- `data/` and `*.xlsx` are in `.gitignore`. The real workbook stays on your machine only.
- `scripts/import/` contains only code. It reads the local workbook, cleans it and loads it into Supabase. Photos go to Storage.
- The repo includes `seed/demo_parts.csv` with **fake** parts, so anyone can run the app without real data.
- Secrets (Supabase keys, Teams webhook, Claude API key) live in `.env.local` and in Vercel environment variables. They are never committed.

## 3. Data model (main tables)

- `profiles`: user, display name, role (`technician` | `storekeeper` | `buyer` | `admin`), active
- `parts`: id, primary code, description, category, qty_on_hand, bin, machine_id, station_id, status (0 / 1 / ok), is_food_contact, sourcing (`oem_only` | `equivalent_ok` | `generic_ok`)
- `part_codes`: every code a part goes by (Tetra Pak, maker, supplier), so a search on any of them finds the part
- `part_images`: image path, primary flag
- `machines`, `stations`, `bins`, `suppliers` (contact, lead time, holidays)
- `part_settings`: alert threshold, restock qty, reorder point (set by a person) plus the suggested value, lead time, critical flag, warranty months, shelf life
- `stock_movements`: who, when, part, qty ±, type (`take` | `return` | `receive` | `count_adjust` | `import`), machine, station, reason, status (`pending` | `complete`), source (`app` | `chat` | `import` | `simulated`)
- `restock_tasks`: part, status `alerted → registered_in_sap → ordered → received`, with who and when for each step
- `notifications`
- `data_issues`: source row, issue type, status (rows that could not be fixed automatically)
- `stock_counts` + `stock_count_lines`: counted vs system qty, variance
- `part_failures`: links to warranty claims
- `kits` + `kit_parts`
- `service_plans` + `service_plan_parts`
- `calendar_events`: shutdowns, Raya, CNY
- `procedures`: doc number, version, approval date, steps

All stock changes go through one Postgres function, `record_movement()`. It updates `qty_on_hand` atomically, writes the history row and fires alerts. Row Level Security enforces what each role can do.

## 4. Phases

### Phase 0: Setup (day 1)
- [ ] Create a Supabase project and a Vercel account linked to this repo (**you do this, with your accounts**)
- [ ] Scaffold Next.js + Tailwind + shadcn, ESLint/Prettier, `.gitignore` with data excluded, `.env.example`
- [ ] Supabase CLI migrations folder, plus GitHub Actions for lint/typecheck/build

### Phase 1: Data cleansing and import
- [ ] Clean the Master List: drop the blank formatting rows, trim and stringify codes, merge the 36 duplicated part numbers, split the 26 cells that hold two codes into `part_codes`, clean quantities (`` `1``, `" 2"`, `5.0M`, part number in the qty cell), and standardise machine names
- [ ] Clean the LogBook: fix date typos (2025-04 → 2026-04, 2027 → 2026), sort, recalculate balances, reconcile against the Master List
- [ ] Send rows that cannot be fixed (181 blank part numbers, 869 with no machine, …) to `data_issues` instead of deleting them
- [ ] Extract the ~1,400 embedded images (from the `xl/media` + drawing anchors → row mapping), upload them to Storage, flag the 169 parts with no photo
- [ ] Derive extra fields: category from the description, maker brand, DIN/ISO standard, size
- [ ] Export the cleaning report as CSV (useful for the teammates writing the report)

### Phase 2: Core technician app
- [ ] Login with roles, plus a role-based nav
- [ ] Parts catalogue: cards with photo, stock, bin, machine, and red / amber / green status
- [ ] Search by any code or description words, filter by machine / station / bin, multi-select
- [ ] Take / return with +/- and live updates everywhere
- [ ] Quick grab → pending list → finish machine/station/reason later, with an end-of-shift reminder
- [ ] Part detail page: history, codes, settings, open tasks

### Phase 3: Alerts and SAP hand-off
- [ ] At qty 0: notify User A (register in SAP) and Users B/C (reorder). At qty 1: mark high risk
- [ ] Restock task board: alerted → registered in SAP → ordered → received (receiving adds stock)
- [ ] Teams webhook + in-app notification centre
- [ ] Admin: users, thresholds, restock amounts, suppliers, lead times, critical flag, and fixing items in the data-issues queue

### Phase 4: Reports, prediction, stock count
- [ ] Dashboard: weekly usage vs restocks, top parts, top stations, stock-health KPIs
- [ ] Run-out prediction: average usage (Croston/SBA for intermittent demand) + lead time → days of cover, run-out date, at-risk list
- [ ] Activity history with filters
- [ ] Stock count: storekeeper counts a shelf, the app shows the variance, a count adjustment is posted with a reason
- [ ] Clearly labelled simulated history (toggle) so the prediction can be demoed at scale. Real data only has 43 log rows

### Phase 5: Differentiators
- [ ] Cross-referenced codes UI plus sourcing flag (OEM only / equivalent / generic), with food-contact parts locked to certified material
- [ ] Wear-and-tear cycles: detect parts replaced on a regular interval, remind the buyer before the next one is due
- [ ] Warranty: store the warranty period, mark a failure inside warranty as claimable, show suppliers with repeated early failures
- [ ] In-app chat logging: "took 2 O-rings for the A3S Filler jaw system" → draft movement → confirm

### Phase 6: Smart buying and planning
- [ ] Suggested reorder point from usage, lead time, warranty, rubber shelf life, shutdowns and holidays (a person still sets the final value)
- [ ] Combined ordering: other parts from the same supplier due soon, shipping saved vs extra stock held
- [ ] Parts that go together: co-withdrawal and same-station analysis, then kits
- [ ] Dead stock finder: no movement for N days, or a machine no longer in use, with money tied up (needs unit prices)
- [ ] Service readiness check for a planned machine service

### Phase 7: Audit and standards
- [ ] Exportable audit trail (CSV/XLSX/PDF), with food-contact parts and food-grade lubricants flagged (FSSC 22000 / ISO 9001)
- [ ] Procedures library: withdraw, receive, reorder, stock count, urgent breakdown. Each has a doc number, version and approval date

### Phase 8: Polish and handover
- [ ] PWA install, offline-tolerant queue for takes, accessibility, mobile QA
- [ ] Tests: unit tests for `record_movement` / alerts / prediction, Playwright e2e for the main flows
- [ ] Read-only Postgres user for the team's Power BI dashboard
- [ ] Demo accounts per role plus a video demo script

## 5. Inputs still needed from DLMI / the team
- Unit prices (dead stock, savings), supplier lead times, critical-part list, warranty periods
- Longer SAP goods-issue history if available (improves prediction)
- Teams channel webhook URL (or use in-app + email only for the demo)
- Claude API key for chat logging (or use the rule-based parser only)
