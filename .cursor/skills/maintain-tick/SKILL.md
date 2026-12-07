---
name: maintain-tick
description: One scheduled maintenance pass over basellm/llm-metadata — triage open issues and pull requests, verify and merge what passes, fix confirmed problems through own pull requests, and reply, all under docs/maintenance.md. Use for the recurring maintenance loop or when asked to process the repository's issues and PRs.
---

# Maintenance tick

[docs/maintenance.md](../../../docs/maintenance.md) holds the rules, and they win over this
file. This file is the order of work. Run from the repository root. Run each command on
its own; don't chain them, so a failure stops the step.

## 1. Prepare

1. Read `AGENTS.md`, `docs/maintenance.md` and `LESSONS.md` in full.
2. `gh auth status` must show a logged-in account. If it doesn't, stop and report.
3. `git fetch origin --prune`
4. List the leftovers of a previous run with `git worktree list`. Remove each one under
   `../llm-metadata-worktrees/` with `git worktree remove --force <path>`, then run
   `git worktree prune`.
5. Maintainers: `gh api repos/basellm/llm-metadata/collaborators --jq "[.[] | select(.permissions.push) | .login]"`

## 2. Collect

```
gh pr list --state open --limit 100 --json number,title,author,isDraft,headRefOid,labels,createdAt,updatedAt
gh issue list --state open --limit 100 --json number,title,author,labels,createdAt,updatedAt
```

For each item, read the body and every comment:
`gh pr view <n> --json body,comments,reviews,files,commits` or `gh issue view <n> --json body,comments`.
Agent comments end with `<!-- llm-metadata-agent -->`.

An item needs work when any of these holds:

- the agent has never answered it;
- someone other than the agent commented after the agent's last comment;
- it is a PR whose head commit differs from the one the agent's last review named.

Skip items labelled `needs-maintainer`, unless a maintainer has commented since the label
was added (`gh api repos/basellm/llm-metadata/issues/<n>/timeline --paginate`, look for the
`labeled` event). Close items from authors on the Blocked list with the text in
docs/maintenance.md.

Work on pull requests first, then issues, oldest update first, until a limit is reached.

## 3. Build `main` once

Skip this step when no item needs a build. Otherwise this is the base for every
comparison in this tick:

```
git worktree add --detach ../llm-metadata-worktrees/base origin/main
```

In that directory: `npm ci --ignore-scripts`, then `npm run build`. Its
`dist/api/newapi` is `<base>` below. If a diff later shows models that no change in this
tick explains, models.dev changed in between: rebuild the base and compare again.

## 4. Pull requests from others

For each PR:

1. Fix the head: `sha` = `headRefOid`. `git fetch origin pull/<n>/head`, then read
   `git diff --stat origin/main...<sha>` and the full `git diff origin/main...<sha>`.
   Paths with mode `120000` in `git diff --raw origin/main...<sha>` are symlinks.
2. Do the harm check from docs/maintenance.md. On a stop, run
   `gh pr edit <n> --add-label needs-maintainer`, comment what stopped it, and move on.
3. Apply "Close without a full review".
4. Verify.
   - **Data-only PR**, in a worktree of `main`:
     ```
     git worktree add --detach ../llm-metadata-worktrees/pr-<n> origin/main
     ```
     In that directory: `git merge --no-ff --no-commit <sha>`. On a conflict, ask the
     author to rebase and stop here. `git diff --cached --name-only` must list only
     `data/` and Markdown files. Then `npm ci --ignore-scripts`, `npm test`,
     `npm run build` and
     `npm run price-diff -- ../base/dist/api/newapi dist/api/newapi`. Check each changed
     price on the vendor's page.
   - **Code PR**: never check it out or run it locally. Find the CI run:
     ```
     gh run list --workflow pr-check.yml --commit <sha> --json databaseId,status,conclusion
     ```
     A run with status `action_required` is waiting for approval. Approve it only after
     the harm check passed:
     `gh api -X POST repos/basellm/llm-metadata/actions/runs/<id>/approve`.
     When a run is still going, leave the PR for the next tick. Save the log of a finished
     run to a file with `gh run view <id> --log`, then read the "Pricing diff" step in
     full.
5. Decide: merge, request one specific change, close, or hand to the maintainer.
6. To merge, first post a comment that names `<sha>` and what was checked, with the
   price-diff summary. `gh pr checks <n>` must show every check passed. Then merge as
   "Merge" in docs/maintenance.md describes: `--merge --match-head-commit <sha>`, or a
   squash with an explicit message when the PR's commits mention a release. Before a
   squash, write the subject and body to a file and check that file for the word too,
   the same as the PR's commits.

## 5. Issues

Handle each issue as docs/maintenance.md describes. A fix becomes an own change (step 6),
and the issue gets a reply linking the PR.

## 6. Own changes

1. `git worktree add -b agent/<topic> ../llm-metadata-worktrees/<topic> origin/main`.
   The remaining commands run in that directory.
2. `npm ci --ignore-scripts`
3. For a bug, write the test first and see it fail with `npm test`.
4. Make the change.
5. Run `npm run format:check`, `npm test`, `npm run build` and
   `npm run price-diff -- ../base/dist/api/newapi dist/api/newapi`, and explain every
   line of the diff. If `web/` or `src/billing/` changed, also run `npm ci --ignore-scripts`
   and `npm run build` in `web/`.
6. Undo the generated output: `git restore dist`, then `git clean -fdq dist`.
7. `git add` the changed files by name, then commit with a message file:
   `git commit -F <file>`.
8. `git push -u origin agent/<topic>`
9. `gh pr create --base main --head agent/<topic> --title "<title>" --body-file <file>`.
   The body follows docs/maintenance.md and ends with the agent marker.
10. `gh pr checks <n> --watch --fail-fast`. When the checks haven't started yet, wait a
    minute and run it again.
11. When green, run `gh pr merge <n> --merge --match-head-commit <sha> --delete-branch`,
    where `<sha>` is the commit that was tested. When it fails, follow docs/maintenance.md.

## 7. Finish

1. Remove this tick's worktrees as in step 1.4.
2. Report in Simplified Chinese, linking each item:
   - what was merged, closed, answered or opened;
   - what waits for the maintainer, and why;
   - which limits were reached and what was left for the next tick.

   When nothing needed work, report that in one line.
