# Acceptance and publication

## First session in the 0.11.12 preview

Use an isolated account without provider credentials. Check the word count, carry a question into chat, restore a device copy after reload and simulate full storage. In two tabs, save different values in reverse order. Verify that the losing tab can export its work. Open a sample invoice and cancel before saving. Use the weekly comparison to switch the lead from A to B. The browser test checks the task count before starting real work.

Use reduced motion, keyboard navigation and 320, 390 and 1366 pixel viewports. Repeat with all six locales and both themes. For the tax example, count visible controls in each phase, including navigation. The initial target is at most 25 per phase. Navigate to Projects with a 2/3 result and go back. Verify the reply and expected route before saving. Repeat on a populated installation.

## Process factory

Run `node --import tsx scripts/evolution.mjs` to exercise a saved three-step checkout with controlled replies. Check both branches, two approvals, a malformed result and the recorded history. After building, run `node --import tsx scripts/studio-browser.mjs` with Chrome available. Rehearsal, test file round trips and draft comparison must leave the task count unchanged.

Use synthetic cases in a separate browser profile. Move the second step, check that its reply moves with it and review the new predecessor. Move it back. Save a failing case separately, reload and verify that the quality centre still reports 2/3. Compare two runs and check the recorded replies, board layout and permissions. Independent review and cost estimates require their own checks. Try a PDF with the amount and currency in separate columns and inspect the whole line before correcting it.

The 0.10.28, 0.10.14 and 0.9.30 databases already have the required migrations. Run `node --import tsx scripts/upgrade.mjs` to check reuse of that populated schema, older upgrades, retained records and queued work. Keep a backup made with the original version. To roll back, stop the new processes and restore that backup with the original version in a separate location. Verify the restored history before resuming work.

## Desktop archive compatibility

Run `node --test deployment/desktop/archive.test.cjs` on Linux and Windows in Community checks. Run it locally on a Mac when qualifying that platform. The fixture uses disposable profiles, a file spanning several chunks and different source and destination database settings. It checks same-platform recovery, interrupted replacement, platform mismatch and preserved local configuration. These filesystem checks complement the packaged application tests.

## PostgreSQL integration

Run `node --import tsx scripts/integration.mjs` with Docker available. The integration job starts its own PostgreSQL 18 instance on a random loopback port, uses an isolated database role and checks the installation identity. It applies the migrations twice and runs real Worker tasks with the deterministic provider. The assertions cover concurrent task claims, parallel work, duplicate reviews, Atlas approval, PDF creation, owner isolation and shared request budgets. The test removes its own container and files.

Use `node --import tsx scripts/upgrade.mjs` for a separate database populated at the 0.5.16 schema. The test stops one upgrade with a table conflict, checks atomic rollback and migrates again. It verifies ownership, an artifact digest and execution of a previously queued task.

## Interrupted work

The integration suite interrupts a claim before dispatch, after dispatch and after a saved result. The disposable database also refuses connections before dispatch and after a checkpoint. Verify that every pool client returns and that a new connection can read the original result. Two concurrent recovery passes must settle each expired attempt once. Test that stale claims cannot renew, write results or settle a newer attempt. Check the original result before manually resubmitting any work that may have reached a connected service.

## Repeatable checks

- Follow the [local checks](../../CONTRIBUTING.md#local-checks) on a clean checkout. Use a disposable installation with synthetic accounts. Check operator setup, protected routes, Worker tasks, restart and restore for the storage profile in use.
- For the integrated S3 profile, use a unique project, run [installation](docker.md) and [the paired backup rehearsal](backups.md). Verify that only Web has a loopback binding. Run the migration twice against the same disposable database and check the migration history remains stable.
- Validate `render.yaml` and both Railway configurations plus `apps/web/vercel.json` against the [Render](https://render.com/schema/render.yaml.json), [Railway](https://railway.com/railway.schema.json) and [Vercel](https://openapi.vercel.sh/vercel.json) JSON schemas. Schema validity cannot prove provider acceptance.
- Use [the hosted startup procedure](community.md). Test incorrect and valid invitations, an incorrect token, successful operator claim and replay refusal. Exercise a real Worker task without an AI key. Confirm the stored input and generated PDF hashes before and after restart and recovery. Confirm a second account cannot read another account's objects.
- Check `/install`, `/community`, `/product` and the [product guide](../product-guide.md) at `/docs` at mobile and desktop widths with all six locales, both themes, keyboard controls and reduced motion. Verify the copied command and all source and provider links.

## Public buttons

The README links to public release assets, local setup and product guides. No provider provisioning is triggered. Only after explicit publication approval, a successful end-to-end installation from the actual source or template, and an independent cost review, run the matching command from the verified clean revision. The flag attests the operator completed those checks. It is not a provider test.

```sh
node deployment/community/buttons.mjs render "$PUBLIC_GITHUB_REPOSITORY" --verified
node deployment/community/buttons.mjs railway "$PUBLISHED_RAILWAY_TEMPLATE" --verified
node deployment/community/buttons.mjs vercel "$PUBLIC_GITHUB_REPOSITORY" --verified
```

The helper emits official Markdown for manual review and does not edit the README. For Render and Vercel it compares the public default branch with Git HEAD and checks relevant files. Railway requires an existing public template URL. Test the final link in a logged-out browser and a disposable provider project before adding it. Label Vercel as Web only. A public source revision alone does not verify provider accounts, costs, remote builds, automatic domains or template publication. Keep verification evidence outside Git.

## Learning and document evidence

Run the following checks with Node 22. The integration commands use disposable PostgreSQL instances and synthetic inputs.

```sh
node --import tsx --test packages/core/src/trial.test.ts packages/db/src/artifacts.test.ts apps/web/src/components/trial-label.test.ts
node --import tsx scripts/reliability.mjs
node --import tsx scripts/integration.mjs
node --import tsx scripts/upgrade.mjs
```

The upgrade rehearsal covers populated 0.5.16, 0.8.12 and 0.8.15 installations, transactional failure, migration history, file hashes and a queued task. Migration 0061 adds nullable attempt receipts, trial simulation version and reconciliation time. Migration 0062 records the manager who checked an uncertain external action and preserves earlier confirmations. Apply both before starting the new Web and Worker. Follow [backup and recovery](backups.md) for restoring an earlier build with its matching backup.

## 0.9.30 · Upgrade from 0.9.23

Finish or stop active work. Verify the encrypted copy on the original build and platform. For hosting, stop both services and back up PostgreSQL and files together. Apply 0075 (archive flag), 0076 (suggestion threshold and correction digest) and 0077 (short-lived Worker process samples) with the normal migration command. Start Web and Worker at the same revision. Verify the history has 78 entries, check a saved blueprint and inspect Monitor after two observation intervals. If an upgrade fails, keep both services stopped and investigate the migration conflict before retrying. Restore the paired backup with the previous build in a fresh environment for rollback.

Run the integration, evolution, platform and upgrade suites on disposable PostgreSQL. Build Community before running `node --import tsx scripts/studio-browser.mjs`. The time printed for the first local extraction measures an automated choice after account creation. Run the study separately. Compare the effective instruction shown in Office against the reviewed task. Test a negative decision, a missing JSON field and a source exceeding the handoff limit.
