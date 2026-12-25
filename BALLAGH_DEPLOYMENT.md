# Ballagh deployment status

## Live check — 2026-12-25

- `https://ballagh.hadymossalam14.workers.dev` serves the website. The Worker forwards `/api` to a temporary Quick Tunnel connected to the local Docker gateway. The homepage and incident API returned HTTP 200; unauthenticated admin requests returned HTTP 401.
- This is a temporary repair. The API and MySQL database stop being available when this PC, Docker Desktop, or the tunnel stops. The `BALLAGH_API_ORIGIN` value in `wrangler.jsonc` must be replaced after a tunnel restart.
- The local database had 2 user accounts, 150 reports, and 0 roadside requests at inspection. Neither account had the admin role. A local SQL backup was saved in the ignored `backups/` directory before any proposed migration.
- iOS workflow run `51774514035` built an unsigned physical-device arm64 IPA with this Worker hostname as its API origin. A physical iPhone installation has not been tested.
- A permanent Docker-free deployment requires hosting or replacing the PHP/MySQL API and migrating its data and authentication safely. Cloudflare's free Worker cannot execute this PHP/MySQL stack unchanged. Do not remove the local database or claim the migration is complete.
- Worker addresses use `<worker>.<account-subdomain>.workers.dev`; the requested single-label `ballagh.workers.dev` is not an assignable Worker route. Use the existing Worker URL or a domain owned by this account.

## Current result

The existing iOS authentication failure was caused by `auth.html` replacing `window.APP_CONFIG` after `native-env.js` supplied the build's API URL. The page now preserves `apiBaseUrl`. The iOS build still requires a stable public HTTPS gateway; the previously installed IPA must be rebuilt with that origin and reinstalled. No public deployment or physical iPhone test has been completed.

## Changes and verification

- `auth.html` merges its web configuration with the native build configuration. Website requests retain the same-origin `/api` default; native requests use the configured HTTPS `/api` endpoint.
- The home page's Pause animation control and its unused styling and JavaScript were removed. The animation still runs when visible, and the reduced-motion preference still suppresses it.
- Mobile authentication inputs now show placeholders and autofilled text, with tighter spacing, full-width controls, and safe-area padding on small screens.
- `node --test tests/native-api-config.test.cjs` passed using generated assets for `https://ballagh.example.org`. `node --check` passed for the changed JavaScript. `git diff --check` passed. This example origin is a test fixture, not a deployed service.
- Docker CLI could not connect to Docker Desktop's Linux engine. Live gateway, database, registration, login, incident, tracking, roadside, and shared-data tests remain pending.

## Hosting and infrastructure

| Item | Status |
| --- | --- |
| Public website URL | None established |
| Public API URL | None established |
| Hosting provider | None provisioned |
| Docker services deployed publicly | None verified |
| Local Compose services | Nginx gateway, PHP web/auth/incident/assistance instances, MySQL; optional phpMyAdmin binds to loopback |
| MySQL persistence | Existing named `mysql_data` volume in Compose; live volume and backup not verified |
| Automated backups | Not configured or verified |
| Redis, RabbitMQ, gRPC, scheduling, background workers, monitoring | Not present in the inspected top-level Compose file; cannot claim deployed |
| New IPA | Not built; prior local artifact predates this fix and is unsuitable as proof of a working gateway |

The working tree contains substantial pre-existing untracked backend and infrastructure files. They were preserved. No credentials, existing accounts, ISP settings, or database contents were changed.

## Required deployment inputs and sequence

1. Provide access to an eligible always-free host and a domain in Cloudflare, or another approved free host and stable HTTPS hostname. Oracle Cloud says account creation generally requires phone and credit-card verification, and free compute capacity can be unavailable. Do not enable paid resources or billing without explicit approval.
2. Back up the existing production MySQL database before replacing any deployment. Identify the actual current production database and the ownership of the existing untracked backend files.
3. Provision the host and a Cloudflare named tunnel for one public hostname. Point the tunnel only at the loopback Nginx gateway. Keep MySQL and administration services private.
4. Run the existing Compose stack with production secrets outside Git and persistent storage. Configure and verify encrypted automatic database backups and restore.
5. Verify the public website and `/api` health over HTTPS, then registration, login, logout, persistence, invalid credentials, expired sessions, incidents, status changes, tracking, and roadside requests.
6. Trigger the existing `Build iPhone IPA for Sideloadly` GitHub Actions workflow with `gateway_origin` set to the verified HTTPS origin. Inspect `Payload/App.app/public/native-env.js` inside the resulting IPA for that origin. Install with Sideloadly and run the website-to-iPhone shared-data test on the device.

Do not reuse the sample origin in a production build.

## Rollback

Revert the tracked changes to `auth.html`, `auth1.css`, `ballagh.js`, `ballagh.css`, and `index2.html` from the last commit if needed. Remove this report and `tests/native-api-config.test.cjs` if reverting the documentation and test. Preserve the pre-existing untracked files. For a deployed release, keep the previous image and a tested database backup before switching traffic; roll back the image and restore data only if an actual migration requires it.
