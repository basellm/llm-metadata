---
name: nightly-review
description: Daily review of basellm/llm-metadata — check what was merged and published in the last 24 hours, trace every pricing change, record lessons in LESSONS.md, clean up stale overrides and code, watch contributors, and report to the maintainer. Use for the daily maintenance loop or when asked to review recent merged work.
---

# Nightly review

[docs/maintenance.md](../../../docs/maintenance.md) holds the rules, and they win over this
file. Run from the repository root, one command at a time. The window is the last 24
hours.

## 1. Prepare

Do step 1 of the `maintain-tick` skill.

## 2. Collect the day

```
git log origin/main --since="24 hours ago" --format="%H %an %s"
gh pr list --state merged --search "merged:>=<yesterday's date>" --json number,title,author,mergedAt,headRefOid,comments
gh pr list --state closed --search "closed:>=<yesterday's date>" --json number,title,author,closedAt
gh issue list --state closed --search "closed:>=<yesterday's date>" --json number,title,author,closedAt
```

`<old>` is the last commit on `origin/main` from before the window:
`git rev-list -1 --before="24 hours ago" origin/main`.

## 3. Trace the published prices

```
git worktree add --detach ../llm-metadata-worktrees/review-old <old>
git worktree add --detach ../llm-metadata-worktrees/review-new origin/main
```

In `review-new`: `npm ci --ignore-scripts`, `npm run compile`, then
`npm run price-diff -- ../review-old/dist/api/newapi dist/api/newapi`. `compile` doesn't
touch `dist/api`, so both trees still hold the output CI published.

Every line must trace back to a merged change or to models.dev. Look hard at:

- a model now priced by a provider that doesn't own it: the "priced by hosting provider"
  warnings in `dist/api/manifest.json`;
- a price that moved by more than 50%, or became 0;
- a model that disappeared.

Anything that doesn't trace back is a finding. Fix it through an own change (step 6 of
`maintain-tick`), or label it `needs-maintainer` when it can't be verified.

## 4. Review what merged

For each change merged in the window, check it against docs/maintenance.md:

- Did anything have to be fixed again or reverted inside the window?
- Did the PR carry its evidence (pricing URL and date, or a test that failed first), a
  price diff that was explained, and a comment naming the reviewed commit?
- Did a reply promise anything that wasn't done?
- Was anything closed that should have been merged, or the other way round?

## 5. Lessons

For each finding, update `LESSONS.md` in its format. Bump an existing lesson at most once
per day, adding the date. A lesson seen on three separate days becomes a rule in
docs/maintenance.md and moves to "Promoted".

## 6. Clean up

- Stale overrides: an override in `data/overrides/` whose values models.dev now carries.
  Run `npm run build` in `review-new` after step 3; it saves the raw models.dev data to
  `.cache/api.json`, and the upstream entry there is what the override is compared with.
  Remove the stale ones. The same build lists, as `additions:` and `overrides:` warnings,
  additions that models.dev now lists and overrides for models it dropped. Delete the
  former; move the latter to `data/additions/models/` when the model is still offered, or
  delete them.
- Stale provider rules: a `native-providers: "<id>" not found in source data` warning
  means models.dev renamed or removed that provider. Find the commit with
  `gh api "repos/anomalyco/models.dev/commits?path=providers/<id>"`, then move the rule to
  the new ID or delete it.
- Dead code, duplicated logic, and tests that no longer test anything.

Each topic is one own change, through step 6 of `maintain-tick`.

## 7. Contributors

Check the day's authors against "Blocking an author" in docs/maintenance.md. A proposal
goes in the report with its evidence. The agent never edits the lists itself.

## 8. Finish

1. Remove this run's worktrees as in step 1.4 of `maintain-tick`.
2. Report in Simplified Chinese, linking each item:
   - what merged in the window, and what the review found;
   - pricing changes that didn't trace back, and what was done about them;
   - lessons added, bumped or promoted, and cleanup PRs opened;
   - blocking proposals with evidence;
   - items waiting for the maintainer for more than three days.
