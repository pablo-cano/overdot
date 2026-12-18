# Contributing

Start with [the task index](docs/README.md) and [repository rules](AGENTS.md). Use one focused branch per change. Keep behavior, tests and the affected guide together. Link to the owning guide instead of copying its instructions.

## Local checks

Use Node.js 22.13 or later within 22.x and the package manager pinned in `package.json`.

```sh
node scripts/check-repository.mjs
corepack pnpm install --frozen-lockfile
corepack pnpm build
```

The first command checks local documentation links, repository boundaries and translation key coverage without dependencies. The build checks the web application. Exercise changed behavior separately. Use isolated synthetic data. For UI work compare keyboard navigation and narrow layouts in both themes. Preserve ICU arguments across en, es, de, fr, it and ko.

## Review

Explain the user-visible change, steps to reproduce it, expected result and checks performed. Identify data migrations, compatibility constraints and recovery steps where relevant. Keep descriptions in English. Exclude private documents, generated output, secrets, screenshots with identifying data and development conversations. Report sensitive defects through [the security process](SECURITY.md).
