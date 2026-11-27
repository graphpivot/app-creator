import fs from 'node:fs';
import path from 'node:path';
export type SandboxState = 'starting'|'ready'|'blocked'|'offline';
export type SandboxStatus = {state:SandboxState, sandbox_verified:boolean, at:number, detail:string};
export function sandboxPageVerified(text:string):boolean {
  const yes=(label:string)=>new RegExp('(?:^|\\n)\\s*'+label+'\\s+Yes(?:\\s|$)','i').test(text);
  const namespace=yes('Namespace Sandbox')||/(?:^|\n)\s*Layer 1 Sandbox\s+Namespace(?:\s|$)/i.test(text);
  return namespace&&yes('PID namespaces')&&yes('Seccomp-BPF sandbox')&& !/not adequately sandboxed/i.test(text);
}
export function runnerStatus(out:string, now=Date.now()):SandboxStatus {
  const offline:SandboxStatus={state:'offline',sandbox_verified:false,at:0,detail:'Kein aktueller Runner-Status.'};
  try {
    const f=path.join(out,'heartbeat.json'),st=fs.lstatSync(f);
    if(!st.isFile()||st.size>8192)return offline;
    const x=JSON.parse(fs.readFileSync(f,'utf8'));
    if(!Number.isFinite(x.at)||x.at>now+1000||now-x.at>15000)return offline;
    if(x.state==='ready'&&x.sandbox_verified===true)return {state:'ready',sandbox_verified:true,at:x.at,detail:'Chromium-Sandbox-Selbsttest bestanden.'};
    if(x.state==='starting'||x.state==='blocked')return {state:x.state,sandbox_verified:false,at:x.at,detail:String(x.detail||'').slice(0,1000)};
  }catch{}
  return offline;
}
