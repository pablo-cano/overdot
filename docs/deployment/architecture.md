# Portable Community architecture

## Decision

Keep one reviewed revision across the Web, Worker and schema. Use the existing pnpm workspace and Next.js application. There is no Turborepo or pg-boss service to deploy. PostgreSQL holds Better Auth records, sessions, the transactional task queue, leases, schedules, model permissions, memory, approval records and artifact metadata. A dedicated PostgreSQL database works without Neon. Drizzle uses a direct connection and an advisory lock during migration.

| Component | Lifecycle | Dependencies |
| --- | --- | --- |
| Web | Next.js on Node 22, long-running or hosted Node functions with limits | Canonical origin, Better Auth secret, PostgreSQL, access to the selected artifact store |
| Worker | Continuously running process | Same code revision, database, object store and optional worker-only credentials |
| Migrations | Before serving or processing work | Direct PostgreSQL URL and schema privileges |
| Objects | Persistent across service replacements | Shared private filesystem on one host or a dedicated S3 bucket with metadata, conditional PUT, GET and DELETE |
| Operator | One-time claim | Authenticated account and independent setup token |
| Optional tools | Per feature | Dedicated credentials, approval rules, isolated runtimes and provider access as applicable |

## Personal preview

The opt-in [personal profile](personal.md) uses a dedicated PostgreSQL schema for bounded objects and a single activation code. The owner transaction provisions the account, workspace, default agent and operator together. Its two processes share one container and a deployment lifecycle. The [standalone desktop profile](desktop.md) uses private filesystem objects and a per-launch proof. Desktop can also open a personal database with embedded files on a trusted device. A direct database connection grants administrative access. Team members use the HTTPS site with an individual account. The full hosted profiles below keep the invitation, independent setup token and S3 requirements.

## Boundaries

Web and Worker use the same artifact interface. Keys contain a workspace digest and an object UUID. Reads check scope, byte count and SHA-256 metadata. Preserve metadata when migrating. Local S3 uses an internal network and a separate bootstrap identity. Hosted S3 requires HTTPS. The filesystem profile remains the default for existing installations. Never switch stores on an existing dataset without copying and checking its objects.

Each managed Docker process runs the startup script. It retries the migration under the database lock, checks the schema and performs a random object write, read and removal before starting. Use one replica of each service. Web health reports configuration and database readiness. It cannot certify a running worker. Use a completed test task and file download as the end-to-end check. For Vercel the external Worker must finish the migration first.

The deterministic agent provides the first test. The OpenAI Agents SDK, extensions, model adapters, MCP, memory, sessions and approvals use the existing application paths. Worker-only model keys can be supplied later via private files or the hosting secret manager. Administrators enable reviewed models and account grants in Overdot. The UI does not store raw provider keys.

Never mount a Docker socket, shell runner or private host directory in Web. Browser isolation, code execution, local MCP, persistent computer, embeddings, real-time voice and host socket integrations need separate operator configuration. The base templates do not install them. Hosted functions cannot share a Unix socket or local volume with an external Worker. Keep optional capabilities disabled unless their isolation, keys and transport have been validated. See [operator controls](../operations/community.md).
