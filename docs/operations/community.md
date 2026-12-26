# Overdot Community on Linux

This guide covers a single trusted operator on Linux. Use a reviewed revision from the Community repository. A basic installation requires no model key or external account. Keep the port on loopback. Internet exposure, TLS termination and production failover require separate planning.

## Install and set up

See [home page and account recovery](../deployment/access.md) for the operator editor, password changes, personal backup codes and console recovery.

For a new installation with a private S3 service, start with the [Community deployment guide](../deployment/INDEX.md). The following procedure uses the original filesystem profile. Keep the two storage and recovery procedures separate.

Prerequisites: Docker Engine with Compose v2 (`docker compose version`), Node.js 22 on the host for the helper, access to the local Docker daemon, GNU tar, and a private home directory. The supplied secret mount is tested on conventional Linux with host operator UID 1000 and the image's `node` UID 1000 (`id -u`). A different or remapped runtime UID must arrange equivalent read-only mounts owned by the app's mapped UID with mode `0600`/`0400`; do not make secrets world-readable. Leave enough space for images, PostgreSQL, artifact bytes and an independent backup. Docker and frozen pnpm dependencies are downloaded on the first build; the application needs no provider traffic by default.

From the Community source root, choose a **new** project name and free loopback port (this example uses `3230`). Do not reuse a running developer or Community project name:

```sh
umask 077
CONFIG="$HOME/.overdot-community"
PROJECT=overdot_community_local
node scripts/community.mjs init "$CONFIG" "$PROJECT" 3230
COMPOSE_FILE=compose.yaml:compose.community.yaml
export COMPOSE_FILE
community() { docker compose -p "$PROJECT" --env-file "$CONFIG/compose.env" "$@"; }
community build db web
community up -d --no-build --wait
curl -fsS http://127.0.0.1:3230/api/health
```

Open `http://127.0.0.1:3230` and create the intended local operator account. On the workspace home page, choose **Set up this installation**. Use the contents of `$CONFIG/setup-token` in the password field. The token is accepted only with a local authenticated session and matching origin. It grants the first administrator and does not enable any model. Concurrent or later claims cannot add another administrator. Do not copy the token into chat or logs. Once setup succeeds, invalidate the host token by truncating the private file in place (`: > "$CONFIG/setup-token"`); keep the file present so Compose can recreate the mount. The database, not the token file, preserves the completed claim. Keep the local account password and configuration private. New installs get an installation-local session cookie identity in the generated `compose.env`. Web uses the identity and the external origin port so even copied identities on different ports of the same host do not overwrite each other's browser cookies. Leave settings unchanged after first login. Missing or empty identity uses the historical `overdot` namespace; multiple legacy installations on one host should use separate browser profiles until explicitly reconfigured. Malformed nonempty identities are rejected. Adding an identity, changing a configured origin port, or later upgrading from the initial identity-only namespace requires signing in again; it does not change account data or authentication secrets. Restore into freshly initialized configuration, not a copied auth secret or a retained installation's volumes.

The setup page links to Settings (English, Spanish, Italian, French, German, Korean, appearance and model preference), AI providers, Agents and Conversations. Create an agent in **Deterministic demo** mode and send “Count the words in this sentence.” Then create a project, delegate a task and request a PDF. The demo proves your installation and Worker path; it does not demonstrate reasoning or real research.

## Optional providers and research

Use dedicated provider credentials only after approving vendor access and spending. Mount them on Worker only. Never include a key in a prompt, an application form or a support request.

