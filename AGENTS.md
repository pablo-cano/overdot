# Overdot Community

This repository ships the self-hosted application. Treat every tracked file and commit message as public. Read [the task index](docs/README.md) and open only the entry relevant to the request.

## Working rules

- Treat the product guide as a published copy. Edit the shared guide source in all six languages first. Refresh Community and the website together and verify both copies before release. Keep navigation, access checks and site-specific notices here. See [guide ownership](docs/product-guide.md).
- Use English for documentation, identifiers and commit messages. Put rationale in the relevant guide. Keep source free of programming comments. Preserve license and attribution files.
- Keep visible copy in the six locale resources. Preserve ICU arguments, accessible names, theme support and reduced motion.
- Keep instructions used by the product with their owning module. Never commit development chats, generation prompts, research notes, comparisons, customer data or debug captures. See [agent behavior](docs/agent-behavior.md) when changing model inputs.
- Check workspace membership and access on the server. Keep model credentials on Worker. Preserve explicit tool approval and request deduplication. Never use a developer login for product requests.
- Use new migrations. Never change an applied migration. Keep operator files, tokens, logs and backups outside the checkout.
- Keep the installation home configurable. The workspace owns private copies and local moderation. Official catalog publishing and marketing content live elsewhere.

## Before handoff

From the repository root, use Node 22.13 or later within 22.x. Run `node scripts/check-repository.mjs`, `corepack pnpm install --frozen-lockfile` and `corepack pnpm build`. Follow the [checks for the affected surface](docs/deployment/verification.md) on an isolated installation. Report checks run and outstanding risks. Do not deploy, change repository visibility or use paid services as part of routine verification.
