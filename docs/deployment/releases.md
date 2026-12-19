# Community releases

Keep `main` ready for installation. Use a short-lived maintainer branch for each change during the owner-only preview. Keep previews in GitHub Releases. The download assistant is generated from the same source as desktop setup and the self-hosted web guide.

## Owner-only maintenance

Only the repository owner maintains the upstream preview. Keep Issues and pull requests disabled. Use a GitHub private commit address for authors, committers and annotated tags. Verify every new commit locally before pushing a public branch. A CI check runs after publication and cannot remove a disclosed email.

1. Fetch the latest `main` and create a branch under `maintainer/` from that revision. Review the diff, run local checks and push the branch to the upstream repository.
2. Wait for the GitHub Actions `verify` job to pass for the exact commit. Fetch again and confirm that `origin/main` is an ancestor of the tested commit. If it moved ahead, integrate the changes and repeat verification.
3. Fast-forward `main` to that commit without creating a merge commit. Confirm the remote revision and remove the temporary branch. Never force-push or turn off checks to publish.
4. Keep creation, updates and deletion of upstream branches and tags restricted to the repository administrator. Block updates and deletion of published `v*` tags even for administrators. Give Actions read-only default permissions, allow only GitHub-owned actions pinned to full commit IDs and require approval for all external contributors.

## Prepare a preview

1. Choose a version and update the package names, image tags, assistant links and release tests together. Keep the README linked to the previous working download until the new release is available.
2. Run [the local checks](../../CONTRIBUTING.md#local-checks), [installation acceptance](verification.md) and the [desktop packaging checks](desktop.md#prepare-a-github-preview). Verify the intended commit is reachable from `main`. Keep the working tree clean.
3. Build from the reviewed revision. Prepare all six packages outside the checkout. Check release archives for credentials, build paths, profiles, operator files, development notes and test output. Review [third-party obligations](../../THIRD_PARTY_NOTICES.md) before distribution.
4. Create a draft prerelease with an explicit target commit. Include installation steps, known limitations, the exact platforms tested and recovery instructions. Upload only the files on the release checksum list and the checksum list itself. Verify each remote asset name, size and digest.
5. Publish the prerelease to the intended audience. Download the assistant from Releases and test the versioned links. Update the README through a checked maintainer branch. Never silently replace a published installer. Use a new version for corrections.

## Before widening access

- Review Git history, release files, workflow logs, issues, pull requests, collaborators and linked services. Remove private material before any visibility change. If a secret was exposed, revoke it first.
- Verify platform signatures, clean installation, upgrades, rollback and backup recovery. Keep experimental packages clearly labeled.
- Leave **Pull requests** disabled during the initial preview. Before enabling reviews, verify that GitHub uses private commit addresses for all maintainers. Leave Issues disabled until maintainers are ready to triage feedback. Use [private reporting](../../SECURITY.md) for sensitive defects.
- When supported by the repository plan, enable [the main branch policy](../../.github/main-protection.json) with `gh api -X PUT "repos/{owner}/{repo}/branches/main/protection" --input .github/main-protection.json` after reviewing any existing rules. It requires the GitHub Actions `verify` check for everyone, including administrators, and blocks branch deletion and force pushes. Require pull requests and independent review when reopening contributions with another trusted reviewer.
- Confirm Actions has read-only permissions, private vulnerability reporting is enabled where available, and no workflow can deploy or publish from untrusted input. Review dependencies and provider costs.
- Treat opening source access, accepting outside patches and recommending a stable release as separate decisions. Before opening contributions, update the [contribution policy](../../CONTRIBUTING.md) and README, review fork workflow permissions and enable external pull requests explicitly.
