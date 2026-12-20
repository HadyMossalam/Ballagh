# Deploy Ballagh on Workers

## Cloudflare Pages alternative

In **Workers & Pages → Create application → Pages → Connect to Git**, select the private Ballagh repository and `main`. Use no framework preset, keep the root at the repository root, set the build command to `node mobile/prepare-web.mjs --static`, and set the output directory to `dist-cloudflare`. The root `functions/` directory supplies the Pages homepage route and API adapter. The build limits Function invocations to the homepage and API routes.

Set the production runtime variable `BALLAGH_API_ORIGIN` under **Settings → Variables and Secrets** and redeploy. Use the same HTTPS Nginx origin for both native builds. Configure it separately for Preview only if preview builds should connect to a backend.

## Existing Workers deployment

Connect the existing GitHub repository to Workers Builds. Set the root directory to `/` (repository root), leave the dashboard build command blank, and use `npx wrangler deploy` as the deploy command. Wrangler runs `node mobile/prepare-web.mjs --static` through its build configuration and publishes `./dist-cloudflare`. The configuration names the Worker `ballagh`.

Only the explicitly listed frontend files are copied. Keep frontend build output out of Git. Run the build followed by `npx --yes wrangler@4 deploy --dry-run` to validate locally.

Set `BALLAGH_API_ORIGIN` as a **runtime** Worker variable with the verified HTTPS Docker/Nginx origin and no path. The browser uses the Worker's same-origin `/api` routes. The Worker forwards these to the gateway without caching and keeps web cookies on the website origin. The iOS workflow input `gateway_origin` and Android build environment variable `BALLAGH_MOBILE_ORIGIN` take that same HTTPS Docker/Nginx origin. Native requests go directly to Nginx and use the existing bearer token flow.

A named Cloudflare Tunnel requires a domain managed in Cloudflare and a host running Docker and the tunnel connector. Route only to Nginx. A temporary Quick Tunnel can test an isolated Docker database without a domain and only works while the computer, Docker and connector are running. Its changing URL requires rebuilding native apps. Keep production data out of a public test tunnel. Oracle Always Free is a candidate for a permanent Docker host, subject to account verification, capacity and image compatibility with the available VM architecture.

Public website and backend URLs and new native artifacts are pending a reachable gateway and deployment verification.
