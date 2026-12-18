# Troubleshooting Community

| Symptom | Check | Recovery |
| --- | --- | --- |
| Configuration already exists | New versus existing installation, UID and file modes | Use `up` with the original configuration. Never rerun `install` over it. |
| Web returns 503 | Origin, database readiness, storage settings and migration job | Check startup stage names. Use a direct migration URL and the correct database. |
| Registration fails | Hosted private code and canonical HTTPS origin | Use the invite code, not the setup token. Check Web's secret values privately. |
| Setup is unavailable | Operator already claimed, missing token, wrong file ownership | Sign in as the initial operator. Keep secrets private. Never create an additional operator by editing SQL. |
| Worker stays offline | Worker command, database role, migration lock, S3 probe and resource limits | Check for `community_ready` followed by `worker_started`. Check the actual task queue after restart. |
| Jobs stop unexpectedly | Trial credit, host sleep policy, image size or RAM | Inspect quotas. Lower concurrency or use the local profile. |
| S3 startup fails | Bucket API name, style, endpoint, region, permissions and clock | Check conditional creation, SHA metadata, GET and DELETE with a disposable object. Ensure the private network can reach the endpoint. |
| Hosted downloads or PDF tasks fail | Function size, streaming deadline and native tools | Use the full Docker Web image when provider functions lack dependencies. |
| Model unavailable | Credential only on Worker, catalog, account grants | Use the deterministic agent. Follow the [operator guide](../operations/community.md). |

Run `node deployment/community/install.mjs status "$HOME/.overdot-community"` and `check`. Use service logs locally. Never share unredacted logs, rendered Compose configuration, tokens, cookies, database strings or keys. See [recovery](backups.md).
