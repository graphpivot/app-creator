// Run against a locally deployed Compose stack; no KI credentials required.
import assert from 'node:assert/strict';
const base=process.env.HAF_SMOKE_URL||'http://127.0.0.1:8765';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function api(route,method='GET',body){
 const r=await fetch(base+route,{method,headers:body===undefined?{}:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(310000)});
 const value=await r.json();assert.equal(r.status,200,JSON.stringify(value));return value;
}
let health;
for(let i=0;i<90;i++){
 try{health=await api('/api/health');if(health.runner_ready===true)break;if(health.runner_state==='blocked')throw Error('Sandbox-Selbsttest blockiert');}catch(e){if(String(e).includes('Sandbox-Selbsttest blockiert'))throw e;}
 await sleep(2000);
}
assert.equal(health?.runner_ready,true,JSON.stringify(health));
assert.equal(health.runner_state,'ready');
const demo=await api('/demo.json');
let p=await api('/api/projects','POST',{name:'Docker smoke test',html:demo.html});
const u='/api/projects/'+p.meta.id;
await api(u+'/plan','PUT',demo.plan);
await api(u+'/approve','POST',{});
p=await api(u+'/run','POST',{});
const report=p.runs[0];
console.log(JSON.stringify(report,null,2));
assert.equal(report.sandbox_verified,true);
assert.deepEqual([...report.browsers].sort(),['chromium','firefox','webkit']);
assert.equal(report.results.length,demo.plan.tests.length*3);
assert.ok(report.results.every(t=>t.status==='passed'),'Browser test failure');
assert.equal(report.technical_gate,true);
console.log('Docker smoke: sandbox and browser matrix passed');
