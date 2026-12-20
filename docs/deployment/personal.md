# Personal installation preview

This experimental profile supports a single owner and small test projects. The app runs Next.js and a supervised Worker in one container with a dedicated PostgreSQL database. Both files and application data live in PostgreSQL. There is a 64 MiB total file limit in addition to the normal per-file limits. Use synthetic data. Keep the [full deployment](https://github.com/pablo-cano/overdot) for shared installations or independent object storage.

Open `START.html` in the extracted kit for the offline assistant in English, Spanish, German, French, Italian or Korean. The same guide is on the installation page of a running site. The Windows x64 installer, macOS Apple Silicon ZIP and Ubuntu 26.04 x64 packages include the database and task engine. Windows and macOS need native acceptance and signing. Choose **On this computer** for a standalone profile. Docker Desktop is an alternative for systems with Linux amd64 container support.

## Open a local Docker package

Use a private, local, non-synced directory. Keep the extracted folder, the hidden `.overdot.env` and the Docker volume together. The included images are Linux amd64. Use Docker Desktop with Linux containers, or Docker Engine with Compose v2 on Linux. ARM hosts need working amd64 emulation. The Windows and macOS launchers require separate native acceptance.

1. Start Docker and extract the entire trusted ZIP. Run `Start.cmd` on Windows or `Start.command` on macOS and Linux. Follow OS signature warnings and only open verified packages. The first run verifies the image archive and loads the two images. Keep port 32871 free.
2. The browser opens on the loopback interface. On Windows or macOS the first launch copies a private activation code to the clipboard. Paste it once, then replace the clipboard contents. On Linux copy the code from the terminal. Choose an owner password distinct from the code. Save the recovery code separately.
3. Try a deterministic conversation and a PDF with a small text attachment. No provider account is required. Closing the browser leaves the services running. Use the matching Stop launcher to stop them. Run Start again from the same directory to reopen the same installation.

The local preview stores generated secrets in the private launch directory and data in Docker. Anyone with access to the operating system account or Docker can access them. Keep this folder private. Never publish or forward it after starting. If the files or volume are lost the launcher cannot recover the workspace. Do not remove volumes to troubleshoot an error.

## Bring your own PostgreSQL

Use a dedicated writable PostgreSQL 15 or newer database. Have an administrator create the empty database at the provider first. The installer provisions the Overdot tables inside it. Use a private, URL-encoded connection string with a database, username, password and hostname matching the server certificate. The optional parameters are `sslmode=require` or `sslmode=verify-full` and `channel_binding=prefer` or `channel_binding=require`. Both TLS modes validate the certificate and hostname. The driver enables channel binding when offered. Use `OVERDOT_DATABASE_CA` for a private certificate authority in PEM format. Never include a private key. Use a direct endpoint or a session pool that preserves advisory locks.

- In [Supabase](https://supabase.com/docs/guides/database/connecting-to-postgres), choose Direct when reachable, or Session on port 5432 for IPv4. Use a new dedicated project, [disable the Data API](https://supabase.com/docs/guides/api/securing-your-api) and review API role grants. The installer leaves provider schemas such as auth and storage intact. The transaction endpoint on port 6543 is unsuitable.
- In [Neon](https://neon.com/docs/connect/connection-pooling), disable pooling in Connect and copy the direct host without `-pooler`. Worker polling can keep compute awake. Monitor connection and usage limits.
- On internal PostgreSQL, use a dedicated role, trusted network access and TLS. Allow database and public schema creation privileges during provisioning. Avoid shared databases. Never distribute database credentials to employees.

Choose **Create** with an empty public schema. Provisioning is transactional, with an installation lock and a private owner code. Preserve the generated secrets for restarts. Finish owner registration on the original device. **Connect** requires a claimed personal installation of the same schema revision. Setup checks the identity, schema, permissions and embedded file store without applying migrations or creating accounts. Subsequent use writes data normally. A different profile with filesystem or S3 objects requires its original site and file store. Use an organization invitation for team members.

On a hosted service keep credentials in private service settings. The public guide never accepts a database password. Set `OVERDOT_DATABASE_MODE` to `create` or `connect` and supply `OVERDOT_DATABASE_URL`. Leave `bundled` to the included private templates. Generate separate random values of at least 32 characters for `OVERDOT_AUTH_SECRET` and `OVERDOT_OWNER_CODE`. A connected host starts Web only. Set `OVERDOT_RUN_WORKER=1` on a replacement host only after stopping the original Worker. Use a single replica. A second personal Worker fails to start while the first holds the database lock.

For Docker with external PostgreSQL, verify and load the supplied archive with `docker load -i images.tar.gz`. Store the settings above in a private environment file outside the checkout. Run `docker compose --env-file /private/overdot.env -f compose.external.yaml up -d --wait` in the extracted directory. Open `http://127.0.0.1:32871`. Use the same command with `stop` in place of `up -d --wait` to stop it. The normal Start and Stop launchers are for the bundled database.

The [personal installer](../../packages/db/src/installation.ts) supports the previous 40-migration schema on the original provisioning host with its original owner code. It verifies the recorded migration history before applying migration 0040. Back up first and stop all other hosts. Connection checks and secondary devices never apply migrations. Upgrade the original host first and keep all devices on the same version.

## Try a hosting provider

A hosting source bundle is intended for a **new private repository**. Its root contains the personal Render and Railway configurations. The main Community repository keeps the existing **paid** Render Blueprint at the root for compatibility. Avoid mixing them. Only upload reviewed sources with authorization. Never upload an installed directory, backups, logs or credentials.

### Render

For external PostgreSQL choose `render-external.yaml` in the hosting bundle or `deployment/personal/render-external.yaml` in Community. Supply the mode and private URL at deployment. Expect only a Web service. Add the CA in private settings if needed.

Use a new private [Blueprint](https://render.com/docs/blueprint-spec). Select the approved source and revision. Choose `render.yaml` in the hosting source bundle or **`deployment/personal/render.yaml` in the full Community repository**. Before syncing, check the preview lists only one Free Web service and one Free PostgreSQL database with no external database access. Stop if billing or additional resources appear. Keep automated deployment and Blueprint sync off. Open the generated HTTPS domain. In the Web service's environment, reveal and copy only `OVERDOT_OWNER_CODE` to the initial form. The other generated secret signs sessions.

Read [Render Free limits](https://render.com/docs/free) before testing. Free Web sleeps after inactivity. Background work can be interrupted. Free PostgreSQL expires after 30 days. Use a short-lived test and delete the test resources afterwards. Confirmation of actual provisioning, memory, suspension and wake behavior is pending.

### Railway

For external PostgreSQL omit the Postgres service and use `deployment/personal/railway-external.env.template`. Fill the empty private URL in the service settings and choose the mode before deployment. Keep the two independent generated secrets.

Check eligibility and the current [trial and Free limits](https://docs.railway.com/pricing/free-plan). In a private [template](https://docs.railway.com/templates/create), add a PostgreSQL service called Postgres with a volume, and one app service from the same reviewed source. Disable the public PostgreSQL proxy. Select the root configuration in the hosting bundle or `/deployment/personal/railway.json` in the main repository. Enable a generated public domain on the app only. Paste the four entries in `deployment/personal/railway.env.template` into the template editor. Secret generators require template evaluation. Do not paste the literal expressions into a deployed service.

The app can use `RAILWAY_PUBLIC_DOMAIN` or `RENDER_EXTERNAL_URL` automatically. Set `OVERDOT_APP_URL` to the final HTTPS origin for custom domains. Open the site and copy the app service's generated `OVERDOT_OWNER_CODE` into the owner form. Trial credit, database space and memory are finite. The polling Worker can prevent sleeping. Delete the project, database and volume after testing. A reusable private template needs a second test on an empty project before sharing.

### First login and acceptance

Only the initial owner can register. Use a unique password. After activation the code cannot create another account. Save the recovery code in a password manager. Complete a task, download the PDF, restart the service and reopen the same account. Verify a second registration is denied. Record the time, manual fields, confusing steps and any cost prompts. Keep credentials and recovery codes out of screenshots.

The creating container waits for provisioning, a storage round trip and the first Worker heartbeat. A connecting container performs read-only setup checks. The supervisor stops the service on child failure. Each process receives a filtered environment. Provider keys are optional Worker inputs. Begin without them. A new installation creates a private storage schema and rejects a database owned by another deployment profile. A full database dump includes both records and objects. Rehearse restoration in isolation, revoke old sessions and reset recovery codes before relying on backups. Desktop archives use a different format.

## Build and verification in the Community checkout

Run `node deployment/personal/check.mjs` to validate the personal topology. With PostgreSQL 18 tools on PATH as a non-root user, run `node --import tsx deployment/personal/test-setup.mjs` for a private socket-only installation test. Use `bash deployment/personal/package.sh /absolute/new/folder --hosting-only` for the private provider source or omit the flag on an amd64 Docker host to include the Docker Desktop ZIP. The release script uses a clean Git revision and stages only the required tracked paths. Check the official provider schemas and the resolved image digests again before publication.

For an isolated smoke test use a disposable Docker project named `overdot-easy-` followed by ten random lowercase hex digits. Supply a private env file with that COMPOSE_PROJECT_NAME, an unused LOCAL_PORT and independent random hexadecimal ADMIN_PASSWORD, DB_PASSWORD, AUTH_SECRET and OWNER_CODE values. Use the portable Compose file with the matching image. With Chromium installed for the pinned Playwright version, run `node deployment/personal/smoke.mjs /absolute/path/to/test.env`. The test creates a synthetic owner. Remove only that test project and its volume after verifying restart and file persistence.

The compact image omits desktop backup tools, native OCR, external browser runtimes and background guarantees. The files are unsigned test packages. Signing, redistribution review, native OS tests, live provider deployment and publication are separate release steps.
