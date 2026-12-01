# DormPay — Admin

The dormitory office's dashboard. Residents pay from the student payment page (`../user`) with an ABA PayWay KHQR. Payments land here automatically.

**Stack:** Next.js 16 · React 19 · TypeScript · Tailwind CSS 4 · Supabase (Postgres, Auth, Storage, RLS)

## Pages

| Route | Purpose |
|---|---|
| `/login` | Email or username and password (Supabase Auth). Only active rows in `admins` can enter. |
| `/overview` | Who has paid for the month, by room. |
| `/payments` | Every payment, filtered by month, status, room, school and grade. Approve or reject payments waiting for review (e.g. a wrong amount). Record a **cash** payment. |
| `/payments/unconfirmed` | QRs that expired before the page saw them paid. **Check with ABA** records any that were paid. |
| `/late-payments` | Let a student pay after the payment time has ended. |
| `/expenses` | Dormitory expenses, with CSV and Excel export. |
| `/residents` | Who lives in which room (CSV import, print, unpaid list). |
| `/setup` | The lists on the forms: rooms, schools, grades, majors, degrees. |
| `/settings` | Monthly fee, payment schedule and closed days, dormitory name, profile, password, admin users. |

## Data (Supabase)

The database is built by the files in `supabase/migrations/`, run **in filename order**. Starting rows are in `supabase/seed.sql`. Every migration is safe to run again.

RLS: only active admins can read or change data. The student page writes with the service-role key from its server, so anonymous visitors cannot read anything.

## Setup

1. In the Supabase SQL Editor, paste and run `supabase/setup.sql` (all migrations + seed in one file). Or run every file in `supabase/migrations/` in order, then `supabase/seed.sql`.
2. In Supabase **Authentication → Providers**, keep Email on and **turn off sign-ups**.
3. `cp .env.example .env.local` and fill it in.
4. Create the first admin, then start the app:
   ```bash
   npm install
   npm run create-admin -- admin@yourdorm.com "Your Name" 'a-strong-password'
   npm run dev
   ```
5. In the dashboard, add your **Rooms**, check the **Schools**, and set the **Monthly fee** in Settings.

## Going live (Vercel)

Set these in Vercel → Project → Settings → Environment Variables (Production), then redeploy:

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | From Supabase → Project Settings → API |
| `SUPABASE_SERVICE_ROLE_KEY` | Server only, never `NEXT_PUBLIC_` |
| `CRON_SECRET` | Random secret: `openssl rand -hex 32` |
| `USER_APP_URL` | The student payment page's public https address |
| `ADMIN_RECHECK_SECRET` | The **same** value as in the student app |

## Scripts

`scripts/` holds one-off tools that run with `.env.local` (`npm run create-admin`, `npm run test-qrs:seed` / `test-qrs:verify` / `test-qrs:clear`). The `test-qrs` scripts write TEST rows. Run them only against a test database, or clear them afterwards.
