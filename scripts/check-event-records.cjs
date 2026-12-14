const fs=require("node:fs"),vm=require("node:vm"),assert=require("node:assert/strict"),ts=require("../club-console/node_modules/typescript");
const owner="qa@example.test";
const original={id:"EVT-QA",club_email:owner,name:"Approved fair",category:"Academic",description:"Reviewed",event_date:"2027-01-12",start_time:"09:00",end_time:"12:00",venue:"Hall A",target_participants:20,status:"auto",review_status:"approved",review_note:"Approved",data:{photos:["data:image/png;base64,old"],collaborators:[],externalPartners:[]}};
async function suite(app){
 let existing=[original],lookupError=null,writes=0,deliveries=0,lookups=0,lastOwner;
 const db={from:()=>({select:()=>({eq:(_column,value)=>{lastOwner=value;return {in:async(_column,ids)=>{lookups++;return {data:existing.filter(row=>row.club_email===value&&ids.includes(row.id)),error:lookupError}}}}}),upsert:async()=>{writes++;return {error:null}}})};
 const context={exports:{},Request,Response,URL,process:{env:{NEXT_PUBLIC_SUPABASE_URL:"https://example.test",SUPABASE_SERVICE_ROLE_KEY:"test-only"}},require:name=>name==="@supabase/supabase-js"?{createClient:()=>db}:name==="./email"?{scheduleDelivery:()=>deliveries++}:(()=>{throw Error(name)})()};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync(__dirname+"/../"+app+"/lib/mailRecords.ts","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,context);
 async function run(row,status,staff=false){const before=writes;const r=await context.exports.writeRecords(new Request("https://example.test/api/records/club_events",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify([row])}),"club_events",staff?undefined:owner);assert.equal(r.status,status);assert.equal(writes-before,status===204?1:0);}
 await run(original,204);assert.equal(lastOwner,owner);
 for(const change of [{name:"Unreviewed title"},{venue:"Hall B"},{event_date:"2027-01-13"},{target_participants:0},{data:{...original.data,photos:["new photo"]}},{data:{...original.data,collaborators:[{clubId:"CLB-2",clubName:"Other"}]}},{data:{...original.data,externalPartners:["New partner"]}}])await run({...original,...change},403);
 await run({...original,name:"New draft",review_status:"draft",review_note:""},204);
 await run({...original,name:"Resubmitted",review_status:"pending",review_note:""},204);
 await run({...original,name:"Staff-approved change"},204,true);
 await run({...original,data:{...original.data,name:"Ignored mirrored title",targetParticipants:-1}},204);
 for(const invalid of [-1,1.5,"20",2147483648,9007199254740992])await run({...original,target_participants:invalid,review_status:"draft"},400);
 await run({...original,target_participants:2147483647,review_status:"draft"},204);
 await run({...original,target_participants:0,review_status:"draft"},204);
 await run({...original,target_participants:null,review_status:"draft"},204);
 await run({...original,data:{photos:"not-an-array"},review_status:"draft"},400);
 const before=lookups;await run({...original,club_email:"other@example.test"},403);assert.equal(lookups,before);
 existing=[];await run(original,403);await run({...original,review_status:"draft",review_note:""},204);
 lookupError={message:"offline"};await run({...original,review_status:"draft"},503);
 assert.equal(deliveries,writes);
 console.log("PASS: "+app+" guards reviewed material, JSON photos/partners, counts, ownership, new approvals and lookup failures; staff decisions and draft/pending saves remain allowed.");
}
(async()=>{await suite("club-console");await suite("registrar-console");})().catch(error=>{console.error(error);process.exitCode=1});
