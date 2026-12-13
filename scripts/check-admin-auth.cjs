const fs = require("node:fs");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const ts = require("../registrar-console/node_modules/typescript");
let status = 401, otpStatus = null, wrongSite = false, unavailable = false;
let challengeCalls = 0, sessionCalls = 0, lastRequest;
const context = {
  exports: {}, console: { info() {} }, Buffer, Response, URL, AbortSignal, setTimeout,
  process: { env: { NODE_ENV: "development", JDJS_BASE_URL: "https://jdjs-edu.devctr.com" } },
  fetch: async (url, init) => {
    lastRequest = { url: String(url), init };
    if (unavailable) throw Error("Connection lost");
    return Response.json({ admin: { id: "test-admin", displayName: "Test Admin",
      role: "admin", site: wrongSite ? "equipment" : "clubs" },
      accessToken: "test-server-token", expiresIn: 3600 }, { status });
  },
  require: name => {
    if (name === "server-only") return {};
    if (name === "node:crypto") return require(name);
    if (name === "next/headers") return { cookies: async () => ({ get: () => undefined }) };
    if (name === "next/server") return { NextResponse: { json: (body, init) => {
      const result = Response.json(body, init);
      result.cookies = { set() {} };
      return result;
    } } };
    if (name === "./supabaseAdmin") return { getSupabaseAdmin: () => { sessionCalls++; return null; } };
    if (name === "./email") return { enabled: true, challenge: async () => {
      challengeCalls++;
      return otpStatus ? Response.json({ pending: otpStatus === 200 }, { status: otpStatus }) : null;
    } };
    throw Error("Unexpected dependency: " + name);
  },
};
vm.createContext(context);
vm.runInContext(ts.transpileModule(fs.readFileSync(__dirname + "/../registrar-console/lib/jdjsAuth.ts", "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, context);
async function main() {
  const signIn = context.exports.signIn;
  let result = await signIn("test@example.invalid", "  Test Password  ");
  assert.equal(result.status, 401);
  assert.equal((await result.json()).code, "SIGN_IN_FAILED");
  assert.equal(challengeCalls, 0);
  assert.equal(sessionCalls, 0);
  assert.equal(lastRequest.url, "https://jdjs-edu.devctr.com/api/connected-sites/clubs/auth");
  assert.deepEqual(JSON.parse(lastRequest.init.body), { email: "test@example.invalid", password: "  Test Password  " });
  assert.equal(lastRequest.init.headers.apikey, undefined);
  status = 403;
  result = await signIn("test@example.invalid", "  Test Password  ");
  assert.equal(result.status, 403);
  assert.equal((await result.json()).code, "SITE_ACCESS_DENIED");
  status = 200; wrongSite = true;
  assert.equal((await signIn("test@example.invalid", "  Test Password  ")).status, 503);
  assert.equal(challengeCalls, 0);
  wrongSite = false; otpStatus = 401;
  result = await signIn("test@example.invalid", "  Test Password  ", "123456");
  assert.equal(result.status, 401);
  assert.equal((await result.json()).code, "INVALID_EMAIL_CODE");
  assert.equal(sessionCalls, 0);
  otpStatus = 200;
  result = await signIn("test@example.invalid", "  Test Password  ");
  assert.equal((await result.json()).pending, true);
  assert.equal(sessionCalls, 0);
  unavailable = true;
  assert.equal((await signIn("test@example.invalid", "  Test Password  ")).status, 503);
  assert.equal(sessionCalls, 0);
  unavailable = false; otpStatus = null;
  result = await signIn("test@example.invalid", "  Test Password  ", "123456");
  assert.equal(result.status, 200);
  const body = await result.json();
  assert.equal(body.id, "test-admin");
  assert.equal(body.accessToken, undefined);
  assert.ok(body.expires > Date.now());
  console.log("PASS: JDJS credentials, assignment denial, invalid site, OTP denial, challenge delivery, outage denial, valid session; no local credential fallback.");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
