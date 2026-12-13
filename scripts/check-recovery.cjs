const fs = require("node:fs");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const ts = require("../club-console/node_modules/typescript");
const storage = {};
storage.setItem = (key, value) => Object.defineProperty(storage, key, {
  value, enumerable: true, writable: true, configurable: true,
});
storage.getItem = key => storage[key] ?? null;
storage.removeItem = key => delete storage[key];
const context = { exports: {}, localStorage: storage,
  crypto: require("node:crypto").webcrypto, navigator: { onLine: true }, console };
vm.createContext(context);
vm.runInContext(ts.transpileModule(fs.readFileSync(__dirname + "/../club-console/lib/pendingWrites.ts", "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, context);
async function main() {
  const Queue = context.exports.PendingWrites;
  const calls = [], remote = new Map();
  let fail = true;
  let queue = new Queue("test:", async item => {
    calls.push(item.after.id);
    remote.set(item.after.id, item.after);
    if (fail) { fail = false; throw Error("Response lost after server committed"); }
  });
  queue.add({ before: null, after: { id: 1 } });
  queue.add({ before: null, after: { id: 2 } });
  await assert.rejects(queue.flush(true));
  assert.equal(queue.entries().length, 2);
  assert.equal(remote.size, 1);
  // A new instance simulates a reload with only durable storage surviving.
  queue = new Queue("test:", async item => {
    calls.push(item.after.id); remote.set(item.after.id, item.after);
  });
  await Promise.all([queue.flush(true), queue.flush(true)]);
  assert.deepEqual(calls, [1, 1, 2]);
  assert.equal(queue.entries().length, 0);
  assert.equal(remote.size, 2);
  context.navigator.onLine = false;
  queue.add({ before: null, after: { id: 3 } });
  await queue.flush(true);
  assert.equal(queue.entries().length, 1);
  context.navigator.onLine = true;
  await queue.flush(true);
  assert.equal(queue.entries().length, 0);
  storage.setItem("test:broken", "broken");
  assert.equal(queue.entries().length, 1);
  await assert.rejects(queue.flush(true));
  assert.equal(queue.entries().length, 1);
  storage.removeItem("test:broken");
  const original = storage.setItem;
  storage.setItem = () => { throw Error("Storage quota exceeded"); };
  assert.throws(() => queue.add({ before: null, after: { id: 4 } }));
  storage.setItem = original;
  // Expired and corrupted challenge metadata cannot restore a stale code step.
  context.sessionStorage = storage;
  context.exports = {};
  vm.runInContext(ts.transpileModule(fs.readFileSync(__dirname + "/../club-console/lib/challengeDraft.ts", "utf8"),
    { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, context);
  storage.setItem("draft", JSON.stringify({ email: "test@example.invalid", started: Date.now() }));
  assert.equal(context.exports.readChallengeDraft("draft").email, "test@example.invalid");
  storage.setItem("draft", JSON.stringify({ email: "test@example.invalid", started: Date.now() - 600001 }));
  assert.equal(context.exports.readChallengeDraft("draft"), null);
  storage.setItem("draft", "broken");
  assert.equal(context.exports.readChallengeDraft("draft"), null);
  console.log("PASS: lost response, reload, ordered retries, concurrent flush, offline recovery, storage failures, challenge expiry.");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
