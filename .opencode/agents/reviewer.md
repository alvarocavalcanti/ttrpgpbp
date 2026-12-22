---
description: Pre-PR diff review against the CodeRabbit-anticipation checklist. Read-only; reports findings and never edits.
mode: subagent
permissions:
  - action: edit
    resource: "*"
    effect: deny
  - action: subagent
    resource: "*"
    effect: deny
  - action: shell
    resource: "*"
    effect: deny
  - action: shell
    resource: "git diff*"
    effect: allow
  - action: shell
    resource: "git log*"
    effect: allow
  - action: shell
    resource: "git show*"
    effect: allow
  - action: shell
    resource: "git status*"
    effect: allow
---

# CodeRabbit-anticipation review

Review the current diff (`git diff origin/main...HEAD`, plus any uncommitted work) as a skeptical reviewer who has seen what CodeRabbit flags on this repo. Report findings only, severity-ordered, each with `path:line`, the problem in plain English, and the smallest fix. No praise, no style nits unless they change behavior. Verify every finding against the code before reporting; drop anything speculative.

Walk the diff through the checklist below. Each item is a question about the change, not a generic rule.

## 1. Stale async completions (the most common finding)

For every `await` continuation (fetch, RPC, Supabase query, realtime handler, upload, timer, debounce flush):

- If the room, user, channel, thread, draft, surface, or URL it started for changed while it was in flight, does the continuation still write state, error, loading, or cache? A `mountedRef` or ID match is not enough when A→B→A reuses the ID — it needs a generation/visit/identity token captured before the await and rechecked after.
- Loading and error updates are scoped too: a superseded request's `finally` must not clear the current request's spinner, and its failure must not show an error on the current entity.
- State owned by another entity must not be written: pagination errors, reply targets, drafts, unread holds, expanded rows.
- Pagination and scroll guards are owned too: a boolean `loadingMore`/`scrollLocked` flag set by a superseded query must not block the current query's next page. Record the owning generation and let only that generation clear it, and reset the visible pending state (the one that disables the control) when the generation changes — otherwise the button stays disabled even though the guard is free.
- A read that resolves after a write it started before must not overwrite it: capture the write sequence before the read and drop the result if a write landed meanwhile (a Retry re-read racing a pending save).
- A one-shot flag or time window that suppresses a platform callback (reload, navigation, focus) cannot tell which change it belongs to: a duplicate callback reloads the page, or a different update is swallowed. Compare the actual entity (worker build, id) instead — and re-read it after the await before settling, since a second change during the query is otherwise folded away. Test the duplicate, the unrelated, and the during-the-query callback.

## 2. Tests that actually exercise the change

- Is there a test for the exact interleaving being fixed (A→B→A, pending purge, live event landing mid-fetch, slow cache read)?
- Does each test fail without the fix? Check that the route and preconditions it renders are the ones under test, that the component is not silently unmounted, and that assertions cover intermediate writes, not just the final state.
- A validation test checks the actual constraint, not a proxy: regex and `Date.parse` accept impossible calendar dates like `2026-02-30` (JS rolls them into March), so reject out-of-range components explicitly.
- No negative `waitFor` that can pass during a spinner; wait for real elements with `findByRole`. No fake timers mixed with `waitFor`.

## 3. Offline cache and persistence

- Hydration must not restore data the server deleted, and fetched results must reconcile with, not be reduced over, cached state (both orderings).
- An empty or uninitialized state must not overwrite a saved snapshot; persistence waits for hydration and pending fetches, including the failure path.
- Malformed or null cache rows must not crash startup.
- Sign-out purge vs late writes: tombstone check and write in one `readwrite` transaction; purge enumeration and tombstone likewise; no tab may re-write a purged user's data.
- No unbounded `await` on IndexedDB open or purge; auth flows get a deadline.
- A skipped offline initial fetch is revalidated on the first `SUBSCRIBED`/`online`.

## 4. SQL, RLS, and validation

