# Straka Client Passport PWA

## Install on iPhone or iPad

1. Open the Client Passport at `https://straka.ttosr.com/clients/` in Safari.
2. Tap **Share** in Safari.
3. Choose **Add to Home Screen**. If it is missing, scroll down or use **Edit Actions**.
4. Tap **Add**, then open **Straka Client** from the Home Screen.

The same guide is available under **Profile → Settings → Straka app**. On supported desktop and Android browsers, **Install** opens the browser's install prompt when available. Otherwise the app shows manual steps.

## Publish updates

Use HTTPS in production. Service workers also work on localhost for development.

After changing any file in the client worker's `SHELL_FILES` list, or the worker itself, run this command from the site root before deploying.

```sh
node scripts/build-client-pwa.mjs
```

Deploy the updated files and `clients/sw.js` together. If you add a new client dependency, add its public static path to `SHELL_FILES` first. The build hashes the shell and updates the worker version so browsers can detect a new release.

The client checks for updates on opening and periodically while visible. When a new worker is ready, an in-app banner offers **Update now**. It activates the update and reloads the page after the user chooses it. **Profile → Settings → Straka app → Check** also checks manually.

The worker caches public app files and an offline page. Account data, API responses and writes remain online-only. The instructor and client workers use separate cache names.