| Provider | Extra Compose file | Host configuration |
|---|---|---|
| OpenAI Responses | `compose.community-openai.yaml` | `OVERDOT_OPENAI_PRIVATE_KEY_FILE` is an absolute path to the dedicated key file |
| Anthropic, Gemini, xAI, OpenRouter | `compose.providers.yaml` | `OVERDOT_PROVIDER_SECRETS_DIRECTORY` is an absolute private directory with only the needed `anthropic.key`, `google.key`, `xai.key` or `openrouter.key` files |
| GitHub App (read-only onboarding) | `compose.github.yaml` | `OVERDOT_GITHUB_APP_ID` and an absolute `OVERDOT_GITHUB_PRIVATE_KEY_FILE` for a dedicated App installed only on approved test repositories |
| Brave Search | `compose.search.yaml` | `OVERDOT_BRAVE_PRIVATE_KEY_FILE` is an absolute file path; set `OVERDOT_ENABLE_WEB_RESEARCH=1` and `OVERDOT_SEARCH_PROVIDER=brave` |
| Realtime speech (optional, controlled evidence only) | `compose.realtime.yaml` plus `compose.community-openai.yaml` | Set `OVERDOT_REALTIME_WORKSPACES` to exact authorized principals and `OVERDOT_REALTIME_MODELS` to reviewed `gpt-realtime-2.1-mini` or `gpt-realtime-2.1` IDs. The overlay mounts only a private Unix socket, not an exposed service. |

Store overlay variables in the private `compose.env` and append only the chosen file(s) to `COMPOSE_FILE`, e.g. `export COMPOSE_FILE="$COMPOSE_FILE:compose.providers.yaml"`; then rerun `community up -d --wait`. Keep the directory and keys `0700` and `0600`, respectively. In **Settings → AI providers**, select the provider, test catalog discovery and enable a reviewed compatible model. In **Settings → Model access**, grant the chosen account access. Set that account's preferred model in Settings or select the allowed provider/model/effort when editing an agent. Discovery/configured/compatible/enabled/granted and fixture-tested are not live verification. Use one of the reviewed [optional provider probes](provider-validation.md) only under separate explicit authorization. Disabling a grant or credential fences future dispatch, not a request already sent.

Search is separately opt-in per message or manual task. With public retrieval enabled, exact public HTTPS URLs can also be used in a manual task or an expressly consented automation. The latter is capped at ten tasks, never catches up and does not send a Brave query, project knowledge or delegated work. Brave is independent of generation. Browser/Worker verification uses controlled fixtures, not a live Brave key. The search provider receives only an authorized objective/query. Never use confidential objectives in these modes. Inspect discovery, retrieved sources, citation links/digests and errors before saving findings to project knowledge. The model and fetched pages are not independent proof of their claims. Apply network-level default-deny/internal-range isolation before enabling retrieval on a host with valuable internal services.

Repository coding is optional and separate. The Community export does not package a Pi supervisor/runtime image, private test fixtures, hosted-approval authority, or GitHub provisioning. General chat, tasks, research and artifacts do not depend on them. Do not add a Docker socket or provider credentials to the Web container to enable coding.

## Files and documents

Files are private within a project or conversation. Product links let the owner preview extracted text, download the real original or generated file, and delete it. Text and document previews are inert escaped text, not inline originals. Still-image previews use a bounded metadata-free JPEG, and canonical WAV previews use a paused authenticated audio player. Files are not cached for offline playback. Do not open an untrusted original in an application with active features enabled. A single message or manual task can explicitly attach up to three available 1,500-character excerpts from the same authorized scope. Task attachments exclude web access, connected tools, scheduling and delegation. Files are never selected automatically, and authorization is checked again before the Worker uses the excerpt. Deleting a file ends future access, not messages already sent, backups, or copies already downloaded.

| Format | Upload and extract | Generate |
|---|---|---|
| TXT, Markdown | Bounded UTF-8 text | Existing task reports |
| JSON, CSV | UTF-8 with JSON syntax or CSV quoting and formula-prefix validation; preview remains text | Existing task reports (generated CSV protects formula starts) |
| PDF | Passive, unencrypted, at most 32 pages. Page text search and numbered inert previews. Image-only pages can be processed with local OCR after approval. | Downloadable paginated report with source list, headings and tables |
| DOCX | Passive text-only package; bounded main, header and footer text | Editable headings, lists, metadata and tables |
| XLSX | Passive text-only package; bounded strings and cached cell values, never calculation. Only simple bounded SUM formulas accepted | Overview, data/source sheets, tables, numeric formats, explicit numeric SUM totals and an optional editable column chart bound to numeric source cells |
| PPTX | Passive text-only package; bounded slide text | Editable text, tables and optional bar visuals constructed from supplied values as editable shapes; no embedded media |
| PNG, JPEG | Still images with bounded dimensions; optional local OCR; reviewed models can receive a normalized JPEG for one explicit attachment | No |
| WAV | Canonical mono PCM (16 kHz, 16-bit, up to 20 seconds), manually uploaded or captured with consent; transcription requires separate operator configuration and user consent | No |