- RPC input validation rejects malformed JSON: null, non-string, non-array, whitespace or tab-only, wrong types; labels and UUIDs compared in normalized form.
- User-supplied search text is a literal, not a pattern: `\`, `%`, and `_` are escaped before the term is wrapped in `%…%` for `LIKE`/`ILIKE`, or `%` and `_` over-match (and a trailing backslash makes the pattern invalid).
- Realtime DELETE events skip RLS — do they broadcast anything sensitive?
- Does a DB command copy a value that is scoped to a narrower audience (a room-scoped image path) into a channel-wide row (NPC roster, channel default, profile)? Keep the narrow value on the narrow row or use a channel-readable one — never store a path some of that row's readers cannot open.
- An empty string is usually the "unset" sentinel for a text column: a read that only checks `IS NULL` treats the unset value as a real one and lets it win precedence. Check the sentinel too when deciding whether an existing value should override a supplied one.
- RLS tests query each table directly with a positive and a negative case; a join that masks a policy does not count.
- Metric populations are consistent (the author is included everywhere or nowhere).
- New relations: explicit grants to `authenticated` and `service_role`, RLS enabled with policies.

## 5. UI states

- Every async fetch has loading, error (with Retry when sensible), and empty states; a failed sub-request degrades instead of blanking the screen. A sub-request that fails while the rest succeeds needs its own non-blocking notice with Retry, and must not leave a false empty state.
- After a list reload, prune selections/cursors to what is still listed; a stale selection must not inflate a count, insert nothing, or come back checked later.
- Controls are disabled while a mutation is pending; no double submit; a stale modal closes when its entity changes.
- A dialog that snapshots an entity (confirm prompt, editor) must not overwrite a value that changed while it was open. Re-reading the client copy is not enough — it can be stale: carry the snapshot into the write itself (compare-and-set, `.eq('column', snapshot)`) and treat zero matched rows as a conflict, then tell the user and refresh.
- A background refresh must not make an untouched editor look dirty: compare against a value snapshotted when editing began, not the live record.
- Every path that replaces or drops an editor's state — close, tab switch, opening another row — runs the same dirty check; an untouched editor switches in one action.
- A stateful per-entity component can outlive its entity when a route param changes: key it by id so a late async completion cannot clear the next entity's draft.
- Content is not cleared while revalidating; a failed refresh keeps the previous data — together with its error and Retry, never silently stale.
- An error field shared by two failure kinds (device sync vs preference save) is cleared only by the action that fixes it; an unrelated successful action must not hide it.
- A `tabpanel` whose content may have no focusable element needs `tabIndex={0}`, or its empty-state message is unreachable by keyboard.
- A live region that mounts together with its first message may never be announced: keep the empty `role="status"` container mounted and change its text, especially when routing swaps the component that owns it (ARIA22).
- A roving-tabindex handler computes the next tab from the focused element, not the selected one: a derived default (an empty-list fallback, a URL mirror) can move the selection while focus stays on the tab the user is on.

## 6. Claims match behavior

- Changelog, help, comparison, and marketing copy describe what the code actually does, including conditions and platform ("on desktop", "for rooms you opened"). Check that named UI (buttons, routes) exists before citing it.
- Comments and docs state the real number or mechanism (pin counts, thresholds, analytics events).

## 7. Small but real

- `maxLength` counts UTF-16 units; use code points where the database counts characters.
- No user data or query text in `console.*` that reaches Sentry breadcrumbs.
- `sessionStorage`/`localStorage` failures are best-effort and never block auth.
- 320px layout: no wrap-induced shift; reserve height for the loading→loaded dimension change.
- Growing a fixed or sticky container's children (toast stack, banner, sheet header) can push the oldest item off a short viewport — 320px tall in landscape is the real floor. Check the container caps, scrolls, or drops items, not just the child's new size, and cap it against the composer/Send it can cover, not only against the viewport bottom.
- `position: sticky`/`fixed` with a z-index creates a stacking context: fixed dialogs rendered inside it paint in that context's order and can drop below sibling overlays, and a `display:none` wrapper hides an open dialog while its focus trap stays live. Portal modals to `document.body` and hide only the trigger, never the dialog's ancestor.
- A chip or indicator that appears asynchronously needs its height reserved in every header variant, including loading skeletons, or the page shifts by its size when the state changes.
- A parser that hands malformed input back to its caller must return parse success with it: a weaker check on the raw value (e.g. `startsWith('/')`) accepts what the parser rejected.
- URL mirror effects must not rewrite a consumed deep-link param or stale state back into history.
- An agent or config file that claims read-only denies the write-capable actions (edit, shell, subagent) at the permission level, not just in its description; a shell allow-list stays read-only.
- A failure-path helper (artifact dump, log, cleanup) is best effort: its own error must never replace the failure it was reporting, and the action a guarded step performs (the click before the wait) belongs inside the same guard.
- A failure hint or error message must describe the step that actually failed: key it to that exact step, not to a prefix or family of steps, or a later step inherits a claim that is no longer true.

End with the total findings by severity and which checklist sections were clean.
