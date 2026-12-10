import test from "node:test";
import assert from "node:assert/strict";
import { handle, type Db } from "./handler.ts";

const KEY = "k".repeat(32);
const db = (over: Partial<Db> = {}): Db => ({
  lastSync: async () => "2026-11-11T00:00:00Z",
  clients: async () => [{ id: "11111111-1111-1111-1111-111111111111", name: "a", display_name: "A", client_type: "x" }],
  client: async (id) => (id.startsWith("1") ? { id, name: "a", display_name: "A" } : null),
  scope: async () => null, performance: async () => [], siteVisits: async () => [], ga: async () => [], content: async () => [], reportUrl: async () => null,
  person: async (by) => (by.email === "me@digitalmojo.in" ? { id: "22222222-2222-2222-2222-222222222222", full_name: "Me" } : null),
  tasks: async () => [], clientNames: async () => ({}), ...over,
});
const call = (path: string, { key = KEY, header = `Bearer ${KEY}`, method = "GET", source = db() } = {}) =>
  handle(new Request(`http://x${path}`, { method, headers: header ? { authorization: header } : {} }), source, key || undefined, new Date("2026-11-11T06:00:00Z"));

test("401 for missing, wrong, short or unset key; a user session token is not enough", async () => {
  for (const o of [{ header: "" }, { header: "Bearer eyJhbGciOi.user.token" }, { key: "", header: "Bearer " }, { key: "short", header: "Bearer short" }]) {
    assert.equal((await call("/clients", o)).status, 401);
  }
});

test("health needs no key; works with or without the function name in the path", async () => {
  for (const path of ["/health", "/integration-api/health"]) {
    assert.deepEqual(await (await call(path, { header: "" })).json(), { ok: true, tool: "qc-sheet", version: "1", lastSyncAt: "2026-11-11T00:00:00Z" });
  }
});

test("routes, bad input and unknown ids", async () => {
  assert.equal((await call("/integration-api/clients")).status, 200);
  assert.equal((await call("/clients/11111111-1111-1111-1111-111111111111/summary")).status, 200);
  assert.equal((await call("/clients/99999999-9999-9999-9999-999999999999/summary")).status, 404);
  assert.equal((await call("/clients/abc/summary")).status, 404);
  assert.equal((await call("/clients/11111111-1111-1111-1111-111111111111/summary?month=11")).status, 400);
  assert.equal((await call("/other")).status, 404);
  assert.equal((await call("/clients", { method: "POST" })).status, 405);
});

test("my work: unknown email is not linked, unknown id is 404", async () => {
  assert.equal((await (await call("/my-work?email=Me@digitalmojo.in")).json()).user.name, "Me");
  assert.equal((await (await call("/my-work?email=no@digitalmojo.in")).json()).user, null);
  assert.equal((await call("/my-work?userId=33333333-3333-3333-3333-333333333333")).status, 404);
  assert.equal((await call("/my-work")).status, 400);
});

test("database errors are not passed to the caller", async () => {
  const res = await call("/clients", { source: db({ clients: async () => { throw new Error("SECRET detail"); } }) });
  assert.equal(res.status, 500);
  assert.doesNotMatch(await res.text(), /SECRET/);
});
