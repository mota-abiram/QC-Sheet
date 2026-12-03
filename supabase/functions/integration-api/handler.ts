// Routing for the read-only integration API. All database access comes in through `Db`.
import { isAuthorized } from "./auth.ts";
import { istDate, toClientList, toClientSummary, toMyWork, type ClientRow, type Content, type Day, type GaDay, type Scope, type Task } from "./map.ts";

export type Person = { id: string; full_name: string | null };
export type Db = {
  lastSync(): Promise<string | null>;
  clients(): Promise<ClientRow[]>;
  client(id: string): Promise<ClientRow | null>;
  scope(id: string, month: number, year: number): Promise<Scope | null>;
  performance(id: string, month: number, year: number): Promise<Day[]>;
  siteVisits(id: string, month: number, year: number): Promise<{ site_visits_actual: number | null }[]>;
  ga(id: string, from: string, to: string): Promise<GaDay[]>;
  content(id: string, month: number, year: number): Promise<Content[]>;
  reportUrl(id: string, month: number, year: number): Promise<string | null>;
  person(by: { id?: string; email?: string }): Promise<Person | null>;
  tasks(userId: string, date: string): Promise<Task[]>;
  clientNames(ids: string[]): Promise<Record<string, string>>;
};

export const APP_URL = "https://qc.digitalmojo.in";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
const fail = (message: string, status: number) => json({ error: message }, status);

export async function handle(request: Request, db: Db, key: string | undefined, now = new Date()): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/^.*?\/integration-api(?=\/|$)/, "");
  if (request.method !== "GET") return fail("Method not allowed", 405);

  try {
    if (path === "/health") {
      let lastSyncAt: string | null = null;
      let ok = true;
      try {
        lastSyncAt = await db.lastSync();
      } catch {
        ok = false;
      }
      return json({ ok, tool: "qc-sheet", version: "1", ...(lastSyncAt ? { lastSyncAt } : {}) });
    }

    if (!isAuthorized(request.headers.get("authorization"), key)) return fail("Unauthorized", 401);
    const q = url.searchParams;

    if (path === "/clients") {
      const query = { search: q.get("search") ?? "", page: Number(q.get("page")), pageSize: Number(q.get("pageSize")) };
      return json(toClientList(await db.clients(), query, now));
    }

    const match = path.match(/^\/clients\/([^/]+)\/summary$/);
    if (match) {
      const id = match[1];
      if (!UUID.test(id)) return fail("Not found", 404);
      const month = q.get("month") ?? istDate(now).slice(0, 7);
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return fail("month must be YYYY-MM", 400);
      const client = await db.client(id);
      if (!client) return fail("Not found", 404);

      const [year, m] = month.split("-").map(Number);
      const before = new Date(Date.UTC(year, m - 2, 1)).toISOString().slice(0, 10);
      const end = new Date(Date.UTC(year, m, 0)).toISOString().slice(0, 10);
      const [scope, performance, siteVisits, ga, content, reportUrl] = await Promise.all([
        db.scope(id, m, year),
        db.performance(id, m, year),
        db.siteVisits(id, m, year),
        db.ga(id, before, end),
        db.content(id, m, year),
        db.reportUrl(id, m, year),
      ]);
      return json(toClientSummary({ client, scope, performance, siteVisits, ga, content, reportUrl, month, now, appUrl: APP_URL }));
    }

    if (path === "/my-work") {
      const userId = q.get("userId");
      const email = q.get("email");
      if (!userId && !email) return fail("userId or email is required", 400);
      if (userId && !UUID.test(userId)) return fail("Not found", 404);
      const user = await db.person(userId ? { id: userId } : { email: email!.trim().toLowerCase() });
      if (!user && userId) return fail("Not found", 404);
      const tasks = user ? await db.tasks(user.id, istDate(now)) : [];
      const names = tasks.length ? await db.clientNames([...new Set(tasks.map((t) => t.client_id))]) : {};
      return json(toMyWork(user, tasks, names, now, APP_URL));
    }

    return fail("Not found", 404);
  } catch (error) {
    console.error("integration request failed:", path, (error as Error).message);
    return fail("Internal error", 500);
  }
}
