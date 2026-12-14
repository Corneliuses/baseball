<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Cornelius Team Manager

An invite-only PWA for one person who coaches youth baseball **and basketball** teams
across seasons. The coach sets a schedule and, for baseball, a standing batting order and
positions chart; parents RSVP their kids and see where and when their kid is playing, on a
phone, at a field or a court. The name lives in one constant, `APP_NAME`
(`src/lib/app-name.ts`, with `APP_SHORT_NAME` for the manifest) — see Gotchas.

**Read `.agents/app-brainstorm/youth-baseball-team-manager/` before non-trivial work.**
`product-brief.md` is the scope and `stack-decisions.md` is 17 numbered decisions with
rationale. Both are a decision record — change them only when a decision is actually
being revised, not to reflect code.

## Repository Structure

```
prisma/            # schema.prisma — the domain model, heavily commented
public/            # Static assets: the crest, the PWA icon set, and sw.js (see Gotchas)
src/app/           # Next.js App Router pages and layouts
src/lib/           # Domain logic. Pure, DB-free modules live here with co-located tests
src/emails/        # React Email templates, their pure props builders, and the shared brand shell
src/generated/     # Prisma client output — gitignored, regenerate with pnpm db:generate
src/components/    # Shared UI: shadcn primitives in ui/, plus the diamond and its geometry
docs/design/       # The design plan and its SVG mockups — kept in step with the code by a test
.agents/           # Product brief and stack decisions (decision record — do not edit)
.claude/           # Agent config: workflow skills, agent defs, permissions (do not edit)
```

