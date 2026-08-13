# Responsive Rollout — Manual Mobile Verification Checklist

`resize_window` is broken in the automated environment (Phases 24/36/38), so mobile
reflow is verified by a real narrow-viewport walkthrough — the same method Phase 38.4
used. Open each page below on a phone (or a real narrow browser window < 768px, e.g.
DevTools device toolbar at 390px), signed in as the listed role, and confirm the table
collapses to the stacked **card** layout (not a squished/overflowing table). Demo data
is seeded, so every screen shows real content.

**What "pass" looks like on each:** a card-per-row list (rounded cards, one record each,
labelled fields stacking vertically), no horizontal page scroll, action buttons/links
comfortably tappable (~44px), and any status badges preserved. At ≥768px the original
desktop table returns.

## New in this rollout (Tasks 1–7)

| Screen | URL | Role to reach it |
|---|---|---|
| Customers | `/customers` | super_admin, branch_manager, cashier, medical_secretary |
| Suppliers | `/suppliers` | super_admin, branch_manager, inventory_manager |
| Services | `/services` | super_admin, admin |
| Staff | `/staff` | super_admin, general_manager, hr_admin |
| Departments | `/departments` | super_admin, general_manager, hr_admin |
| Branches | `/branches` | super_admin |
| Appointments | `/appointments` | doctor, medical_secretary, general_manager, super_admin |
| Seminar attendance | `/seminars/demo-sem-01` | protocol, general_manager, super_admin |
| Audit log | `/audit-log` | it_admin, admin, super_admin |
| Settings | `/settings` | admin, super_admin |
| Roles — reassignment **and** capability matrix | `/roles` | super_admin |
| Expenses | `/expenses` | finance_admin, super_admin |
| Payroll | `/payroll` | finance_admin, super_admin, general_manager, hr_admin |
| Leave (my requests) | `/leave` | any staff |
| Leave review | `/leave/review` | branch_manager, general_manager, hr_admin, super_admin |
| Attendance | `/attendance` | branch_manager, general_manager, hr_admin, super_admin |
| Sales report | `/reports/sales` | super_admin, general_manager, branch_manager, cashier |
| Inventory report | `/reports/inventory` | super_admin, general_manager, branch_manager, inventory_manager |
| P&L report | `/reports/pnl` | super_admin, finance_admin, general_manager |

**Interaction spot-checks (do these on mobile):**
- **Appointments** — tap a scheduled row's status controls; the Cancel flow reveals a reason input; confirm it works in the card.
- **Pending deliveries** (POS / customer with a backorder) — the **Fulfil** button works from the card.
- **Roles** (`/roles` as super_admin) — the per-role capability cards let you toggle an override, same as the desktop grid; **reset it after** so no demo override lingers.
- **Leave review** — approve/reject controls work from the card.
- **Settings** — add/edit/delete a setting from the card view.

## Already responsive (Phase 38.4 — sanity re-check)

| Screen | URL |
|---|---|
| POS / Checkout | `/pos` |
| Products | `/products` |
| Stock | `/stock` |
| Sales Log | `/pos/sales` |

## If anything fails
Note the screen + what looked wrong (overflow, unreadable, control too small, missing
content). Each table follows the same `ProductTable.tsx` `md:hidden` card pattern, so a
fix is localized to that one component/page.
