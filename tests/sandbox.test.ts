import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {sandboxPageVerified,runnerStatus} from '../src/sandbox-status.ts';
const modern='Layer 1 Sandbox\tNamespace\nPID namespaces\tYes\nNetwork namespaces\tYes\nSeccomp-BPF sandbox\tYes\nYou are adequately sandboxed.';
test('Chromium internal status requires namespace and seccomp, not launch success alone',()=>{
 assert.equal(sandboxPageVerified(modern),true);
 assert.equal(sandboxPageVerified('Namespace Sandbox\tYes\nPID namespaces\tYes\nSeccomp-BPF sandbox\tYes'),true);
 for(const bad of [modern.replace('Namespace','None'),modern.replace('PID namespaces\tYes','PID namespaces\tNo'),modern.replace('Seccomp-BPF sandbox\tYes','Seccomp-BPF sandbox\tNo'),modern.replace('adequately','not adequately'),'Browser launched','Seccomp-BPF sandbox supports TSYNC\tYes'])assert.equal(sandboxPageVerified(bad),false,bad);
});
test('Runner state fails closed for stale, missing, legacy and unverified heartbeats',()=>{
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'haf-status-')),f=path.join(tmp,'heartbeat.json'),now=100000;
 try{assert.equal(runnerStatus(tmp,now).state,'offline');
 const save=(x:unknown)=>fs.writeFileSync(f,JSON.stringify(x));
 for(const x of [{at:now},{at:now,state:'ready'},{at:now,state:'ready',sandbox_verified:false},{at:now-15001,state:'ready',sandbox_verified:true},{at:now+1001,state:'ready',sandbox_verified:true}]){save(x);assert.equal(runnerStatus(tmp,now).sandbox_verified,false);}
 save({at:now,state:'ready',sandbox_verified:true});assert.equal(runnerStatus(tmp,now).state,'ready');
 save({at:now,state:'blocked',sandbox_verified:true,detail:'No sandbox'});assert.equal(runnerStatus(tmp,now).sandbox_verified,false);assert.equal(runnerStatus(tmp,now).state,'blocked');
 save({at:now,state:'starting',sandbox_verified:false});assert.equal(runnerStatus(tmp,now).state,'starting');
 fs.writeFileSync(f,'invalid');assert.equal(runnerStatus(tmp,now).state,'offline');
 }finally{fs.rmSync(tmp,{recursive:true,force:true});}
});
test('Both deployment variants require non-root sandbox, default-deny seccomp and no network',()=>{
 const profile=JSON.parse(fs.readFileSync('security/seccomp-chromium.json','utf8'));
 assert.equal(profile.defaultAction,'SCMP_ACT_ERRNO');
 const allowed=profile.syscalls.filter(x=>x.action==='SCMP_ACT_ALLOW').flatMap(x=>x.names);
 for(const name of ['clone','setns','unshare','seccomp'])assert.ok(allowed.includes(name));
 for(const name of ['mount','bpf','ptrace','keyctl','init_module','io_uring_setup'])assert.ok(!allowed.includes(name));
 for(const file of ['compose.yaml','compose.dokploy.yaml']){const runner=fs.readFileSync(file,'utf8').split('\n  runner:\n')[1];assert.match(runner,/network_mode: none/);assert.match(runner,/user: "10001:10001"/);assert.match(runner,/seccomp=\.\/security\/seccomp-chromium\.json/);assert.match(runner,/no-new-privileges:true/);assert.match(runner,/cap_drop: \[ALL\]/);assert.match(runner,/read_only: true/);assert.doesNotMatch(runner,/HAF_CHROMIUM_SANDBOX|unconfined|privileged: true|HAF_AI_KEY/);}
});

test('Real worker refuses jobs when browser executable is unavailable', {timeout:15000}, async()=>{
 const {spawn}=await import('node:child_process');
 const {once}=await import('node:events');
 const {write,sha,sleep}=await import('../src/shared.ts');
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'haf-blocked-')),input=path.join(tmp,'in'),out=path.join(tmp,'out');
 fs.mkdirSync(input);fs.mkdirSync(out);
 const id='0123456789abcdef0123456789abcdef',d=path.join(input,id),html='<!doctype html><html><body><p id="v">42</p></body></html>';
 fs.mkdirSync(d);fs.writeFileSync(path.join(d,'application.html'),html);
 write(path.join(d,'plan.json'),{requirements:[{id:'R1',description:'Wert anzeigen'}],tests:[{id:'T1',requirement:'R1',name:'Wert',baseline:false,steps:[{action:'text',selector:'#v',expected:'42'}]}]});
 write(path.join(d,'job.json'),{id,browsers:['chromium'],sha256:sha(html),deadline:Date.now()+12000});
 const child=spawn(process.execPath,['--experimental-strip-types','src/worker.ts'],{env:{...process.env,HAF_QUEUE_IN:input,HAF_QUEUE_OUT:out,PLAYWRIGHT_BROWSERS_PATH:path.join(tmp,'no-browsers')},stdio:'ignore'});
 const closed=once(child,'close');
 try{const report=path.join(out,id,'report.json');for(let i=0;i<100&&!fs.existsSync(report);i++)await sleep(100);assert.ok(fs.existsSync(report),'No blocked report');assert.equal(runnerStatus(out).state,'blocked');const r=JSON.parse(fs.readFileSync(report,'utf8'));assert.equal(r.sandbox_verified,false);assert.equal(r.results[0].status,'blocked');}
 finally{child.kill('SIGTERM');await closed;fs.rmSync(tmp,{recursive:true,force:true});}
});
