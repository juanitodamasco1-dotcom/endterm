const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const ts = require("../club-console/node_modules/typescript");
const React = require("../club-console/node_modules/react");
const jsx = require("../club-console/node_modules/react/jsx-runtime");

function harness() {
  const fixedNow = Date.now();
  const values = [], requests = [], notices = [], events = [];
  let cursor = 0, respond = async () => ({ ok: true, status: 200, json: async () => ({ pending: true }) });
  const hooks = { ...React,
    useState(initial) {
      const index = cursor++;
      if (!(index in values)) values[index] = typeof initial === "function" ? initial() : initial;
      return [values[index], next => { values[index] = typeof next === "function" ? next(values[index]) : next; }];
    }, useEffect() {},
  };
  const LoadingButton = () => null, PasswordInput = () => null;
  const context = { exports: {}, process: { env: { NEXT_PUBLIC_EMAIL_ENABLED: "true" } },
    AbortSignal, Date: { now: () => fixedNow }, Event, window: { dispatchEvent: event => events.push(event.type) },
    fetch: async (url, init) => { requests.push({ url, init }); return respond(); },
    require: name => {
      if (name === "react") return hooks;
      if (name === "react/jsx-runtime") return jsx;
      if (name === "./PasswordInput") return { PasswordInput };
      if (name === "./Loading") return { LoadingButton };
      if (name === "./ToastProvider") return { useToast: () => ({ toast: (...args) => notices.push(args) }) };
      throw Error(name);
    },
  };
  vm.createContext(context);
  vm.runInContext(ts.transpileModule(fs.readFileSync(`${__dirname}/../club-console/components/ChangePassword.tsx`, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  }).outputText, context);
  function render() { cursor = 0; return context.exports.ChangePassword({ email: "fixture@example.invalid" }); }
  function nodes(tree) {
    if (!tree || typeof tree !== "object") return [];
    if (Array.isArray(tree)) return tree.flatMap(nodes);
    return [tree, ...nodes(tree.props?.children)];
  }
  const find = predicate => nodes(render()).find(predicate);
  const field = id => find(node => node.props?.id === id);
  const set = (id, value) => field(id).props.onChange({ target: { value } });
  async function submit() {
    find(node => node.type === LoadingButton).props.onClick();
    await new Promise(resolve => setImmediate(resolve));
  }
  set("currentPassword", "current-fixture-password");
  set("changePassword", "new-fixture-password");
  set("confirmChangePassword", "new-fixture-password");
  return { requests, notices, events, field, set, submit,
    respond: fn => { respond = fn; },
    text: () => JSON.stringify(render()),
  };
}

async function main() {
  const lostSend = harness();
  lostSend.respond(async () => { throw Error("Response lost after mail delivery"); });
  await lostSend.submit();
  assert.ok(lostSend.requests[0].init.signal, "Requests must have a timeout signal");
  assert.ok(lostSend.field("changeCode"), "An ambiguous send must allow entry of an already delivered code");
  assert.equal(lostSend.field("currentPassword").props.value, "current-fixture-password");
  assert.equal(lostSend.field("changePassword").props.value, "new-fixture-password");
  assert.match(lostSend.text(), /may have been sent|may already have been sent/);

  const malformed = harness();
  malformed.respond(async () => ({ ok: true, status: 200, json: async () => { throw Error("Truncated response"); } }));
  await malformed.submit();
  assert.ok(malformed.field("changeCode"), "An unreadable success response must be treated as ambiguous delivery");

  const rejected = harness();
  rejected.respond(async () => ({ ok: false, status: 401, json: async () => ({ error: "Invalid credentials." }) }));
  await rejected.submit();
  assert.equal(rejected.field("changeCode"), undefined, "A definite wrong-current-password response must not claim code delivery");

  const limited = harness();
  limited.respond(async () => ({ ok: false, status: 429, json: async () => ({ error: "Wait before requesting another code." }) }));
  await limited.submit();
  assert.ok(limited.field("changeCode"), "Rate limiting must still allow entry of a previously delivered code");
  assert.match(limited.text(), /60s/);

  const completion = harness();
  await completion.submit();
  assert.match(completion.text(), /60s/, "Successful sends must use the actual server resend limit");
  completion.set("changeCode", "123456");
  completion.respond(async () => { throw Error("Completion response lost"); });
  await completion.submit();
  assert.equal(completion.field("changeCode").props.value, "123456", "Preserve exact-retry inputs after ambiguous completion");
  completion.respond(async () => ({ ok: true, status: 200, json: async () => ({ reset: true }) }));
  await completion.submit();
  assert.equal(completion.field("currentPassword").props.value, "");
  assert.equal(completion.field("changePassword").props.value, "");
  assert.deepEqual(completion.events, ["club-session-ended"]);
  console.log("PASS: change-password send timeout, ambiguous delivery, rate limiting, definitive credential rejection and exact completion retry.");
}
main().catch(error => { console.error(error); process.exitCode = 1; });
