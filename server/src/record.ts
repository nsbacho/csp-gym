// One learner's progress record. Cloudflare keeps each record in a small database of its own, so records never mix.
import { type Item, KIND_SINCE, mergeItems, SYNC_FORMAT, type SyncReply, type SyncRequest } from "../../src/merge";
import type { Opinion } from "../../src/opinions";
import type { Attempt, Flag } from "../../src/progress";

/** The part of Cloudflare's storage that a record uses. */
export interface Storage {
  sql: { exec: (query: string, ...values: (string | number)[]) => { toArray: () => Record<string, unknown>[] } };
  transactionSync: <T>(work: () => T) => T;
}

export class ProgressRecord {
  private readonly storage: Storage;

  constructor(state: { storage: Storage }) {
    this.storage = state.storage;
    this.storage.sql.exec("CREATE TABLE IF NOT EXISTS items (kind TEXT, id TEXT, rev INTEGER, body TEXT, PRIMARY KEY (kind, id))");
    this.storage.sql.exec("CREATE INDEX IF NOT EXISTS by_rev ON items (rev)");
  }

  /** Merges what a device sent, and returns everything that the device doesn't have yet. */
  sync({ since, items, format = 1 }: SyncRequest): Pick<SyncReply, "rev" | "items" | "format"> {
    const { sql } = this.storage;
    return this.storage.transactionSync(() => {
      const before = Number(sql.exec("SELECT COALESCE(MAX(rev), 0) AS rev FROM items").toArray()[0]!.rev);
      const next = before + 1;
      let changed = false;
      for (const item of items) {
        const old = sql.exec("SELECT body FROM items WHERE kind = ? AND id = ?", item.kind, item.id).toArray()[0]?.body as string | undefined;
        const merged = old === undefined ? item : mergeItems({ ...item, body: JSON.parse(old) } as Item, item);
        const body = JSON.stringify(merged.body);
        if (body === old) continue;
        sql.exec("INSERT OR REPLACE INTO items (kind, id, rev, body) VALUES (?, ?, ?, ?)", item.kind, item.id, next, body);
        changed = true;
      }
      const newer = sql.exec("SELECT kind, id, body FROM items WHERE rev > ? ORDER BY rev", since).toArray();
      const known = newer.filter(({ kind }) => format >= KIND_SINCE[kind as Item["kind"]]);
      return {
        rev: changed ? next : before, items: known.map(({ kind, id, body }) => ({ kind, id, body: JSON.parse(body as string) }) as Item),
        ...(format > 1 && { format: Math.min(format, SYNC_FORMAT) }),
      };
    });
  }

  /** The flags that no device has removed, oldest first. Changes nothing. */
  flags(): Flag[] {
    const bodies = this.storage.sql.exec("SELECT body FROM items WHERE kind = 'flag'").toArray().map(({ body }) => JSON.parse(body as string) as Flag | { removed: true });
    return bodies.filter((body): body is Flag => !("removed" in body)).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  }

  /** What the learner thinks of the questions, oldest first. Changes nothing. */
  opinions(): Opinion[] {
    const bodies = this.storage.sql.exec("SELECT body FROM items WHERE kind = 'opinion'").toArray().map(({ body }) => JSON.parse(body as string) as Opinion);
    return bodies.sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  }

  /** What the owner may see of a person who shares their results: how each question went, and nothing that the person wrote. Changes nothing. */
  results(): Attempt[] {
    const attempts = this.storage.sql.exec("SELECT body FROM items WHERE kind = 'attempt'").toArray().map(({ body }) => JSON.parse(body as string) as Attempt);
    return attempts.sort((a, b) => Date.parse(a.submittedAt) - Date.parse(b.submittedAt)).map(({ id, exerciseId, part, submittedAt, review, checking, session, seconds, answers, ratings }) => ({
      id, exerciseId, part, submittedAt, ...(review && { review }), ...(checking && { checking }), ...(session && { session }), ...(seconds !== undefined && { seconds }), ratings,
      answers: Object.fromEntries(Object.entries(answers).filter(([, answer]) => answer.kind === "choice")),
    }));
  }

  async fetch(request: Request): Promise<Response> {
    if (new URL(request.url).pathname === "/results") return Response.json({ attempts: this.results() });
    if (request.method === "GET") return Response.json({ flags: this.flags(), opinions: this.opinions() });
    return Response.json(this.sync(await request.json() as SyncRequest));
  }
}
