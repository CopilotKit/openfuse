import type { TestContext } from "node:test";
import { createStore, type Store } from "../../apps/server/src/db.ts";

// Every `createStore()` boots its own in-memory PGlite, about 200MB of WASM Postgres
// that the OS does not get back for the life of the process. A store per test pushed
// files like search.test.ts past the sandbox's ~2.6GB memory guard, which killed the
// process after all its tests had passed. Tests now borrow a store from a small pool
// and hand it back empty, so a file holds two instances however many tests it has.
const pooled: Store[] = [];

/** A store for this test alone: empty on arrival, cleared again when it is reused. */
export async function testStore(t: TestContext): Promise<Store> {
  const store = pooled.pop() ?? (await createStore());
  await store.clear();
  t.after(() => {
    pooled.push(store);
  });
  return store;
}
