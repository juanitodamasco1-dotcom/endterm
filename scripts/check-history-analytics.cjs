const fs=require('fs'),vm=require('vm'),assert=require('assert/strict');
const ts=require('../club-console/node_modules/typescript');
const ROOT=__dirname+'/../';
function compile(path,extra={}){const ctx={exports:{},Response,Set,Map,Number,...extra};vm.createContext(ctx);vm.runInContext(ts.transpileModule(fs.readFileSync(ROOT+path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,ctx);return ctx.exports;}
const clean=value=>JSON.parse(JSON.stringify(value));
async function main(){
for(const app of ['club-console','registrar-console']){
 const api=compile(app+'/lib/historyAnalytics.ts');const id=api.HISTORY_DATASET_ID;
 const row=extra=>({is_synthetic:true,dataset_id:id,...extra});
 const fixture={is_synthetic:true,coverage:{from:'2022-01-01',through:'2023-12-31'},club_records:[row({club_id:'A',club_name:'Alpha',category:'Academic',approved_at:'2022-01-01'}),row({club_id:'A',club_name:'Alpha',category:'Academic',approved_at:'2023-01-01'}),row({club_id:'B',club_name:'Beta',category:'Arts',approved_at:'2022-02-01'}),{club_id:'LIVE',club_name:'Private live club',category:'Secret',approved_at:'2022-01-01'}],member_records:[row({club_id:'A',email:'private@example.invalid'}),row({club_id:'A'}),row({club_id:'B'}),{club_id:'A',email:'should-not-count@example.invalid'}],events:[row({club_id:'A',event_date:'2022-01-15',status:'completed',target_participants:100,actual_attendance:75}),row({club_id:'A',event_date:'2022-02-15',status:'cancelled',target_participants:80,actual_attendance:0}),row({club_id:'B',event_date:'2022-02-20',status:'completed',target_participants:50,actual_attendance:45}),{club_id:'A',event_date:'2022-01-01',status:'completed',target_participants:9999,actual_attendance:9999},row({club_id:'UNKNOWN',event_date:'2022-01-01',target_participants:8888}),row({club_id:'A',dataset_id:'different-snapshot',event_date:'2022-01-01',actual_attendance:7777})],issues:[row({club_id:'A',reported_at:'2022-01-25',status:'resolved',resolved_at:'2022-02-03'}),row({club_id:'B',reported_at:'2022-02-12',status:'open'})],workflow_transactions:[row({club_id:'A',occurred_at:'2022-01-30',secret_payload:'must not leave snapshot'}),row({club_id:'B',occurred_at:'2022-02-12'})],audit_logs:[row({club_id:'A',created_at:'2022-01-02',details:{password:'never-export'}}),row({club_id:'A',created_at:'2022-01-03'}),row({club_id:'B',created_at:'2022-02-03'})]};
 const summary=api.summarizeHistory(fixture);const all=api.selectHistory(summary,'2022-01','2023-12');
 assert.equal(summary.clubs.length,2,'annual renewals must not duplicate clubs');assert.equal(summary.clubs.find(c=>c.id==='A').members,2);
 assert.deepEqual(clean(all.totals),{events:3,completed:2,cancelled:1,target:230,attendance:120,issues:2,resolved:1,transactions:2,logs:3,approvals:3});
 const january=api.selectHistory(summary,'2022-01','2022-01');assert.equal(january.totals.events,1);assert.equal(january.totals.issues,1);assert.equal(january.totals.resolved,0);
 const february=api.selectHistory(summary,'2022-02','2022-02');assert.equal(february.totals.resolved,1,'resolution counts in resolution month, not report month');assert.equal(february.totals.attendance,45);assert.equal(february.totals.target,130);
 const alpha=api.selectHistory(summary,'2022-01','2023-12','A');assert.equal(alpha.clubs.length,1);assert.equal(alpha.totals.events,2);assert.equal(alpha.totals.approvals,2,'annual approvals remain separate transactions');
 const arts=api.selectHistory(summary,'2022-01','2023-12','','Arts');assert.equal(arts.clubs.length,1);assert.equal(arts.totals.attendance,45);
 const mismatch=api.selectHistory(summary,'2022-01','2023-12','A','Arts');assert.equal(mismatch.clubs.length,0);assert.equal(mismatch.buckets.length,0);
 const invalid=api.selectHistory(summary,'2023-12','2022-01');assert.equal(invalid.buckets.length,0);assert.ok(Object.values(invalid.totals).every(n=>n===0));
 for(const [from,through] of [['2022-13','2023-02'],['','2023-02'],['2022-01','garbage']]){const malformed=api.selectHistory(summary,from,through);assert.equal(malformed.buckets.length,0);assert.ok(Object.values(malformed.totals).every(n=>n===0));}
 const missing=api.selectHistory(summary,'2022-01','2023-12','absent');assert.equal(missing.buckets.length,0);
 assert.throws(()=>api.summarizeHistory({...fixture,is_synthetic:false}),/labelled/);assert.throws(()=>api.summarizeHistory({...fixture,events:null}),/Invalid sample history/);assert.throws(()=>api.summarizeHistory({...fixture,coverage:{from:'not-a-date',through:'2023-12-31'}}),/Invalid history dates/);
 const serialized=JSON.stringify(summary);for(const secret of ['private@example','Private live club','never-export','secret_payload','should-not-count'])assert.ok(!serialized.includes(secret),'aggregate must exclude sensitive raw payload: '+secret);
 let allowed=false,enabled=true,failAuth=false,missingDb=false,dbError=null,data={dataset:fixture},queries=[];
 const db={from(table){queries.push(['from',table]);return {select(columns){queries.push(['select',columns]);return this},eq(column,value){queries.push(['eq',column,value]);return this},async maybeSingle(){return {data,error:dbError}}}}};
 const route=compile(app+'/app/api/history/route.ts',{require:name=>{
 if(name==='@/lib/historyAnalytics')return api;
 if(name==='@/lib/supabaseAdmin')return {getSupabaseAdmin:()=>missingDb?null:db};
 if(name==='@/lib/email')return {get enabled(){return enabled},sessionEmail:async(kind)=>{assert.equal(kind,'club');if(failAuth)throw Error('private auth details');return allowed?'test@example.invalid':null}};
 if(name==='@/lib/jdjsAuth')return {verifyAdmin:async()=>{if(failAuth)throw Error('private auth details');return allowed?{id:'admin'}:Response.json({error:'Unauthorized'},{status:401})}};
 throw Error(name)}});
 let response=await route.GET();assert.equal(response.status,401);assert.equal(queries.length,0,'unauthorized request must not query private snapshot');
 allowed=true;response=await route.GET();assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'private, no-store');const body=await response.json();assert.equal(body.id,id);assert.deepEqual(queries.filter(q=>q[0]==='eq'),[['eq','id',id]],'query must be restricted to fixed synthetic snapshot');assert.ok(!JSON.stringify(body).includes('never-export'));
 if(app==='club-console'){enabled=false;queries=[];response=await route.GET();assert.equal(response.status,401);assert.equal(queries.length,0);enabled=true;}
 data=null;response=await route.GET();assert.equal(response.status,404);data={dataset:fixture};
 dbError={message:'private SQL details'};response=await route.GET();assert.equal(response.status,503);assert.ok(!(await response.text()).includes('private SQL'));dbError=null;
 missingDb=true;response=await route.GET();assert.equal(response.status,503);missingDb=false;
 failAuth=true;response=await route.GET();assert.equal(response.status,503);assert.ok(!(await response.text()).includes('private auth'));failAuth=false;
 data={dataset:{...fixture,is_synthetic:false}};response=await route.GET();assert.equal(response.status,503,'unlabelled snapshot must fail closed');
}
console.log('PASS: both history summaries preserve monthly event/attendance/issue/renewal totals, filter by club/category/date, ignore non-synthetic rows and exclude raw private data; protected routes fail closed and query only the fixed snapshot.');
}
main().catch(error=>{console.error(error);process.exitCode=1});
