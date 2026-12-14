const fs = require("node:fs");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const ts = require("../club-console/node_modules/typescript");
const moduleContext = { exports: {} };
vm.runInNewContext(ts.transpileModule(fs.readFileSync(__dirname + "/../club-console/lib/eventParticipants.ts", "utf8"), {compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,moduleContext);
const parse = moduleContext.exports.parseEventParticipants;
assert.equal(parse(""), null);
assert.equal(parse("  "), null);
assert.equal(parse("0"), 0);
assert.equal(parse("45"), 45);
assert.equal(parse("1e2"), 100);
assert.equal(parse("2147483647"), 2147483647);
for(const invalid of ["-1", "2.5", "NaN", "Infinity", "2147483648", "9007199254740992"]){assert.throws(()=>parse(invalid), /whole number/);}
console.log("PASS: optional participant counts preserve zero, parse complete numeric values, and reject negative, fractional, non-finite and unsafe numbers.");
