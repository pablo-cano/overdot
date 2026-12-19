# Deploy Overdot Community

For one computer, open the [desktop preview](desktop.md) and choose **On this computer**. For a second device, use your team’s HTTPS address, restore a local backup, or connect to a [personal database with embedded files](personal.md#bring-your-own-postgresql). The six-language assistant is available from `/install` or the offline `START.html` guide.

For team hosting, start with [the installation sequence](community.md) and [the portable architecture](architecture.md). Start from a clean checkout of a reviewed revision. See the [Community license](../../LICENSE) and [third-party notices](../../THIRD_PARTY_NOTICES.md).

| Target | Components | State | Requirements and cost |
| --- | --- | --- | --- |
| [Desktop](desktop.md) | Electron, Web, Worker, PostgreSQL, local files | Ubuntu x64 preview, experimental Windows x64 and macOS arm64 | A graphical session and a compatible sandbox |
| [Personal hosting and Docker Desktop](personal.md) | One app container and PostgreSQL with file storage | Single-owner preview, host acceptance pending | Trial limits, database expiry and service sleep apply |
| [Docker Compose](docker.md) | Web, Worker, PostgreSQL, private SeaweedFS S3 | Full local installation | Linux Docker host, no external account or model key |
| [Railway](railway.md) | Two Docker services, Postgres and a private bucket | Guided template assembly, provider test pending | Trial credit can run out. Verify quotas and container size first |
| [Render](render.md) | Blueprint with Web, Worker and Postgres | External S3, provider test pending | Paid compute including Worker and durable Postgres |
| [Vercel](vercel.md) | Next.js Web and API only | External Worker, PostgreSQL and S3, provider test pending | Hobby is personal and non-commercial only. External services have independent terms |

- [Home page and account recovery](access.md)
- [Environment inventory](environment-variables.md)
- [Backup, restore and updates](backups.md)
- [Verification and publication gates](verification.md)
- [Troubleshooting](troubleshooting.md)
- [Existing filesystem installation and optional services](../operations/community.md)

Use the public `/install` page on a running instance for a localized comparison and copyable local command. Costs depend on region, plan, running time, data transfer, storage and third-party APIs.
