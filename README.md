# DLMI Spare Parts System

A mobile-first web app for the DLMI engineering store. It runs alongside SAP:
technicians find parts in seconds, stock updates live for everyone, and buyers
are alerted before a critical spare runs out.

**Stack:** Next.js 15 (App Router, TypeScript, Tailwind) on Vercel · Supabase (Postgres, Auth, Realtime).

## What it does

| Area | Screens |
|---|---|
| Technicians | Parts catalogue with search by any code or words, filters by machine / station / bin / stock level, multi-select, take and return with live stock, quick grab now and finish the details later in **My logs**, "needs restock" flag |
| Storekeeper (User A) | Everything above, plus registering out-of-stock parts in SAP, receiving stock, and **stock counts**: lock a few shelves or the whole store, count blind, count big differences again with a reason, and have a second person sign off before stock changes. `/try/count` is the same flow on sample data, with no sign-in or database |
| Buyers (Users B and C) | **Restock** board (alerted → registered in SAP → ordered → received), part settings (threshold, restock amount, reorder point, lead time, supplier, sourcing, warranty), suppliers |
| Admin | Users and roles, data issues queue from the Excel import, all of the above |
| Everyone | **Home**: greeting, a command box (rule-based, no AI model) that takes typed or spoken words and logs, orders, opens pages and finds parts, then a list of what needs attention and three key numbers. **Reports**: the full stock view, ABC analysis (parts ranked by money used or held) and savings (cheaper parts of the same type, size and material, shipping saved by ordering together), marked where prices are estimates. **History**: full audit trail with CSV export and a printable PDF audit report. **Quick log (chat)**: type "took 2 o-ring for A3S, leaking", confirm the match. **Procedures** library |
| Planning (storekeeper, buyers, admin) | **Reorder** suggestions (lead time stretched by holidays, shelf-life cap), **combined orders** per supplier, **wear cycles** with next due dates, **kits** found from parts replaced together, **service readiness**, **warranty** claims and supplier quality, **dead stock** value, holiday **calendar** |
| Admin settings | Demo data on/off, Microsoft Teams webhook, Power BI connection notes |

Alerts: when a part reaches 0 the storekeeper is told to register it in SAP and
the buyers are told to reorder, and a restock task is created. When it drops to
its threshold (default 1) it is marked high risk. Parts whose quantity was blank
in the Excel show as **Qty unknown** until a stock count confirms them.

Equivalent parts are suggested on each part page (same DIN/ISO/bearing number,
or same type and size), with a warning on OEM-only parts.

## Demo data

The real logbook covers only a few weeks, too little to show wear cycles, kits or
warranty checks. *Settings → Demo data* adds one year of **simulated** usage
(`stock_movements.is_simulated = true`), placeholder suppliers with assumed lead
times, estimated prices (`parts.price_estimated`) and a sample service plan. A
banner shows on every screen while it is loaded, the PDF audit report leaves it
out by default, real stock levels are never changed, and *Remove demo data*
deletes all of it.

## Integrations

- **Microsoft Teams:** when a restock task is created, the database posts an adaptive card (pg_net) to the webhook saved in *Settings*. Failures never block a stock movement.
- **End-of-shift reminder:** a pg_cron job at 18:00 Malaysia time notifies everyone who still has pending logs.
- **Power BI:** see below.

## Security model

- All stock changes go through one database function, `record_movement()`. Nobody can edit a quantity directly.
- Row Level Security on every table. Each role's permissions are checked inside the database, not only in the UI.
- Users sign in with a name and password (`name@dlmi.local` behind the scenes). Only an admin can create accounts.

## Run it locally

```bash
npm install
cp .env.example .env.local   # fill in the Supabase URL and publishable key
npm run dev
npm test                     # chat parser tests
```

Vercel needs the same two environment variables: `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.

## Database

The SQL migrations in `supabase/migrations/` build the whole schema, in order.

## Importing DLMI's data (real data never goes into git)

The workbook and everything in `data/` are git-ignored. To clean and load the
Master List and LogBook:

```bash
python -I scripts/import/clean_dlmi.py "path/to/TetraPak Parts List.xlsx" data/out
DLMI_ADMIN_PASSWORD=... node scripts/import/upload.mjs data/out/payload.json --replace
```

The cleaner trims and splits codes, merges duplicate part numbers, fixes
quantity and date typos, and reconciles the LogBook against the Master List.
Rows it cannot fix go to the **Data issues** queue instead of being deleted.
`data/out/cleaning_report.csv` lists every issue, for the written report and Power BI.

## Power BI

Migration 0008 creates a read-only role, `powerbi_reader`, with no password. An
admin turns it on once in the Supabase SQL editor (the password stays out of git):

```sql
alter role powerbi_reader with login password 'choose-a-strong-one';
```

In Power BI: *Get data → PostgreSQL*, server = the Session pooler host from
Supabase → Connect, database `postgres`, user `powerbi_reader.<project ref>`.
Ready-made views: `part_risk`, `reorder_suggestions`, `weekly_usage`,
`usage_by_part`, `usage_by_station`, `stock_by_machine`, `usage_by_category`,
`dashboard_kpis`, `part_wear_cycles`, `dead_stock`, `warranty_candidates`,
`supplier_quality`. Filter `stock_movements.is_simulated = false` for real data only.

See `docs/BUILD_PLAN.md` for the roadmap.
