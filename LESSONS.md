# Lessons

What reviews of merged work found: the rule that would have caught it, then why, then the
evidence. "Seen" counts the separate days a review found the same lesson. A lesson seen on
three days becomes a rule in [docs/maintenance.md](docs/maintenance.md) and moves to
"Promoted" below. Read this before changing code.

## Active

**A build warning that names our own config is a finding, even when it is old.**
- `native-providers: "kimi-for-coding" not found in source data` was in every build
  after models.dev renamed the provider to `kimi-code-plan-cn` and added
  `kimi-code-plan-global` (anomalyco/models.dev@ae065079d, 2026-09-18). For about 80 days
  the Kimi For Coding plan was missing from the site and the NewAPI outputs.
- Seen 1× (2026-12-07).

**Check the squash message you write, not only the commits you replace.**
- A squash avoids the release trigger only when its own subject and body avoid the word.
- #78's squash body said "release notes reviewed", and `build.yml` cut
  v2026.12.07.1138. The PR's commits had been checked; the message written for the
  merge had not. The maintainer kept the version.
- Seen 1× (2026-12-07).

**Check upstream before adding an override.**
- An override that repeats a value models.dev already has hides the next upstream change.
- #65 (opened 2026-12-01) added overrides for Gemini 4 Argon and Carbon. models.dev had
  restored the list price on 12-02, so the PR was closed.
- Seen 1× (2026-12-07).

**Read the whole pricing diff, not only the models a change is about.**
- A ranking change moves every model it touches, including ones the change didn't mean to
  move.
- The first draft of 045b0e324 fixed `deepseek-v4-pro` and the GLM models, but it also
  moved 17 Qwen models from `alibaba` to `alibaba-cn`: the `alibaba` copies have no
  `canonical_model_id`. Only the full `ratio_config` diff showed it.
- Seen 1× (2026-12-07).

**Fix the mechanism, then the data.**
- An `excludeModels` rule removes the models that leak today. The next hosted model leaks
  again.
- #66 excluded Tencent TokenHub's hosted DeepSeek and GLM models. 045b0e324 changed the
  ranking so that a native pay-as-you-go endpoint always wins, and added regression tests
  (#67).
- Seen 1× (2026-12-07).

**Never put issue or PR text into a shell command or a file path in a workflow.**
- Anyone can open an issue, and the workflow runs with a write token.
- `issue-submission-pr.yml` wrote `data/overrides/models/<providerId>/<modelId>.json` from
  unchecked issue fields (`../../package` overwrote `package.json` before `npm ci`). It also
  expanded the model ID inside `run:` with `AUTOMATION_ISSUE2PR` in the environment. The
  workflow and the secret were removed on 2026-12-07.
- Seen 1× (2026-12-07).

## Promoted

None yet.
