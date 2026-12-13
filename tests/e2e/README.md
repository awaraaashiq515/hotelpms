# End-to-end tests

> **Never point this suite at a live property.** It writes reservations,
> charges and payments. `playwright.config.ts` refuses to start against
> `ordermintpms.in`, `ordermintpms.tech` or `ordermint.in`, but that guard only
> covers hosts it knows about — the rule is yours to keep.

## Running them

```bash
# 1. Disposable database (port 5433, in-memory, gone when you stop it)
docker compose -f docker-compose.test.yml up -d

# 2. Point the app at it, in your .env or your shell
export DATABASE_URL="postgresql://pmstest:pmstest@127.0.0.1:5433/ordermint_pms_test"

# 3. Migrate and seed
npm run db:test:reset

# 4. Run
npm run test:e2e           # headless
npm run test:e2e:ui        # Playwright's interactive UI
npm run test:e2e:report    # open the last HTML report

# 5. Tear down
docker compose -f docker-compose.test.yml down -v
```

Playwright starts the app itself (`npm run dev:test`) and reuses one already
running on port 3000 if it finds one.

## Environment

| Variable | Needed for | Default |
|---|---|---|
| `DATABASE_URL` | everything | none — must be set |
| `JWT_SECRET` | signing the test session | the app's development fallback |
| `E2E_BASE_URL` | where the suite points | `http://127.0.0.1:3000` |

`.env*` is gitignored, so these are not committed. CI sets them in
`.github/workflows/test.yml`.

## A note on migrations

`prisma/migrations/migration_lock.toml` declares `provider = "sqlite"` while
`prisma/schema.prisma` declares `postgresql`. Prisma therefore refuses
`migrate deploy` against Postgres with error **P3019**, so the migration
history cannot build a Postgres database at all.

CI and `npm run db:test:reset` work around it with `prisma db push`, which
builds the schema directly from `schema.prisma`. That is the right tool for a
disposable test database, but it means the repo has **no usable migration path
for its production database** — worth fixing separately, because it also means
there is no reviewable record of schema changes.

## How authentication works

The login route requires a captcha whose answer lives only inside a
server-encrypted cookie, so a test cannot solve it. Rather than add a captcha
bypass to the login route — a hole in an auth control, shipped to production,
purely for test convenience — `global-setup.ts` signs a session JWT with the
same secret and cookie name the app uses and saves it as Playwright storage
state. Every spec then starts signed in.

The production auth path is untouched. The login screen itself is still covered
by `login.spec.ts`, which runs from a clean context with no stored session.

## What is here

| Spec | Covers |
|---|---|
| `login.spec.ts` | The sign-in screen signed out: fields, captcha, validation, and that a protected route redirects |
| `smoke.spec.ts` | 16 main screens load for a signed-in operator with no uncaught error, no 5xx from the app's own origin and no unexpected console error |

## What is deliberately not here

- **GST slab arithmetic.** `computeRoomGst` is a pure function and is covered
  properly in `tests/unit/gst.spec.ts` and `tests/unit/gst-audit-fixes.spec.ts`,
  including the ₹7,500 boundary on both sides. Re-asserting it through a
  browser would be slower and prove less.
- **Deep flows** — booking through to a settled folio and a rendered invoice.
  That is the next layer worth building, and it needs richer fixtures than
  `prisma/seed-e2e.ts` currently creates. It is not started, rather than
  half-written.

## Fixtures

`prisma/seed-e2e.ts` runs after `prisma/seed.ts` and adds, on test property
`MB01`:

- **E2E Standard** at ₹4,500/night, two rooms — at or below the ₹7,500 GST
  threshold, so the 5% slab
- **E2E Suite** at ₹9,500/night, one room — above it, so the 18% slab
- One fictional guest, with a phone number in the reserved 555 range so it can
  never dial a real person

Everything it creates is prefixed `e2e-` or `E2E-`, so test data is obvious in
a database browser and trivial to delete.
