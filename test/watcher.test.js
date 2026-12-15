import assert from "node:assert/strict";
import test from "node:test";
import { createWatcher } from "../src/index.js";

function setup({ endpoints = { profile: "/api/profile" }, fetchImpl } = {}) {
  const changes = [];
  const errors = [];
  const watcher = createWatcher({
    baseUrl: "https://game.example",
    tokenStorageKey: "session-token",
    endpoints,
    storage: { getItem: (key) => key === "session-token" ? "secret-token" : null },
    fetchImpl: fetchImpl ?? (async () => ({
      ok: true,
      json: async () => ({ score: 10 }),
    })),
    onChange: (event) => changes.push(event),
    onError: (event) => errors.push(event),
  });
  return { watcher, changes, errors };
}

test("sends the configured localStorage token only to configured same-origin GET endpoints", async () => {
  let request;
  const { watcher } = setup({
    fetchImpl: async (url, options) => {
      request = { url: url.href, options };
      return { ok: true, json: async () => ({ score: 10 }) };
    },
  });

  await watcher.poll();
  assert.equal(request.url, "https://game.example/api/profile");
  assert.equal(request.options.method, "GET");
  assert.equal(request.options.headers.Authorization, "Bearer secret-token");
  assert.equal(request.options.credentials, "same-origin");
});

test("emits initial and changed snapshots, but ignores unchanged responses", async () => {
  let score = 10;
  const { watcher, changes } = setup({
    fetchImpl: async () => ({ ok: true, json: async () => ({ score }) }),
  });

  await watcher.poll();
  await watcher.poll();
  score = 11;
  await watcher.poll();

  assert.equal(changes.length, 2);
  assert.equal(changes[0].previous, undefined);
  assert.deepEqual(changes[1].previous, { score: 10 });
  assert.deepEqual(changes[1].data, { score: 11 });
  assert.deepEqual(watcher.getSnapshot("profile"), { score: 11 });
});

test("rejects cross-origin endpoints", () => {
  assert.throws(
    () => setup({ endpoints: { profile: "https://other.example/profile" } }),
    /must use the configured origin/,
  );
});

test("reports HTTP errors and rejects manual polls", async () => {
  const { watcher, errors } = setup({
    fetchImpl: async () => ({ ok: false, status: 401 }),
  });

  await assert.rejects(watcher.poll(), AggregateError);
  assert.equal(errors.length, 1);
  assert.match(errors[0].error.message, /HTTP 401/);
});

test("reports a missing configured token without making requests", async () => {
  let requests = 0;
  const errors = [];
  const watcher = createWatcher({
    baseUrl: "https://game.example",
    tokenStorageKey: "missing-token",
    endpoints: { profile: "/api/profile" },
    storage: { getItem: () => null },
    fetchImpl: async () => { requests += 1; },
    onError: (event) => errors.push(event),
  });

  await assert.rejects(watcher.poll(), /No token found/);
  assert.equal(requests, 0);
  assert.equal(errors.length, 1);
});
