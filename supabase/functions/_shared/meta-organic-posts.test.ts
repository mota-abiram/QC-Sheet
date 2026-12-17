// Run: node --test supabase/functions/_shared/meta-organic-posts.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { countOrganicPosts } from "./meta-ads.ts";

const reply = (body: unknown, ok = true, status = 200) => ({ ok, status, json: async () => body });

/** A fake Graph API keyed by a substring of the URL. */
const graph = (routes: Record<string, unknown>, seen: string[] = []) => async (url: string) => {
  seen.push(url);
  const key = Object.keys(routes).find((k) => url.includes(k));
  if (!key) return reply({ error: { message: `no route for ${url}` } }, false, 404);
  const r = routes[key];
  return typeof r === "function" ? (r as (u: string) => unknown)(url) as ReturnType<typeof reply> : reply(r);
};

test("counts Facebook and Instagram posts inside the month, each once", async () => {
  const f = graph({
    "/111?fields=access_token": { access_token: "PAGE_TOKEN" },
    "/111/published_posts": { data: [
      { id: "p1", created_time: "2026-12-02T10:00:00+0000" },
      { id: "p1", created_time: "2026-12-02T10:00:00+0000" }, // same post returned twice
      { id: "p2", created_time: "2026-12-31T23:00:00+0000" },
      { id: "old", created_time: "2026-11-30T23:59:59+0000" }, // neighbouring month leaks in
    ] },
    "/222/media": { data: [{ id: "i1", timestamp: "2026-12-05T08:00:00+0000" }, { id: "i2", timestamp: "2027-01-01T00:00:01+0000" }] },
  });
  const r = await countOrganicPosts("SYS", { pageId: "111", instagramId: "222" }, "2026-12-01", "2026-12-31", f);
  assert.deepEqual(r, { facebook: 2, instagram: 1, total: 3 });
});

test("follows paging and reads Page posts with the Page token, not the system token", async () => {
  const seen: string[] = [];
  const f = graph({
    "/111?fields=access_token": { access_token: "PAGE_TOKEN" },
    "/111/published_posts": (u: string) => u.includes("page=2")
      ? reply({ data: [{ id: "b", created_time: "2026-12-09T00:00:00+0000" }] })
      : reply({ data: [{ id: "a", created_time: "2026-12-08T00:00:00+0000" }], paging: { next: "https://graph.facebook.com/v21.0/111/published_posts?page=2" } }),
  }, seen);
  const r = await countOrganicPosts("SYS", { pageId: "111" }, "2026-12-01", "2026-12-31", f);
  assert.equal(r.facebook, 2);
  assert.equal(r.instagram, null);
  assert.ok(seen.find((u) => u.includes("/published_posts") && u.includes("PAGE_TOKEN")));
  assert.ok(!seen.find((u) => u.includes("/published_posts") && u.includes("SYS")));
});

test("only the linked platform is queried, and ids are reduced to digits", async () => {
  const seen: string[] = [];
  const f = graph({ "/222/media": { data: [] } }, seen);
  const r = await countOrganicPosts("SYS", { instagramId: " 222 " }, "2026-12-01", "2026-12-31", f);
  assert.deepEqual(r, { facebook: null, instagram: 0, total: 0 });
  assert.equal(seen.length, 1);
});

test("a Graph error says which call failed and never echoes the token", async () => {
  const f = graph({ "/111?fields=access_token": { error: { message: "(#10) Application does not have permission" } } });
  const f2 = async (u: string) => ({ ...(await f(u)), ok: false, status: 403 });
  await assert.rejects(
    () => countOrganicPosts("SECRET_TOKEN_VALUE", { pageId: "111" }, "2026-12-01", "2026-12-31", f2),
    (e: Error) => /Facebook Page lookup failed \(403\)/.test(e.message) && !e.message.includes("SECRET_TOKEN_VALUE"),
  );
});
