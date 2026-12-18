# Render Blueprint

For a short single-owner trial use the [personal instructions](personal.md) and its dedicated path. The root Blueprint described here charges for compute.

The [Blueprint reference](https://render.com/docs/blueprint-spec) defines the format of `render.yaml` at the repository root. The [Free service policy](https://render.com/docs/free) excludes background workers, spins down idle web instances and expires free PostgreSQL databases after 30 days. This Blueprint deliberately selects paid instances. Review [pricing](https://render.com/pricing) before creating resources. A free account alone cannot test the complete stack.

1. Choose a reviewed repository revision in a private test repository. Provision one dedicated private S3-compatible bucket with a path-style HTTPS endpoint and a restricted read/write key. Verify support for conditional creation and object metadata.
2. From Blueprints, select the repository with `render.yaml` at its root. Review the region, two Standard services, PostgreSQL 18 Basic and the empty external IP allowlist. Check costs before syncing. The template uses Render's internal database connection.
3. Supply the five S3 fields and two independently generated 64-character hexadecimal strings for `OVERDOT_INVITE_CODE` and `OVERDOT_SETUP_TOKEN`. Use the [variable inventory](environment-variables.md). Render generates the authentication secret. Worker references only the shared S3 fields and database. Set `OVERDOT_APP_URL` on Web when using a custom domain. Otherwise Web uses `RENDER_EXTERNAL_URL`.
4. Verify startup logs for both roles, Web health, first claim, worker task and files with the [acceptance procedure](verification.md). For external object stores requiring virtual hosts, change Web's S3 style before first deployment.
5. Both services set `autoDeployTrigger` to `off` per the [official button guidance](https://render.com/docs/deploy-to-render). Review Blueprint sync settings independently. Pin both deployments to the same revision and follow [updates](backups.md). Delete trial resources and confirm billing in the provider dashboard.

Only syntax and startup behavior have been checked locally. A public [Deploy to Render](https://render.com/docs/deploy-to-render) button requires approved publication and a tested public repository. Use the guarded generator in [verification](verification.md).
