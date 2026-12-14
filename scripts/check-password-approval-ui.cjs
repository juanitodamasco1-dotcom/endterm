const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const ts=require('../registrar-console/node_modules/typescript');
const React=require('../registrar-console/node_modules/react');
const server=require('../registrar-console/node_modules/react-dom/server');
const source=ts.transpileModule(fs.readFileSync(__dirname+'/../registrar-console/components/PasswordChangeRequest.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText;
async function mount(request){
  let now=Date.parse('2026-12-14T12:00:00Z'),index=0,tree;
  const slots=[],effects=[],timers=[],calls=[];
  let upstream=request;
  class Clock extends Date {static now(){return now;}}
  const hooks={useState(initial){const i=index++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return [slots[i],value=>{slots[i]=typeof value==='function'?value(slots[i]):value}]},useRef(initial){const i=index++;if(!(i in slots))slots[i]={current:initial};return slots[i]},useEffect(effect,deps){const i=index++;if(!(i in slots)||deps.some((v,j)=>!Object.is(v,slots[i][j]))){slots[i]=deps;effects.push(effect)}}};
  let uuid=0;
  const context={exports:{},Date:Clock,TextEncoder,AbortSignal,AbortController,setInterval:callback=>{timers.push(callback);return timers.length},clearInterval(){},window:{addEventListener(){},removeEventListener(){}},document:{visibilityState:'visible',addEventListener(){},removeEventListener(){}},crypto:{randomUUID:()=>`request-key-${++uuid}`},fetch:async(url,init)=>{calls.push(init);if(init.method==='POST'){upstream={id:'new-'+calls.length,status:'pending',expiresAt:'2026-12-15T12:00:00Z'};}return {ok:true,json:async()=>({request:upstream})}},require:name=>name==='react'?hooks:name==='react/jsx-runtime'?require('../registrar-console/node_modules/react/jsx-runtime'):name==='@/components/PasswordInput'?{PasswordInput:props=>React.createElement('input',props)}:(()=>{throw Error(name)})()};
  vm.createContext(context);vm.runInContext(source,context);
  const render=()=>{index=0;tree=context.exports.PasswordChangeRequest({onCompleted(){throw Error('Unexpected password completion')}});while(effects.length)effects.shift()();return server.renderToStaticMarkup(tree)};
  render();await new Promise(setImmediate);render();
  return {html:()=>render(),advance(ms){now+=ms;timers[0]();return render()},calls,async setRequest(value){upstream=value;timers[1]();await new Promise(setImmediate);return render()},async retryNewRequest(){const nodes=[];function visit(n){if(!n||typeof n!=='object')return;if(Array.isArray(n)){n.forEach(visit);return}nodes.push(n);visit(n.props?.children)}visit(tree);const reason=nodes.find(n=>n.type==='textarea');assert.ok(reason,'new request reason field is available');if(!reason.props.value)reason.props.onChange({target:{value:'QA account security update'}});render();const fresh=[];function walk(n){if(!n||typeof n!=='object')return;if(Array.isArray(n)){n.forEach(walk);return}fresh.push(n);walk(n.props?.children)}walk(tree);const submit=fresh.find(n=>n.type==='button'&&n.props.children==='Request Super Admin approval');await submit.props.onClick();await new Promise(setImmediate);return render()}};
}
(async()=>{
  const active=await mount({id:'active',status:'approved',expiresAt:'2026-12-14T12:00:10Z'});
  assert.match(active.html(),/id="approvedPassword"/);assert.doesNotMatch(active.html(),/id="passwordReason"/);
  const elapsed=active.advance(11000);
  assert.match(elapsed,/>expired</,'expired approval status is visible');
  assert.match(elapsed,/id="passwordReason"/,'expired approval permits a new request');
  assert.doesNotMatch(elapsed,/id="approvedPassword"|id="approvedCode"/,'expired approval cannot change password');
  assert.equal(active.calls.length,1,'local expiry does not send credentials or a new request');
  await active.retryNewRequest();assert.equal(active.calls.at(-1).method,'POST');assert.equal(JSON.parse(active.calls.at(-1).body).action,'request');
  const firstKey=active.calls.at(-1).headers['Idempotency-Key'];
  await active.setRequest({id:'new-2',status:'approved',expiresAt:'2026-12-14T12:00:30Z'});active.advance(20000);await active.retryNewRequest();assert.notEqual(active.calls.at(-1).headers['Idempotency-Key'],firstKey,'new approval request must not reuse the previous idempotency key');
  const completed=await mount({id:'complete',status:'completed',expiresAt:'2026-12-14T11:00:00Z'});
  assert.match(completed.html(),/>completed</);assert.doesNotMatch(completed.html(),/This approval has expired/);assert.match(completed.html(),/id="passwordReason"/);
  console.log('PASS: live approval permits password fields; timestamp expiry removes completion and exposes a fresh request; completed status remains completed.');
})().catch(error=>{console.error(error);process.exitCode=1});
