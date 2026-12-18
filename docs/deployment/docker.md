# Docker Compose with private S3

Use a clean Linux host account with UID 1000, Docker Engine with Compose v2, Node.js 22, a current Git checkout or authorized source archive, and network access to the image and package registries during build. The UID matches the non-root application and its read-only secret mounts. Choose a fresh private path outside the source tree, with no spaces or symbolic links. Reserve a unique Compose name and unused port. Never point this installer at an existing filesystem deployment.

```sh
node deployment/community/install.mjs install "$HOME/.overdot-community" overdot_local 3230
```

The installer generates an owner-only directory with private configuration, distinct database and application credentials, a registration-independent setup token, cookie namespace and separate bucket bootstrap and application keys. It builds the existing Dockerfile, then combines `compose.yaml`, `compose.community.yaml` and `compose.community-s3.yaml`. Only Web publishes a port, on loopback. The S3 bootstrap creates the private bucket and exercises the application credential. Both stores use named volumes. Web and Worker wait for the migration and bucket jobs. The old filesystem volume is unused in this profile.

Open [the workspace](http://127.0.0.1:3230), register, and follow [the operator claim](community.md). Read `$HOME/.overdot-community/setup-token` privately. Never post that file in chat. The installer does not print it.

```sh
cfg="$HOME/.overdot-community"
node deployment/community/install.mjs status "$cfg"
node deployment/community/install.mjs check "$cfg"
node deployment/community/install.mjs stop "$cfg"
node deployment/community/install.mjs up "$cfg"
```

`init` takes the same arguments as `install` and prepares configuration without creating services. `up` builds from the current source, so review the revision first. `check` verifies HTTP readiness, Worker presence and byte-for-byte S3 readback. For additional overlays, supply all files explicitly to Compose on every update. Never run `down -v` on an installation you intend to keep. Follow [paired backup and restore](backups.md). See the [original installer](../operations/community.md) for a shared filesystem instead of S3.
