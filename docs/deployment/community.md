# Community installation sequence

1. Choose a [deployment profile](INDEX.md). Use a new private configuration directory and a fresh database and artifact store. Do not mix Community with the separate commercial deployment.
2. Select an exact reviewed revision. Keep both services on it. Start without AI credentials. Prepare [the environment](environment-variables.md) in the platform's secret controls. Docker generates local secrets.
3. [Docker](docker.md) starts a separate migration job. [Render](render.md) and [Railway](railway.md) gate both processes on migrations and S3. [Vercel](vercel.md) must use an external worker and its completed initialization. Keep the instance private until tested.
4. Check `GET /api/health`. Expect HTTP 200 and `{"status":"ready"}`. Create an account at `/sign-up`. Hosted registration also requires the private invite code. Keep the code with the operator until the first claim is complete.
5. Sign in as the intended owner and open `/workspace/setup`. Enter the separate setup token. The database allows a single initial operator. Remove the hosted setup token from Web after the claim and restart Web. Rotate invitation codes to limit new registrations. Rotating a code does not disable existing accounts.
6. Publish the [installation home page and save a personal recovery code](access.md).
7. In Tasks choose a deterministic agent. Create a test project, upload a small text file, request a PDF in a task and download it. Restart the services and compare the file and task history. See [acceptance](verification.md).
8. Before adding model access, make and restore a [paired backup](backups.md). Use the [operator guide](../operations/community.md) for private provider keys, model catalog review, MCP credentials and agent assignments. A provider call can incur costs.

Access to the installer and product pages is public. HTTP must stay on loopback. A remote deployment requires TLS, a stable canonical origin and a private or access-controlled network boundary.
