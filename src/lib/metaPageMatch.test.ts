// Run: node --test src/lib/metaPageMatch.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { nameScore, nameTokens, suggestPages } from "./metaPageMatch.ts";

const client = (id: string, displayName: string, name = displayName) => ({ id, name, displayName });
const page = (pageId: string, name: string) => ({ pageId, name });

test("tokens ignore case, punctuation, accents and filler words", () => {
  assert.deepEqual(nameTokens("Café  Mojo (Official) Pvt. Ltd."), ["cafe", "mojo"]);
});

test("same words in any case/punctuation score 1", () => {
  assert.equal(nameScore("Akhiya Infra", "AKHIYA  infra!"), 1);
});

test("one name inside the other is a strong match; unrelated names score 0", () => {
  assert.ok(nameScore("Amara Deevyashakti", "Amara Deevyashakti Homes") >= 0.8);
  assert.equal(nameScore("Akhiya Infra", "Pacific Paper Cup"), 0);
});

test("a single shared generic word is only a weak match", () => {
  assert.ok(nameScore("Kapill Business Park", "Reliance Business Hub") < 0.5);
});

test("each client gets its best Page and strong/possible levels are set", () => {
  const s = suggestPages(
    [client("c1", "Akhiya Infra"), client("c2", "Terra Bloom"), client("c3", "Hiro Hyd")],
    [page("p1", "Akhiya Infra Official"), page("p2", "DM Terra Bloom Residences"), page("p9", "Unrelated Cafe")],
  );
  assert.equal(s.get("c1")?.pageId, "p1");
  assert.equal(s.get("c1")?.level, "strong");
  assert.equal(s.get("c2")?.pageId, "p2");
  assert.equal(s.has("c3"), false);
});

test("a Page is suggested to only one client: the better match wins", () => {
  const s = suggestPages(
    [client("a", "Terra Bloom Residences"), client("b", "Terra Bloom")],
    [page("p", "Terra Bloom")],
  );
  assert.equal(s.get("b")?.pageId, "p");
  assert.equal(s.has("a"), false);
});

test("matches on the internal name when the display name differs", () => {
  const s = suggestPages([client("c", "Pacific", "Pacific Paper Cup")], [page("p", "Pacific Paper Cup")]);
  assert.equal(s.get("c")?.pageId, "p");
});
