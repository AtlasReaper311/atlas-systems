# Deployment secrets

This repository deploys through GitHub Actions and inherits the Cloudflare Pages
publishing secrets from the Atlas infrastructure workflow. Secret values must
stay in GitHub; do not copy them into commits, logs, screenshots, issues, or
chat.

## `DISCORD_DEPLOY_WEBHOOK`

`DISCORD_DEPLOY_WEBHOOK` is the Discord incoming webhook URL for the
site-deploys channel. The pre-deploy witness uses it to record that a push to
`main` was observed. Checks run on that push. Production publish starts only
after those checks pass. When the publish workflow names a failed stage, it
uses the same webhook to post one red card to the site-deploys channel.

Required scope:

- Repository secret on `AtlasReaper311/atlas-systems`
- Available to GitHub Actions on the `main` branch
- Points at the deploy-log Discord channel used for Atlas deployment signals

Rotation checklist:

1. Create the replacement webhook in Discord.
2. Update the GitHub repository secret with the new URL.
3. Re-run or wait for the next `Pre-deploy Witness` workflow on `main`.
4. Confirm the Discord message arrives, then delete the old Discord webhook.

Failure mode:

If this secret is missing or invalid, the witness workflow fails. Validation,
publishing, and production verification still run. A failed publish is named
in the Actions log, and the site-deploys card is not sent.
