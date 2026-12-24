# OrgFeeSystem Web

React + Express + MySQL (XAMPP-compatible) rewrite of the **OrgFeeSystem** Java
desktop application, with a **3rd Normal Form (3NF)** database and **Docker**
support.

| Layer     | Technology                                                        |
| --------- | ----------------------------------------------------------------- |
| Frontend  | React 18 + Vite + React Router (new web layout, not the old Swing UI) |
| Backend   | Node.js + Express (REST API, JWT session in httpOnly cookie, bcrypt password hashing)   |
| Database  | MySQL / MariaDB (XAMPP ships MariaDB) — `school_org_3nf`, fully 3NF |
| Deployment| Docker Compose (app + database), or plain XAMPP for local dev     |

---

## Features

**Login & security**

- Role-based login (school ID works as a student's username), *Show password*
  checkbox, forced password change on first login (students start with
  `password`), deactivated user / deactivated organization gates, built-in
  **Super Administrator fallback login**, and an append-only **audit trail**
  of every security/money action.

**Super Administrator (system-wide)**

- Dashboard: Overall / Active / Deactivated users + Overall Collection with
  school-year, semester, month, ISO-week and day filters.
- Organization summary with collected totals and **Deactivate / Reactivate**
  actions (deactivated orgs block their members' logins).
- Account Management: filter by organization/role/name, **reset passwords**,
  activate/deactivate any account.
- Transactions and Expenses tabs listing every line across all organizations
  with totals and the same filters.
- Create **Students** (auto school ID, default password, **fees auto-charged**
  for the enrollment year), **Departments**, **Organizations**, and **Member
  accounts** (admin/treasurer/auditor per organization).

**Organization Admin**

- Dashboard: staff count, total collected, students enrolled.
- **Add Student Fee**: creates/updates the fee template and charges every
  eligible student (department orgs charge their department; school-wide orgs
  charge everyone; `Miscellaneous` may be charged repeatedly).
- Fees tab with student-name search + school-year/semester filters.
- Staff & Accounts: list, add (with optional School-ID lookup) and remove
  member accounts (removal is blocked while records still reference them).

**Treasurer**

- Dashboard: Collected today, paid students of N, outstanding fee rows, total
  collection, five most recent payments.
- **Record Payment**: search a student by school ID (fee/year/semester
  filters), tick fees, exact-amount-only validation, one receipt for many
  fees, same-school-year rule, row locking to prevent double payments.
- **Payment Receipts**: search + print official receipts (browser
  *Print → Save as PDF* replaces the old DOCX export).

**Auditor**

- Dashboard: Total Collected / Total Expense / Balance Left + expense list.
- **Record Expenses** with auto-generated unique reference numbers
  (`EXP-########-###`).
- **Report**: year/semester/month/day filters, totals (collected, expenses,
  net), combined ledger + payment lines + expense lines, printable
  (print/PDF replaces the desktop DOCX report).

**Student**

- Dashboard: Outstanding Balance, Total Paid, Total Assessed, Open Fees.
- My Fees: all / unpaid / paid views with balance per fee.
- My Receipts: grouped receipt history + printable receipt detail.

**Me page (new)**

- View and edit your own profile: full name, email, phone, short bio, avatar
  color — students also edit first/last name and section — plus change
  password. Available to every role from the top bar.

---

## Project structure

```
OrgFeeSystem-Web/
├── client/                 # React app (Vite)
│   ├── Dockerfile          # builds + serves with nginx, proxies /api
│   └── src/
│       ├── components/     # Layout (sidebar shell), UI widgets
│       └── pages/          # Login, Me, superadmin/, admin/, treasurer/,
│                           # auditor/, student/
├── server/                 # Express REST API
│   ├── Dockerfile
│   └── src/
│       ├── middleware/     # JWT auth + role guards
│       ├── routes/         # auth, me, meta, superadmin, admin, treasurer,
│       │                   # auditor, student
│       └── utils/          # audit trail, school-year helpers
├── database/
│   └── schema_3nf.sql      # 3NF schema + seed data (13 tables)
├── docker-compose.yml      # db + server + client
└── DEPLOYMENT_GUIDE.md     # beginner guide: GitHub + Ubuntu VM (VMware)
```

## The 3NF database (13 tables)

```
departments ──< organizations ──< fee_catalog ──< fee_assessments >── students
academic_years ──< fee_catalog            fee_assessments ──< receipt_items
organizations ──< org_memberships >── members ──1:1── users
members ──< payment_receipts ──< receipt_items
organizations ──< expenses >── members
audit_log (no FKs by design — history outlives the actors)
```

Normal-form notes are documented at the top of
[`database/schema_3nf.sql`](database/schema_3nf.sql). Key cleanups vs the
desktop database:

- fee names/prices live **only** in `fee_catalog` — `fees` became
  `fee_assessments` (fee_id FK + price snapshot at charge time);
- school years are an `academic_years` lookup table — no more repeated
  "2026-2027" text columns;
- contact data (email/phone/bio) lives only on `members`, academic data only
  on `students`;
- roles live in `org_memberships` (a member can belong to an organization);
- one unified semester domain `ENUM('1st','2nd')` (the API displays
  "1st Semester").

## Quick start — XAMPP (no Docker)

Prerequisites: [Node.js 18+](https://nodejs.org) and XAMPP.

1. Start **Apache + MySQL** in the XAMPP Control Panel.
2. Import the schema: open <http://localhost/phpmyadmin> → *Import* →
   choose `database/schema_3nf.sql` → Go. (It creates a **new** database
   `school_org_3nf`; your old `school_org` data is untouched.)
3. Configure and run the API:

   ```bash
   cd server
   cp .env.example .env        # Windows: copy .env.example .env
   # edit .env — XAMPP default is DB_USER=root with empty DB_PASSWORD
   npm install
   npm run dev                 # API on http://localhost:4000
   ```

4. In a second terminal run the frontend:

   ```bash
   cd client
   npm install
   npm run dev                 # open http://localhost:5173
   ```

## Quick start — Docker (one command)

Prerequisites: [Docker Desktop](https://www.docker.com/products/docker-desktop/).

```bash
cd OrgFeeSystem-Web
docker compose up -d --build
```

- Web app: <http://localhost:8080>
- API health: <http://localhost:4000/api/health>

The compose file starts MariaDB, imports `database/schema_3nf.sql`
automatically on the first run, and builds both apps. Set a real
`JWT_SECRET` (and super-admin password) in the `environment:` section of
`docker-compose.yml` or a `.env` next to it before real use.

## Demo accounts (from the seed data)

| Role            | Username        | Password       | Notes                          |
| --------------- | --------------- | -------------- | ------------------------------ |
| Super Admin     | `administrator` | `admin123`     | Built-in fallback (set your own via env!) |
| Admin (SOCE)    | `soce-admin`    | `admin123`     |                                |
| Treasurer (SOCE)| `soce-treasurer`| `treasurer123` |                                |
| Auditor (SOCE)  | `soce-auditor`  | `auditor123`   |                                |
| Student         | `2026200301`    | `password`     | Must change password at first login |

## API overview

| Area        | Endpoints (all under `/api`)                                             |
| ----------- | ------------------------------------------------------------------------ |
| Auth        | `POST /auth/login`, `GET /auth/session`, `POST /auth/logout`             |
| Me          | `GET|PUT /me`, `PUT /me/password`                                        |
| Meta        | `GET /meta/options`, `GET /meta/periods`                                 |
| Super Admin | `/superadmin/overview|accounts|transactions|expenses|students|members|departments|organizations`, `PUT /superadmin/orgs/:id/status` |
| Admin       | `/admin/dashboard|fees|members`, `GET /admin/students/:schoolId`         |
| Treasurer   | `/treasurer/dashboard`, `/treasurer/students/:schoolId/fees`, `POST /treasurer/payments`, `/treasurer/receipts[/:receiptNo]` |
| Auditor     | `/auditor/dashboard|expenses|report`                                     |
| Student     | `/student/dashboard|fees|receipts[/:receiptNo]`                          |

## Notes

- **Money** uses `DECIMAL` + explicit transactions with row locks, exactly
  like the desktop app (exact-amount payments, no overpay, no mixed school
  years on one receipt, no double-charging except `Miscellaneous`).
- **Printing** (receipts, reports) uses the browser print dialog — choose
  *Save as PDF* to replace the old DOCX files.
- The audit trail codes are the same as the desktop app
  (LOGIN, LOGIN_FAILED, RECORD_PAYMENT, RECORD_EXPENSE, ADD_FEE, ...).
