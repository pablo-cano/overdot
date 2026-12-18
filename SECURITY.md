# Security reports

Use GitHub's private vulnerability reporting option under Security if available. Otherwise contact the repository owner privately through an established channel and agree on a secure way to share details. Never disclose a vulnerability in a public issue or pull request.

Include the affected revision, impact and minimal reproduction with synthetic data. Omit tokens, session cookies, API keys, personal records, production URLs and raw logs. Stop testing when the issue is demonstrated. Do not test a deployment without its owner's authorization.

If a secret is exposed, notify its owner immediately, revoke or rotate it and review access. Removing a committed file alone cannot revoke a credential.
