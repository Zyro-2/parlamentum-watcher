function stableStringify(value) {
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(",")}]`;
  }
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

export function createWatcher({
  baseUrl = globalThis.location?.origin,
  tokenStorageKey,
  tokenPrefix = "Bearer ",
  endpoints,
  intervalMs = 5_000,
  fetchImpl = globalThis.fetch,
  storage = globalThis.localStorage,
  onChange = () => {},
  onError = () => {},
} = {}) {
  if (!baseUrl) throw new TypeError("baseUrl is required outside a browser");
  if (!tokenStorageKey) throw new TypeError("tokenStorageKey is required");
  if (!endpoints || typeof endpoints !== "object" || Object.keys(endpoints).length === 0) {
    throw new TypeError("endpoints must be a non-empty object of names to paths");
  }
  if (!Number.isFinite(intervalMs) || intervalMs < 250) {
    throw new RangeError("intervalMs must be at least 250 milliseconds");
  }
  if (typeof fetchImpl !== "function") throw new TypeError("fetch is not available");
  if (!storage || typeof storage.getItem !== "function") {
    throw new TypeError("localStorage is not available");
  }

  const rootUrl = new URL(baseUrl);
  const routes = Object.entries(endpoints).map(([name, path]) => {
    if (typeof path !== "string" || path.length === 0) {
      throw new TypeError(`Endpoint "${name}" must be a non-empty path`);
    }
    const url = new URL(path, rootUrl);
    if (url.origin !== rootUrl.origin) {
      throw new TypeError(`Endpoint "${name}" must use the configured origin`);
    }
    return { name, url };
  });

  const snapshots = new Map();
  let timer;
  let running = false;
  let currentPoll;

  async function poll() {
    if (currentPoll) return currentPoll;
    currentPoll = (async () => {
      const token = storage.getItem(tokenStorageKey);
      if (!token) {
        const error = new Error(`No token found in localStorage key "${tokenStorageKey}"`);
        onError({ name: undefined, error });
        throw error;
      }

      const errors = [];
      await Promise.all(routes.map(async ({ name, url }) => {
        try {
          const response = await fetchImpl(url, {
            method: "GET",
            headers: { Authorization: `${tokenPrefix}${token}` },
            credentials: "same-origin",
          });
          if (!response.ok) {
            throw new Error(`Request failed for "${name}" with HTTP ${response.status}`);
          }
          const data = await response.json();
          const previous = snapshots.get(name);
          if (previous === undefined || stableStringify(previous) !== stableStringify(data)) {
            const current = clone(data);
            snapshots.set(name, current);
            onChange({
              name,
              data: clone(current),
              previous: previous === undefined ? undefined : clone(previous),
            });
          }
        } catch (error) {
          errors.push({ name, error });
          onError({ name, error });
        }
      }));
      if (errors.length) {
        throw new AggregateError(errors.map(({ error }) => error), "One or more watcher requests failed");
      }
    })();

    try {
      await currentPoll;
    } finally {
      currentPoll = undefined;
    }
  }

  function scheduleNextPoll() {
    if (!running) return;
    timer = setTimeout(async () => {
      try {
        await poll();
      } catch {
        // Per-endpoint errors are reported through onError; keep scheduled polling active.
      } finally {
        scheduleNextPoll();
      }
    }, intervalMs);
  }

  return {
    poll,
    start() {
      if (running) return;
      running = true;
      void poll()
        .catch(() => {})
        .finally(scheduleNextPoll);
    },
    stop() {
      running = false;
      clearTimeout(timer);
    },
    getSnapshot(name) {
      return snapshots.has(name) ? clone(snapshots.get(name)) : undefined;
    },
  };
}
