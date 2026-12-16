const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("../club-console/node_modules/typescript");

const empty = () => ({ clubs: [], standing: {}, announcements: [] });
const fixture = { account: { application: { adviserEmail: "fixture@example.invalid" } } };
function loadStore(app, initial, emailEnabled = true) {
  const storage = {};
  storage.setItem = (key, value) => Object.defineProperty(storage, key, {
    value, enumerable: true, writable: true, configurable: true,
  });
  storage.getItem = key => storage[key] ?? null;
  storage.removeItem = key => delete storage[key];
  storage.setItem("test-store", JSON.stringify(initial));
  const metrics = { upserts: 0 };
  const channel = { on() { return this; }, subscribe() {} };
  const query = { select() { return this; }, order() { return this; },
    async range() { return { data: [], error: null }; },
    async upsert() { metrics.upserts++; return { error: null }; } };
  const client = { from: () => query, channel: () => channel };
  const imports = {
    "@/lib/pendingSnapshot": { pendingSnapshot: (before, after) => ({ before, after }) },
    "@/lib/pendingWrites": { PendingWrites: class {
      entries() { return []; } async flush() {}
    } },
    "@/lib/constants": { SESSION_KEY: "test-session", STORE_KEY: "test-store" },
    "@/lib/defaultAnnouncements": { getDefaultAnnouncements: () => [] },
    "@/lib/defaultClubs": { getDefaultClubs: () => [fixture] },
    "@/lib/supabaseClient": { getSupabaseClient: () => client },
    "@/lib/tables": {
      TABLES: { clubs: ["adviser_email"], club_members: ["id"], club_events: ["id"], announcements: ["id"] },
      fromRows: empty, toRows: db => ({
        clubs: db.clubs.map(club => ({ adviser_email: club.account.application.adviserEmail })),
        club_members: [], club_events: [], announcements: [],
      }), rowKey: () => "",
    },
  };
  const context = { exports: {}, require: name => {
    assert.ok(name in imports, "Unexpected import " + name);
    return imports[name];
  }, localStorage: storage, process: { env: { NEXT_PUBLIC_EMAIL_ENABLED: String(emailEnabled) } },
  window: { location: { pathname: "/" }, addEventListener() {}, removeEventListener() {}, dispatchEvent() {} },
  document: { visibilityState: "visible", addEventListener() {}, removeEventListener() {} },
  navigator: { onLine: true }, setInterval: () => 1, clearInterval() {},
  structuredClone, Event, console };
  vm.createContext(context);
  vm.runInContext(ts.transpileModule(fs.readFileSync(`${__dirname}/../${app}/lib/store.ts`, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, context);
  return { store: context.exports.Store, metrics };
}

async function main() {
  for (const app of ["club-console", "registrar-console"]) {
    const { store: cachedEmpty } = loadStore(app, empty());
    assert.equal(cachedEmpty.read().clubs.length, 0, `${app}: an empty cache must not resurrect demo clubs`);

    const { store: stale, metrics } = loadStore(app, { ...empty(), clubs: [fixture] });
    const unsubscribe = stale.subscribe(() => {});
    // Let the store's asynchronous background fetch finish without forcing a manual refresh.
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(stale.read().clubs.length, 0, `${app}: an authoritative empty response must remove stale clubs`);
    assert.equal(metrics.upserts, 0, `${app}: production must not reseed a deleted dataset`);
    unsubscribe();

    const { store: legacy, metrics: legacyMetrics } = loadStore(app, { ...empty(), clubs: [fixture] }, false);
    const stopLegacy = legacy.subscribe(() => {});
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(legacy.read().clubs.length, 1, `${app}: legacy demo mode retains its initial seed`);
    assert.equal(legacyMetrics.upserts, 1, `${app}: legacy demo seeding remains available`);
    stopLegacy();
  }
  console.log("PASS: empty caches stay empty and background sync removes stale records in both consoles.");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
