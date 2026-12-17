// Run: node --test supabase/functions/_shared/meta-pages.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { listAllPages } from "./meta-ads.ts";

const reply = (body: unknown, ok = true, status = 200) => ({ ok, status, json: async () => body });
const graph = (routes: Record<string, unknown>, seen: string[] = []) => async (url: string) => {
  seen.push(url);
  const key = Object.keys(routes).find((k) => url.includes(k));
  if (!key) return reply({ error: { message: `no route for ${url}` } }, false, 404);
  return reply(routes[key], !(routes[key] as any)?.error, (routes[key] as any)?.error ? 403 : 200);
};

test("lists Pages with their Instagram account, merges business Pages, dedupes and sorts", async () => {
  const f = graph({
    "/me/accounts": { data: [{ id: "2", name: "Zed Homes", instagram_business_account: { id: "9001", username: "zedhomes" } }, { id: "1", name: "Alpha" }] },
    "/me/businesses": { data: [{ id: "77" }] },
    "/77/owned_pages": { data: [{ id: "1", name: "Alpha" }, { id: "3", name: "Mid Page" }] },
    "/77/client_pages": { data: [] },
  });
  const { pages, failures } = await listAllPages(["tokA"], f);
  assert.deepEqual(failures, []);
  assert.deepEqual(pages.map((p) => p.name), ["Alpha", "Mid Page", "Zed Homes"]);
  assert.deepEqual(pages.find((p) => p.pageId === "2")?.instagram, { id: "9001", username: "zedhomes" });
  assert.equal(pages.find((p) => p.pageId === "1")?.instagram, null);
});

test("a Page seen by two tokens is listed once, tagged with the first token that found it", async () => {
  const f = graph({ "/me/accounts": { data: [{ id: "5", name: "Shared" }] }, "/me/businesses": { data: [] } });
  const { pages } = await listAllPages(["t0", "t1"], f);
  assert.equal(pages.length, 1);
  assert.equal(pages[0].tokenIndex, 0);
});

test("missing business permission is not an error; a failing token is reported without blocking the rest", async () => {
  let call = 0;
  const f = async (url: string) => {
    if (url.includes("tokBAD")) return reply({ error: { message: "token expired" } }, false, 400);
    if (url.includes("/me/businesses")) return reply({ error: { message: "needs business_management" } }, false, 403);
    call++;
    return reply({ data: [{ id: "8", name: "Good Page" }] });
  };
  const { pages, failures } = await listAllPages(["tokBAD", "tokOK"], f);
  assert.equal(call, 1);
  assert.deepEqual(pages.map((p) => [p.name, p.tokenIndex]), [["Good Page", 1]]);
  assert.equal(failures.length, 1);
  assert.equal(failures[0].tokenIndex, 0);
  assert.match(failures[0].message, /token expired/);
});

test("never asks Meta for Page access tokens", async () => {
  const seen: string[] = [];
  await listAllPages(["tok"], graph({ "/me/accounts": { data: [] }, "/me/businesses": { data: [] } }, seen));
  assert.ok(seen.length > 0);
  for (const u of seen) assert.ok(!/fields=[^&]*access_token/.test(decodeURIComponent(u)), u);
});
