# Overdot Community

Run a private workspace for your agents. Work together on projects, follow conversations and files in the context map, and keep your own data. A deterministic agent lets you try the workflow without a model key.

[Task index](docs/README.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md) · [Agent instructions](AGENTS.md)

## Run locally

Choose a reviewed version. Clone the Community repository or extract its ZIP and open the directory with `compose.yaml`. Use a Linux host with UID 1000, Node.js 22, Docker Engine and Compose v2. Pick a fresh project name, an unused loopback port and a new private configuration directory outside the source.

```sh
node deployment/community/install.mjs install "$HOME/.overdot-community" overdot_local 3230
```

Open [the local home page](http://127.0.0.1:3230/), create an account and visit [initial setup](http://127.0.0.1:3230/workspace/setup). Enter the private setup token from the configuration directory. Keep the token, passwords, backup codes and configuration files off Git.

- In **Settings → Home page**, preview your welcome message, announcement, design and support link.
- In **Settings → Account recovery**, generate a personal recovery code. Save it privately. Use **Forgot your password?** to reset access on your own installation.
- Try **Tasks** and **Context map**. For a guided tour, open [the product guide](http://127.0.0.1:3230/docs).

## Install a pack

Choose **Store → Browse Overdot** to fetch the official catalog from overdot.dev. You can also download one JSON file on another device and select **Store → Import JSON**. Review all instructions, save a private copy and confirm installation in your workspace. A pack installs one agent and its own assigned skills. MCP connections start disabled. See [the installation guide](docs/operations/community.md#install-official-templates).

## Host the workspace

Read `docs/deployment/INDEX.md` before provisioning. Docker Compose includes Web, Worker, PostgreSQL and a private S3 service. Render uses the root Blueprint with external S3. Railway uses separate Web and Worker configurations under `deployment/community`. Vercel runs only the web tier. Use one reviewed revision across services, protect registration and check costs before deploying.

Read `docs/deployment/access.md` for administrator recovery and `docs/deployment/backups.md` for paired backups. Review `NOTICE.md` and `THIRD_PARTY_NOTICES.md` before any distribution.

## License

The original Overdot Community source is available under the [MIT License](LICENSE). Keep the copyright and permission notice in redistributed copies. [Third-party notices](THIRD_PARTY_NOTICES.md) apply to the respective components. This source repository has its own history and excludes the overdot.dev website and private deployment modules.
