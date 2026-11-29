# E-Bike Charge Tracker

A mobile-friendly, offline-capable tracker for the electricity cost of charging your e-bike. Settings, an in-progress charge, and saved sessions are stored in this browser's local storage.

## Run locally

1. Open this folder in VS Code.
2. Install the **Live Server** extension if it is not already installed.
3. Right-click `index.html` and choose **Open with Live Server**.

You can also open `index.html` directly for basic use. Service workers (offline support and installation) require the app to be served from `localhost` or HTTPS, so use Live Server for those features.

## Install on your phone

1. Put the project on a web host that serves it over HTTPS.
2. Open the app URL in your phone's browser.
3. **Android / Chrome:** open the browser menu and tap **Install app** or **Add to Home screen**.
4. **iPhone / Safari:** tap **Share**, then **Add to Home Screen**.

The app and its core files are cached for offline use after the first successful visit. Data stays in the browser on that device; it is not synced between devices.
