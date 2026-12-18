// Run: node --test supabase/functions/_shared/meta-username.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { cleanInstagramUsername, countClientPosts, countPostsByUsername } from "./meta-ads.ts";

const reply = (body: unknown, ok = true, status = 200) => ({ ok, status, json: async () => body });
const media = (data: unknown[], after?: string) => reply({ business_discovery: { media: { data, paging: after ? { cursors: { after } } : {} } } });
const post = (id: string, timestamp: string) => ({ id, timestamp });

test("usernames are accepted as @name or profile URL and junk is rejected", () => {
  assert.equal(cleanInstagramUsername(" @Amara.Homes "), "amara.homes");
  assert.equal(cleanInstagramUsername("https://www.instagram.com/amara_homes/?hl=en"), "amara_homes");
  assert.equal(cleanInstagramUsername("two words"), null);
  assert.equal(cleanInstagramUsername("x){id}"), null);
});

test("counts only the month's posts, follows cursors and stops once older posts appear", async () => {
  const seen: string[] = [];
  const f = async (url: string) => {
    seen.push(decodeURIComponent(url));
    return seen.length === 1
      ? media([post("1", "2027-01-02T10:00:00+0000"), post("2", "2026-12-20T10:00:00+0000")], "c1")
      : media([post("3", "2026-12-01T00:00:00+0000"), post("4", "2026-11-30T23:00:00+0000")], "c2");
  };
  assert.equal(await countPostsByUsername("t", "900", "amara", "2026-12-01", "2026-12-31", f), 2);
  assert.equal(seen.length, 2);
  assert.match(seen[1], /media\.after\(c1\)/);
});

test("missing post dates and Meta errors fail loudly instead of counting zero", async () => {
  await assert.rejects(countPostsByUsername("t", "900", "amara", "2026-12-01", "2026-12-31", async () => media([{ id: "1" }])), /no post dates/);
  await assert.rejects(
    countPostsByUsername("t", "900", "amara", "2026-12-01", "2026-12-31", async () => reply({ error: { message: "needs permission" } }, false, 403)),
    /needs permission/,
  );
});

test("the username is used only when no Instagram account is linked", async () => {
  let viewers = 0;
  const viewer = async () => { viewers++; return "900"; };
  const linked = await countClientPosts("t", { facebook_page_id: null, instagram_account_id: "5", instagram_username: "amara" }, "2026-12-01", "2026-12-31", viewer,
    async () => reply({ data: [post("a", "2026-12-05T00:00:00+0000")] }));
  assert.equal(linked.instagram, 1);
  assert.equal(viewers, 0);
  const byName = await countClientPosts("t", { facebook_page_id: null, instagram_account_id: null, instagram_username: "amara" }, "2026-12-01", "2026-12-31", viewer,
    async () => media([post("b", "2026-12-06T00:00:00+0000"), post("c", "2026-12-07T00:00:00+0000")]));
  assert.deepEqual(byName, { facebook: null, instagram: 2, total: 2 });
  assert.equal(viewers, 1);
});
