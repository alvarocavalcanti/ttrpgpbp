# AGENTS.md

<!-- caveman-begin -->
Respond terse like smart caveman. All technical substance stay. Only fluff die.

Rules:

- Drop: articles (a/an/the), filler (just/really/basically), pleasantries, hedging
- Fragments OK. Short synonyms. Technical terms exact. Code unchanged.
- Pattern: [thing] [action] [reason]. [next step].
- Not: "Sure! I'd be happy to help you with that."
- Yes: "Bug in auth middleware. Fix:"

Switch level: /caveman lite|full|ultra|wenyan
Stop: "stop caveman" or "normal mode"

Auto-Clarity: drop caveman for security warnings, irreversible actions, user confused. Resume after.

Boundaries: code/commits/PRs written normal.
<!-- caveman-end -->

## Tool Output Rules

- **Terminal Commands:** Prefix terminal calls with `rtk` (e.g., `rtk git status`, `rtk npm test`, `rtk pytest`) or ensure RTK hooks process shell outputs to minimize stdout token bloat.

## Context Efficiency Protocols

1. **Symbol & Workspace Discovery:**
   - BEFORE using file search or listing full directories, execute `/map` or run `ctags -R -f - src/` via bash to find function signatures and file paths.

2. **Targeted Code Locating:**
   - Prefer AST searches over regex/grep when finding method calls or interfaces.
   - Use `sg run --pattern '<pattern>'` via bash or `/ast <pattern>` to retrieve only target nodes instead of reading entire files into context.

3. **File Reading Strategy:**
   - Once a target file is located via `ctags` or `ast-grep`, read ONLY the specific line ranges needed rather than fetching whole modules.

## Project Rules

- **Industry standard first**: When researching how to build something, identify the industry-standard / platform-native / framework-idiomatic approach (or the consensus library) during the initial investigation, and default to it. Only fall back to a non-standard shortcut, or take on known technical debt, after flagging the tradeoff and getting the User's explicit sign-off; when you do, say so and why. Standards exist for a reason — don't silently reinvent or regress.

- **Zero-cost constraint — flag paid services up front**: the app generates no revenue and cannot use any paid service. Whenever research surfaces a tool, API, SDK, or hosted service with a price tag (including "free tier" hooks, usage-billed APIs, or keys that require a commercial agreement), say so explicitly in the same message that proposes it — name the cost model and who pays — and default to a free alternative or to not building it. Never register for, configure, or depend on a paid service without the User's explicit sign-off on the cost.

- **Planning → TODO list**: After planning (once a plan is proposed/approved), always create a TODO list so the User can keep track of the plan's current status. Keep exactly one item in progress while unfinished work remains; allow zero active items after all items are completed. Mark items completed as they finish, and add follow-ups to the list as soon as they surface — update it in real time, never in a batch at the end.

