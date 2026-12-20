# Environment inventory

Use a secret manager or the operator-only configuration directory. Never put secrets in Git, build arguments, screenshots, support logs, browser bundles or `NEXT_PUBLIC_*` variables.

Use the environment templates for the chosen hosting profile. For local Docker installs, use the [installer](community.md) to generate owner-only secrets and configuration outside the repository. Keep model credentials on the Worker. Hosted Community requires separate setup and invite secrets and S3 storage.

| Setting | Scope | Purpose |
| --- | --- | --- |
| `OVERDOT_SHARED_WORKSPACES` | Web and Worker | Use `1` on both services to enable organizations on a shared Community installation. Leave unset for the single-owner personal profile. |
| `OVERDOT_MANAGED_COMMUNITY` | Both hosted services | Set to `1` to require S3, HTTPS Web and private registration. Keep unset on loopback Compose. |
| `OVERDOT_DATABASE_URL` | Web and Worker | Private application PostgreSQL connection. Use a dedicated database and TLS for remote traffic. |
| `OVERDOT_DATABASE_MODE` | Web and Worker | Personal templates set `bundled` for a private database. Set `create` or `connect` for an external database with verified TLS. Managed Community can use `connect` to skip startup migrations and require a claimed installation with the same storage. Keep unset for the standard deployment. |
| `OVERDOT_DATABASE_CA` | External connections | Optional PEM trust anchor for a private server certificate. |
| `OVERDOT_PERSONAL_ID` | Personal processes | Optional expected installation identity. The supervisor passes the verified identity to child processes. |
| `OVERDOT_OWNER_CODE` | Personal supervisor and Web | Independent activation secret. Keep it private and stable. |
| `OVERDOT_RUN_WORKER` | Connecting personal supervisor | Default off. Set to `1` only when this host takes over task processing. |
| `OVERDOT_DATABASE_POOL_MODE` | Per service | Default `direct`. Use `transaction` only with a compatible pooler. Account for up to eight connections per running application process. |
| `OVERDOT_MIGRATION_DATABASE_URL` | Migrating processes only | Direct schema connection. Defaults to the application connection. Required for pooled runtimes. |
| `OVERDOT_APP_URL` | Web | Exact HTTPS origin without a path. Render can use its automatic external URL. Local Docker sets a loopback URL. |
| `OVERDOT_AUTH_SECRET` | Web | Long-lived Better Auth signing secret. At least 32 characters. Keep stable across restarts. |
| `OVERDOT_INVITE_CODE` | Hosted Web | Separate 64-character lowercase hex secret required for registration. Rotate when membership changes. |
| `OVERDOT_SETUP_TOKEN` | Hosted Web | Independent 64-character lowercase hex initial administrator claim. Remove after setup. |
| `OVERDOT_SETUP_ONLY` | Worker | Set to `1`. Prevents the alternate CLI operator bootstrap. |
| `PORT` | Hosted Web | Platform port for the Docker startup command. Defaults to 3000. |
| `OVERDOT_STORAGE` | Both | `s3` for the managed and integrated S3 profiles, `postgres` for personal hosting, and `local` or unset for the filesystem profile. |
| `OVERDOT_ARTIFACT_DIR` | Both, filesystem only | Shared absolute private directory. Leave empty in S3 mode. |
| `OVERDOT_S3_ENDPOINT` | Both | Base HTTPS URL with no bucket, path, query or credentials. Local Compose uses its dedicated internal address. |
| `OVERDOT_S3_STYLE` | Both | `path` by default. Use `virtual` for Railway and other bucket subdomains. |
| `OVERDOT_S3_BUCKET`, `OVERDOT_S3_REGION` | Both | Dedicated bucket API name and signing region. Use a lowercase DNS label without dots. |
| `OVERDOT_S3_ACCESS_KEY_ID`, `OVERDOT_S3_SECRET_ACCESS_KEY` | Both hosted services | Private bucket credentials with object read, write and delete privileges. No public ACLs. |
| `OVERDOT_S3_CREDENTIAL_FILE` | Docker services | Read-only application credentials instead of raw environment keys. The bootstrap credential stays separate. |
| `OVERDOT_ARTIFACT_RETENTION_DAYS` | Worker | Optional automatic retention. Zero disables age-based cleanup. |
| `OVERDOT_TASK_LOCAL_LIMIT` | Worker | Local execution concurrency. Start with one task on small instances. |
| `OPENAI_AGENTS_DONT_LOG_MODEL_DATA`, `OPENAI_AGENTS_DONT_LOG_TOOL_DATA` | Worker | Set both to `1` to suppress model and tool data logging. |

Generate **one fresh value per secret** in a private terminal, for example `openssl rand -hex 32`. Never reuse the invite code as a setup token. Render generates the auth secret. Railway provides independent generator expressions in the template editor.

The local installer owns `OVERDOT_DB_ADMIN_PASSWORD`, `OVERDOT_DB_PASSWORD`, `OVERDOT_WEB_PORT`, `OVERDOT_INSTALLATION_ID`, `OVERDOT_COMMUNITY_COOKIE_ID`, `OVERDOT_SETUP_TOKEN_HOST_FILE`, `OVERDOT_OBJECT_CONFIG`, `OVERDOT_APP_IMAGE` and `OVERDOT_POSTGRES_IMAGE`. Web reads `OVERDOT_SETUP_TOKEN_FILE` via a secret mount. PostgreSQL uses the separate bootstrap role only for initialization and operations.

Optional provider credentials belong on Worker. Prefer `OVERDOT_OPENAI_KEY_FILE` or the established provider mounts. Hosted workers can use their protected `OVERDOT_OPENAI_API_KEY`, `OVERDOT_ANTHROPIC_API_KEY`, `OVERDOT_GOOGLE_API_KEY`, `OVERDOT_XAI_API_KEY` or `OVERDOT_OPENROUTER_API_KEY` variables when supported by the configured adapter. Check the [operator guide](../operations/community.md) before enabling any provider, MCP, search, login, execution, or browser feature. Keep the existing enrollment and per-account grant checks.
