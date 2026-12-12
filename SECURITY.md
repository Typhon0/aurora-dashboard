# Security

## Home Assistant credentials

The dashboard talks to Home Assistant directly from the browser, so the tablet
holds an access token. The token is **not** in the image or the git history:

- The build never sees it. `docker-entrypoint.d/40-aurora-config.sh` writes
  `config.js` at container start from `HA_URL` and `HA_TOKEN`.
- The dev server serves `config.js` from `.env` (git-ignored) through a Vite
  middleware, so `pnpm dev` has the same wiring without inlining a secret.

Run the container with the credentials:

```bash
docker run -p 80:80 \
  -e HA_URL=https://ha.example.com \
  -e HA_TOKEN=... \
  aurora-dashboard
```

## Required rotation

A token was baked into images built before 2026-12-11. Anyone who pulled one
of those images can read it.

1. In Home Assistant, open your profile, **Security**, and revoke the
   long-lived token used by the dashboard.
2. Create a dedicated **non-admin** user for the tablet. Give it only the
   areas it needs. A member account can still control devices; the admin
   flag is what lets a leaked token change the whole installation.
3. Issue a new long-lived token for that user with a **90-day** expiry.
4. Restart the container with the new values.

## Exposure

- Keep the dashboard port reachable from the tablet's network only. Do not
  publish it to the internet; the page hands the token to any browser that
  loads it.
- Treat a leaked token as full control of every entity that user can reach,
  until it is revoked.
