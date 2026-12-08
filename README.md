# Lockom mobile 2.5

This project wraps the existing Lockom 2.5 Performance Edition HTML in Capacitor for Android and iOS. The source HTML is in `index.html`. The original interface, local demo data, animations, admin screens, Cloud Lab, dating, drops, chat, experiences, safety, Plus, and audit UI are carried over. `mobile.css` adds safe areas. `mobile.js` adds native Android back behavior and light haptics.

## Build

Install Node.js 22 or newer. Run `npm ci`, then `npm run sync`. Open `android/` in Android Studio to build or run Android. On a Mac with Xcode, open `ios/App/App.xcodeproj` and resolve Swift packages before running iOS. `npm run android` and `npm run ios` open the respective IDEs after syncing.

The checked-in native projects were generated with Capacitor 9.1.1. Android needs a configured Android SDK and Gradle dependencies. iOS builds require macOS, Xcode, a signing team, and any required device provisioning.

## Cloud setup

For a standalone development build, the HTML Cloud Lab can accept a public HTTPS API base URL and public Firebase/Maps client configuration. When the app is served by the included host, `host-config.js` switches it to same-origin mode and hides those setup fields. No MongoDB connection string, Firebase service account, API secret, or Maps server key belongs in the app. The runnable Express/MongoDB starter is included under `server/`; it still needs your own deployment credentials.

The existing Google button uses Firebase's browser `signInWithPopup`. A Capacitor WebView needs a native sign-in flow, redirect/deep-link handling, and Firebase credential exchange before Google login can be considered working on phones. Configure Android SHA-1/SHA-256 and iOS URL schemes in Firebase. Restrict Maps keys for each platform and use native SDKs or an authorized web origin strategy for the current Maps JavaScript screen. Do not enter production credentials until these flows have been implemented and verified on devices.

## Server, database, and maps

The runnable API starter is in [server](</C:/Users/Lenovo/Documents/ChatGPT/dapp/server>). Run `npm run server:install`, copy `server/.env.example` to `server/.env`, then use `npm run server:dev` or the host mode below. It serves the built app on port 3001 and exposes `/api/health`, `/api/config`, authenticated `/api/me`, hosted-drop join and answer routes, mutual-consent matching, messages, blocks, and reports. Set `MONGODB_URI` and `MONGODB_DB` for Atlas persistence. Set Firebase service-account credentials on the server to verify ID tokens. The browser never receives MongoDB or Firebase service-account credentials.

In standalone development, the Cloud setup screen can still load Google Maps with a restricted browser key. In host mode, the server-managed map panel uses `/api/venues/nearby` when `GOOGLE_MAPS_SERVER_KEY` is configured; that key is never sent to the browser and the proxy does not store coordinates. With a Firebase session and MongoDB configured, Drop Home also syncs joins, answers, mutual interest, and messages. Without those credentials it stays in local demo mode.

## Host mode (same-origin API)

Copy `server/.env.example` to `server/.env`, fill in the server-side values, then run `npm run host` (or `npm run server:start` after a build). The host serves both the built app and `/api/*` from `http://0.0.0.0:3001`; the app automatically uses that same origin, so users do not enter an API URL or receive MongoDB, Firebase service-account, or Maps server keys. Set `FIREBASE_WEB_CONFIG` in the server environment for the public Firebase web config; it is safe to expose to the browser, while the service account remains private.

To let people reach a computer on your network from the public internet, use a secure HTTPS tunnel or router port-forwarding with a real domain. For example, a Cloudflare Tunnel can forward a hostname to `http://localhost:3001`. Do not expose the development server directly without HTTPS, authentication, firewall rules, backups, and rate limiting.

The host also includes a protected read-only monitor at `/monitor`. Configure `MONITOR_TOKEN` in `server/.env` before sharing it; the page reports runtime health and recent request timing without exposing secrets.

## Drop Home experiment

The default Home screen now leads with one complete hosted-drop path. It presents the next scheduled Board-game night at a public venue, shows the prompt `What’s one game you’d teach someone over coffee?`, explains answer visibility and expiry before joining, and keeps the map as a secondary view. Joining saves an answer locally, and the local mutual-acceptance preview opens a chat with the original prompt pinned at the top. Block and Report are visible inside every chat. Swiping remains available through Keep swiping, so it can be kept outside a focused drop test.

The Home screen records local joins, answers, mutual chats, replies, and return intent. Use Export on the Drop health card to save the prototype metrics. With a configured API, Firebase session, and MongoDB database, joins, answers, consent, match metadata, and sent messages are also written through the server. The current client still uses its local preview for the second participant; production two-phone testing needs a real second account plus a polling or realtime message transport.

The current admin login is a client-side demo. Its bundled credentials and local data cannot secure a live admin service. Admin role checks, moderation, audit writes, payments, notifications, and the rest of the demo workflows still need dedicated server endpoints before using them with real users.

## Checks performed

`npm run build` passed. `gradlew assembleDebug` passed with JDK 21 and produced an Android debug APK. Capacitor generated both native project directories and copied the web assets. Capacitor's iOS Swift package linking could not complete on Windows because symlink creation was denied, so run `npx cap sync ios` on macOS before opening the Xcode project. Device behavior, Google login, Maps, cloud services, and app-store signing remain unverified.
