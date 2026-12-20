# Deploy Ballagh on Workers

Connect the existing GitHub repository to Workers Builds. Set the root directory to `/` (repository root), the build command to `node mobile/prepare-web.mjs --static`, and the deploy command to `npx --yes wrangler@4 deploy`. Wrangler publishes `./dist-cloudflare`. The configuration names the Worker `ballagh`. If the existing dashboard Worker has a different name, match that name in `wrangler.jsonc` before deploying.

Only the explicitly listed frontend files are copied. Keep frontend build output out of Git. Run the build followed by `npx --yes wrangler@4 deploy --dry-run` to validate locally.

Set `BALLAGH_API_ORIGIN` as a **runtime** Worker variable with the verified HTTPS Docker/Nginx origin and no path. The browser uses the Worker's same-origin `/api` routes. The Worker forwards these to the gateway without caching and keeps web cookies on the website origin. The iOS workflow input `gateway_origin` and Android build environment variable `BALLAGH_MOBILE_ORIGIN` take that same HTTPS Docker/Nginx origin. Native requests go directly to Nginx and use the existing bearer token flow.

A named Cloudflare Tunnel requires a domain managed in Cloudflare and a host running Docker and the tunnel connector. Route only to Nginx. A temporary Quick Tunnel can test an isolated Docker database without a domain and only works while the computer, Docker and connector are running. Its changing URL requires rebuilding native apps. Keep production data out of a public test tunnel. Oracle Always Free is a candidate for a permanent Docker host, subject to account verification, capacity and image compatibility with the available VM architecture.

Public website and backend URLs and new native artifacts are pending a reachable gateway and deployment verification.
