import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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

// Tests that check on-disk behaviour still only need an empty database, so they share one
// directory for the file. A test that restarts the store keeps its own instance.
let fileBacked: Store | undefined;

/** A shared on-disk store, empty at the start of each test. */
export async function testFileStore(): Promise<Store> {
  if (!fileBacked) {
    const directory = mkdtempSync(join(tmpdir(), "mymuse-test-store-"));
    process.once("exit", () => rmSync(directory, { recursive: true, force: true }));
    fileBacked = await createStore({ dataDir: join(directory, "db") });
  }
  await fileBacked.clear();
  return fileBacked;
}
