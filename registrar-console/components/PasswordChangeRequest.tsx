"use client";
import { useEffect, useRef, useState } from "react";
import { PasswordInput } from "@/components/PasswordInput";

type ChangeRequest = {id:string;status:string;expiresAt?:string;reason?:string;decisionReason?:string};
export function PasswordChangeRequest({onCompleted}:{onCompleted:()=>void}) {
  const [now,setNow]=useState(()=>Date.now());
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return ()=>clearInterval(timer);},[]);
  const [current,setCurrent]=useState<ChangeRequest|null>(null);
  const [reason,setReason]=useState("");
  const [password,setPassword]=useState("");
  const [confirm,setConfirm]=useState("");
  const [code,setCode]=useState("");
  const [sent,setSent]=useState(false);
  const [resendAt,setResendAt]=useState(0);
  const [busy,setBusy]=useState(false);
  const [activeAction,setActiveAction]=useState<string|null>(null);
  const [message,setMessage]=useState("");
  const requestKey=useRef("");
  const requestScope=useRef<string|null>(null);
  const completionKey=useRef("");
  const lock=useRef(false);
  const actionVersion=useRef(0);
  const completing=useRef(false);
  const [checking,setChecking]=useState(false);
  const [lastChecked,setLastChecked]=useState("");
  async function call(body?:unknown,key?:string,signal?:AbortSignal) {
    const timeout=AbortSignal.timeout(30000);
    const response=await fetch("/api/auth/password-change",{method:body?"POST":"GET",cache:"no-store",signal:signal?AbortSignal.any([signal,timeout]):timeout,
      headers:body?{"Content-Type":"application/json",...(key?{"Idempotency-Key":key}:{})}:undefined,
      ...(body?{body:JSON.stringify(body)}:{})});
    const data=await response.json();
    if(!response.ok) { throw Object.assign(new Error(data.error||"Request unavailable."),{retryAfter:response.status===429?60:0}); }
    return data;
  }
  useEffect(()=>{
    const controller=new AbortController();let inFlight=false;
    async function check(){
      if(inFlight||lock.current||completing.current||document.visibilityState!=="visible")return;
      inFlight=true;const version=actionVersion.current;setChecking(true);
      try{
        const data=await call(undefined,undefined,controller.signal);
        if(!controller.signal.aborted&&!lock.current&&version===actionVersion.current){setCurrent(data.request);setLastChecked(new Date().toLocaleTimeString());}
      }catch(error){if(!controller.signal.aborted&&!lock.current&&version===actionVersion.current)setMessage(error instanceof Error?error.message:"Unable to check approval status.");}
      finally{inFlight=false;if(!controller.signal.aborted)setChecking(false);}
    }
    void check();const timer=setInterval(()=>void check(),15000);
    window.addEventListener("focus",check);document.addEventListener("visibilitychange",check);
    return()=>{controller.abort();clearInterval(timer);window.removeEventListener("focus",check);document.removeEventListener("visibilitychange",check);};
  },[]);
  const timedOut=!!current && ["approved","pending"].includes(current.status) && Date.parse(current.expiresAt||"")<=now;
  const status=timedOut?"expired":current?.status;
  const approved=status==="approved" && Date.parse(current?.expiresAt||"")>now;
  const remaining=Math.max(0,Math.ceil((resendAt-now)/1000));
  const passwordProblems=[password.length<12?"12 characters":null,!/[A-Z]/.test(password)?"uppercase letter":null,!/[a-z]/.test(password)?"lowercase letter":null,!/[0-9]/.test(password)?"number":null,!/[^A-Za-z0-9\s]/.test(password)?"symbol (such as ! or @)":null,new TextEncoder().encode(password).length>72?"maximum 72 UTF-8 bytes":null].filter(Boolean);
  async function run(action:"status"|"request"|"code"|"complete"){
    if(lock.current)return;
    if(action==="code" && remaining>0)return;
    if((action==="code"||action==="complete") && (current?.status!=="approved" || !(Date.parse(current.expiresAt||"")>Date.now()))){setMessage("A current approval is required. Check approval status or request a new approval.");return;}
    if(action==="complete" && passwordProblems.length){setMessage("Password needs: "+passwordProblems.join(", ")+".");return;}
    if(action==="complete" && password!==confirm){setMessage("Passwords must match.");return;}
    if(action==="request"&&!reason.trim()){setMessage("Enter a request reason.");return;}
    actionVersion.current++;lock.current=true;setBusy(true);setActiveAction(action);setMessage("");
    try{
      if(action==="status"){const data=await call();setCurrent(data.request);setLastChecked(new Date().toLocaleTimeString());setMessage(data.request?"Approval status updated.":"No active request was found in JDJS.");}
      if(action==="request"){
        const scope=current?.id||"new";
        if(requestScope.current!==scope){requestScope.current=scope;requestKey.current="";}
        requestKey.current ||= crypto.randomUUID();
        const data=await call({action,reason},requestKey.current);setCurrent(data.request);
        setMessage("Request recorded in JDJS. Wait for your JDJS Super Admin to approve it.");
      }
      if(action==="code"){
        await call({action,id:current!.id});setResendAt(Date.now()+30000);setSent(true);setMessage("Code sent to your JDJS account email. Check inbox and spam.");
      }
      if(action==="complete"){
        completing.current=true;
        completionKey.current ||= crypto.randomUUID();
        await call({action,id:current!.id,password,code},completionKey.current);
        setPassword("");setConfirm("");setCode("");onCompleted();
      }
    }catch(error){if(error && typeof error==="object" && "retryAfter" in error && typeof error.retryAfter==="number" && error.retryAfter>0)setResendAt(Date.now()+error.retryAfter*1000);setMessage((error instanceof Error?error.message:"Connection interrupted.")+" If the response was lost, retry with exactly the same entries.");}
    finally{lock.current=false;setBusy(false);setActiveAction(null);}
  }
  return <section className="card settings-password">
    <span className="settings-eyebrow">SECURITY</span><h2>Change Password</h2><p>Protect your JDJS account with an approved password update.</p><hr className="security-divider"/><ol className="password-steps" aria-label="Password change steps"><li className={current?"done":"active"}>Request</li><li className={approved?"done":status==="pending"?"active":""}>Approval</li><li className={approved?"active":""}>New password</li><li className={sent?"done":""}>Email code</li></ol>
    <p className={status==="pending"?"approval-warning":""}>Your JDJS Super Admin must approve the request before you can change your password.</p>
    <p role="status" aria-live="polite" className={message?"password-request-feedback":""}>{message}</p>
    <p>Status: <strong>{status||"No request loaded"}</strong>{current?.expiresAt&&<> · Expires {new Date(current.expiresAt).toLocaleString()}</>}</p>
    {current?.decisionReason&&<p>Decision: {current.decisionReason}</p>}
    {timedOut&&<p className="approval-warning" role="status">This approval has expired. Request a new Super Admin approval before sending another verification code or changing your password.</p>}
    <div className="approval-refresh-row"><button className="btn small" disabled={busy||checking} onClick={()=>void run("status")}>{checking?"Checking approval...":"Check now"}</button><span role="status">Auto-refreshes every 15 seconds{lastChecked?" · Checked "+lastChecked:""}</span></div>
    {(!current||["rejected","expired","completed"].includes(status||""))&&<div className="field" style={{marginTop:16}}>
      <label htmlFor="passwordReason">Reason for requesting a change</label>
      <textarea id="passwordReason" maxLength={1000} value={reason} onChange={e=>{setReason(e.target.value);requestKey.current="";}} disabled={busy}/>
      <div className="password-request-actions">
        <button className="btn primary" aria-busy={activeAction==="request"} disabled={busy||!reason.trim()} onClick={()=>void run("request")}>Request Super Admin approval</button>
        {activeAction==="request"&&<span role="status" aria-live="polite" className="password-request-progress"><span className="password-request-spinner" aria-hidden="true"/>Requesting approval...</span>}
      </div>
    </div>}
    {status==="pending"&&<p>Approval is pending. Password changes are locked.</p>}
    {approved&&<>
      <p>Approval received. Verify your JDJS inbox before completing the change.</p>
      <div className={"password-rule-panel "+(passwordProblems.length?"needs-attention":"requirements-met")} role="note"><strong>Required password rules</strong><p>At least 12 characters with uppercase, lowercase, a number and a symbol. Maximum 72 UTF-8 bytes.</p><p>Passwords and codes are never saved in recovery drafts.</p></div>
      <div className="password-fields-grid"><div className="field"><label htmlFor="approvedPassword">New password</label>
        <PasswordInput id="approvedPassword" autoComplete="new-password" value={password} disabled={busy} onChange={e=>setPassword(e.target.value)}/></div>
      <div className="field"><label htmlFor="approvedConfirm">Confirm new password</label>
        <PasswordInput id="approvedConfirm" autoComplete="new-password" value={confirm} disabled={busy} onChange={e=>setConfirm(e.target.value)}/></div></div>
      {password&&<p role="status" className={"password-requirements "+(passwordProblems.length?"needs-attention":"requirements-met")}>{passwordProblems.length?"Still needed: "+passwordProblems.join(", "):"Password meets the requirements."}</p>}
      <div className="verification-send-row"><button className="btn" disabled={busy||remaining>0} onClick={()=>void run("code")}>{remaining>0?"Resend in "+remaining+"s":sent?"Resend code":"Send verification code"}</button><span>Email verification is required before the password can change.</span></div>
      <div className="field"><label htmlFor="approvedCode">Six-digit email code</label>
        <input id="approvedCode" inputMode="numeric" autoComplete="one-time-code" value={code} maxLength={6} disabled={busy} onChange={e=>setCode(e.target.value.replace(/\D/g,""))}/></div>
      <button className="btn primary security-submit" disabled={busy||password.length<12||password!==confirm||code.length!==6}
        onClick={()=>void run("complete")}>{busy?"Working...":"Change approved password"}</button>
    </>}
  </section>;
}
