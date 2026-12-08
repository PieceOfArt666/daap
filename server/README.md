# Lockom API starter

This server implements the cloud boundary described in the Lockom implementation guide. It serves the built web app from `../dist` and exposes Express endpoints for health, Firebase-authenticated profiles, hosted drops, mutual consent, messages, blocks, and reports.

## Run locally

```powershell
Copy-Item .env.example .env
npm install
npm run dev
```

Open `http://localhost:3001`. The API health check is `http://localhost:3001/api/health`, and `/api/config` supplies host-managed runtime settings. The built app and API share one origin, so clients do not need an API URL.

## Read-only host monitoring

Set a long random `MONITOR_TOKEN` in `server/.env`, restart the host, then open `http://localhost:3001/monitor`. The glass console is read-only and shows uptime, request volume, latency, errors, memory, CPU, recent traffic, and dependency state. The token is kept in the browser session only and is never returned by the API. The JSON endpoint is `GET /api/monitor/summary` with `Authorization: Bearer <MONITOR_TOKEN>` or `X-Monitor-Token`; it returns `503` until a token is configured and `401` for an invalid token.

Set `MONGODB_URI` and `MONGODB_DB` to enable persistence. Set `FIREBASE_SERVICE_ACCOUNT_JSON` or `GOOGLE_APPLICATION_CREDENTIALS` to enable Firebase token verification. Set `FIREBASE_WEB_CONFIG` to the public Firebase web-app config if hosted Google sign-in should initialize automatically. `ALLOW_DEV_AUTH=true` is available only for local API testing and must remain false for any shared environment. With development auth enabled, requests may send `X-Demo-User` to act as a local test account.

The hosted client does not ask users for an API URL or Maps key. If `GOOGLE_MAPS_SERVER_KEY` is set, authenticated clients may call `GET /api/venues/nearby?lat=...&lng=...&radius=...`; the key stays on the server and no coordinates are stored by this route. Enable Places API (New) for that key.

## Data boundaries

MongoDB stores profile records, drop participation, match metadata, messages, blocks, and reports. User coordinates are not stored by these routes. Other participants' answers are withheld until a mutual match. Admin claims, moderation actions, payment receipts, private media, push notifications, and production rate limits require the next server workstream.

## Internet access

Keep the Node process on the host machine and expose it through HTTPS using a tunnel or reverse proxy. A tunnel such as Cloudflare Tunnel can map a public hostname to `http://localhost:3001`; router port-forwarding is also possible, but requires firewall rules, TLS, and regular security updates. Never share `.env`, service-account JSON, MongoDB credentials, or server Maps keys.
