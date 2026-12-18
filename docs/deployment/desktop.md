# Personal desktop preview

This experimental profile runs Community in an Electron window on Linux x86-64. The user gets a separate PostgreSQL 18 cluster, a private file store, Next.js and a Worker. Docker and a system-wide Node installation are unnecessary at runtime. Use disposable or backed-up work for this preview. The preview includes encrypted cold backups for the same version. Signed distribution, automatic upgrades and cross-version migration are pending.

## Open a trusted local build

Launch `./overdot` from the extracted directory as an ordinary user. To add a fresh per-user installation to the desktop menu, run `bash install.sh` from that directory. It copies the complete tree to `~/.local/opt/overdot-community-preview` and creates a desktop entry. It refuses to overwrite an existing installation. Use a graphical session with working Chromium sandbox support. If your system blocks unprivileged user namespaces, stop and use the [server deployment](docker.md) until a compatible signed package is available. Keep the sandbox enabled.

1. Choose **Create an installation → Everything on this computer → Open on this computer**. Select a language in the assistant. Enter a name, an email used as the local account identifier and a password of 12 to 128 characters. Save the single-use recovery code privately. The app does not send email or require an Overdot account.
2. Start a deterministic conversation or task, attach a text file and request a PDF. Use the desktop tools menu for provider keys after signing in. Test the demonstration agent before enabling a model that can incur charges.
3. Use **Ctrl+Shift+I** for service status and the profile location. Opening another instance focuses the existing window. **Ctrl+Q** or closing the window stops the runtime. An active task can trigger a confirmation. Scheduled work needs the application running and the computer awake.
4. Sign in with the same account on return. Remembering a session requires a supported protected key store. A changed port or unavailable key store may require a new login. Use [account recovery](access.md) for a forgotten password. Keep the code outside the profile and renew it within 365 days. Docker console commands in that guide apply only to Docker.

## Standalone or connected

The standalone choice starts a private PostgreSQL 18 cluster on a Unix socket with TCP disabled. Web listens on another private socket. A loopback gateway only accepts this instance of the desktop window. The same computer holds the account, application data, files, job queue and execution history. The demo works offline. Optional remote models and external integrations require network access and can transmit data. No separate cron installation, broker, container service, email provider or object storage account is required.

Closing the window stops the runtime. On reopening, an automation follows its missed-run policy. Skip allows a two-minute grace period. Catch-up can admit up to three occurrences from the previous 24 hours, subject to the automation's limits. A team needing unattended work should use an always-on [server](architecture.md).