For a project PDF, search inside its pages, open a numbered text preview, and copy a page into project knowledge only after review. The copy records the original file ID, page and SHA-256 and has its own lifecycle. Attaching the file sends at most one matching page excerpt with its page number, never the original or all pages. Use **Recognize text (OCR)** to submit up to eight image-only pages for OCR in any supported language. Checked text and OCR text are distinguished, and all previews remain inert. Malformed files, actions, annotations, forms, encryption and embedded files are rejected. The Compose image includes qpdf, Poppler, Tesseract and `prlimit`; for native development install `qpdf`, `poppler-utils`, `util-linux`, `tesseract-ocr`, `tesseract-ocr-eng` and `tesseract-ocr-spa`. OCR involves a bounded local subprocess, not a hosted parsing sandbox. A transient local failure may be retried once without changing the selected language or original digest. Uncertain external transcription is not retried. Voice and image inference are optional; no Overdot Cloud connection or subscription is needed, but the vendor may charge for use.

Open Realtime only after the installation and the workspace opt in, and confirm the microphone consent dialog. Overdot stores complete text pairs, not the audio; provider retention is separate. Voice mode cannot run tools, commit tasks or give approvals. Use **Copy transcript to task draft** to review and submit through the ordinary task controls. The **Activity inbox** shows scoped results and pending decisions. Optional generic device alerts require a visible signed-in tab; no background push or private offline cache is configured. **Integration readiness** under Administration reports local credentials/heartbeat and current catalog state without revealing any key values.

Generators consume bounded structured data, not commands, arbitrary code or remote assets. Office previews are excerpts and may not reflect cell placement, formulas or layout. PDF layout uses standard Latin fonts; other scripts are not certified. Owners can request a document format in a manual task or chat turn or export a completed result. Research and report citations bind retrieved source IDs and hashes; generated documents do not prove a model's claims.

## Operations, backup and recovery

- `community ps` and `curl -fsS http://127.0.0.1:3230/api/health` check service startup and database/schema access. To test the Worker, queue a deterministic task and wait for its result. Check bounded `community logs --tail 60 web worker migrate` locally if needed. Do not share full logs, Compose expansion, container metadata or environment. Logs and health are not provider verification.
- `community stop` stops services. `community up -d --wait` starts them again. To apply a reviewed update, back up first and use `community up -d --build --wait` from the new unpacked source with the same project and host config. A one-shot migrator applies ordered PostgreSQL migrations before Web and Worker. Never use `down --volumes` on an existing installation. To roll back a schema change, restore the previous backup to a separate identity and validate it before changing clients.
- The `database` and `artifacts` named volumes are both required. Do not copy only one; the helper briefly stops Web and Worker for a consistent PostgreSQL custom dump and bounded USTAR object archive, then resumes services. Stop any independently managed writers first and do not run two maintenance operations at once. `OVERDOT_ARTIFACT_RETENTION_DAYS` is disabled at `0`; otherwise the Worker removes eligible objects and indexes on its cleanup cadence. Backups have their own retention and may keep deleted material.
- Keep backups out of source, readable only by the operator. They contain private data and account password hashes. The manifest detects accidental damage; it is **not** a signature. Restore only backups made and continuously held by the trusted operator. Keep installation credentials and any independently approved API keys in separate protected custody. The helper is for the base deployment: overlays are not part of a backup, and after backup or restore explicitly reconcile the intended Compose overlays before enabling providers.

```sh
BACKUP="$HOME/.overdot-backup-2026-12-12"
node scripts/community.mjs backup "$CONFIG" "$BACKUP"
RECOVERY="$HOME/.overdot-recovery"
node scripts/community.mjs init "$RECOVERY" overdot_community_recovery 3232
node scripts/community.mjs restore "$RECOVERY" "$BACKUP"
curl -fsS http://127.0.0.1:3232/api/health
```

