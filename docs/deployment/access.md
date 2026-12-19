# Home page and account recovery

Every Community installation serves its own home page at `/`. Accounts belong to that installation. Passwords and administrator privileges are local to the database. A login on one server does not grant access on another.

## Make the installation your own

1. Complete [initial setup](community.md). Select the operator's personal workspace.
2. Open **Settings → Home page** at `/workspace/admin/home`. Set the site name, title, welcome message, notice, support link and design. Visitors can see everything in these fields. Use a public HTTPS help address that works for people who are signed out. Keep credentials and internal details out of the page.
3. Review the visitor preview and select **Publish**. Use **View current home page** to inspect the last publication without discarding edits. Personal installations show the home page to the signed-in owner. Signed-out users go to sign-in. The site name also appears during sign-in, registration and recovery. An empty field uses the translated default or omits optional content. Use the page language menu to switch between all six languages. Each language has its own fields, help link and design. Drafts are kept while you switch languages. Publish saves all changes together. **Use defaults** resets the selected language. Existing shared pages remain the starting point for each language until edited. Update all clients of a shared installation before publishing translations.
4. A conflicting publication leaves the current page intact. Copy your edits, reload and review the new version before trying again.

This editor accepts plain text and predefined layouts. It cannot change who can register. A managed installation still requires the separate invitation code. Keep the local Docker profile on loopback. Publishing the home page does not make the server accessible from the internet. The product tour and example map remain at `/overview`.

## Start a first chat

If your account has no available AI models, the workspace offers a guided setup. Choose **Explore without AI** to use the demonstration agent. **Set up AI** reopens the guide. Dismissing it only records a preference for this account in this browser.

The operator can verify an OpenRouter key through Worker, then choose whether to enable the free model and open its agent. The guide keeps the demonstration agent intact. It never needs a key in the browser or chat. For server installations, supply the key to Worker and restart that service. See [provider configuration](../operations/community.md#optional-providers-and-research) for other providers and access policies. Users without operator rights need a model grant.

## Keep access to your account

Open **Settings → Account recovery**. Confirm your current password and generate one backup code. Save the code in a password manager before hiding it. A code can be used once within 365 days. New codes replace earlier ones. Five incorrect password checks block further generation for the rest of the 15-minute window. A normal password change ends other sessions and invalidates the previous recovery code. Generate a fresh one afterwards.

On a private device you can select **Keep me signed in** on the sign-in form. This allows a persistent session cookie. Otherwise the cookie is scoped to the browser session. On a shared device, select **Sign out** and confirm the dialog before leaving.

On the correct server, select **Forgot your password?** or open `/forgot-password`. Enter the account email, code and a new password of 12 to 128 characters twice. Sign in again and issue a replacement code. The server ends existing sessions. This flow does not send email or recover the old password.

## If there is no backup code

The trusted host operator can issue a temporary replacement, including for the only administrator. Verify the person's identity independently. Never accept access to an unverified email address alone as proof. Anyone with control over the application database or server console has significant account authority.

Use an interactive, private, unrecorded terminal. The command prompts for the exact email and confirmation. It prints a one-time code valid for 15 minutes. Deliver the code privately and clear terminal scrollback. Issuing it immediately replaces the old code. Neither the invitation code nor the original setup token can reset an account.

For the [Docker S3 installer](docker.md), from the corresponding source directory run

```sh
node deployment/community/install.mjs recover "$HOME/.overdot-community"
```

For a [filesystem installation](../operations/community.md), use the configured Compose helper

```sh
community exec web node --import tsx packages/db/src/recover-cli.ts
```

For hosted installations use an interactive console in the Web container with the correct application database and working directory

```sh
node --import tsx packages/db/src/recover-cli.ts
```

Where Web has no interactive shell, use a trusted container with the same revision and database configuration in the private network. Do not expose a public reset job or print codes in a build log. Without a saved code or trusted access to the installation there is no password bypass.

Recovery records and the home page are part of PostgreSQL backups. Restoring an older backup can restore earlier password hashes, sessions and unspent codes. Before reopening a restored installation, invalidate those sessions and recovery records in the restored database and use fresh credentials as described in [backup procedures](backups.md).
