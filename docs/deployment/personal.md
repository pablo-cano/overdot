# Personal installation preview

This experimental profile supports a single owner and small test projects. The app runs Next.js and a supervised Worker in one container with a separate dedicated PostgreSQL 18 database. Both files and application data live in PostgreSQL. There is a 64 MiB total file limit in addition to the normal per-file limits. Use synthetic data. Keep the [full deployment](https://github.com/pablo-cano/overdot) for shared installations or independent object storage.

## Open a local Docker package

Use a private, local, non-synced directory. Keep the extracted folder, the hidden `.overdot.env` and the Docker volume together. The included images are Linux amd64. Use Docker Desktop with Linux containers, or Docker Engine with Compose v2 on Linux. ARM hosts need working amd64 emulation. The Windows and macOS launchers require separate native acceptance.

1. Start Docker and extract the entire trusted ZIP. Run `Start.cmd` on Windows or `Start.command` on macOS and Linux. Follow OS signature warnings and only open verified packages. The first run verifies the image archive and loads the two images. Keep port 32871 free.
2. The browser opens on the loopback interface. On Windows or macOS the first launch copies a private activation code to the clipboard. Paste it once, then replace the clipboard contents. On Linux copy the code from the terminal. Choose an owner password distinct from the code. Save the recovery code separately.
3. Try a deterministic conversation and a PDF with a small text attachment. No provider account is required. Closing the browser leaves the services running. Use the matching Stop launcher to stop them. Run Start again from the same directory to reopen the same installation.

The local preview stores generated secrets in the private launch directory and data in Docker. Anyone with access to the operating system account or Docker can access them. Keep this folder private. Never publish or forward it after starting. If the files or volume are lost the launcher cannot recover the workspace. Do not remove volumes to troubleshoot an error.

## Try a hosting provider

A hosting source bundle is intended for a **new private repository**. Its root contains the personal Render and Railway configurations. The main Community repository keeps the existing **paid** Render Blueprint at the root for compatibility. Avoid mixing them. Only upload reviewed sources with authorization. Never upload an installed directory, backups, logs or credentials.

### Render

Use a new private [Blueprint](https://render.com/docs/blueprint-spec). Select the approved source and revision. Choose `render.yaml` in the hosting source bundle or **`deployment/personal/render.yaml` in the full Community repository**. Before syncing, check the preview lists only one Free Web service and one Free PostgreSQL database with no external database access. Stop if billing or additional resources appear. Keep automated deployment and Blueprint sync off. Open the generated HTTPS domain. In the Web service's environment, reveal and copy only `OVERDOT_OWNER_CODE` to the initial form. The other generated secret signs sessions.

Read [Render Free limits](https://render.com/docs/free) before testing. Free Web sleeps after inactivity. Background work can be interrupted. Free PostgreSQL expires after 30 days. Use a short-lived test and delete the test resources afterwards. Confirmation of actual provisioning, memory, suspension and wake behavior is pending.

### Railway

Check eligibility and the current [trial and Free limits](https://docs.railway.com/pricing/free-plan). In a private [template](https://docs.railway.com/templates/create), add a PostgreSQL service called Postgres with a volume, and one app service from the same reviewed source. Disable the public PostgreSQL proxy. Select the root configuration in the hosting bundle or `/deployment/personal/railway.json` in the main repository. Enable a generated public domain on the app only. Paste the three expressions in `deployment/personal/railway.env.template` into the template editor. Secret generators require template evaluation. Do not paste the literal expressions into a deployed service.

The app can use `RAILWAY_PUBLIC_DOMAIN` or `RENDER_EXTERNAL_URL` automatically. Set `OVERDOT_APP_URL` to the final HTTPS origin for custom domains. Open the site and copy the app service's generated `OVERDOT_OWNER_CODE` into the owner form. Trial credit, database space and memory are finite. The polling Worker can prevent sleeping. Delete the project, database and volume after testing. A reusable private template needs a second test on an empty project before sharing.

### First login and acceptance

Only the initial owner can register. Use a unique password. After activation the code cannot create another account. Save the recovery code in a password manager. Complete a task, download the PDF, restart the service and reopen the same account. Verify a second registration is denied. Record the time, manual fields, confusing steps and any cost prompts. Keep credentials and recovery codes out of screenshots.

The container waits for migrations, a storage round trip and the first Worker heartbeat. The supervisor stops the service on child failure. Each process receives a filtered environment. Provider keys are optional Worker inputs. Begin without them. The personal profile requires a fresh dedicated database. It creates a private storage schema and rejects a database owned by another deployment profile. A full database dump includes both records and objects. Rehearse restoration in isolation, revoke old sessions and reset recovery codes before relying on backups. Desktop archives use a different format.

## Build and verification in the Community checkout

Run `node deployment/personal/check.mjs` to validate the personal topology. Use `bash deployment/personal/package.sh /absolute/new/folder --hosting-only` for the private provider source or omit the flag on an amd64 Docker host to include the Docker Desktop ZIP. The release script uses a clean Git revision and stages only the required tracked paths. Check the official provider schemas and the resolved image digests again before publication.

For an isolated smoke test use a disposable Docker project named `overdot-easy-` followed by ten random lowercase hex digits. Supply a private env file with that COMPOSE_PROJECT_NAME, an unused LOCAL_PORT and independent random hexadecimal ADMIN_PASSWORD, DB_PASSWORD, AUTH_SECRET and OWNER_CODE values. Use the portable Compose file with the matching image. With Chromium installed for the pinned Playwright version, run `node deployment/personal/smoke.mjs /absolute/path/to/test.env`. The test creates a synthetic owner. Remove only that test project and its volume after verifying restart and file persistence.

The compact image omits desktop backup tools, native OCR, external browser runtimes and background guarantees. The files are unsigned test packages. Signing, redistribution review, native OS tests, live provider deployment and publication are separate release steps.
