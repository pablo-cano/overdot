# Personal desktop preview

This experimental profile runs Community in an Electron window on Ubuntu 26.04 x64, Windows x64 or Apple Silicon. The user gets a separate PostgreSQL 18 cluster, a private file store, Next.js and a Worker. Docker and a system-wide Node installation are unnecessary at runtime. Use disposable or backed-up work for this preview. The preview includes encrypted cold backups for the same version. Public signing, automatic upgrades and cross-version migration are pending. See [Windows distribution](windows.md) for the Store path and direct signing.

## Open a trusted local build

Open `START.html` in the complete download kit. The language and theme controls match the website. Choose **On this computer**, check the suggested platform, then open the downloaded package. Keep system protections enabled. Windows and macOS builds are experimental and require native acceptance. These packages lack a publisher signature. Stop if your system blocks the installer.

| Platform | First launch |
| --- | --- |
| Windows 10 or 11 x64 | Run the Setup executable as your normal user. If needed, review the Microsoft Visual C++ runtime installer. Choose the language and application folder, review the MIT notice and select **Install**. The first launch opens maximized. [Removal options](windows.md#remove-or-reinstall) let you keep this profile or start fresh. |
| macOS on Apple Silicon | Extract the ZIP and move Overdot Community to Applications. Signing and notarization are pending. |
| Ubuntu 26.04 x64 | Open the Debian package with the system installer or extract the portable archive and run `./overdot`. |

To add the portable Linux app to the desktop menu, run `bash install.sh` from the extracted directory. It copies the complete tree to `~/.local/opt/overdot-community-preview` and creates a desktop entry. It refuses to overwrite an existing installation. Use a graphical session with working Chromium sandbox support. If your system blocks unprivileged user namespaces, stop and use the [server deployment](docker.md) until a compatible signed package is available. Keep the sandbox enabled.

1. Select a language in the assistant. Choose **On this computer**. Enter a name, an email used as the local account identifier and a password of 12 to 128 characters. Save the single-use recovery code privately. The app does not send email or require an Overdot account.
2. Start a deterministic conversation or task, attach a text file and request a PDF. Open **Settings → Account and workspace → Desktop tools** for provider keys after signing in. Test the demonstration agent before enabling a model that can incur charges.
3. Use **Ctrl+Shift+I** for service status and the profile location. Opening another instance focuses the existing window. **Ctrl+Q** or closing the window stops the runtime. An active task can trigger a confirmation. Scheduled work needs the application running and the computer awake.
4. Sign in with the same account on return. Remembering a session requires a supported protected key store. A changed port or unavailable key store may require a new login. Use [account recovery](access.md) for a forgotten password. Keep the code outside the profile and renew it within 365 days. Docker console commands in that guide apply only to Docker.

## Verify an encrypted copy

On a local desktop, sign in and open Settings → About Overdot → Verify backup. Enter its passphrase and choose a file created on this platform with this version. Overdot authenticates and expands the archive into a private temporary directory and checks the profile, object identity and PostgreSQL layout. Allow free space for both the compressed and expanded copy. The running store stays in place. A successful check does not exercise database startup or file retrieval. Rehearse a full restore to a fresh profile before upgrading. Keep the matching installer and provider keys separately.

## Check for updates

Find the running version under **Settings → About Overdot** or press **Ctrl+Shift+I**. Choose **Check for updates** or enable daily checks for this profile. To update a shared site, ask its operator to follow the [server procedure](backups.md#updates-and-rollback). The desktop app asks before opening a release or package link in your browser. It never replaces files or runs a downloaded installer on its own.

Backups created from 0.5.24 onward include the desktop version in the authenticated archive header. The matching version is required to restore. For earlier archives, restore with the original build before updating. Keep that installer and its checksum with the recovery instructions.

Use **Prepare an update** to recheck work in the selected workspace. The count includes unfinished tasks, active chat turns and pending workflow reviews. Check other workspaces separately. On standalone desktops open the encrypted backup tool here. A completed export is only a starting point. Verify a restore with the original build on a fresh isolated profile before upgrading. Connected deployments require an operator backup of the server.

Read the release notes and verify compatibility with your current profile. Finish active work, make an encrypted [backup](#desktop-tools) outside the profile and retain the original package. Back up external databases separately. Keep system protections enabled. Quit Overdot completely before changing application files.

- **Windows direct download** — Run the new installer in the [same folder](windows.md#remove-or-reinstall). Keep the existing profile. Microsoft Store installations update through the Store.
- **macOS** — Unzip the package and replace the app in Applications.
- **Ubuntu** — Open the new Debian package with the system installer.
- **Portable Linux** — Extract to a new folder and launch `./overdot` there. An existing menu entry keeps its old target. To update that entry, move the old application directory aside and place the complete new tree at the original path.

Reopen the app with your existing account. Check the version and open a previous file. A desktop backup requires its matching platform and version. If recovery is needed, use a fresh profile and the original package. Avoid starting an old runtime on a migrated database.

## Standalone or connected

The standalone choice starts a private PostgreSQL 18 cluster. Linux uses a Unix socket with TCP disabled. Windows and macOS use a random IPv4 loopback port and separate randomly generated SCRAM credentials for the bootstrap and application roles. Web listens on a local socket or a random named pipe on Windows. A loopback gateway only accepts this instance of the desktop window. The same computer holds the account, application data, files, job queue and execution history. The demo works offline. Optional remote models and external integrations require network access and can transmit data. No separate cron installation, broker, container service, email provider or object storage account is required.

Closing the window stops the runtime. On reopening, an automation follows its missed-run policy. Skip allows a two-minute grace period. Catch-up can admit up to three occurrences from the previous 24 hours, subject to the automation's limits. A team needing unattended work should use an always-on [server](architecture.md).

To move this local workspace to another computer, transfer an encrypted backup and restore on a fresh profile on the same platform and version. Never expose the local cluster or sync a live data folder. To keep both computers connected to one installation, use a team website or set up [personal PostgreSQL](personal.md#bring-your-own-postgresql) from the start. Switching the connection keeps the original profile and does not copy data between profiles.

Use **Settings → Desktop tools → Change connection** to reopen the assistant. A team member selects **I already have an invitation** and enters the trusted HTTPS origin. Sign-in opens in the system browser. Only a trusted owner should use **More options → I have an empty database** or **My data is already there**. Test the connection and confirm the result. The application stores the private URL in the system keyring when available. Otherwise the owner enters it again next time. The remote profile has separate sessions and optional provider keys. Database backups belong to its operator. Leave the optional task engine off when another host processes jobs.

## Optional setup help

**Help me choose** runs offline. The installation and demonstration agent need no external account or model key. The offline guide never accepts model credentials. In the native setup window, **AI help** offers [OpenRouter](https://openrouter.ai/pricing).

1. Choose **Connect with OpenRouter**, sign in or register, review the permissions and approve access in the browser. The desktop helper exchanges a one-time code with [PKCE](https://openrouter.ai/docs/guides/overview/auth/oauth) through a temporary localhost callback. If the callback is unavailable, create a private key at [Keys](https://openrouter.ai/settings/keys), then select **Use a key instead** in the desktop app.
2. Select **Explain this step**. Only a predefined setup question and the selected language are included in the prompt. The provider receives the request and a participating model processes it. The answer is plain text and cannot make changes. The [free router](https://openrouter.ai/docs/guides/routing/routers/free-router) selects an available free model. Quotas, availability, model behavior and data policies vary. A failed request never selects a paid fallback.
3. On a fresh local profile, opt in to encrypted storage before choosing **On this computer** to reuse the key. After signing in, follow **Set up AI** to verify the connection, activate the free model and open its chat. Normal agent requests can include workspace content. Review provider privacy settings before sending private material. Remove local keys in Desktop tools and revoke unwanted keys in OpenRouter.

## Desktop tools

Use **Ctrl+Shift+K** to save or remove an OpenRouter, OpenAI, Anthropic, Google or xAI key with a working protected key store. Changes take effect on restart. The main process encrypts keys with [Electron safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage). The supervisor only passes provider values to the Worker. Keys stay outside the database, backups and Web environment. Select and grant models in Settings after restarting. The app never reads credentials from the launching terminal. A live provider call is outside the automated tests.

Use **Ctrl+Shift+B** after signing in. Finish active work, choose a separate backup password of at least 12 characters and a new filename on a private filesystem that supports hard links. The application closes Web, Worker and PostgreSQL before copying the store. Wait for the success message. Keep the password separately. The authenticated archive covers a [stopped PostgreSQL cluster](https://www.postgresql.org/docs/18/backup-file.html), file objects and profile manifest. Limits are 16 GiB and 150,000 entries. The working profile remains unencrypted.

Use **Ctrl+Shift+R** on a fresh installation before creating an owner. Only restore trusted archives you created on the same supported platform and version. The app authenticates the archive, checks the staged store and preserves the new cluster configuration. A failed password or damaged archive leaves the fresh store in place. Reopen with the original account password, issue a new recovery code and re-enter provider keys. Restored sessions and recovery codes are invalidated. Never import an unknown PostgreSQL cluster.

## Data boundary

The profile is under `%LOCALAPPDATA%\overdot-community-desktop\personal` on Windows, `~/Library/Application Support/overdot-community-desktop/personal` on macOS and `${XDG_DATA_HOME:-$HOME/.local/share}/overdot-community-desktop/personal` on Linux. Use a private OS account. The profile inherits Windows directory permissions. On Unix the app verifies ownership and checks the directory mode. The PostgreSQL cluster and objects are in `store/postgres` and `store/objects`. Do not replace individual files, synchronize a running cluster, or point an existing installation at the preview. Keep the entire data directory, including the private profile manifest, when removing application files. The app never imports production data automatically.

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

The destination must be new and outside the checkout. The builder copies tracked application sources into a temporary workspace. Review all tracked changes first. Only the desktop build requests standalone Next output. The desktop Web entry uses the pinned Next request handler from the standalone trace and a private socket or named pipe. Recheck that private integration on every Next upgrade. The Worker includes its TypeScript loader, database migrations and production dependencies through pnpm's legacy deployment path.

The test runs a real Electron instance with Playwright, using a fresh temporary home and a synthetic account. Use a disposable graphical session with a disposable keyring. Set `EXPECT_KEYRING=1` for the protected-store test. Set `EXPECT_KEYRING=0` to exercise the fallback. The test checks the renderer sandbox, unauthorized loopback requests, second launch, owner setup, blocked signup, deterministic chat, task deduplication, file hashes, download, restart, password recovery and revocation. Without a keyring it also restores a copy of the stopped store and exercises the password reset form, encrypted export and fresh-profile recovery. In the persistent case it saves and removes a synthetic provider key and occupies the preferred port and checks that the app authenticates on another port without connecting to the foreign listener.

## Windows and macOS packaging

Run from the checkout on Linux after preparing the desktop tree above. Install Python 3.11+, GNU tar, Info-ZIP, MinGW-w64 with the x64 GCC and windres tools, and NSIS with amd64 Unicode stubs. Place the archives listed in [the distribution checksums](../../deployment/desktop/distributions.sha256) in a private input directory. Use official Electron releases, [Node binaries](https://nodejs.org/dist/v22.24.0/), the Microsoft x64 redistributable and the exact npm packages. Fetch the latter with `npm pack` using the scopes `@embedded-postgres`, `@esbuild` and `@img`. Verify provenance and review any checksum changes before use.

```sh
python3 deployment/desktop/cross.py "$HOME/Overdot-preview" "$HOME/desktop-inputs" "$HOME/desktop-stage" --unsigned-preview
node --test deployment/desktop/assistant.test.cjs deployment/desktop/archive.test.cjs
node --import tsx --test deployment/desktop/openrouter.test.mjs
```

The Windows builder generates the installer, shortcut and application icons from the same 512 px mark. It replaces the executable resources before signing and compares every embedded size with the source icon. The desktop smoke test checks the startup window after the title bar styles have loaded.

The staging directory must be new. The builder checks digests, materializes the runtime dependencies without pnpm links, swaps in native binaries and emits the installer and Apple Silicon archive next to the Linux tree. Keep the application folder private. For a combined release, place the six packages in one directory. Run `node deployment/desktop/kit.mjs /path/to/kit` to build the assistant, six guides and checksums. Run `node deployment/desktop/kit.test.mjs /path/to/kit/START.html` with the matching Playwright Chromium installation. Test the final installer and uninstaller under a standard account, including paths with spaces, a second launch, database recovery, key storage, downloads and a complete backup rehearsal on each native OS. Sign the installers and notarize the Mac app before public distribution.

## Prepare a GitHub preview

Keep the six verified packages outside the checkout. Use separate directories for a complete offline kit and for GitHub. Include the same package versions in each one. The GitHub assistant opens as a downloaded HTML file and links to the assets on its own release. It works without a web deployment. The local kit uses relative links and needs no internet connection.

```sh
node deployment/desktop/kit.mjs /path/to/release --github
node deployment/desktop/kit.test.mjs /path/to/release/START.html --github
(cd /path/to/release && sha256sum --check SHA256SUMS)
```

Upload only the six named packages, `START.html`, `Overdot-Guides.zip` and `SHA256SUMS`. Keep binaries out of the Git history. Check all asset digests on the draft before publishing. The guide archive includes the assistant and the six translations.

On the public repository, the owner can run Community checks on main with the published Windows asset ID and its reviewed SHA-256 digest. The Windows job uses read-only permissions and verifies the installed product name, icon, startup layout and uninstaller. Draft access is restricted to private repositories.

## Runtime boundaries

If the desktop exits between the two directory moves during restore, the next launch validates and reopens the previous store. If the restored store was already installed, startup validates it before cleaning up the previous empty profile. An ambiguous pair of stores stops startup. Preserve both directories for recovery.

The supervisor provisions a fresh cluster in a staging directory and checks the PostgreSQL system identifier before migration. On Linux, PostgreSQL uses a private Unix socket with peer mapping for the current OS user. The app role owns its database. The supervisor uses the bootstrap role. Next listens on a separate local endpoint. A loopback listener bound by the main process accepts only the expected host and origins with a per-launch proof added to requests from the isolated window. A separate proof limits owner creation to the setup route. A transaction under the existing operator lock creates the password account, personal workspace, default agent and operator together. Standard signup stays disabled for desktop. The server profiles retain their existing signup and setup flows.

The supervisor checks storage and schema before opening the window to Web. It monitors Web readiness and Worker database heartbeats separately. A failure stops the runtime and offers a restart. Confirm the profile directory and permissions before retrying. Never delete PostgreSQL lock files or initialize over an existing store. If an abnormal shutdown leaves an orphan process, verify its exact private data directory before attempting recovery.

## Limits before distribution

Each build depends on host libraries, a desktop session, OS permissions and a working sandbox. Native PDF ingestion, OCR, fonts, browser isolation, MCP, repository execution, real providers, OAuth, background execution and speech need separate acceptance. The interface may still show server features. Local storage does not prevent outbound requests to explicitly used services. Do not treat this as an air-gapped product.

Before release, review the [third-party notices](../../THIRD_PARTY_NOTICES.md) and the exact binary inventory, license obligations, signing, a clean host matrix, schema upgrades, power loss, backup and rollback. Validate Windows filesystem protections and process handling independently. Validate macOS signing, notarization and permissions on a clean machine.