`src/app/` now has real routes: `/` (auth-gated landing), `/signin` (one "Sign in with
Kernel ID" button into the auth service, plus every sign-in failure's message),
`/api/auth/login` and `/api/auth/callback` (the two halves of an OpenID Connect login with
the auth service — the callback is where the invitation gate runs and the only place a
session is minted), `/invite/[token]`
(unauthenticated invitation accept page — deliberately outside proxy.ts's matcher),
`/profile` (the signed-in person's own name and phone — global, not team-scoped, since
those are `User` columns — and the app's only sign-out, a server action that deletes the
`Session` row and ends the auth service's own session too), and `/t/[teamId]/` (team
home — the parent dashboard: a player card per kid (`MiniDiamondHero` field art, jersey
dot, slab name plate, chart-line marquee) and the next three events, every one of them answerable in one tap — settings, roster,
members, the owner-only returning-player picker at `roster/returning`, the coach-only
bulk parent invite at `roster/invite`, the coach-only member directory, the coach-only
roster entry detail at `roster/[entryId]`, the schedule at `schedule` /
`schedule/[eventId]`, the read-only chart at `view`, the two coach-only drag-and-drop
chart editors — the batting order at `chart` and the positions diamond at
`chart/positions` — and team email messaging at `messages` (coach-only broadcast
history) and `messages/new` (the compose form every role uses), basketball's playbook at
`playbook` (every member: each chosen play by name with an animation of it running) and
`playbook/edit` (coach-only: tick up to five plays from the library), its at-home twin
`skills` / `skills/edit` (solo drills with no hoop, same shape), plus `/t/new` for
owner-gated team creation, which asks for the team's sport (fixed from then on). The four
chart routes — `view`, `readiness`, `chart` and `chart/positions` — `notFound()` for a team
whose sport has no chart (rule 4 below), so a pasted URL behaves like a missing page. Outside `/t/` entirely — because `proxy.ts` would bounce a
cookie-less calendar app to sign-in — `/api/calendar/[token]` serves each team's ICS
feed, authorized by the capability token in the URL (`Team.calendarToken`) rather than a
session; the subscribe URL is surfaced on the schedule page. `/api/cron/reminders` is the
other cookie-less endpoint — a Vercel Cron target that mails day-of reminders, authorized
by a `CRON_SECRET` bearer token. `/api/push/subscription` is session-authenticated and
per-person rather than per-team: it registers and removes the caller's own Web Push
subscriptions for the opt-in card on `/profile`.

**Contact details are staff-facing.** A parent never sees another family's phone or
email: `/directory` and `roster/[entryId]` are both COACH+, and the team home page gives
parents a coaching-staff-only contact card (`listCoachContacts`) so "ask your coach" is
an actual route. `/profile` is the counterpart — the one place a person reads back, and
fixes, what the team has on file for them.

## Tech Stack

- **Language**: TypeScript 5.9, `strict: true`
- **Framework**: Next.js 16.2 (App Router), React 19.2
- **Database**: Neon Postgres (via Vercel Marketplace) — *not* Prisma Postgres
- **ORM**: Prisma 7.9 with the `@prisma/adapter-pg` driver adapter
- **Auth**: the auth service at auth.corneliuses.com ("Kernel ID") over OpenID Connect,
  through `@corneliuses/auth-client`; it signs people in with an emailed code or Google.
  The app keeps its own database sessions and decides who gets in (see the sign-in
  gotcha below)
- **Styling**: Tailwind CSS 4
- **Drag & drop**: `@dnd-kit` (core, sortable, utilities)
- **Animation**: `motion` v12 — import via `LazyMotion` + `m`, not the top-level `motion`
- **Email**: Resend + React Email
- **Push**: `web-push` + self-generated VAPID keys (Decision 8) — an enhancement layered
  on email, never a replacement
- **Validation**: Zod 4
- **Testing**: Vitest 4 + Testing Library, jsdom
- **Hosting**: Vercel
- **Package manager**: pnpm 10 — never npm or yarn

## Commands

| Purpose | Command |
|---|---|
| Dev server | `pnpm dev` |
| Build | `pnpm build` |
| Lint | `pnpm lint` |
| Type check | `pnpm typecheck` |
| Tests | `pnpm test` |
| Tests (watch) | `pnpm test:watch` |
| **All checks** | `pnpm check` |
| Regenerate Prisma client | `pnpm db:generate` |
| Create + apply a migration (dev only) | `pnpm db:migrate` |
| Apply existing migrations (production) | `pnpm db:deploy` |
| Browse data | `pnpm db:studio` |

`pnpm check` runs lint → typecheck → test and is what to run before reporting work done.

`.github/workflows/ci.yml` runs the same three on every pull request and every push to
main, plus a build — the half `pnpm check` cannot cover, since it never asks Next to
compile. **CI builds with `pnpm exec next build`, never `pnpm build`.** The package script
is `prisma migrate deploy && next build`, which is right on Vercel and wrong in CI:
Preview and Production share one `DATABASE_URL`, so the migrate step would apply
migrations to the production database from any branch, on every pull request. Nothing is
lost by skipping it — every route under `/t/[teamId]` is server-rendered on demand, so the
build reads no data and needs no `DATABASE_URL`. If that ever stops being true (a route
becomes static and queries at build time), CI needs a throwaway database, not the shared
URL.

## Architecture

Server Actions for mutations; Route Handlers only for things needing a real HTTP endpoint
(the auth service's login and callback, the ICS feed, push subscription registration, the
reminder cron target). No separate API layer.

### Team scoping

Team ID lives **in the URL** (`/t/[teamId]/…`), never in a cookie or session. Hidden
"active team" state is how you open last season in one tab and write this season's chart
into it. Every scoped page loader and server action resolves access first.

`src/lib/team-access.ts` holds the pure decision function. Archived teams (`archivedAt`
non-null) reject **every** write regardless of role, owner included.

### Proxy is optimistic-only

`proxy.ts` (Next 16's renamed Middleware) does exactly one job here: redirect to sign-in
when no session cookie is present, matching `/t/:path*` and `/profile`. It must stay
that way — matching another signed-in-only path is fine, reading the database there is
not.

It redirects to `/signin`, **never into `/api/auth/login`**. Proxy runs on prefetches, and
starting a login mints a pending-login cookie and sends the browser to another origin —
wired here, hovering a link would begin a login.

Do **not** move the membership, role, or archived check into it. Proxy runs on every
request including prefetches, so a database lookup there fires on link hover; the Next.js
docs explicitly say to keep it to cookie reads and not to use it as an authorization
solution. More fundamentally it cannot be the boundary: a server action POSTs to the
current page URL, so Proxy can see `/t/team-A/roster` but not which record the action
mutates. Only the action knows that, which is why `requireTeamAccess` runs inside it.

### The data model — four rules that are easy to break by being helpful

These are structural, not stylistic. Read the comments in `prisma/schema.prisma`.

1. **People are global; participation is team-scoped.** `User` and `Player` carry no
   team column. Never add `jerseyNumber`, `preferredPosition`, or `battingOrder` to
   `Player` — a kid can be on two active teams at once and holds different values on
   each. Jersey, batting slot, and position all live on `RosterEntry`.

2. **The chart is standing, not per-game.** There is no `Lineup`, `LineupSlot`, or
   `PositionAssignment` model, deliberately. The batting order and positions chart are
   nullable `battingOrder` / `position` columns on `RosterEntry`; null means benched.
   A batting slot is therefore a property of a roster spot, which makes "player in a
   lineup for a team they aren't rostered on" unrepresentable rather than merely
   rejected. Do not reintroduce per-game lineup rows — see Decision 16 first.

3. **Roles never inherit across teams.** Adding a returning player upserts
   `Membership(user, team, PARENT)` for each linked guardian and must **never** modify an
   existing membership. Someone who coached last season arrives as a parent and is
   elevated on the new team individually.

4. **Each sport has its own chart.** `Team.sport` (`BASEBALL` | `BASKETBALL`) decides.
   `battingOrder`, `position`, `positionSlot` and `notPlaying` on `RosterEntry`, and
   `Team.allPlay`, are baseball's and are never written for basketball; `courtPosition`
   and `benchOrder` are basketball's (five starters plus an ordered bench, Decision 17's
   revision of 2026-10-21) and are never written for baseball. `hasLineupChart` and
   `hasDepthChart` (`src/lib/sport.ts`) are the gates, never true for the same sport, and
   everything that assumes a chart asks the one it draws: the nav (Game Day and Edit
   Lineup and Readiness follow `hasAnyChart`), the chart routes (`/view` draws the
   diamond or the court; `/readiness` checks either chart; `/chart/depth` is basketball's
   editor), every chart
   save (the real boundary — a forged POST must not write one sport's columns onto the
   other's roster), and team home's role line and `MiniDiamondHero`. The playbook
   (`Team.playbook`, gated by `hasPlaybook`) and the at-home skills (`Team.skills`, gated
   by `hasSkills`) are basketball's too and are never written for
   baseball; see the playbook gotcha below. Do not widen
   `Position` or reuse baseball's columns for the court — `CourtPosition` is its own enum
   and `src/lib/depth-chart.ts` its own pure module. The sport check lives in the page and
   the action, never in `requireTeamAccess` or `proxy.ts`: access and sport are different
   questions. Sport is not editable after creation, because changing it would strand chart
   columns on the roster.

### The readiness check

`src/lib/readiness.ts` derives, for the team's **next game only**, who is absent and which
positions that leaves uncovered. It is read-only: it stores nothing, writes nothing, and
never rearranges the chart. The instinct to "materialize the effective lineup" reintroduces
per-game rows through the back door — don't.

**Deriving it for display is not materializing it.** `effectiveOrder` — the order with
declined players removed and ranks closed up — is rendered on `/readiness` (#55), computed
fresh on every read and gated on a decline having actually moved the order (a fielder who
doesn't bat empties a position without changing an at-bat). The forbidden thing is a
*stored* effective lineup, not a printed one; the page still has no write path and none may
be added.

Practices have RSVPs but no chart. Later games are ignored.

**Basketball has its own check, `src/lib/depth-readiness.ts`**, rendered by the same
`/readiness` route through `DepthReadiness`. Same contract — read-only, silence is not
absence, `effectiveBench` derived and never stored — with two differences that follow
from the chart. Every rostered kid is in the rotation (`buildDepthDraft` puts the unplaced
at the bottom of the bench), so a decline anywhere on the roster counts; and five have to
take the floor, so fewer than `PLAYERS_ON_COURT` available is `shortHanded` and alarms
like a decline. Do not stretch `computeReadiness` over the court (rule 4).

## Coding Conventions

- **Named exports only.** No default exports outside `src/app/` files, where Next.js
  requires them for pages and layouts.
- **Path alias `@/` → `src/`.** Use it for every non-relative import.
- **Co-locate tests**: `readiness.test.ts` sits next to `readiness.ts`.
- **Import the module under test statically, not with `await import()` inside a test.**
  Module loading is lazy, so a dynamic import bills the whole module graph to whichever
  test happens to run first — the page suites were spending 0.8–1.8s in one trivial
  assertion and 0–5ms in every other test in the file, and on a loaded runner that first
  test blew past Vitest's 5s default and turned `pnpm check` red at random. A static import
  moves the cost into the collection phase, which no timeout governs. Use the dynamic form
  only when a test genuinely needs fresh module state (with `vi.resetModules`); `vi.mock`
  is hoisted above imports, so static imports do not weaken mocking.
- **Keep domain logic pure and DB-free** so it tests without a database. Data loading
  belongs in a thin wrapper; the decision belongs in a pure function. Both existing
  modules in `src/lib/` follow this and are the pattern to copy.
- **Never call Prisma directly from a component.** Scoped queries go through `src/lib/`
  so there is one place to audit for `teamId` filtering.
- **Positions**: `C` is Catcher and `CF` is Center Field. Use `POSITION_LABELS` from
  `src/lib/positions.ts` rather than writing labels by hand.
- **Mutating forms get a pending state and typed feedback, never a bare
  `<form action={...}>`.** `SubmitButton` (`useFormStatus`) and `StatusBanner` are the
  shared components; every mutating form in the app uses them. A form where people
  actually type — as opposed to a one-tap RSVP or a role-select — converts its action to
  `useActionState`: a validation failure returns `{status: "invalid", ...}` with the typed
  values intact, instead of redirecting with `?error=` and losing them.
  `roster/AddPlayerForm.tsx` + `roster/actions.ts` is the annotated reference.

## Setup & Prerequisites

Node 22, pnpm 10.

```bash
pnpm install
pnpm db:generate     # required — the client is gitignored
```

Copy `.env.example` to `.env` and fill it in — it documents every variable and where its
name comes from. `DATABASE_URL` and `AUTH_SECRET` are the two needed to boot.

**Migrations live in `prisma/migrations/`** — `20260728053521_001` is the initial
14-table schema, and everything after it is small and additive (the team calendar token,
the RSVP `recordedById` column and its index, the auth service's `User.authSub` and
`Session.idToken`, and `add_team_sport` — the `Sport` enum and `Team.sport`, defaulting to
`BASEBALL` so every existing team stayed a baseball team with no backfill) with one
exception: `20261018200000_drop_authjs_tables` drops Auth.js's `Account` and
`VerificationToken` once nothing read them. `Session` is the app's own table
now and stays. Creating further migrations needs a live
Postgres URL: a Neon dev branch, not `prisma dev`, which provisions Prisma Postgres, a
different service than Decision 3's choice — or hand-write the SQL and verify it against
the schema with `prisma migrate diff`.

**Migrations apply automatically on deploy.** `pnpm build` is
`prisma migrate deploy && next build`, so every Vercel deploy brings the database up to
date before the app ships. Re-running is a no-op once migrations are applied, and a
failure exits non-zero *before* `next build` runs — a database problem fails the deploy
loudly instead of shipping an app that crashes on its first query.

The cost is deliberate: **`pnpm build` now requires `DATABASE_URL`**, unlike
`src/lib/db.ts` and `src/lib/auth-client.ts`, which still defer their secrets to request
time. A bare checkout with no `.env` cannot `pnpm build` — run `pnpm check` (lint → typecheck → test),
which needs no database, or use `pnpm exec next build` to skip the migration step.

Because Preview and Production share one `DATABASE_URL`, **a preview deploy applies
migrations to the production database.** With one operator and a schema that already
covers every planned feature this is acceptable, but if branch-level schema work ever
starts, guard the migrate step on `VERCEL_ENV=production` first.

Use `db:deploy` (`prisma migrate deploy`), never `db:migrate` (`prisma migrate dev`) against
production — the dev command can prompt, generate new migrations, and reset the database.

## Gotchas & Notes

- **Prisma 7 ships no bundled query engine.** `new PrismaClient()` with no argument is a
  type error. It needs an explicit driver adapter — see `src/lib/db.ts`. Nearly every
  Prisma example predating v7 is wrong on this point.
- **A `"use server"` file may only export async functions.** The directive marks *every*
  export as a server function, so a runtime constant — a `useActionState` initial value, a
  shared type — cannot live in an actions file. It fails at `next build`, not at
  `pnpm check`, which is easy to miss until a deploy breaks. The convention is a sibling
  `<feature>-state.ts` module holding the state type and its `*_INITIAL_STATE` constant
  (see `add-player-state.ts`, `event-form-state.ts`, `bulk-invite-state.ts`); the action
  file imports from it, never the other way around.
- **Middleware is called `proxy.ts` in Next.js 16.** It was renamed from
  `middleware.ts` — same functionality, `export function proxy(request: NextRequest)`.
  Training data will confidently tell you otherwise. See
  `node_modules/next/dist/docs/01-app/01-getting-started/16-proxy.md`.
- **`src/generated/prisma` is gitignored.** A fresh clone will not typecheck until
  `pnpm db:generate` runs.
- **`prisma init` installs vendored agent skills without asking** — into `.claude/skills/`,
  `.agents/skills/`, and `.windsurf/`, plus `skills-lock.json`. Nine packages were
  installed; seven were removed as irrelevant or as marketing for Prisma Postgres and
  Prisma Compute, which contradict the Neon and Vercel decisions. Only `prisma-cli` and
  `prisma-client-api` were kept (from `github:prisma/skills`, MIT). **If anyone re-runs
  `prisma init`, remove the rest again.** `prisma-cli/SKILL.md` was edited locally to drop
  a dangling reference to the uninstalled `prisma-compute` skill.
- **The loading ball is two `loading.tsx` files, and there is deliberately no root one.**
  Every page under `/t/[teamId]` reads the database on demand, so a tab tap used to show
  nothing until the new page's data came back. `src/app/t/[teamId]/loading.tsx` (the shared
  `LoadingInterstitial`, a spinning baseball) is the Suspense fallback Next puts around each
  page beneath the team layout. Tab-to-tab, the header and nav stay mounted and the ball
  shows under them at once. It renders *inside* that layout, so it must not wrap
  `PageContainer`, or two header bands flash. `src/app/profile/loading.tsx` covers the one
  nav tab outside `/t`, and that one *does* wrap `PageContainer`, because the root layout
  draws no chrome. All of this was checked against a production build of this Next version,
  not inferred from the docs.

  **A `src/app/loading.tsx` would look like the tidy version, and it changes every status
  code in the app.** A page streamed behind a fallback has already sent its headers, so a
  server `notFound()` or `redirect()` beneath it answers **200** and finishes in the
  browser, instead of 404 or 307. At the root that reaches the team layout's membership
  check and the sign-in bounces. The team-level boundary carries the same cost for a
  *page's* own `notFound()`/`redirect()` on a cold load. The membership check is untouched,
  because it runs in the layout above that boundary.

  **Arriving at a team waits for the team layout, then shows the ball.** The layout's reads
  (`requireTeamAccess`, `getTeamById`, the switcher's team list) happen before any boundary
  beneath it exists, and without Cache Components Next blocks a navigation on a layout's
  uncached reads (`file-conventions/loading.md`). So `TeamSwitcher` and the cards on `/`
  hold the old page for that long, then show the team header with the ball. The cards also
  pass `prefetch={false}`. A `loading.tsx` makes a dynamic route prefetchable "down to the
  first loading boundary", which here means *running the team layout*, queries and all, for
  every card in view on every visit to `/`. Tabs inside a team prefetch nothing dynamic,
  because the layout they share is already mounted. Don't move data reads up into the team
  layout to tidy a page: everything it reads is what an arrival waits on.

  **Inside a basketball team the ball dribbles, and it learns the sport from a context.**
  `loading.tsx` takes no params and renders before any page data exists, so the only thing
  above it that knows the team is the layout. The team layout wraps its children in
  `SportProvider` (`src/components/SportProvider.tsx`, a client context with `useSport()`),
  and `LoadingInterstitial` and `SubmitButton` read it to draw `BasketballSpinner`
  (`animate-dribble`, a `translateY`-only bounce) instead of `BaseballSpinner`
  (`animate-spin-ball`). It is the one channel from a server layout to a client fallback
  that adds no read. Outside a team — `/profile`, `/t/new` — there is no provider and the
  default is baseball, which is why the context defaults rather than throwing. Both
  utilities stop under `prefers-reduced-motion`, and both are named in design-plan.md §8,
  where the drift test holds them.
- **An absent checkbox reads as `false`, so `allPlay` is only written for a chart sport.**
  `TeamDetailsForm` omits the `allPlay` checkbox for basketball, and
  `formData.get("allPlay") === "on"` would then quietly turn the column off on every
  basketball save. `updateTeamAction` reads the team's sport after `requireTeamAccess` and
  leaves `allPlay` out of `updateTeam`'s input for a non-chart sport; `updateTeam` spreads
  it only when defined. Any future sport-specific checkbox needs the same treatment.
- **The app's name is `APP_NAME` (`src/lib/app-name.ts`), and a test keeps it that way.**
  Every page title, the header, the manifest, the email signature and the ICS `PRODID`
  read the constant, and `src/lib/app-name.test.ts` fails if the old literal "Youth
  Baseball Team Manager" reappears anywhere in `src/` outside that module. Two old names
  survive on purpose and must not be "fixed": `UID_DOMAIN` in `src/lib/ics.ts`
  (`youth-baseball-team-manager`) is every event's identity in every subscribed calendar,
  so changing it — or making it follow the host to `coach.corneliuses.com` — duplicates
  the whole season in every family's calendar; and the `ybtm:` localStorage keys in
  `BleacherChatterCard.tsx` and `InstallPrompt.tsx`, whose rename would re-prompt every
  family who already dismissed the card or the install tip.
- **Three surfaces paint `FieldArt`, and their fences are the banana budget.** design-plan.md
  §2 allows exactly one Banana Yellow element per screen. `FieldArt` takes a `fence` prop
  because the wall is the loudest thing it paints: the positions editor spends its banana
  there, and `/view` spends its own on the guarded-player halo instead — but only for a
  reader who has a kid on that team, so `fence` is conditional there, not a constant. §2
  asks for *exactly* one, and a reader with no kid and a chalk fence would see zero, which
  is as much a deviation as two. Note the halo and the fence share the class
  `fill-none stroke-banana`, so a test telling them apart has to key on the radius.
  `guarded-style.ts`, `FieldArt.test.tsx` and the no-guard case in the view page's suite
  are where that budget is written down. One known hole, judged not worth a third branch:
  a reader whose only guarded kid stands somewhere too crowded for a ring, and who has no
  batting slot to carry the banana on a row instead, sees a chalk fence and no banana at
  all. **The bound on that used to read "an 18+ roster" and no longer does** — three kids
  at one outfield spot stand 40px apart, so a guarded kid *inside* a full spot draws no
  ring on a twelve-player roster. What was fixed rather than documented is the collateral
  case: `outfieldHaloRadius` measures around the guarded markers themselves, so a crowd on
  the far side of the field no longer erases the ring around a kid standing alone at LF.

  The third caller is **`MiniDiamondHero`** (team home's player cards), and it passes
  `fence="chalk"` unconditionally — not a judgement call, a consequence of when it renders
  at all: the hero is drawn only for a kid the chart seats, and that card has already spent
  the banana on the halo and the marquee strip. Its crop is also so tight that the fence
  is usually outside the viewBox entirely. Two things follow, and both are the `/view`
  precedent rather than new rules. The treatment **follows the child**, so a parent with
  two kids gets it twice — two haloed markers and two marquees — exactly as `/view` already
  draws two halos, two row borders and two chips for that family. And a reader with **no**
  guarded kid gets no banana at all on team home, which is deliberate: unlike `/view` there
  is no field art to hand the yellow back to, and team home without a kid on it is one of
  §7's calm pages, not a fun page missing its accent.
- **Both diamonds shorten names through `buildDiamondNames` (`src/lib/diamond-names.ts`).**
  Never re-add a local `shortName`: the editor had one, so with two Avas on the roster
  `/view` drew "Ava C."/"Ava R." while the coach's board drew two chips both reading "Ava" —
  on the screen where confusing them gets *written* to the chart. It keys on an opaque `id`
  because the viewer keys markers on `playerId` and the editor keys chips on `entryId`.
- **The guarded halo's radius is not a constant, and the reason is silent.** Fixed positions
  use `DIAMOND_GEOMETRY.haloRadius`, but the allPlay outfield zone packs its markers closer
  as the roster grows — 58px apart at 11–12 players, 48.7px at 13–14, 41.4px at 15–16 — so
  `zoneHaloRadius(count)` shrinks the ring and returns **null** once none fits. A constant
  25px ring merged two siblings' halos at 13 and, at 15, painted a ring overlapping the
  *next kid's* marker: a highlight pointing at the wrong child. Nothing failed, because the
  geometry suite's `ZONE_SIZES` stopped at 12 — exactly the last passing count. Keep
  `CROWDED_ZONE_SIZES` reaching well past any real roster.
- **A CSS `transform` overrides an SVG `transform` attribute.** The view page's markers
  position themselves with `<g transform="translate(x y)">`, so `animate-step-up` goes on an
  *inner* `<g>`. Put it on the positioning element and every guarded marker renders at the
  origin — silently, with no error and no failing snapshot. Same trap applies to anything
  else animating an SVG child later.
- **Motion and `@dnd-kit` must never animate the same element.** dnd-kit positions drags
  by writing `transform`, and Motion's `layout` prop animates `transform` too — together
  the item lags or snaps back. dnd-kit owns everything during a drag; Motion owns page
  transitions, confirmations, and reveals.
- **Every `Event.startsAt` is anchored to `APP_TIMEZONE` (default `America/Chicago`), not
  the server's zone.** Vercel runs `TZ=UTC`, and plain `date-fns` resolves against the
  *system* zone — so `format`/`startOfMonth` on a late-evening Central event silently
  files it under the wrong day or month in production while looking correct on a
  Central-set dev machine. Never read or format `Event.startsAt` directly; go through
  `src/lib/calendar.ts`'s `TZDate`-based helpers (`wallClockToInstant`,
  `formatEventDateTime`, `dayKey`, `buildMonthGrid`, etc.).

  **Adding days is the sharpest case, and `weeklyOccurrences` is the one to copy.**
  Repeat-weekly creation (#70) steps the *day component* in `APP_TIMEZONE` —
  `new TZDate(y, m, d + 7k, hh, mm, 0, APP_TIMEZONE)` — rather than adding `7 × 24h` to an
  instant, because a week is not a fixed number of hours across a DST boundary: 6 PM on 7
  March 2026 and 6 PM on the 14th are 167 hours apart, and millisecond arithmetic files
  every game after the boundary an hour out. Nothing fails loudly; the season is just
  wrong. Both 2026 crossings are pinned in `calendar.test.ts`. The same trap applies to any
  future "every other week" or "same time next month".

  Two smaller notes on that function. Its day arithmetic **overflows its month on purpose**
  (day 38 of January is 7 February), which is the same rolling-forward `wallClockToInstant`
  rejects — so the does-this-date-exist check applies to the typed date only, never to a
  later occurrence. And `weeklyOccurrences(wc, 1)` is defined to equal
  `[wallClockToInstant(wc)]`, which is what makes "a repeat of one is the single-event
  behaviour that was already there" a property rather than a promise.
- **`MAX_REPEAT_WEEKS` is in its own module (`src/lib/repeat-weekly.ts`) and has to stay
  there.** It reads like it belongs in `calendar.ts` beside `weeklyOccurrences`, and it
  cannot: `AddEventForm` needs it for the input's `max`, and `schedule-messages.ts` — which
  that client component renders — names it in the `invalid-repeat` sentence. `calendar.ts`
  reads `process.env.APP_TIMEZONE` at module scope and pulls in date-fns, `@date-fns/tz`
  and its timezone data, so importing one number from there puts all of it in the browser
  bundle. `AddEventForm` is the only client component that imports from `@/lib/calendar` at
  all, and it must not start. Same reasoning as `event-form-state.ts`: a value that has to
  cross a boundary gets its own module rather than dragging its neighbours across.
  `repeat-preview.ts` exists for the other half of that split — the form's "Creates 8
  events, weekly through Sat, May 23" line is pure calendar-component arithmetic on the
  `YYYY-MM-DD` string, needing no zone, because naming a *date* seven days on is
  zone-independent. Only the conversion to an instant needs the zone, and that stays
  server-side. If that preview ever grows a time, it moves to the server rather than
  growing a copy of the zone rules.
- **`.env.example` is gitignore-exempt** via an explicit `!.env.example` negation, since
  the Next.js scaffold ignores `.env*`. Keep that negation if you touch `.gitignore`.
- **Declaring `metadata.icons` at all turns off file-convention icons entirely.** Next
  gates the whole static-icon merge on that key being unset (`resolve-metadata.js`:
  `if (!resolvedMetadata.icons)`), so with the block present in `src/app/layout.tsx` both
  `src/app/icon.*` and `src/app/apple-icon.*` are dropped from the markup — Next still
  serves them as routes, it just stops linking them. `favicon.ico` is the sole exception,
  prepended by a separate unconditional special case, which is why it still appears
  without being named. **Anything that is not favicon.ico must be listed in the `icons`
  object**, so adding `src/app/icon.png` and expecting it to show up will not work.
  `icons.apple` is declared for exactly this reason; dropping it breaks nothing visible —
  the build passes and every page renders — and only an actual iPhone shows it, by putting
  a screenshot of the page on the home screen instead of the crest. `layout.test.tsx` pins
  the declaration and `manifest.test.ts` pins the file it points at.
- **Sign-in is a redirect to the auth service, and the app still decides who gets in.**
  `/signin` is one plain `<a>` to `/api/auth/login`, which seals a PKCE verifier, `state`
  and `nonce` into the `__Host-pending-login` cookie (`pending-login-cookie.ts`, keyed from
  `AUTH_SECRET`) and redirects to the service. The service mails a code or hands off to
  Google, then sends the browser to `/api/auth/callback`, which exchanges the code, verifies
  the id token, revokes the refresh token (the app calls no API, so it keeps only the id
  token, for `id_token_hint` at sign-out), and runs `completeSignIn` (`signin-callback.ts`):
  link or create the `User` row (by `authSub`, else by verified email), then the same
  `decideSignIn` gate as before, on **every** login, so a removed member stops getting in.
  The service's client is open (no allowlist); invite-only lives here. Every failure lands
  on `/signin?error=<key>`, keyed by `SIGNIN_MESSAGES`.

  **Why this is PWA-safe where a tapped link was not.** An installed PWA and the email's
  browser can hold separate cookie containers, which is what broke magic links (#60) and
  why the Auth.js era used a typed code. Here the code is typed into the *service's* page,
  inside the same browser that started the login, so the redirect back carries the
  pending cookie in the container it was set in — verified on an installed iPhone and
  Android app with both methods before the cutover. The failure signature, should a
  platform ever break it, is `?error=login-state`.

  Rules that hold it together:
  - **Plain `<a>`, never `next/link`**, for anything pointing at `/api/auth/login`: a
    prefetch would start a login on hover, and the router fetches a `<Link>` target as RSC,
    which a cross-origin redirect cannot satisfy.
  - **No `next/headers` in the two route handlers.** They read `request.cookies` and write
    `response.cookies`, so the whole flow tests with a `NextRequest`.
  - **A server action cannot redirect to a same-origin route handler and expect its
    cookies to land** (#100): Next fetches that target server-side and the `Set-Cookie`
    stays on the server. A cross-origin redirect is a real browser navigation, which is why
    invitation accept calls `beginLogin` itself and redirects straight to the service rather
    than bouncing through `/api/auth/login`.
  - **`login_hint` pins an invitation's login.** Accepting grants the memberships, then
    starts a login with the invited address as `login_hint` and `prompt=login`; the callback
    refuses a login that comes back as anyone else with `account-mismatch`, and `/signin`
    then offers "Use a different account". `prompt=login` is not optional on accept: the
    service only pre-fills the hint, so over a live SSO session (a shared family tablet) it
    would sign in the session's owner instead. `not-invited` offers the same link.
  - **Accepting spends the invitation before the sign-in finishes.** A parent who abandons
    the service's page comes back to "Already accepted", whose sign-in link carries
    `/t/<teamId>` as the destination; their Membership admits them. A login that cannot
    start after the grant sends them to `/signin` with the same destination, never back to
    a "try again" that can no longer work.
  - **Only exactly registered redirect URIs work.** The service matches
    `AUTH_URL + /api/auth/callback` exactly, so a per-deploy `*.vercel.app` URL can never
    sign in; the preview alias registered with the service is the only preview that can.
    `.github/workflows/preview-domain.yml` points both `preview.coach.corneliuses.com` and
    `preview.baseball.corneliuses.com` at the newest ready Preview deployment on every
    Vercel `deployment_status`, so the last PR pushed is the one that can sign in (it needs
    the `VERCEL_TOKEN` repository secret). Both are registered with the auth service; the
    one Preview's `AUTH_URL` names is the one where sign-in completes. Don't clear either
    domain's git branch in Vercel: a project domain with no branch is a Production domain.
  - **Agents sign in with a test identity, through the same gate as everyone.** The
    address and password are supplied by Brian in the agent's environment as
    `AI_USERNAME` and `AI_PASSWORD` (see `.env.example`); the app reads neither. Never
    commit their values or print `AI_PASSWORD`. The account is let in by an ordinary
    PARENT invitation on the Eagles team, accepted on its first login like any parent's,
    never by an allowlist, an `OWNER_EMAIL` change, or a bypass of `decideSignIn`. If the
    invitation lapses before that first login (they last `INVITATION_TTL_DAYS`), re-issue
    it from Eagles' Members page.
- **`public/sw.js` caches nothing, and must not start.** It is `skipWaiting`,
  `clients.claim`, and the `push` / `notificationclick` pair — no `fetch` handler, which is
  Decision 9 and the reason there is no Workbox build step. Adding a `fetch` handler is not
  a small change: every page under `/t/[teamId]` is a different family's roster, so a cache
  keyed on URL alone would serve one signed-in parent's data to the next person on a shared
  phone. The `push` handler always calls `showNotification`, even on a malformed payload:
  on iOS a push event that resolves without showing anything can cost the site its push
  permission outright, so there is deliberately no silent push. The manifest's two colours are frozen hex copied from
  the **light** theme (a manifest cannot express a media query); `manifest.test.ts` redoes
  the HSL-to-hex conversion from `globals.css` and fails if either token moves.
- **`RosterEntry`'s unique indexes surface as Prisma `P2002`, not a friendly error, unless
  translated.** `src/lib/roster-rules.ts`'s `rosterWriteFailure` duck-types the error rather
  than importing `PrismaClientKnownRequestError` (the generated client is gitignored, so its
  internal export path isn't a stable import) and matches both `meta.target` shapes seen
  across Prisma versions — an array of column names and a single constraint-name string.
  **Which shape a real write actually returns is unverified** — this repo has not yet run a
  write against live Postgres that trips one of these constraints. Confirm it before relying
  on this in production, and adjust the matching in `roster-rules.ts` if it differs.
- **One writer of the session cookie: the sign-in callback.** `/api/auth/callback` inserts
  the `Session` row (`src/lib/sessions.ts`, the same shape `@auth/core` wrote: a
  `randomUUID()` token, `expires` at now + 90 days) and sets the cookie. The name and
  attributes come from `src/lib/session-cookie.ts`, which restates Auth.js's defaults —
  **`authjs.session-token` is kept on purpose**, so every session Auth.js minted before the
  cutover still reads, and nobody was signed out by it. Renaming it signs everyone out
  unless it is done with a dual-read. Invitation accept no longer writes a session: it
  grants memberships and starts a login. It is still a **POST**, never a GET: it consumes
  the invitation, and corporate mail scanners follow every link in a message before the
  recipient sees it.
- **`docs/design/design-plan.md` is checked against the code by a test.**
  `src/design-plan-drift.test.ts` reads that document and asserts its colour-token values
  against `globals.css` and its ``FIELD_ART.key = n`` geometry claims against
  `diamond-geometry.ts`, because the document drifted from the code four times in its
  first week. Changing a design token or a field radius will fail `pnpm check` until the
  document is updated to match. Fix whichever side is wrong — usually the document — and
  never delete the claim to silence the test. §13 of the document explains the format.
- **`GAME_GRACE_MS` keeps an event current for three hours after it starts, which is safe
  for a display and not for a write.** `nextGame` and `nextEvents` both apply it, so the
  event named by `/view`, `/readiness` and team home is often one already in progress —
  right, because that is the game the coach is standing at. Team home is the first page to
  make that same id the target of a *write*: its one-tap RSVP posts the selected event's
  id. On a doubleheader morning, "Not going" at 11am would decline the 9am game already
  played, so the buttons are gated on `startsAt > now`, asked per event, while the cards
  keep the grace window — the game in progress loses its buttons and the noon game keeps
  them. **The render is not the boundary**: `rsvpAction` re-checks the start time for
  `from=home` posts, because a dashboard left open through first pitch still holds a form
  that submits. That check is deliberately origin-scoped — it disambiguates a
  page-selected event, it does not authorize, and the event page still records a late
  answer on purpose. Anything else writing against a grace-window selection needs both
  halves.
- **An RSVP row has two possible authors, and `recordedById` is provenance, not
  ownership.** Since #54 `rsvpAction` has a staff path — COACH+ may set or clear any
  rostered player's response from the event page (`isPlayerRostered` replaces the
  guardianship check there; team/event scoping is never skipped). `Rsvp.recordedById`
  is set on staff writes and nulled on family writes *in the same upsert*, which is the
  whole of last-write-wins: the family stays the owner of the state, and "Recorded by
  coach" on the event page keys on that column. Guardianship is checked first, so a
  coach RSVPing their own kid records as family. Readiness and the state tri-state
  (`rsvp.ts`) are deliberately provenance-blind.
- **"Substitute" is a claim about a player in neither column, and three pages have to
  agree.** (The label was softened from "Bench" everywhere a person reads it — team home's
  marquee, /view's Substitutes card, the positions editor's zone — but the code and its
  comments still say bench/`isBenched`/`benchLabel` for the state itself.) A kid batting
  third with no fielding spot is *in the order* — the view page's substitutes list
  filters on `battingOrder === null` and says so, and `chartRole`'s `benchLabel` applies
  under the same condition. Printing "Bats 3rd · Substitute" misdescribes a kid who is
  playing.
  The prior question is whether the team has a chart at all: with none, every position a
  page prints is one nobody assigned, which is why `hasChartSet` (`chart-view.ts`) gates
  the line on team home and the whole panel on `/view` and `/readiness`.
- **A `?error=` key is attacker-chosen, so never build its lookup table by hand.** On a
  plain object literal `?error=constructor` resolves an `Object.prototype` member — truthy,
  so the `??` fallback never fires — and React throws "Functions are not valid as a React
  child" on the way out, crashing the page from a hand-typed URL. Every page goes through
  `messageTable` / `messageFor` (`src/lib/error-messages.ts`), which null-prototypes the
  table **and** refuses to return a non-string from the lookup — two layers, because
  fifteen pages hand-rolling the first is precisely how three ended up hardened and twelve
  did not. A new `?error=` page adds `messageTable({…})`, never `= {…}`.
  `src/error-message-tables.test.ts` enforces it — it **parses** every file in `src/` and
  fails on any element access whose index mentions `error`, in any spelling, after two
  regex versions leaked five of them. It cannot see a helper that indexes the table under
  another name, which is why `messageFor`'s own string check is the thing that actually
  holds.
- Chart edits are permanent — no undo, no history. Patching the order because a kid is out
  makes that the order. This was chosen deliberately; flag it rather than silently adding
  per-game overrides.
- **The chart editors know who declined, and must never be able to act on it.** Since #55
  both editors badge a declined player's chip for the next game, but the declined set
  arrives as a `declinedEntryIds` prop — a list of entry ids beside the rows — and never as
  a field on `ChartEditorEntry` / `PositionsEditorEntry`. That separation is the whole
  guarantee: `src/lib/chart.ts` consumes those rows and decides every drag and every save,
  so RSVP state being absent from them is what makes "this board cannot be filtered by who
  replied" structural rather than a promise in a comment. Adding `rsvpState` to either
  entry type undoes it. The badge is static markup on a dnd-kit element (no Motion, no
  animation class), and a declined player stays fully draggable and fully in the payload —
  the chart is standing, and one Saturday's absence is not a reason to rewrite it.
  `src/lib/chart-declines.ts` holds the derivation, split pure/thin like the rest of
  `src/lib/`; it skips the RSVP query entirely with no game or an empty roster.
- **Both chart writes replace the whole chart, they do not merge into it.** `saveBattingOrder`
  and `savePositions` null every value for the team and then write the submitted board, so a
  second coach saving a board they loaded earlier would erase the first one's work outright —
  and with no history, unrecoverably. A team can have up to four coaches. Each editor
  therefore posts the chart *as it loaded it* in a `baseline` field, and the action compares
  that against its own fresh read before writing, refusing on a mismatch (`chart-changed`).
  The baseline comes from `storedBattingOrder` / `storedPositions` in `chart.ts`, never from
  the draft: both draft builders normalize (pooling over-capacity outfield rows, packing
  sparse orders), so a draft-derived baseline would look stale on every save. If you add a third
  chart column, it needs the same guard. The read-then-write gap is knowingly left open —
  see the comment in the positions action.
- **An allPlay outfield spot seats up to three kids, and the slot column is plumbing, not
  state.** Every team fields all nine `ALL_POSITIONS` — an allPlay board differs only in
  that LF/CF/RF each stack to `OUTFIELD_SPOT_CAPACITY` (3), and `positionCapacity` is the
  one place that difference lives. (The catcher used to be unfieldable under allPlay on
  the theory that the coach pitches; revised 2026-09-17 because the league fields one. Do
  not reintroduce a per-board "fielded positions" set — `fieldedPositions` and
  `droppablePositions` were deleted with it, and `NoCatcherMarker` with them.) The unique
  index is `[teamId, position, positionSlot]`: infield writes always use
  slot 0 (so one-kid-per-infield-spot stays database-enforced), `savePositions` numbers a
  stack 0..n-1 on every save, and **nothing reads the slot back** — order within a spot is
  jersey-then-name, derived on read, and `samePositions` deliberately ignores it, so don't
  give it meaning. A spot can hold **more rows than it seats** — three kids at CF the
  moment allPlay is switched off — so "where does this kid play" is `seatedEntryIds`
  (chart-view.ts), never the `position` column read straight: team home and the readiness
  list both go through it, or they tell a family a spot the diamond gives to someone else.
  That seating cut runs over a *sorted* list, because `getChart` has no `orderBy` and
  picking "the first arrivals" out of Postgres's order seats a different kid per request. Unpinned players remain the general outfield as `position = null`; the
  up-to-three cap lives in `validatePositions` (`position-full`), because a CHECK constraint
  isn't expressible in the schema. On `/view`, pinned kids fan around their spot
  (`outfieldSpotCoords`) and the moment any spot is occupied the zone drops to its deep row
  (`outfieldZoneCoords(..., {deep})`) — the shallow zone row IS the LF/CF/RF coordinates, so
  drawing both shallow would stack two markers on one point, silently. The deep row is the
  only row left (a third reaches the middle infielders), so it holds eight — past that
  `deepZoneFits` is false and `Diamond` lays pinned and unpinned kids out **together** in
  the ordinary two-row zone, each keeping its own label. Reachable without an odd roster:
  pinning outfielders before placing the infield leaves nine unpinned on a twelve-player
  team.
- **"Not playing" is a stored flag, because null/null cannot say it.** A kid with no batting
  slot and no position is a substitute — or, on an allPlay team, in the general outfield —
  so neither editor could take anyone out of the chart altogether. `RosterEntry.notPlaying`
  is that state, and it **implies `battingOrder` and `position` are both null**: each editor's
  save enforces it (the batting save nulls their position; the positions save nulls their
  batting slot and, through `compactBattingOrder`, closes the gap they leave so `/view` and
  the batting editor still agree on who bats where). The flag is written by *both* editors
  and each save replaces the whole set, exactly like the two columns, so both guard it with
  a `baselineNotPlaying` field beside `baseline` (`storedNotPlaying`). Read-side, a flagged
  row is set aside at the top of `buildChartView` and `seatedEntryIds`, before anything is
  counted — it cannot fill an outfield spot's capacity — and `chartRole` prints "Not playing"
  unconditionally, unlike the opt-in `benchLabel`. Under allPlay the batting board keeps one
  slot per *rostered* kid (not per playing kid) so a kid dragged back out of Not playing has
  an empty slot to land in. Readiness needed no change: it already ignores a null/null row.
- **Save and Cancel answer different questions in both chart editors**, and it is not
  redundancy. Cancel is "has the coach changed anything" (draft vs. the loaded draft); Save is
  "would writing change the database" (draft vs. `stored*`). They diverge on first render
  whenever the draft builder normalized something — three kids still stored at CF after
  allPlay was switched off, or nine slots holding what used to be ten batters — and gating
  Save on the Cancel question leaves the coach looking at a change they cannot commit.
- **Every email wears one shell, and its palette is frozen hex that a test re-derives.**
  `EmailLayout` (cream page, charcoal scoreboard cap carrying the team name, warm card,
  seam-red rule) plus `EmailKit`'s motifs — `FactPanel` is the ticket stub, `StitchRule`
  the seam, `EdgePanel` the state-edged row,
  `SlotDot` the jersey dot — are the email translation of design-plan.md §5, and no
  template styles its own `<Body>` any more. Colours come from `src/emails/brand.ts` and
  nowhere else: a mail client gives an email no cascade to resolve `hsl(var(--x))` from,
  drops `prefers-color-scheme`, and never sees a Tailwind class, so the palette is
  **light-theme hex, copied**, exactly as `app/manifest.ts` copies two of them.
  `brand.test.ts` redoes the conversion out of `globals.css` (via `@/lib/light-theme`,
  the one parser of that file, shared with `manifest.test.ts`) and fails when a token
  moves, because nothing at runtime would ever notice. The three RSVP colours are
  cross-checked against `rsvp-style.ts` the same way, so the inbox cannot become a third
  opinion on what "not going" looks like.

  Three things look like omissions and are decisions. **No images** — not the crest, not
  the field art: images are off by default in most inboxes, so brand carried in a PNG is
  brand that is blank for half the roster, and every remote fetch reports back when a
  family opened their mail. **No web font**, for the same beacon reason; `EMAIL_FONT.display`
  is a bold slab *stack* that lands on Georgia for most readers. **No dark variant, and no
  pretence one can be requested**: `color-scheme: light` in the head is honoured by Apple
  Mail and ignored by the Gmail and Outlook apps, which recolour on their own — darkening
  light grounds, lifting dark text, leaving saturated colours alone. The palette is
  arranged to survive that pass rather than prevent it, which is why **the call to action
  is navy ground with banana lettering and keyline, never a banana ground with navy text**:
  the latter comes out of Gmail's pass as light text on yellow, the one pairing §3 forbids.
  The cream ground is painted by a full-width `Section` **as well as** `Body`, because
  Gmail drops `<body>` styling and a cream card on a white page looks like a bug. Outlook
  desktop's Word engine additionally ignores padding on tables and `white-space` on
  paragraphs, so the card is tighter there and a coach's typed line breaks collapse; known,
  and left alone rather than paid for with MSO conditional comments in every template.

  §2's one-banana budget applies per email and `templates.test.tsx` enforces it by
  counting the `data-banana` marker that only `BananaButton` may carry: the invitation,
  the added-to-team notice, both announcements and the reminder each spend theirs on the
  call to action; and the team message and the announcement receipt are §7 calm surfaces with **no**
  banana at all — a yellow button over somebody's typed message is the app talking over
  the coach. Nothing else in `src/emails/` may reference `EMAIL_COLOR.banana`. (Sign-in
  codes are the auth service's mail now, not this app's.) That suite also asserts every colour in the rendered markup is
  in the palette (so no hand-typed white can reach the banana), that every template names
  the team on the cap, and that every template with a URL repeats it as plain
  text — which `BananaButton` and `QuietLink` do themselves, so no template has to remember.

- **`List-Unsubscribe` is set on two sends, and which two is a claim, not an oversight.**
  `sendEmail` takes an optional `listUnsubscribe` address; the all-parents broadcast and
  the day-of reminder cron pass one, and nothing else does. RFC 2369 says the header
  describes a *list the recipient belongs to*: an invitation goes to someone not on the
  team yet, and the two remaining message shapes are one-to-one correspondence (a coach
  mailing one parent, a parent mailing the staff). Adding it everywhere to quiet a
  deliverability report would be a lie in a header. The address differs by sender because
  the senders differ: a broadcast has a human sending it, so it reuses that coach (the
  same address as `Reply-To`), while the cron runs as the system and has to *choose* one —
  `pickUnsubscribeContact` (`reminders.ts`) takes the team's owner over an assistant coach
  and breaks ties on `userId`, so two runs of the same day name the same person. A team
  with no staff address sends no header rather than one mailing nowhere. Deliberately
  **not** RFC 8058 one-click — one-click needs an unauthenticated HTTPS POST and a suppression store,
  which is how a parent silently drops themselves off "tonight is cancelled". Routing it
  to a human who can ask why is the chosen trade; revisit only by deciding about that
  failure mode, not to chase a checkmark. Callers pass a bare address — `email.ts` owns
  the angle-bracket framing so it exists in one tested place.
- **Four places send in a loop, and each couples a cap, an interval and a timeout.**
  `bulkInviteGuardiansAction` paces sends `MIN_SEND_INTERVAL_MS` (600ms) apart to stay under
  Resend's 2 req/s limit, caps a batch at `MAX_ROWS` (30), and the page — not the action —
  declares `maxDuration = 60`, since that is the level governing a Server Action's timeout.
  `MAX_ROWS × MIN_SEND_INTERVAL_MS` must stay well under `maxDuration`, or an oversized batch
  times out half-finished instead of being rejected cleanly. Raising the cap or the interval
  means revisiting the ceiling too. `sendTeamMessageAction` repeats the pattern with
  `MAX_RECIPIENTS` (30, deliberately equal to `MAX_ROWS`), and the reminder cron with
  `MAX_SENDS_PER_RUN` (200) against its own `maxDuration = 300` — a Route Handler declares
  that itself, unlike a Server Action. Same rule in all four: cap × interval well under the
  ceiling, and the two move together.

  `createEventAction` is the fourth, and its numbers are deliberately **not** the other
  actions': `MAX_RECIPIENTS` is 200 against the schedule page's `maxDuration = 300`. The
  other two block a coach who is watching a spinner, so a cap that rejects cleanly beats one
  that times out half-finished. This one runs in `after()` with nobody waiting, where 30
  bought nothing and cost everything — recipients dedupe per guardian `User`, not per
  household, so a 16-player roster with both parents linked is 32 and *every* announcement
  would have failed, permanently, with no retry path.

  **`MAX_REPEAT_WEEKS` (30) is the one cap that does *not* couple to a `maxDuration`, and
  that is a claim rather than an oversight.** The rule above governs loops that send **per
  row**; repeat-weekly creation (#70) writes per row and sends per *batch* — the
  announcement is one email per guardian whether the coach created one event or thirty, so
  30 rows in a transaction sit beside an unchanged `MAX_RECIPIENTS` of 200 and the same
  120s of pacing. Raising it does not move the ceiling. What it *is* bounded by is
  honesty about a forged POST: 30 is the `MAX_ROWS` precedent, enforced in `parseRepeat`
  and again inside `weeklyOccurrences`, because the form's `max=30` is a convenience for
  the coach and never a boundary.
- **Adding an event announces it; editing one does not.** `createEventAction` mails every
  guardian on the roster (#45) and pushes to whoever has a subscription, which is step 2 of
  the brief's core loop. Three things hold it in place. The fan-out runs **after**
  `createEvent` has returned — literally, in Next's `after()` — so there is no path from a
  Resend outage back to the event row: a coach whose game vanished because an email bounced
  would have every reason to distrust the app. Recipients come from the **roster**
  (`RosterEntry → Player → GuardianPlayer → User`) via `listTeamGuardians`, never from
  `Membership` and never from the POST. And an event whose `startsAt` is already past
  announces nothing, so back-filling last Saturday's game does not mail the team —
  deliberately **not** `GAME_GRACE_MS`, which keeps an in-progress game current for a
  *display* and is wrong for a send. That skip is silent, which is a known cost: a coach who
  typos the year gets no announcement and no explanation. `updateEventAction` sends nothing
  at all, pinned by a test, because a change-notification needs a diff this does not compute.
  `List-Unsubscribe` **is** set here (unlike the invitation), pointing at the coach who
  created the event — one body fanned out to every family is list mail by the same test the
  broadcast passes, and unlike the cron there is a real human sender to name.
  `src/lib/announcements.ts` holds the two rules worth testing without any of this: one email
  per household, and whether to announce at all.

  **The coach can turn the announcement off per submit, and "off" has to be distinguishable
  from "no box".** The add form carries an "Email parents about this" checkbox, ticked by
  default; unticked, `createEventAction` skips the roster reads and the fan-out entirely and
  returns `announcement: {status: "skipped"}`, which the banner echoes as "Parents were not
  emailed" — said out loud, unlike the silent `none`, because an accidental untick should be
  caught on the page and not by a missing receipt. An unticked checkbox submits *nothing*,
  which is also what any POST from before the box sends, so the form puts a hidden
  `announce=0` sentinel ahead of the checkbox's `announce=1` and `parseAnnounce` reads an
  absent field as "announce, as always" — the same absent-means-old-behaviour rule as
  `parseRepeat`. The choice never sticks across adds (`stickyValues` resets it to on): a
  quiet placeholder must not make the next real game quiet too, and that failure is silent
  until a family asks why they never heard.

  **A repeat-weekly run announces once, not once per event** (#70), and the same
  one-per-household argument is why. A twelve-game season entered in one submit would
  otherwise put twelve messages in every family's inbox, which is exactly how
  `buildAnnouncementRecipients`' own docstring says a family learns that this app's email
  is noise. `EventsAnnouncementEmail` lists every date and links at the **schedule** rather
  than an event, because a batch has no single event to answer. Both paths now share one
  paced send loop (`fanOut`), differing only in the `AnnouncementMessage` handed to it — so
  the pacing, the push-rides-along rule and the receipt cannot drift apart. The
  already-past rule applies **per occurrence** via `announceableOccurrences`: back-filling
  a season that has started creates every date and mails about none of the played ones, and
  when that leaves exactly one, it gets the ordinary single-event message and its event
  link back.
- **The announcement is deferred, so the returned state cannot report it — a receipt email
  does.** `createEventAction` returns the moment the event exists, because a fan-out is not
  something to make a person watch. The cost is that everything after that has no response
  left to report into, which is why `AnnouncementReceiptEmail` exists: a fan-out nobody hears
  the outcome of is worse than a slow one, since three families silently not told about
  Saturday is exactly the failure the feature was built to prevent. It is sent on success as
  well as failure — silence-means-success makes every quiet evening ambiguous, because a
  coach cannot tell "it worked" from "the receipt itself bounced". Recipients are resolved
  **before** the action returns even though the sending is deferred: two parallel indexed reads
  (the team's name and its roster) buy an honest "Emailing 24 parents now" instead of a vague
  reassurance, and an unreadable roster is the last announcement failure that can still be
  shown on the page. `AddEventState` carries
  that as a typed `announcement` field rather than a search param — which is also why there is
  no `?announcing=` to sanitize. The banner is deliberately present tense; not one message has
  been sent when the coach reads it. Nothing in `announceEvent` may throw: a deferred rejection
  is an unhandled error in a background task nobody is watching, strictly worse than a
  swallowed one that mails itself in.
- **Day-of reminders are a cron, and their duplicate protection is a claim, not a check.**
  `/api/cron/reminders` (schedule in `vercel.json`, authorized by a `CRON_SECRET` bearer
  token, failing closed when that variable is unset) mails every guardian on the morning of
  each game or practice. `ReminderReceipt` is the ledger: `claimReminder` **inserts** the
  `(eventId, userId)` row before the send and `releaseReminder` deletes it if the send
  fails, so the unique index — not application logic — is what stops a re-run double-sending,
  and two overlapping invocations race at Postgres. Read-then-write would not hold. The
  accepted cost is the other way round: a crash between claim and send loses one reminder,
  which is the right trade against mailing every family twice. Recipients come from the
  **roster** (`RosterEntry → Player → GuardianPlayer → User`), never from `Membership` — a
  coach with no kid on the team has no RSVP state to be told about — and one household with
  two kids gets one email naming both. The cron runs as the system with no
  `requireTeamAccess`, so the archived-team exclusion (`team: { archivedAt: null }`) lives in
  `loadTodaysReminderWork`'s query and must stay there. "Today" is
  `[now, endOfDayInZone(now)]`, never a UTC day.
- **Push is an enhancement and every layer has to keep it one.** `sendPushToUser`
  (`src/lib/push.ts`) returns counts and never throws — unconfigured VAPID keys, no
  subscription, a dead endpoint and a push-service outage are all quiet returns — and the
  reminder cron sends it *after* a successful email, inside its own try/catch, never
  releasing the claim on a push failure. Nothing about push may ever decide whether an
  email goes. Endpoints answering `404`/`410` are deleted in the same pass (Decision 8:
  subscriptions expire and must be pruned); any other status is transient and the row
  stays. `VAPID_PUBLIC_KEY` is read at request time and passed to `PushOptInCard` as a
  prop rather than being a `NEXT_PUBLIC_` variable — the key is not a secret, but inlining
  it would make the build depend on the environment, which `src/lib/email.ts` and
  `src/lib/auth-client.ts` both avoid on purpose. `/api/push/subscription`'s `DELETE` matches on
  endpoint **and** `userId`: the endpoint is unique table-wide, so without the user filter
  it would be a fine deletion key for anyone who learned one.
- **The play library is code, and a team's playbook is only ids into it.** `PLAY_LIBRARY`
  (`src/lib/plays.ts`) seeds ten simple youth plays, each a few frames of five players and
  a ball holder in feet on `court-geometry`'s half court; `Team.playbook` stores the ids the
  coach ticked, at most `MAX_PLAYBOOK_PLAYS` (5), in library order. Never rename a play's
  `id` — a team that chose it silently loses it — and don't add a `Play` table to edit
  plays in the database: a play dropped from the library is ignored on read
  (`resolvePlaybook`), not stranded. `validatePlaybook` in the action is the cap; the
  picker's disabled checkboxes are a convenience. The save replaces the whole list, so it
  carries a `baseline` and refuses on a mismatch (`playbook-changed`), like the charts.
  `PlayAnimation` asks the pure `playSnapshot` where everyone is on each animation frame;
  the server renders the set, paused, and the clock starts on the client unless the reader
  prefers reduced motion (then Back/Next step through it). It spends **no banana** — the
  rim is court-line white and the ball the team's primary — because a playbook page holds
  up to five courts and design-plan §2's budget is one per screen.
  A play may carry `rules`: a few sentences a kid can say back, drawn by `PlayRules` as a
  numbered list above the animation on the playbook page and in the picker's preview.
  `easy-motion` is the one that needs them, because a motion offense is a way of moving
  rather than a sequence to memorize; set plays leave the field out and render nothing.
- **At-home skills are the playbook again, for one kid with no hoop.** `SKILL_LIBRARY`
  (`src/lib/skills.ts`) seeds nine solo drills (slides, one-hand control, backspin at a
  wall spot, wraps, crossovers…), each a few frames of one kid and an optional ball seen
  from above on a patch of floor, with optional cones and a wall; `Team.skills` holds up
  to `MAX_TEAM_SKILLS` (5) ids. Every playbook rule above applies unchanged — the id rules
  themselves live once in `src/lib/library-selection.ts`, the picker is the shared
  `LibraryPicker`, and the clock and controls are `animation-playback.tsx`, shared by
  `PlayAnimation` and `SkillAnimation`. A frame's `hands` says which hands are on the ball;
  mid-move only the hands holding it at both ends count, so no arm reaches for a ball in
  flight. No library text may mention a rim, basket or layup (a test holds that): the point
  is that a kid can do every one of these without a goal.
  Each skill also draws a **second view**, from the front or the side (`Skill.profile`),
  in `SkillProfileView` beside the top view, both off the one `skillSnapshot` so they
  share a caption and controls. The height data lives on the frame (`crouch`,
  `ballHeight`, `dribble`, `arms`); the floor positions are the top view's, projected. The
  front view is mirrored on purpose (the kid's right hand is on the viewer's left, as if
  standing facing them). A dribbled hold bounces the ball `SKILL_HOLD_SECONDS /
  DRIBBLE_SECONDS` times — keep that a whole number, or the ball leaves the hand mid-bounce
  when the next move starts.