- **Branching & PRs — git worktrees**: ALL work happens in a dedicated `git worktree`. Never start working on `main`, never work in the main repo directory — every session gets its own worktree to prevent branch collisions and uncommitted-change bleed. Never push directly to `main` (protected against rewrites).

  **Worktree lifecycle:**

  1. **Infer names from the request:**
     - Branch: `<prefix>/<slug>` — `fix/114-ios-push`, `feat/dark-mode`
     - Worktree path: `../ttrpgpbp-<prefix>-<slug>` — `../ttrpgpbp-fix-114`
     - Prefix: `fix` (bug), `feat` (feature), `chore` (refactor/deps/docs)

  2. **Create worktree + branch** (from up-to-date main):

     ```bash
     git fetch origin
     git worktree add -b <branch> <worktree-path> origin/main
     ```

     **After creating the worktree, always install dependencies to ensure git hooks are executed and all checks work:**

     1. `npm ci` — Husky's `core.hooksPath` points at the gitignored `.husky/_` shim dir, which `npm install` generates. A fresh worktree without it **silently skips all pre-commit/pre-push hooks** (no error, no lint, no tests). `npm ci` creates the shims and `node_modules`.
     2. Bring the local stack up and generate `.env.local` **fail-closed** — one command, `npm run supabase:up`. Without a local `.env.local`, a direnv-exported remote `VITE_SUPABASE_URL` leaks into the dev server and E2E sign-ups hit the remote project and fail (email confirmation → no session). The script stages the file and only swaps it in once both keys are present, and it slices each value on the first `=` (the old `awk -F=` snippet truncated keys containing `=`). Vite still gives shell-exported `VITE_*` vars precedence over the file, so `unset VITE_SUPABASE_URL VITE_SUPABASE_ANON_KEY` if the dev server should target the local stack instead.

     ```bash
     npm run supabase:up   # start stack (idempotent) + write .env.local
     ```

     The stack is shared by every worktree (same `project_id`), so `supabase:down` takes it down for all of them. See [scripts/supabase/README.md](scripts/supabase/README.md) for `supabase:up`/`down`/`reset`/`prune`.

  3. **Set `workdir` to the worktree path** for all subsequent commands.

  4. **Work, commit, push, open PR.** Before opening the PR, run the `reviewer` subagent against the diff (`git diff origin/main...HEAD` plus uncommitted work) and fix its valid findings. It encodes the CodeRabbit-anticipation checklist in [.opencode/agents/reviewer.md](.opencode/agents/reviewer.md) — cheap to fix locally, expensive to re-litigate in review. Report the PR link. **Never** monitor CI unless the request asks for it (token expensive): the monitor-only and take-it-to-merge modes below are the exceptions.

  5. **Stop, or take it to merge — the request decides.** Pick the mode from what the user asked for. It is per request, not per session, and it never carries over: the next request starts in the default unless it says otherwise. If the ask is ambiguous ("ship it", "get this in"), ask which mode before acting — merging is irreversible and the default is to wait.

     | Mode | How to ask | Agent does |
     | --- | --- | --- |
     | **Default — open and wait** | Just ask for the work ("implement #808", "fix this"), or say "open a PR and stop" | Open the PR, report the link, stop. No CI polling, no review chasing, no merge. |
     | **Monitor only** | "monitor this PR", "watch CI and tell me when it is green" | Watch checks and reviews, run the AAR, report — **no merge**, no cleanup. |
     | **Take it to merge** | "open and merge it", "take it to merge", "monitor this PR and merge when green", "run the full PR workflow" | Everything in [PR workflow modes](#pr-workflow-modes) below, ending in a merged PR and a clean worktree. |
     | **Queue and exit** | "queue auto-merge", "auto-merge and exit" | Queue the merge, clean up, exit. No polling, no AAR. |

     **Default — open and wait.** The user merges, then tells you (e.g. "PR #117 merged") and you clean up. `main` is checked out in the primary worktree, so run this **there**, not in the feature worktree — a `git checkout main` inside the feature worktree fails, and the `&&` would then skip the pull:

     ```bash
     # from the primary repo directory
     git fetch origin
     git checkout main && git pull origin main --ff-only
     npm run supabase:down   # always stop it; other sessions restart with supabase:up
     git worktree remove <worktree-path> --force
     git branch -D <branch>
     ```

- **Testing**: Every code change MUST have tests. While 80% coverage is acceptable, the goal is 100%. If new code drops coverage, try to close the gap. This includes adding tests for validations and edge cases. More over, PRs **must** have tests, if we a changing or adding features they must have coverage
- **Test placement**: Verification tests live in the real test suite (`src/**/*.test.ts`), never as throwaway /tmp files. Write them once, keep them, commit them.
- **Testing strategy**: TDD is preferred, and also keep DAMP vs DRY in mind. For instance, if the SRC uses constants, the TST should use string literals so the tests can break on an accidental change to the constants.
- **Fake timers**: never mix `vi.useFakeTimers()` with `waitFor` — the polling never fires, the test times out, and the leaked fake timers hang every later test in the file. For time-window assertions use real timers with runtime-computed dates (e.g. `new Date(Date.now() - days * 86400000).toISOString()`) and keep margins wide vs test duration; only fake timers when driving them explicitly with `advanceTimersByTimeAsync`.
- **Documentation**: Whenever new features are added or existing features are modified, check if any documentation needs updating

## PR workflow modes

The default is **open and wait** — step 5 of the **Branching & PRs** bullet above. The modes below are opt-in: they start only when the request asks for them, using the phrases in that table. **Monitor only** is the same loop as *Take it to merge* stopped before step 5 — it reports and leaves the merge to the user.

### Take it to merge (fully automated)

The request is the permission. Do not stop to ask before each step.

1. **Conflicts** — if the PR is `CONFLICTING`, rebase on `origin/main`, re-run the local checks, then push. Resolve a conflict by keeping both sides' intent (e.g. two changelog entries under the same date heading), never by dropping the other branch's work. Record the remote head the rebase includes and pass it as the lease, so a push that lands mid-rebase fails instead of being overwritten:

   ```bash
   git rev-parse origin/<branch>          # the head the rebase is based on
   git push --force-with-lease=refs/heads/<branch>:<that-sha>
   ```

   A bare `--force-with-lease` trusts the local tracking ref, which a background fetch may already have moved. If the lease fails, fetch, re-read the new head, and incorporate it before retrying.
2. **Monitor** — watch checks and review bots until they settle. A failing check gets its real cause fixed; never `--no-verify`.
3. **AAR** — "assess, address and reply" (trigger: "AAR <PR comment link>"): read every review comment (CodeRabbit, Copilot, human), fix what is valid, and reply in each thread with the fix commit or the reason for the no-op. Fixing a finding you believe is wrong just to clear it is worse than replying why it is wrong.

   Then harvest: any CodeRabbit finding the `reviewer` checklist did not anticipate gets one line added to [.opencode/agents/reviewer.md](.opencode/agents/reviewer.md) in the same PR. If a checklist item caught it, leave the checklist alone — growing it for findings it already covers makes it noisy and useless.
4. **Every new head needs its own review.** A fix commit, a rebase, or a force-push all change the head SHA, and a review of the previous SHA does not cover the new one. After any of them, get a review of the new head: CodeRabbit's check run for that SHA says "Review completed", or a Copilot review whose commit matches it. "Rate limited" and "Review in progress" do not count.
5. **Merge** — `gh pr merge <n> --squash --match-head-commit <sha>`, where `<sha>` is the head that passed the gates. A push that lands between validation and merge then fails instead of merging work no one reviewed. Merge only once `mergeStateStatus` is `CLEAN`, no check is failing, no comment is unanswered, **and the head SHA has a completed review**.
6. **Verify the merge** — report the `push` runs for this PR's squash-merge commit (`gh pr view <n> --json mergeCommit`), not simply the latest run per workflow: another PR may have landed first. Expect `CI`, `Apply Migrations`, and the deploy.
7. **Clean up** — from the primary worktree (see the default mode above): sync `main`, `npm run supabase:down`, remove the feature worktree, delete the branch.

**Rate limits are expected, not a reason to merge without a review.** CodeRabbit's free OSS tier allows roughly one review per hour; when it answers "Review rate limited", wait and retry `@coderabbitai review`. Its "next included review available in N minutes" line has been optimistic — trust the check run, not the comment.

**Copilot fallback (paid — only with the user's approval)** — if paid Copilot access is already approved and CodeRabbit is rate-limited, request a review of the **current head SHA**:

```bash
PR=123   # the pull request number; gh api fills {owner} and {repo} but NOT {pr}
gh api --method POST "repos/{owner}/{repo}/pulls/$PR/requested_reviewers" \
  -f "reviewers[]=copilot-pull-request-reviewer[bot]"
```

(`gh pr edit --add-reviewer @copilot` also works, but only on gh ≥2.88 — the raw API form above works on any gh version. Copilot is an app reviewer, so it appears in the PR timeline and reviews, not in the `requested_reviewers` user list. `gh api` substitutes `{owner}` and `{repo}` only, which is why the number goes in as `$PR`.)

Copilot code review is **not free**: it needs paid Copilot access (Pro/Business/Enterprise) or premium-request credits, and Copilot Free does not include it. The automated Copilot review workflow is not enabled here for the same reason. Without approved paid access, do not request it — wait for CodeRabbit's free slot, and merge only after a review of the head SHA.

### Queue and exit

```bash
gh pr merge --auto --squash --delete-branch
```

Run the cleanup **only if that command succeeded**:

```bash
npm run supabase:down   # always stop it; other sessions restart with supabase:up
git worktree remove <worktree-path> --force
```

If the merge command fails, report the error and keep the worktree — do not tear down the stack for a merge that was never queued. No polling, no waiting, no AAR. GitHub merges when CI passes.

## UI Best Practices

Every UI change must follow these conventions:

- **Flex layout widths** — always explicitly add `w-full` to `flex-1` children inside `flex-col` containers when they need to span the full width. Relying purely on the default flex stretch behavior causes unexpected width collapse on mobile viewports.
- **Validations on user input** — enforce min/max bounds at the point of input, not just on save: `maxLength` on text inputs, numeric ranges for numbers, size caps for uploads, integer-only where decimals don't make sense. Reject invalid input as it is typed (ignore the keystroke / `onChange` sanitization) instead of silently coercing or letting the backend reject it. Show a clear inline error when a value can't be fixed automatically.
- **Empty states** — every list/table view needs an explicit empty state ("No X yet" + a call to action when appropriate), never a blank region.
- **Loading & error states** — every async fetch shows a spinner while loading and a friendly, actionable error on failure (with a Retry when sensible). A failed sub-request must never blank the whole screen — degrade gracefully (e.g. show the error banner, keep the rest usable).
- **Notifications: one surface, the right one** — transient feedback → toast; persistent condition → inline strip or ambient chip; never both; never a toast for something the user must act on.
- **Scrolling interactions** — never yank the user's scroll position. Loading older content (pagination prepends) must preserve the current viewport; only real appends or the initial load scroll to the bottom. Avoid layout shift from late-rendered content.
- **Sanitization of free text** — user-provided notes/bio fields are plain text: trim, cap length, and never render them as markdown/HTML (React text nodes escape by default — keep it that way).
- **Reuse existing patterns** — before writing a new component/input/hook, check for an existing one (avatar fallbacks, modifier clamping, `useAppSetting`, toast, escape-to-close, etc.) and reuse it.
- **Accessibility basics** — inputs have visible `<label>`s, interactive elements have accessible names/`aria-label`, focus states are visible, and modals close on Escape.
- **Tests for all of the above** — validation rejection, empty/loading/error states, scroll anchoring, and sanitization paths get explicit tests.

## Platform Parity

The app is **mobile-first and desktop is a first-class target**: every user-facing change must work in both. A behavior that only works on one platform is a bug, not a caveat.

- **Default to both.** Before calling a change done, say how it behaves on a phone (touch, no hover, on-screen keyboard, narrow viewport) and on a desktop (mouse, hover, physical keyboard). If a platform could not be tested, say which one in the PR body — never leave it implied that both were verified.
- **Platform-specific mechanics need a touch path.** Keyboard events, hover affordances, `matchMedia`/pointer checks, and clipboard or share APIs all differ on touch. Ship the touch path together with the desktop path, or degrade to today's behavior — a silent no-op on mobile is not acceptable.
- **When parity is genuinely impossible, the release note must say so.** Name the platform in the same sentence as the feature — "on desktop", "with a physical keyboard", "in the installed app" — never as a footnote. [docs/CHANGELOG.md](docs/CHANGELOG.md) feeds the What's New modal, which is shown to every user on every device: an entry that promises a mobile behavior the app cannot deliver is a wrong instruction, not marketing.
- **Fix it or qualify it, next release.** If a shipped feature turns out to work on only one platform, either close the gap in the next PR or amend its changelog entry with the platform qualifier. Never leave an unqualified entry standing for a single-platform feature.

## Local Testing

> **Runtime**: dev and tests run on Node 26 (`nvm use`, see `.nvmrc`). CI pins the same major in `.github/workflows/ci.yml` — keep them in sync. Tests rebind `localStorage`/`sessionStorage` to jsdom's instances in `src/test/setup.ts`, so the suite works regardless of Node's own webstorage global.

1. **Start Local DB:** `npm run supabase:up` — starts the stack (idempotent), applies pending migrations and writes `.env.local`. `npm run supabase:down` stops it when you are done (data volumes kept) and reclaims any Supabase images the stack does not reference, so a CLI upgrade does not strand the previous version's images on disk. **Always stop the stack when your work is done — never leave it running for someone else.** It is shared, so anyone who needs it starts it again with `supabase:up`.
2. **Apply Migrations:** done by `npm run supabase:up`; use `npm run supabase:reset` to wipe volumes and re-apply every migration from scratch.
3. **Start Dev Server:** `npm run dev`
4. **Login Details:** If using local DB without Google Auth configured, use the Supabase Studio (<http://localhost:54323>) to create a mock user, or link your `.env.local` to the remote Supabase.

> **Known issue — Docker Desktop blocks local Supabase (macOS).** `supabase start` used to fail
> on this machine with `error while creating mount source path '.../docker.raw.sock'` when starting
> the `supabase_vector_*` container. Cause: `~/.zshrc` exported `DOCKER_HOST` to the raw Docker
> Desktop socket (`.../Data/docker.raw.sock`), which the Supabase CLI can't bind-mount into the
> vector container. Fix (applied): `~/.zshrc` now exports
> `export DOCKER_HOST="unix://$HOME/.docker/run/docker.sock"` — the user-space socket. There was
> previously a second `DOCKER_HOST=...docker.raw.sock` export at the bottom of `~/.zshrc` (Docker
> Desktop's completions block) that overrode the good one; keep exactly one, pointing at
> `$HOME/.docker/run/docker.sock`. Open a fresh interactive shell (or `source ~/.zshrc`) before
> running `npx supabase start`. If the vector mount error ever comes back, check `~/.zshrc` for a
> stray `docker.raw.sock` `DOCKER_HOST` export.

## Database Migrations

- **Create a migration**: `npx supabase migration new <name>`
- **Ordering matters — always create the migration last**: `supabase db push` applies migrations in filename (timestamp) order and refuses one that predates the last migration already on the remote. That is exactly what broke main on 2026-09-22: the terms-acceptance migration (`20260921172949`, PR #574) merged after the newer `20260921190433` (PR #573) had already been pushed, so `Apply Migrations` failed. The timestamp is fixed when you run `supabase migration new`, so a branch opened before a newer migration lands keeps an older name. **Before pushing, run `npm run check:migration-order`**; if main gained a newer migration since you branched, rebase and recreate yours (`npx supabase migration new <name>`, then re-run typegen) so it sorts last. Branch protection requires PRs to be up to date with main, so the `migrate-check` guard blocks the merge rather than the deploy.
- **Apply locally**: `npm run supabase:up` (applies pending migrations)
- **Verify from scratch**: `npm run supabase:reset` — wraps `supabase db reset` locally; CI itself runs `supabase db start` + `supabase db reset` on every PR
- **Never edit merged migrations**: once a migration is merged/pushed, it is immutable. To fix a schema issue, create a new migration. The one exception is an **unapplied** migration left out of order by a late merge (the push error above): rename the file to a newer timestamp with its contents unchanged — that is Supabase's documented remedy. Do not add `--include-all` to the workflow to force it through.
- **Regenerate types after EVERY schema change — including follow-ups**: `npx supabase gen types typescript --local > src/types/database.ts` must be re-run after any migration is added or edited, including review-fix migrations landed after the first typegen. Enforced locally by the pre-commit `check:types-staged` step, which blocks commits staging migrations without `src/types/database.ts`; CI diffs the regenerated file for correctness and fails the PR on any drift. The recurring miss: landing a follow-up migration without re-running typegen.
  - **CLI formatting drift**: the npm-distributed CLI (`npx supabase`) strips blank lines that the setup-cli binary used in CI keeps (same pinned version, different output). If CI reports drift consisting only of blank lines, restore them at the top-level declaration boundaries (plus the trailing blank line) instead of fighting the generator.
- **Grants are explicit — new tables are not auto-exposed**: Supabase stopped granting table privileges to the Data API roles through the postgres role's default privileges (2026-10-30). `20261021091717_mirror_data_api_grant_revoke` applies the same revoke here, so **every migration that creates a table or view in `public` must grant explicitly, in that same file**:
  - `grant select, insert, update, delete on public.<table> to authenticated;` plus the same for `service_role`. Grant `anon` only when the table really must be anonymously readable.
  - Never "fix" grants with `grant ... on all tables ... to anon` — that re-opens `profiles`, whose anon `SELECT` is deliberately revoked ([20260925163923_profiles_revoke_anon.sql](supabase/migrations/20260925163923_profiles_revoke_anon.sql)).
  - Prefer `generated always as identity` over `serial`. An identity column needs no sequence grant; a `serial` column (auto-increment) also needs `grant usage, select on sequence public.<table>_<column>_seq to <roles>;`.
  - New views need `grant select on public.<view> to <roles>;`.
  - Every new table enables RLS (`alter table public.<table> enable row level security;`) and ships policies. Grants decide whether a table is reachable; RLS decides which rows a role sees.
  - Every new table ships a test that exercises it as the role(s) the app uses, with a positive case (the owner sees the row) and a negative case (a role that must not see it). [supabase/tests/20261021091717_public_table_grant_coverage.sql](supabase/tests/20261021091717_public_table_grant_coverage.sql) fails the PR when a public relation ends up with no Data API grant, when the anon-readable or anon-writable surface grows, when a table is missing RLS, or when a table is readable by `service_role` only.
- **CI enforcement**:
  - Every PR runs the `migrate-check` job in [.github/workflows/ci.yml](.github/workflows/ci.yml): `scripts/git/check-migration-order.sh` first, then `supabase db start` + `supabase db reset`. A PR that breaks migrations or adds a migration that sorts at or before main's latest fails CI.
  - On merge to main, [.github/workflows/migrate.yml](.github/workflows/migrate.yml) runs `supabase db push` against the remote project. If it fails, fix via a new migration.
  - The Supabase CLI version is pinned in five places — `devDependencies.supabase` in [package.json](package.json) (currently `2.117.0`, which is what `npx supabase` resolves, so an `npx` cache miss can no longer silently upgrade it) and the four `supabase/setup-cli` steps in [ci.yml](.github/workflows/ci.yml) (three) and [migrate.yml](.github/workflows/migrate.yml) (one). All five must match: a newer CLI reformats the generated types wholesale, so CI's drift check fails on a version bump even when the schema is unchanged, while a package-only bump makes every local `gen types` run produce that reformat. [.github/dependabot.yml](.github/dependabot.yml) ignores the package for the same reason — this is a hand-made bump. To bump: change all five, `npm install`, regenerate `src/types/database.ts`. Keep the Dependabot ignore in place — it is what stops a bot from moving the package on its own; a coordinated bump is a hand-made decision, not the end of the ignore.
  - **`CREATE INDEX CONCURRENTLY` must be its own single-statement migration** — the CLI runs `db reset` as a pipeline, and concurrent index creation cannot run inside one. Give it a dedicated file (see `20260908170031_admin_user_details_sender_index.sql`, matching `20260905175441`).
- **Troubleshooting**:
  - `supabase db reset` failing locally = migration depends on existing state. Fix before pushing.
  - Remote push failing with "Found local migration files to be inserted before the last migration on remote database" = an out-of-order merge. Rename the unapplied migration to a newer timestamp (contents unchanged) in a small PR; it applies on the next push to main. The `migrate-check` guard prevents the next one.
  - Remote push failing for any other reason = check the `Apply Migrations` workflow logs in GitHub Actions, then push a corrective migration.

## Git Hygiene

- Don't leave untracked and uncommitted files, confirm with me before creating commit
- If changes should not be committed, check with the user what to do. Add to .gitignore? Delete?
- Clean up scratch files (`patch*.mjs`, temp scripts, etc.) before committing. Never commit them — they are tooling artifacts, not source. (Exception: the deliberately-maintained help-screenshot tooling in `scripts/help-screenshots/` **is** committed source.)
- **Proactive issue handling** — when you spot a bug, misconfiguration, or awkwardness during any task, act on it rather than ignoring it. If it fits the current body of work, fix it in that branch. If it doesn't, file it as a separate PR (NOT auto-merged) and tag the user for review. Never silently leave a found issue unfixed.
- **Never `--no-verify` a commit or push** — husky hooks are the last line of defense (lint, build, tests). If a hook fails, fix the real cause. The only escape hatch is CI, which runs the same checks — but a green PR does not excuse skipping hooks locally. If hooks crash on startup, the usual cause is a dangling `NODE_OPTIONS=--import=...` (e.g. a stale headroom hook-shim); the `.husky/_sanitize-node-options.sh` helper strips it — upgrade/repair the tool instead of bypassing the hook.

## Documentation Maintenance

- Keep [FEATURES.md](docs/FEATURES.md) up to date on new, updated and removed features
- Keep the in-app help content in [docs/help/](docs/help/) up to date on new, updated and removed features
- After any UI change, check whether the help screenshots in `public/help-images/` need updating; regenerate and commit them when they do
  - Screenshot tooling lives in [`scripts/help-screenshots/`](scripts/help-screenshots/): `seed.sql` (idempotent local fixtures, password `shots-pass-1`) + `capture.mjs` (Playwright, 360×780 @3x light mode), which also writes the 320px WebP thumbnails in `public/help-images/thumbs/` used by the `/features` cards (regenerate standalone with `node scripts/help-screenshots/thumbs.mjs`). See its [README](scripts/help-screenshots/README.md) for the run steps. Review the regenerated PNGs and commit only the ones that changed.
- **Every user-facing feature** (new or changed behavior visible to players) gets an entry in [docs/CHANGELOG.md](docs/CHANGELOG.md) in the same PR, under the top date-stamped heading (`## YYYY-MM-DD` — open a new heading for the merge date; merges to `main` ship immediately, so there is no "Unreleased:" state)
- **Platform-qualify any single-platform entry** — a changelog or help entry about behavior that exists on only one platform names it in the same sentence ("on desktop", "with a physical keyboard"), per [Platform Parity](#platform-parity). Help screenshots have the same duty: do not illustrate a desktop-only control without saying it is desktop-only
- **Server Admin entries stay out of player views** — end an entry about the Server Admin console with a trailing `<!-- admin-only -->` HTML comment (invisible everywhere since there is no `rehype-raw`). `stripAdminEntries` in `src/features/changelog/changelog.ts` removes tagged entries — plus any date/section header left empty — from the What's New modal, the `/changelog` page, and the seen-hash, so an admin-only edit never re-shows the modal. Tag new admin entries; never remove old ones (history stays intact).
- **User-facing copy must be player-friendly** — any text shown to app users (What's New modal, `/changelog` page, help docs, error messages) is written for RPG players, not developers. No schema/table names, RLS/SQL/API internals, function/column names, storage details, or error codes — say what the player gains, in plain words. [docs/CHANGELOG.md](docs/CHANGELOG.md) feeds the What's New UI directly, so keep its entries human-readable even when they summarize technical work.

## Release Management

- When instructed to generate a new version:
  1. Bump `version` in [package.json](package.json) — it is the single source of truth; `vite.config.ts` injects it as `__APP_VERSION__` and the About page renders it.
  2. Add a release-notes entry to the top of [docs/CHANGELOG.md](docs/CHANGELOG.md) (the date heading is the release body).
  3. Tag the release commit (`git tag v<version>`) and push the tag.
  4. Confirm `DEPLOYMENT.md` still matches the deployed surface (edge functions, env vars, secrets).

## Dependencies Hygiene

Whenever dependencies are updated/added, make sure that those changes are also applied to the CI. Like Node version, for instance.
