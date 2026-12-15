# parlamentum-watcher

A small browser-side polling library for watching profile data from explicitly configured Parlamentum endpoints. It reads a token from a localStorage key you name, makes same-origin `GET` requests, and calls your handlers when a response changes. Made by yours truly, ZYRO!!!!!!🥳🥳🤪🥳🤪 (with just a lil copilot🤫). Use this for whatever you need in-game just credit me somewhere maybe in the new repository for whatever your making, better yet just invite me lol and maybe I can help🤷‍♂️

## Install

```sh
npm install parlamentum-watcher
```

Or import `createWatcher` directly from `src/index.js`.

## Usage

```js
import { createWatcher } from "parlamentum-watcher";

const watcher = createWatcher({
  // Use the origin where the game API is served.
  baseUrl: window.location.origin,
  // Set this to the exact key used by your authorized game session.
  tokenStorageKey: "your-session-token-key",
  endpoints: {
    profile: "/api/profile",
    inventory: "/api/profile/inventory",
  },
  intervalMs: 10_000,
  onChange({ name, data, previous }) {
    console.log(`${name} changed`, { previous, data });
  },
  onError({ name, error }) {
    console.error(`Watcher request failed${name ? ` (${name})` : ""}`, error);
  },
});

watcher.start(); // Poll immediately, then every intervalMs.

// When your app is done watching:
watcher.stop();
```

You can also call `await watcher.poll()` for a one-off poll and `watcher.getSnapshot("profile")` to read the latest response. Repeated polls only call `onChange` when the JSON response changes. `stop()` prevents future scheduled polls; a request already in progress is allowed to finish.

## Security and scope

- The token key is explicit: the library does not search localStorage or inspect browser state to discover credentials.
- Configure only API paths you are authorized to access. Endpoints must resolve to the configured origin; external URLs are rejected.
- Requests are read-only `GET`s and use `credentials: "same-origin"`. The token is sent in the `Authorization` header and is never logged or transmitted to another origin by this library.
- Keep this code in a trusted first-party page context. Any script running on that origin may be able to read localStorage; do not install untrusted scripts or publish session tokens.
- The game’s API routes, token key, and token format may change. Set `tokenPrefix` if your session token does not use the default `Bearer ` prefix.

## Development

```sh
npm test
```
