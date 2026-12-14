const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("../club-console/node_modules/typescript");

async function check(app) {
  let token, result = { data: null, error: null };
  const chain = { select() { return this; }, eq() { return this; }, gt() { return this; },
    async maybeSingle() { return result; } };
  const context = { exports: {}, Buffer, process: { env: {} }, require: name => {
    if (name === "server-only") return {};
    if (name.startsWith("node:")) return require(name);
    if (name === "next/headers") return { cookies: async () => ({ get: () => token ? { value: token } : undefined }) };
    if (name === "next/server") return {};
    if (name === "./supabaseAdmin") return { getSupabaseAdmin: () => ({ from: () => chain }) };
    if (name === "./mailer") return {};
    throw Error("Unexpected import " + name);
  } };
  vm.createContext(context);
  vm.runInContext(ts.transpileModule(fs.readFileSync(`${__dirname}/../${app}/lib/email.ts`, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, context);
  const { sessionEmail } = context.exports;
  assert.equal(await sessionEmail("club"), null, `${app}: no cookie is explicitly signed out`);
  token = "test-session-token";
  assert.equal(await sessionEmail("club"), null, `${app}: expired or revoked sessions return explicit null`);
  result = { data: { email: "fixture@example.invalid" }, error: null };
  assert.equal(await sessionEmail("club"), "fixture@example.invalid");
  result = { data: null, error: { message: "Database unavailable" } };
  await assert.rejects(sessionEmail("club"), /Session storage unavailable/,
    `${app}: a temporary database failure must remain distinguishable from revocation`);
}
Promise.all([check("club-console"), check("registrar-console")]).then(() => {
  console.log("PASS: missing and revoked sessions return null; valid sessions resolve and database outages stay errors in both consoles.");
}).catch(error => { console.error(error); process.exitCode = 1; });
