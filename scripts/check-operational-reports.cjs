// Render the normal report components against event fixtures; no database access.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const assert = require("node:assert/strict");
const ts = require("../club-console/node_modules/typescript");
const React = require("../club-console/node_modules/react");
const server = require("../club-console/node_modules/react-dom/server");
const jsx = require("../club-console/node_modules/react/jsx-runtime");
const root = path.join(__dirname, "..");
class ReportDate extends Date {
  constructor(...args) { super(...(args.length ? args : ["2026-12-16T12:00:00+08:00"])); }
  static now() { return new Date("2026-12-16T12:00:00+08:00").valueOf(); }
}
const dates = Array.from({ length: 60 }, (_, i) => String(2022 + Math.floor(i / 12)) + "-" + String(i % 12 + 1).padStart(2, "0") + "-15");
const events = dates.map((date, i) => ({ id: "H22-QA-" + i, name: "Generated historical event", category: "Academic", date,
  targetParticipants: 20, actualAttendance: i % 3 ? 10 : undefined, isSynthetic: true,
  historyIssues: [{ status: "resolved" }], historyTransactions: [{}, {}],
  review: { status: "approved" }, status: "auto" }));
function compile(relative, requireModule) {
  const mod = { exports: {} };
  const context = { module: mod, exports: mod.exports, Date: ReportDate, Map, Set, Math, Number, parseInt, require: requireModule };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.join(root, relative), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true }
  }).outputText, context, { filename: relative });
  return mod.exports;
}
function render(app, { period = "all", metric = "events", data = events } = {}) {
  let bars = [], kpis = [];
  // Supply the selected controls while retaining all component calculation/render logic.
  const react = { ...React, useState: initial => {
    const value = typeof initial === "function" ? initial() : initial;
    return [value === "all" ? period : value === "events" ? metric : value, () => {}];
  }, useMemo: calculate => calculate() };
  const charts = { BarChart: props => { bars = props.data; return null; },
    ExecKpiCard: props => { kpis.push(props); return null; }, ExecutiveBanner: () => null, ExecDonutBreakdown: () => null };
  const summary = compile(app + "/components/GeneratedHistorySummary.tsx", name => {
    if (name === "react/jsx-runtime") return jsx;
    throw new Error("Unexpected summary import: " + name);
  });
  const view = compile(app + (app === "club-console" ? "/components/views/ReportsView.tsx" : "/components/registrar/RegistrarReportsView.tsx"), name => {
    if (name === "react") return react;
    if (name === "react/jsx-runtime") return jsx;
    if (name === "@/components/Charts") return charts;
    if (name === "@/components/GeneratedHistorySummary") return summary;
    if (name === "@/lib/utils") return { reviewOf: event => event.review || { status: "draft" } };
    // Reintroducing the sample-source wrapper must fail this normal-view test.
    throw new Error("Unexpected report import: " + name);
  });
  const props = app === "club-console" ? { club: { events: data, members: [], account: { application: { clubName: "QA" } } } } :
    { state: { eventApps: data.map(event => ({ ...event, status: "approved", clubId: "C", target: event.targetParticipants })), clubs: [], applications: [] } };
  const html = server.renderToStaticMarkup(Object.values(view)[0](props));
  assert.doesNotMatch(html, /<button[^>]*>\s*(?:Sample|Live data|Use sample)/i);
  return { bars, kpis, html };
}
const total = bars => bars.reduce((sum, bar) => sum + bar.value, 0);
for (const app of ["club-console", "registrar-console"]) {
  const normal = render(app);
  assert.equal(normal.bars.length, 5, app + " should group a five-year normal report by year");
  assert.equal(normal.bars[0].label, "2022");
  assert.equal(normal.bars[4].label, "2026");
  assert.equal(total(normal.bars), 60);
  assert.equal(normal.kpis.find(kpi => kpi.label === "Recorded issues").value, 60);
  assert.equal(normal.kpis.find(kpi => kpi.label === "Workflow transactions").value, 120);
  assert.match(normal.html, /fictional 2022–2026 records/);
  assert.equal(total(render(app, { metric: "attendance" }).bars), 400);
  assert.equal(total(render(app, { metric: "targets" }).bars), 1200);
  assert.equal(render(app, { period: "6" }).bars.length, 6);
  assert.equal(render(app, { period: "12", data: [] }).bars.length, 12);
  assert.ok(render(app, { period: "12", data: [] }).bars.every(bar => bar.value === 0));
  const gapData = [events[48], events[53]]; // Jan/Jun 2026: four empty intervening months.
  const gap = render(app, { period: "12", data: gapData });
  assert.equal(gap.bars.length, 12);
  assert.equal(total(gap.bars), 2);
  assert.equal(gap.bars.find(bar => bar.label === "Feb 2026").value, 0);
  const recordedZero = render(app, { data: [{ ...events[59], actualAttendance: 0 }] });
  assert.equal(recordedZero.kpis.find(kpi => kpi.label === "Recorded attendance").value, "0");
  const missingAttendance = render(app, { data: [{ ...events[59], actualAttendance: undefined }] });
  assert.equal(missingAttendance.kpis.find(kpi => kpi.label === "Recorded attendance").value, "Not recorded");
  console.log("PASS: " + app + " normal history, annual grouping, actual/target separation, issue/workflow totals, short/empty/gapped periods, and missing attendance.");
}