To move this local workspace to another computer, transfer an encrypted backup and restore on a fresh profile of the same version. Never expose the local cluster or sync a live data folder. To keep both computers connected to one installation, use a team website or set up [personal PostgreSQL](personal.md#bring-your-own-postgresql) from the start. Switching the connection keeps the original profile and does not copy data between profiles.

Use **Desktop tools → Change connection** to reopen the assistant. A team member selects **Connect to an installation → Team website** and enters the trusted HTTPS origin. Sign-in opens in the system browser. Only a trusted owner should use **Custom PostgreSQL**. Test the connection and confirm the result. The application stores the private URL in the system keyring when available. Otherwise the owner enters it again next time. The remote profile has separate sessions and optional provider keys. Database backups belong to its operator. Leave the optional task engine off when another host processes jobs.

## Desktop tools

Use **Ctrl+Shift+K** to save or remove an OpenAI, Anthropic, Google or xAI key with a working protected key store. Changes take effect on restart. The main process encrypts keys with [Electron safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage). The supervisor only passes provider values to the Worker. Keys stay outside the database, backups and Web environment. Select and grant models in Settings after restarting. The app never reads credentials from the launching terminal. A live provider call is outside the automated tests.

Use **Ctrl+Shift+B** after signing in. Finish active work, choose a separate backup password of at least 12 characters and a new filename on a private filesystem that supports hard links. The application closes Web, Worker and PostgreSQL before copying the store. Wait for the success message. Keep the password separately. The authenticated archive covers a [stopped PostgreSQL cluster](https://www.postgresql.org/docs/18/backup-file.html), file objects and profile manifest. Limits are 16 GiB and 150,000 entries. The working profile remains unencrypted.

Use **Ctrl+Shift+R** on a fresh installation before creating an owner. Only restore trusted archives you created on the same supported platform and version. The app authenticates the archive, checks the staged store and preserves the new cluster configuration. A failed password or damaged archive leaves the fresh store in place. Reopen with the original account password, issue a new recovery code and re-enter provider keys. Restored sessions and recovery codes are invalidated. Never import an unknown PostgreSQL cluster.

## Data boundary

The profile is under `${XDG_DATA_HOME:-$HOME/.local/share}/overdot-community-desktop/personal`. The app creates a private directory and checks its owner and permissions. The PostgreSQL cluster and objects are in `store/postgres` and `store/objects`. Do not replace individual files, synchronize a running cluster, or point an existing installation at the preview. Keep the entire data directory, including the private profile manifest, when removing application files. The app never imports production data automatically.

The profile is protected by the OS account. Database contents and files are not separately encrypted. Protect the device and any offline copies. The key store protects a session signing key. Without a supported key store the window uses an in-memory browser partition and a fresh secret. Emptying the browser cache does not reset ownership.

## Build from a clean checkout

Use the [Community toolchain](../../CONTRIBUTING.md) and an ordinary Linux account. The experimental build uses the official [Electron 45.8.2 Linux x64 archive](https://github.com/electron/electron/releases/tag/v45.8.2) with a pinned digest, a Node 22 distribution including its LICENSE, a trusted extracted PostgreSQL 18 installation and matching libpq. Set the tools root to the directory containing `usr/lib/postgresql/18/bin`, `usr/share/postgresql/18` and `usr/lib/x86_64-linux-gnu/libpq.so.5`. Supply binaries only, without clusters, credentials, operator files or logs. The builder also uses Bash, Git, GNU tar, unzip and sha256sum.

```sh
export OVERDOT_DESKTOP_PG_ROOT=/absolute/path/to/pgsql
export OVERDOT_DESKTOP_ELECTRON_ZIP=/absolute/path/to/electron-v45.8.2-linux-x64.zip
corepack pnpm install --frozen-lockfile
corepack pnpm desktop:package "$HOME/Overdot-preview"
corepack pnpm desktop:test "$HOME/Overdot-preview/overdot"
```

Run `node --test deployment/desktop/archive.test.cjs` to check malformed backups. Use `bash deployment/desktop/deb.sh "$HOME/Overdot-preview" "$HOME/Overdot.deb"` on Ubuntu 26.04 to make a local amd64 package. This requires dpkg-deb and desktop-file-validate. Run a trusted extracted build without system installation or use the system package manager. Both share the same personal profile. Close the app and back up before changing versions.

The destination must be new and outside the checkout. The builder copies tracked application sources into a temporary workspace. Review all tracked changes first. Only the desktop build requests standalone Next output. The desktop Web entry uses the pinned Next request handler from the standalone trace and a Unix socket. Recheck that private integration on every Next upgrade. The Worker includes its TypeScript loader, database migrations and production dependencies through pnpm's legacy deployment path.

The test runs a real Electron instance with Playwright, using a fresh temporary home and a synthetic account. Use a disposable graphical session with a disposable keyring. Set `EXPECT_KEYRING=1` for the protected-store test. Set `EXPECT_KEYRING=0` to exercise the fallback. The test checks the renderer sandbox, unauthorized loopback requests, second launch, owner setup, blocked signup, deterministic chat, task deduplication, file hashes, download, restart, password recovery and revocation. Without a keyring it also restores a copy of the stopped store and exercises the password reset form, encrypted export and fresh-profile recovery. In the persistent case it saves and removes a synthetic provider key and occupies the preferred port and checks that the app authenticates on another port without connecting to the foreign listener.

## Runtime boundaries

The supervisor provisions a fresh cluster in a staging directory and checks the PostgreSQL system identifier before migration. PostgreSQL uses a private Unix socket with peer mapping for the current OS user. The app role owns its database. The supervisor uses the bootstrap role. Next listens on a second private socket. A loopback listener bound by the main process accepts only the expected host and origins with a per-launch proof added to requests from the isolated window. A separate proof limits owner creation to the setup route. A transaction under the existing operator lock creates the password account, personal workspace, default agent and operator together. Standard signup stays disabled for desktop. The server profiles retain their existing signup and setup flows.

The supervisor checks storage and schema before opening the window to Web. It monitors Web readiness and Worker database heartbeats separately. A failure stops the runtime and offers a restart. Confirm the profile directory and permissions before retrying. Never delete PostgreSQL lock files or initialize over an existing store. If an abnormal shutdown leaves an orphan process, verify its exact private data directory before attempting recovery.

## Limits before distribution

This build targets a compatible Ubuntu 26.04 x86-64 desktop. It still depends on host libraries, a desktop session, OS permissions and a working sandbox. Native PDF ingestion, OCR, fonts, browser isolation, MCP, repository execution, real providers, OAuth, background execution and speech need separate acceptance. The interface may still show server features. Local storage does not prevent outbound requests to explicitly used services. Do not treat this as an air-gapped product.

Before release, review the [third-party notices](../../THIRD_PARTY_NOTICES.md) and the exact binary inventory, license obligations, signing, a clean host matrix, schema upgrades, power loss, backup and rollback. Validate Windows filesystem protections and process handling independently. This Linux preview has no Windows or macOS build.
