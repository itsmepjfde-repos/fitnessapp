# DANNY'STHENICS Coach Pro

## Run locally

**Prerequisites:** Node.js 20.19+ or 22.12+.

1. Install dependencies with `npm install`.
2. Copy `.env.example` to `.env` and set your MySQL connection details and a
   `JWT_SECRET` of at least 16 characters.
3. Start the app with `npm run dev`.

When `MYSQL_HOST` is empty, the app uses local preview data. That data is
in-memory and is not suitable for a deployed environment.
Local development listens on `127.0.0.1`. Set `HOST=0.0.0.0` only if you need
to access the dev server from another device on your network.
For an existing MySQL database, apply `db/add_workouts_table.sql`, then run
`db/migrate_checkin_workouts_to_catalog.sql` once to connect attendance tags
to the catalog. The migration preserves tag rows while rebuilding the
association table for TiDB compatibility. Agility and Flexibility are retained
as inactive legacy categories so historical check-ins remain valid. The
authenticated API and UI read the active catalog for new check-ins; inactive
categories remain visible and editable in member history.
For an existing database, run `db/add_member_demographics.sql` once to add
date of birth, age, gender, and date of joining to members. The destructive
`db/clear_member_data.sql` script clears members and their attendance/workout
history, progress logs, and associated outreach logs; back up the database
before running it. It does not clear the workout catalog, coaches, or settings.
For attendance notes, apply `db/add_attendance_trainer_comment.sql` once to
add the optional per-check-in trainer comment column.
Attendance rows support inline check-in time edits; the shared Save All action
persists time, workout changes, and optional per-check-in trainer comments
together. Comments are limited to 500 characters and can be viewed from the
info icon beside the matching visit in Workout Analytics. Select rows with the
table checkboxes to remove check-ins in bulk after confirmation.

## Deploy to Vercel

Import the repository into Vercel with the project root as the **Root
Directory**. The included `vercel.json` builds the Vite frontend into `dist`,
serves the Express API from `api/index.ts`, and routes frontend paths to the
single-page app.

Add these variables in **Vercel Project Settings → Environment Variables** for
each environment you plan to deploy (Production, Preview, and/or Development):

| Variable | Required | Notes |
| --- | --- | --- |
| `MYSQL_HOST` | Yes | Reachable MySQL/TiDB host |
| `MYSQL_PORT` | No | Defaults to `3306` for MySQL; use `4000` for the TiDB Cloud endpoint configured for this project |
| `MYSQL_USER` | Yes | Database user |
| `MYSQL_PASSWORD` | As required by your database | Never add credentials to source control |
| `MYSQL_DATABASE` | No | Defaults to `dannysthenics` |
| `MYSQL_SSL` | No | Set to `true` when the database requires TLS; required for TiDB Cloud Starter/Essential |
| `JWT_SECRET` | Yes | Use a unique random value of at least 16 characters |
| `COACH_ADMIN_PASSWORD` | No | Optional shared admin login override. When set, it replaces SQL account password login until unset. |

Vercel API startup checks for `MYSQL_HOST`, `MYSQL_USER`, and a valid
`JWT_SECRET`. This prevents a deployment from silently using temporary preview
storage or nonpersistent per-instance signing keys. Redeploy after changing
environment variables.

The local `.env` file is ignored by Git. Configure deployment secrets in
Vercel's environment settings rather than committing them.

## Validate before deployment

Run `npm run lint` and `npm run build`.



***
Implemented the Analytics dashboard and manual refresh flow.

Added authenticated APIs: GET /api/analytics reads saved rollups; POST /api/analytics/refresh recalculates and saves them.
Added the month selector and three charts, with refresh status, in AnalyticsScreen.tsx. Analytics is available from the navigation.
Added MySQL rollup tables to schema.sql and a one-time migration for your existing database: add_analytics_rollups.sql.
Before using it with MySQL: apply the migration once to the same database your app uses, then restart the app and click Refresh analytics. Normal page loads will read the saved aggregates; after new attendance is recorded, click Refresh again. I haven’t applied the migration or run the aggregation against your database.

Type-check and production build passed. I also tested refresh and chart display in isolated preview mode. The MySQL aggregation code has not been validated against your live database.