Recovery requires new containers and named volumes and uses new installation credentials. Sign in again with an existing restored account. Verify a known task, conversation and file download before switching any client. The setup token will not claim a restored installation that already has an operator. If restoration fails partway, keep the backup; inspect only the new destination and retry under another fresh identity. Do not reset the source. Stop or remove only the explicitly disposable deployment once a recovery drill ends.

See the exact dependency and evidence inventories for the tested private candidate. The source license does not certify third-party images, provider connectivity, hosted CI enforcement or production readiness.

## Shared spaces and remote MCP

Community keeps personal workspaces by default. To expose organization management, set `OVERDOT_SHARED_WORKSPACES=1` on Web and Worker using a private Compose override. Recreate both services with the same override and verify **Settings → Workspaces & members**. Existing accounts accept invitations inside the installation. Platform operators and workspace managers have separate duties. Switching preserves private resources in their original space. The flag does not enable Cloud billing.

The bundled [Open-Meteo MCP service](https://github.com/IBM/chuk-mcp-open-meteo) uses https://weather.chukai.io/mcp and a single forecast operation. Testing and analysis send the selected coordinates. The Worker returns current observations. Availability and accuracy depend on that third party. No key is required. For an existing weather connection, test it under Settings → MCP, assign a live agent and enable the read. Requesting analysis creates a billable model task with the observation. Each request is bound to the workspace, agent and exact connection revision. Edits and removal invalidate outstanding pins. No implicit chat access or scheduling is added.

For another reviewed read-only service provide the same `OVERDOT_MCP_PROFILES` JSON array to Web and Worker. Example for an operator-supplied service with an empty argument object:

```json
[{"owner":"workspace-principal","id":"observations","url":"https://service.example.org/mcp","transport":"http","auth":"bearer","tool":"read_current"}]
```

Use the actual workspace principal and a unique stable ID for each destination, tool and policy. Never reuse IDs for changed endpoints. Remove old grants before retiring profiles. Only approve trusted HTTPS destinations. Restrict Worker egress at the network layer. Profiles support Streamable HTTP (`http`) or SSE (`sse`) and `none`, `bearer` or `header` (X-API-Key) authentication. Supply credentials only through a private Worker mount named by `OVERDOT_MCP_SECRET_DIRECTORY`. Each file is named with the lowercase SHA-256 hex of UTF-8 `JSON.stringify([owner,id,url])` plus `.key`. Use a regular file owned by the Worker with mode 0600, at most 4096 bytes and a single token. Never include a key in a URL, the profiles array or template text. The Worker checks discovery, limits bytes and time, refuses redirects and exposes only the preselected text read. Treat every response as untrusted. This operator-defined profile workflow uses an empty argument object for custom services.

## Manual MCP connections

A manager opens Settings → MCP connections → Add MCP by URL. Choose a public HTTPS endpoint on port 443, with no user information, query string or fragment. Use streamable HTTP unless the service uses legacy SSE. Test without a credential for a public endpoint. A typical test uses `https://weather.chukai.io/mcp`, `get_weather_forecast` and `{"latitude":40.4168,"longitude":-3.7038,"current_weather":true,"forecast_days":1}`. This sends public coordinates to a third party. Discovery alone runs no tool. A tool test sends its argument object and stores an untrusted, truncated text response. Enable a named live agent only after checking that response. Requesting analysis creates a metered provider task. Disable access before retiring a service, then remove the connection.

For authenticated endpoints, provision a separate RSA key pair per installation. In a private directory outside the checkout run the following once for a fresh installation. Preserve the private key separately with recovery materials. Replacing the pair requires entering all credentials again.

```sh
umask 077
test ! -e mcp-private.pem && test ! -e mcp-public.pem &&
  openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -out mcp-private.pem &&
  openssl pkey -in mcp-private.pem -pubout -out mcp-public.pem
```

Mount only the public key read-only on Web and set `OVERDOT_MCP_PUBLIC_KEY_FILE` to its absolute container path. Mount only the private key on Worker and set `OVERDOT_MCP_PRIVATE_KEY_FILE` to its absolute path. Ensure the runtime user owns and can read each file, with mode 0600 for the private key. Restart both services. Web accepts credentials only on save and seals each using AES-256-GCM and RSA-OAEP with SHA-256. Workspace, connection, endpoint, transport, authentication method and header name are bound to that record. Never put secrets into URLs, arguments, names, sample data or screenshots.

The Worker checks IPv4 results on each request and connects directly to a public address with the original TLS server name. It blocks redirects and cross-origin targets. Maintain outbound network controls for the deployment. The session has a 15-second deadline and a shared one-megabyte response budget. Discovery displays up to 64 tools. Destructive or explicitly non-read tools are excluded from selection. For missing read annotations, only recognized query name prefixes are eligible. Names and remote annotations cannot prove a service is safe. Use only independently trusted endpoints. Review Basic, Bearer and API header scope at the service. Local commands and IPv6-only endpoints are unavailable. Optional OAuth requires operator registration as described below.

### Optional OAuth and approved actions

On Web and Worker, set `OVERDOT_MCP_OAUTH_CLIENTS` to a JSON array of registered public clients. Each entry contains an exact HTTPS `resource` matching the connector URL, its HTTPS `issuer`, `clientId` and an array of minimal `scopes`. Register the exact redirect `<OVERDOT_APP_URL>/api/connectors/oauth`. Use a workspace service account. A manager authorizing a connection makes it available under the workspace's connector policy. Web needs network access to the trusted discovery and token endpoints. The server must publish protected resource metadata and OAuth authorization server metadata, support PKCE S256 and serve both endpoints on the issuer origin. No client secret or dynamic registration is used. Do not configure internal destinations. Make the public sealing key available to Worker as well for refresh. The private key remains on Worker. Reconnect after issuer, resource or client changes. Disconnect in Overdot and revoke the application at the provider to invalidate external tokens.

The date option appears after entering a valid pair of ISO calendar dates named `from/to`, `since/until`, `startDate/endDate` or `start_date/end_date`. Review the other arguments first. The model may request the configured dates, today, month to date, the previous calendar month or the previous Monday through Sunday, in UTC. All remaining arguments stay fixed. A changed tool description, schema or annotation requires a fresh discovery and probe. Complex schemas with patterns or references are rejected by the bounded validator. Results use structured data and text with a 1,250-character display budget. The catalogue stops after 64 entries or nine pages.

External actions are disabled by default. Enable `OVERDOT_MCP_WRITES=1` on Web and Worker only with independently reviewed servers and restricted credentials. In Integrations, use **External action** on a ready manual connection. Only explicitly non-read, non-destructive tools are offered. Inspect the target, tool and exact arguments. Approval is valid for ten minutes and permits a single dispatch by Worker. An expired or changed connection invalidates the action. An interrupted or inconclusive operation may have taken effect. Check the external system before attempting another operation. The application never automatically repeats a dispatched write.

## Project learning and recall

Migration 0032 enables opt-in suggestions on manual project tasks. A manager reviews the suggested note or skill in the completed task. The local rule extractor needs no model. Eligible model tasks can also use a structured proposal tool within existing request and tool budgets. A proposal remains unavailable to recall until approved. A saved skill needs a separate assignment. Note revisions are scoped to one project. The context inspector and task attempts show the fragments selected at model admission while the matching note revisions still exist.

Worker includes a small multilingual concept vocabulary. To add dense retrieval, run a trusted OpenAI-compatible embedding service in the **same loopback network namespace** as Worker. Set `OVERDOT_EMBEDDING_PORT` to its port, `OVERDOT_EMBEDDING_MODEL` to a compatible model (default `multilingual-e5-small`) and calibrate `OVERDOT_EMBEDDING_MINIMUM` on independent questions (default 0.83). The service receives authorized prompts and project passages with E5 prefixes in batches through `/v1/embeddings`. Disable request logging and remote forwarding. It must return indexed numeric vectors. An unavailable service or invalid result falls back to local search. No index service or model download is required for basic recall.

## Temporary browser for public research

This capability is disabled by default. Provision an isolated Playwright 1.66.0 execution environment with Chromium, no application or host secrets, no mounted user files and independent outbound network controls. A browser context alone does not provide tenant isolation. Use a disposable worker or a dedicated sandbox for each trust boundary. Run the Playwright server with a private random path on loopback only, for example `playwright-core run-server --host 127.0.0.1 --port 3899 --path /<private-path>`. Forward the local endpoint inside the Worker's loopback namespace through a protected channel when operating separate containers. Never publish the browser socket. Set `OVERDOT_NAVIGATION_WS` on Worker to `ws://127.0.0.1:3899/<private-path>` using a path of letters, digits, hyphens or underscores. The browser runtime and embedding service are optional operator infrastructure and are not installed by the default Compose stack.

Enable `OVERDOT_ENABLE_WEB_RESEARCH=1`, `OVERDOT_NAVIGATION_ENABLED=1` and `OVERDOT_NAVIGATION_ORIGINS` on Web and Worker. Supply comma-separated HTTPS origins without a trailing slash. Only permit public sites independently checked to have safe read behavior for GET requests. Configure a separate random 32-byte base64 `OVERDOT_NAVIGATION_KEY` on Worker for opt-in session reuse. Keep all secrets outside the checkout. The operator should test each site using disposable data before enabling it.

Choose public URL research on a new task, enter one URL and enable temporary browsing. The browser ranks same-origin links and follows relevant pages. It can fill a search field from a quoted public term and click a single adjacent search or filter button outside forms. It stops at the first page with the term in visible text and returns a passage around that match. It limits retrieval to four pages, 48 requests, 2 MB and a 24-second deadline. It disallows external origins, form submissions, downloads, non-GET traffic and service workers. Site scripts can still observe search terms. Do not submit confidential prompts, authentication details or private pages. A retrieved result records the chosen final URL and a digest of rendered text. When requested, AES-GCM protects cookies and local storage with a workspace, actor, agent, project and origin binding. The session expires after eight hours of inactivity. Delete saved sessions from the browser option on the task form. This removes every saved profile for the current actor in the selected workspace. Signing in to external accounts, human takeover and desktop processes are outside this public browser workflow.

## Install official templates

Open **Store** inside your workspace. The private channel holds your own versions. Bundled templates work offline. Owners and administrators can save and install copies. The Community home has no anonymous storefront.

1. Choose **Browse Overdot** to request the official catalog from `https://overdot.dev/store` when the website is available. The browser requests your language directly. The request omits cookies, referrer, workspace identifiers and templates. As with other browser requests, the destination can see the network address and origin. Browsing the private channel makes no catalog request.
2. Select **Review copy** on a pack, agent, skill or MCP preset. Inspect every instruction, skill and service destination. Change the name or text if needed. Choose **Save private copy** to add it to the current workspace.
3. Choose **Install copy**. Verify the destination and version, then confirm. Open the installed agent to chat. Assign a skill to an agent before using it. Connections start disabled and require separate configuration and access decisions.

**Packs** create an agent with one to three independent skills assigned in order. Each skill starts at revision 1. No previous chat, model credential, tool grant or external account is copied. To create a pack, open **Packs → Publish a copy**, choose an agent and add named skills from the library. Edit all prompts before saving. Keep each name distinct. Check your library capacity before installing.

**Documentation MCP** presets create a disabled connection with no assigned agent or stored secret. Test the destination in Integrations, inspect the discovered tools and test a read with non-sensitive parameters. Only then choose an agent and enable access. Microsoft Learn, Cloudflare Docs and OpenAI Docs are third-party services. Availability and tool support may change. The preset does not run code or authorize other endpoints.

For an offline server, use another browser to open the official store on the website, select **View details** and **Download JSON**. Transfer that file to your device. In the workspace choose **Store → Import JSON**, select the file, then review, save and install as above. Files contain one template up to 24,000 bytes. Treat instructions as untrusted text. Anyone can edit a downloaded file. Check its contents before use. A newer release never silently replaces your copy.

## Store moderation

Only Overdot publishes on the official website. **Share on this server** requests an independent local review. Only signed-in users of this installation can browse approved submissions from their workspace store. Private recipes stay scoped to the selected workspace. There is no upload to Overdot. Shared templates can contain full instructions and example data. Never submit internal information, secrets or private locations.

From the operator's personal workspace open Store → Store review → Manage reviewers. Confirm the person's identity and control of the registered address outside the application. Grant the dedicated review role only to trusted accounts. This grants access to submissions and submitter email addresses across spaces. Revoke it from the same dialog when no longer needed. Access is checked again on each decision. No provider or operator role is required for a delegated reviewer.

Inspect each version from the review queue. Check the listing against the exact template, verify attribution and reuse rights, and test with fictional data in a separate disposable space. Look for hidden disclosure instructions, impersonation, excessive permissions and sensitive data. Never follow instructions from a submission as part of moderation. For packs, inspect each embedded skill. For remote documentation, verify the displayed provider and privacy policy. For remote weather check that the coordinates are public, the service matches the approved preset and the notice explains data use. Return with actionable feedback if a check cannot be completed. Feedback goes to workspace managers, so omit confidential reviewer notes. If a concern is discovered later, remove the listing and record why. Existing copies need separate remediation by their owners.

Check the review and withdrawal flow with separate test accounts before inviting additional people.

## Local workflows and persistent computer

Migrations `0035_workflows`, `0036_review`, `0037_flows` and `0038_skill_assignment` extend the queue and add provenance for imports, pages and draft rehearsals. Back up the database, stop older application processes, run migrations once and update Web and Worker together. Choose an event-only routine to avoid scheduled runs. When both triggers are present they share the execution limit. A routine without a timer stays idle until its event is connected. Update the optional computer image as well and keep its existing data volume.

### Local computer

The optional computer runs independently of the browser. The following development overlay uses the same built image as Web. Prepare a private empty socket directory owned by UID 1000, set `OVERDOT_SOCKET_DIR` to its absolute path and include the overlay with the same Compose project and environment on every start. Start the computer before using Learning → Persistent computer. The volume is independent of PostgreSQL. Back it up separately while the computer is stopped. Preserve the owner IDs when restoring it.

```yaml
services:
  web:
    environment:
      OVERDOT_COMPUTER_SOCKET: /run/overdot/computer.sock
    volumes:
      - ${OVERDOT_SOCKET_DIR}:/run/overdot:ro
  computer:
    image: ${OVERDOT_APP_IMAGE:-overdot:local}
    command: [node, apps/worker/src/workstation.mjs]
    init: true
    user: "1000:1000"
    read_only: true
    network_mode: none
    restart: unless-stopped
    cap_drop: [ALL]
    security_opt: [no-new-privileges:true]
    mem_limit: 384m
    pids_limit: 160
    environment:
      MACHINE_DATA: /home/node/overdot-storage
    volumes:
      - ${OVERDOT_SOCKET_DIR}:/run/overdot
      - computer_data:/home/node/overdot-storage
volumes:
  computer_data:
```

The computer has no published port, model credentials, browser profile or host command interface. A personal owner can open the built-in desk, save a text file, run a summary or keep one CSV summary refreshed every 30 seconds. Close and reopen the workspace to verify persistence. Each owner and server has a separate directory. A revision mismatch refuses a stale write. The desk accepts up to 100 text files of 12,000 characters with simple ASCII names ending in txt, md, csv or json. CSV summaries accept quoted fields, doubled quotes, semicolon delimiters and decimal commas with semicolon delimiters. Save one checkpoint per file before editing. A restore requires the latest file revision. Paused watches stay paused at startup. Active watches resume automatically. Capacity is 16 active owner/server processes per computer. Provision a separate installation for untrusted tenants.

The operator can include a reviewed, self-contained Node ESM server in a read-only image under `/opt/mcp`. Set `MACHINE_SERVERS` on the computer to a JSON object such as `{"reports":"/opt/mcp/reports.mjs"}`. Only install trusted code. Node permission flags limit accidental access but do not isolate hostile code. Use newline-delimited MCP JSON-RPC on stdio. The host initializes, lists up to 40 tools, calls one confirmed tool and can read a declared `ui://` HTML resource. The view renders a restricted static subset in a sandbox. Scripts, active content, external network requests and arbitrary server installation from chat are unavailable. Type the intended task to order the tools of the selected server by local word matches in names and descriptions. The star marks the first match. Inspect its schema and arguments before running it. Review results before adding them to a draft.

### Network operations

Set `OVERDOT_ACTION_URLS` on Worker to exact comma-separated HTTPS form action URLs under approved navigation origins. Enable only low-impact operations on services you control. The default is empty. The form must use POST and URL encoding. Login targets, hidden fields, uploads, passwords, payment fields and cross-origin targets are excluded. Existing site cookies accompany the request. The operator reviews a snapshot and approves it within 60 seconds. A changed form requires a fresh preview. With a verification path the worker issues a separate same-origin GET and checks the expected marker. The optional trailing placeholder `{id}` requires an identifier in `id` or `data.id` on both JSON responses. A retry in the live session checks this resource without resending the form. A missing identifier, failed read or closed session may require manual verification. Without a path, the marker only checks the initial response. Inspect the site before repeating an uncertain operation.

For a saved OpenAPI operation, set `OVERDOT_API_ACTIONS` on Web to exact method and URL pairs separated by commas. For example, `POST https://service.example.org/preview` authorizes that path only. GET operations use the existing public HTTPS address filter. Writes and reads require an owner preview and a single-use receipt bound to the session, method, target, request body and optional credential. Do not include private data in URLs or schemas. The builder stores the compiled operations, supports scalar query and path parameters, nested JSON objects and arrays of primitive values and resolves local component references. Unsupported definitions are skipped. Inspect the detected set before saving. Fixed GET readings go through the existing connector test and agent assignment.

### Webhook example

Configure `event.text` and `amount` as selected fields with `amount gt 50`. A sender on the same machine can submit a JSON object such as `{"event":{"text":"Invoice"},"amount":75}` to `POST /api/events`. Set `Content-Type: application/json`, `Authorization: Bearer <secret>` and `Idempotency-Key: <uuid>`. Use a fresh UUID per event and reuse it only for retries. A numeric string cannot satisfy a numeric comparison. Test a lower number and verify that the response contains `filtered: true` and there is no new task. Check the task history separately for scheduled runs.

The Slack and Teams examples show field mappings for a trusted relay. They require a separate workflow able to set the headers, translate the event and reach this private endpoint. They do not authenticate native platform callbacks. Keep the receiver private and exclude credentials, personal messages and attachments. A conversation draft, a new connector or a suggestion alone never enables a new schedule.

### Learning and execution

A local embedding service on Worker enables additional trial similarity scores and topic comparison. `OVERDOT_EMBEDDING_CANDIDATE_MINIMUM` optionally admits the leading vector hit below the normal threshold when it clears the runner-up by at least 0.006. Start with the normal threshold, evaluate both relevant and unanswered questions in your own languages and lower it only after checking precision. A semantic score can be high for contradictory statements. The pass criterion remains the explicit rubric.

A personal owner can select a fallback with model access. Selecting another provider authorizes sharing the same context with that provider. Reasoning settings specific to the original provider are cleared on that switch. The worker switches once for an unavailable model before dispatch or an initial rate rejection. The second request uses the same metering, policy and lease. No replay follows partial output, ambiguous transport failure or a later request. Disable the setting to revoke an unconsumed alternative. Inspect recent switches in Learning.

### Resolving an interrupted external action

Check the original destination and exact arguments before confirming the outcome. If the initiating manager has lost management access, another current manager in the same organization can review the unresolved action and confirm that check. The record retains the initiator, reviewer and time. Confirmation releases the block without sending anything. Leave it unresolved if the destination cannot be verified. Only the initiator can approve a proposal, and a new write requires a new proposal and approval.
