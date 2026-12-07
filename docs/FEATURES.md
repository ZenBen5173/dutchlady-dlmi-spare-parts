# Feature checklist

✅ done · 🟡 partly done · ⬜ not started

Features marked **(demo data)** need a long usage history. The real logbook only covers a few weeks, so an admin can
load one year of clearly labelled **simulated** history from *Settings → Demo data* and remove it again in one click.

## Core features
| | Feature |
|---|---|
| ✅ | Import the Master List (1,617 rows) and the LogBook |
| ✅ | Merge duplicated part numbers (39 merged) |
| ✅ | Split cells holding two codes into one part with linked codes (26 cells) |
| ✅ | Rows that can't be fixed go to a data issues queue, nothing deleted (1,518 issues) |
| ✅ | Extract the photos from the Excel and link each to its part (1,409 photos, private storage) |
| ✅ | Flag parts with no photo (168, on the dashboard and data issues) |
| ✅ | Login with own name and password |
| ✅ | Each role sees only its own screens |
| ✅ | Part cards with photo, stock, bin, machine and red / amber / green colour |
| ✅ | Search by any code or words in the description |
| ✅ | Filter by machine, station and bin (`/parts?bin=A1` also works, e.g. from a shelf QR label) |
| ✅ | Select several parts at once |
| ✅ | Take / return with +/- and live stock on every screen |
| ✅ | Quick grab, then finish machine / station / reason later from a pending list |
| ✅ | End-of-shift reminder: notification at 6 pm every day to anyone with unfinished logs (pg_cron) |
| ✅ | In-app chat logging ("took 2 O-rings for the A3S Filler, leaking"): finds the part, you confirm |
| ✅ | Qty 0 → User A told to register in SAP, Users B and C told to reorder |
| ✅ | Qty 1 → marked high risk |
| ✅ | Restock task: alerted → registered in SAP → ordered → received |
| 🟡 | Alerts sent to Microsoft Teams (built; needs a Teams channel webhook pasted in Settings, not yet tested against a real channel) |
| ✅ | Admin sets threshold, restock amount, supplier, lead time, critical flag per part |
| ✅ | Admin manages users |
| ✅ | Weekly usage and restocks |
| ✅ | Most used parts, stations using the most parts |
| ✅ | Parts likely to run out next (average usage + lead time) |
| ✅ | Activity history: who, when, which part, how many, machine and station |
| ✅ | Stock count with gap between shelf and records |
| ✅ | Parts with blank quantity shown as "Qty unknown" until counted (added) |

## Differentiators
| | Feature |
|---|---|
| ✅ | Every code a part goes by links to one part, searching any finds it |
| ✅ | Add maker / supplier codes to a part |
| ✅ | Sourcing flag: OEM only / equivalent allowed / generic OK |
| ✅ | Suggest equivalents: same DIN/ISO/bearing number, or same type and size (159 parts have one); warns on OEM-only parts |
| ✅ | Wear-and-tear: parts replaced on a regular cycle, next due date and order-by date **(demo data)** |
| ✅ | Warranty period stored per part |
| ✅ | Failures inside warranty marked claimable, claim tracking, suppliers with repeated early failures **(demo data)** |

## Smart buying and planning
| | Feature |
|---|---|
| ✅ | Buyer sets each part's reorder point |
| ✅ | Suggested reorder point and order quantity: usage, lead time, holidays inside the lead time (Christmas, CNY, Raya, supplier shutdown), rubber shelf-life cap |
| ✅ | Combined ordering from the same supplier, with shipping saved and "due within 30 days" parts added |
| ✅ | Parts that go together found from history → one click to make a kit, kit readiness **(demo data)** |
| ✅ | Dead stock finder with money tied up (estimated prices, flagged as estimates) |
| ✅ | Service readiness check before a planned machine service, auto-filled from wear cycles |
| ✅ | Holiday and shutdown calendar |

## Audit and standards
| | Feature |
|---|---|
| ✅ | Exportable audit trail (CSV) |
| ✅ | Audit report as PDF (print view with summary and signature lines; simulated rows excluded by default) |
| 🟡 | Food-contact parts flagged (auto-guessed from description for seals, gaskets, lubricants; editable per part) |
| ✅ | Procedures library with document number, version and approval (5 drafts written, admin edits and approves) |

## Platform
| | Feature |
|---|---|
| ✅ | Database, security rules, live updates (Supabase) |
| ✅ | Real data loaded, kept out of GitHub |
| ✅ | Demo accounts for every role |
| ✅ | Demo data generator, labelled in the app with a banner, removable in one click |
| 🟡 | Installable on phones (app manifest; no offline mode) |
| 🟡 | Pushed to GitHub; Vercel deploys from the friend's account once the two environment variables are added |
| 🟡 | Read-only `powerbi_reader` database role with access to tables and views (an admin sets its password once) |
| ✅ | Automated tests for the chat parser (`npm test`) |
