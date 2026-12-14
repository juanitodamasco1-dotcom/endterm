const fs=require("fs"),vm=require("vm"),assert=require("assert/strict"),ts=require("../registrar-console/node_modules/typescript");
let approval=null,verified=0,calls=[],setCookie=false;
const stored={access_token:"synthetic-token",expires_at:new Date(Date.now()+3600000).toISOString()};
const db={from:()=>({select(){return this},eq(){return this},async maybeSingle(){return {data:{...stored,password_approval:approval},error:null}},update(v){approval=v.password_approval;return {eq:async()=>({error:null})}}})};
const ctx={exports:{},Buffer,URL,Response,AbortSignal,Request,process:{env:{JDJS_BASE_URL:"https://jdjs.example.invalid"}},require:name=>{
if(name==="next/headers")return {cookies:async()=>({get:()=>({value:"opaque-cookie"})})};
if(name==="node:crypto")return require(name);
if(name==="@/lib/supabaseAdmin")return {getSupabaseAdmin:()=>db};
if(name==="@/lib/jdjsAuth")return {verifyAdmin:async()=>{verified++;return {id:"admin"}},sessionCookie:"jdjs_club_session",cookieOptions:{}};
if(name==="next/server")return {NextResponse:{json:(body,init)=>{const r=Response.json(body,init);r.cookies={set:()=>{setCookie=true}};return r}}};
throw Error(name)},fetch:async(url,init)=>{
calls.push({url:String(url),...init});
if(init.method==="GET")return Response.json({request:{id:"request-1",status:"approved",approvalCapability:"private-capability",expiresAt:new Date(Date.now()+600000).toISOString()}});
if(String(url).endsWith("/email-code"))return Response.json({sent:true});
if(String(url).endsWith("/complete"))return Response.json({id:"request-1",status:"completed",requiresSignIn:true});
return Response.json({id:"request-1",status:"pending"},{status:201});
}};
vm.createContext(ctx);vm.runInContext(ts.transpileModule(fs.readFileSync(__dirname+"/../registrar-console/app/api/auth/password-change/route.ts","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,ctx);
const post=(body,origin="https://console.example.invalid")=>ctx.exports.POST(new Request("https://console.example.invalid/api/auth/password-change",{method:"POST",headers:{"Content-Type":"application/json",Origin:origin,"Idempotency-Key":"synthetic-idempotency-key"},body:JSON.stringify(body)}));
(async()=>{
let r=await ctx.exports.GET();assert.equal(r.status,200);assert.ok(!(await r.text()).includes("private-capability"));assert.equal(approval.capability,"private-capability");
r=await post({action:"code",id:"request-1"});assert.equal(r.status,200);assert.equal(JSON.parse(calls.at(-1).body).approvalCapability,"private-capability");
const before=calls.length;r=await post({action:"complete",id:"request-1",password:"short",code:"123456"});assert.equal(r.status,400);assert.equal(calls.length,before);
const checks=verified;r=await post({action:"complete",id:"request-1",password:"Synthetic-Password-123!",code:"123456"});assert.equal(r.status,200);assert.equal(verified,checks);assert.ok(setCookie);assert.equal(calls.at(-1).headers["Idempotency-Key"],"synthetic-idempotency-key");
approval=null;r=await post({action:"code",id:"request-1"});assert.equal(r.status,409);
r=await post({action:"request",reason:"test"},"https://other.example.invalid");assert.equal(r.status,403);
console.log("PASS: capability stays server-side; email routing, password validation, exact-retry forwarding, cookie clearing, missing approval and CSRF rejection.");
})().catch(e=>{console.error(e);process.exitCode=1});
