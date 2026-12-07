# Notes for coding agents

llm-metadata turns [models.dev](https://models.dev) plus the local `data/` directory into a
static JSON API, NewAPI/VoAPI sync payloads and a pricing web UI, all published from `dist/`.
The README is the reference for the data model, billing expressions and overrides.

## Commands

- `npm test` compiles and runs the unit tests in `test/`.
- `npm run build` compiles and regenerates `dist/`. It needs network access (models.dev,
  provider logos).
- `npm run price-diff -- <base> <head>` compares two `dist/api/newapi` directories and lists
  the prices and vendor attributions that changed.
- `npm run format:check` checks formatting.
- `web/`: `npm ci` there, then `npm run build`.

## Rules that always apply

- `dist/` and `i18n/descriptions/` are generated. CI rebuilds and commits them after every
  push to `main`, so leave them out of commits and pull requests.
- A price comes from the vendor's official pricing page. An override's `$comment` names that
  URL and the date it was verified, as the existing files in `data/overrides/` do.
- Look upstream before overriding: when models.dev already has the right value, an override
  only goes stale at the next price change.
- `data/overrides/models` corrects models that models.dev lists. A model that models.dev
  doesn't list goes in `data/additions/models`, and models.dev's entry replaces it as soon
  as models.dev lists the same ID. Never add a model that models.dev already lists. An ID
  that the vendor's page gives as the version or former name of a listed model is an
  addition with `aliasOf`, which takes that model's entry and price.
- Only first-party providers are listed (`data/native-providers.json`). Aggregators,
  resellers and relays are out of scope.
- A change that can touch pricing is compared with `price-diff` against a build of `main`,
  and every line of that diff is explained.
- No commit message, branch name or pull request title contains the word "release" in any
  form. `build.yml` cuts a GitHub release when a pushed commit message contains it, and a
  merge commit carries the branch name and the PR title.

## Maintenance

Scheduled maintenance follows [docs/maintenance.md](docs/maintenance.md). Read
[LESSONS.md](LESSONS.md) before changing code.
