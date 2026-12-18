# Backup, restore and updates

## Private S3 Compose profile

The home page, password hashes, sessions and recovery records are part of the database. Restoring a snapshot may undo a password change or bring back a consumed code. Before exposing the recovered instance, use an authorized database administrator to clear `session` and `password_recovery` on the isolated restored database only and reissue credentials as needed. For a backup from before migration 0039, apply the migrations first. See [account recovery](access.md).

Use the installation's exact source revision and matching Docker images. Run from the source root in Bash. These examples use the default names from [the installer](docker.md). Preserve keys, exact image digests, configuration, operator custody and the matching source separately on encrypted storage. The original filesystem backup script refuses this S3 profile.

Wait for active work to finish. Stop all writers. Keep the database dump and cold object snapshot together and private. Use a new backup directory for each snapshot.

```bash
set -euo pipefail
umask 077
cfg="$HOME/.overdot-community"
project=overdot_local
backup="$HOME/overdot-backup-$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -m 700 "$backup"
dc=(docker compose -p "$project" --env-file "$cfg/compose.env" -f compose.yaml -f compose.community.yaml -f compose.community-s3.yaml)
"${dc[@]}" stop web worker
"${dc[@]}" exec -T db sh -ec 'export PGPASSWORD="$POSTGRES_PASSWORD"; exec pg_dump -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB"' > "$backup/postgres.dump"
"${dc[@]}" stop objects
docker run --rm --network none --read-only --cap-drop ALL \
  --mount "type=volume,source=${project}_object_data,target=/objects,readonly" \
  --entrypoint tar "${project}-app:local" -czf - -C /objects . > "$backup/objects.tar.gz"
(cd "$backup" && sha256sum postgres.dump objects.tar.gz > SHA256SUMS)
"${dc[@]}" up -d --wait --no-build --wait-timeout 170
node deployment/community/install.mjs check "$cfg"
```

If a command fails, keep the partial backup separate. Recheck service status and use the explicit `up` command above to bring the original stack back. Never restore an incomplete pair.

## Rehearse on an empty destination

Use only a trusted snapshot after verifying its independently protected hashes. Never extract untrusted archives. The following same-host rehearsal uses a different project, port, cookie namespace and fresh secrets. Retain the source installation. Do not configure production provider credentials or enable integrations on a rehearsal. Isolate outbound traffic and review pending automations before starting a restored Worker.

```bash
(cd "$backup" && sha256sum -c SHA256SUMS)
target="$HOME/.overdot-recovery"
new=overdot_recovery
node deployment/community/install.mjs init "$target" "$new" 3231
docker tag "${project}-app:local" "${new}-app:local"
docker tag "${project}-postgres:local" "${new}-postgres:local"
rc=(docker compose -p "$new" --env-file "$target/compose.env" -f compose.yaml -f compose.community.yaml -f compose.community-s3.yaml)
"${rc[@]}" up -d --wait --no-build db
"${rc[@]}" exec -T db sh -ec 'export PGPASSWORD="$POSTGRES_PASSWORD"; exec pg_restore --exit-on-error --single-transaction --no-owner --role=overdot_app -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < "$backup/postgres.dump"
"${rc[@]}" run --rm --no-deps -T objects-disk sh -ec 'test -z "$(ls -A /home/node/overdot-storage)" && tar -xzf - --no-same-owner --keep-old-files -C /home/node/overdot-storage' < "$backup/objects.tar.gz"
"${rc[@]}" up -d --wait --no-build --wait-timeout 170
node deployment/community/install.mjs check "$target"
```

The database retains its claimed operator. Sign in again with the original account. Restore applicable optional encryption keys before reading protected integration data. Compare task history and SHA-256 values of a sample upload and generated report. New keys cannot recover previously encrypted data.

## Updates and rollback

Prepare a verified snapshot and rehearse a restore. Pin old image digests separately from mutable local tags. Pause writers, switch to a clean reviewed revision, run `node deployment/community/install.mjs up "$cfg"`, then verify health, a new task and an old download. Do not downgrade against a migrated database. Restore the original database and object snapshot with the old revision in a separate project, then cut over after checking it.

For managed hosts, pause all Web and Worker writers before taking a provider database snapshot or custom-format dump and a consistent private object copy with original keys and metadata. Record the source revision, encryption settings and bucket version identifiers. Restore to a new database and bucket, change references on both services, run migration and verify via [the checklist](verification.md). For the filesystem profile use [its existing paired restore procedure](../operations/community.md).
