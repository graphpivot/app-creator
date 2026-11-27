import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {BROWSERS,dirs,exists,mkdir,read,sleep,write,validatePlan,sha} from './shared.ts';
import type {SandboxState} from './sandbox-status.ts';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const input=path.resolve(process.env.HAF_QUEUE_IN||path.join(root,'data/queue-in'));
const out=path.resolve(process.env.HAF_QUEUE_OUT||path.join(root,'data/queue-out'));
mkdir(input);mkdir(out);
let stopping=false,active:ReturnType<typeof spawn>|null=null;
let state:SandboxState='starting',detail='Chromium-Sandbox wird geprüft.';
function publish(){try{write(path.join(out,'heartbeat.json'),{at:Date.now(),state,sandbox_verified:state==='ready',detail});}catch(e){console.error('Heartbeat konnte nicht geschrieben werden:',String(e).slice(0,200));}}
function kill(child:ReturnType<typeof spawn>){try{if(child.pid&&process.platform==='linux')process.kill(-child.pid,'SIGKILL');else child.kill('SIGKILL');}catch{}}
for(const signal of ['SIGTERM','SIGINT'] as const)process.on(signal,()=>{stopping=true;if(active)kill(active);});
function scratch(){return fs.mkdtempSync(path.join(os.tmpdir(),'haf-job-'));}
async function childRun(script:string,args:string[],tmp:string,timeoutMs:number){
  const home=path.join(tmp,'home'),temp=path.join(tmp,'tmp');mkdir(home);mkdir(temp);
  const env:NodeJS.ProcessEnv={PATH:process.env.PATH,HOME:home,TMPDIR:temp,XDG_CACHE_HOME:path.join(home,'.cache'),XDG_CONFIG_HOME:path.join(home,'.config'),LANG:'C.UTF-8',PLAYWRIGHT_BROWSERS_PATH:process.env.PLAYWRIGHT_BROWSERS_PATH};
  let err='';const child=spawn(process.execPath,['--experimental-strip-types',path.join(root,'src',script),...args],{env,cwd:tmp,detached:process.platform==='linux',stdio:['ignore','ignore','pipe']});active=child;
  child.stderr?.on('data',x=>{err=(err+String(x)).slice(-2000);});
  const timeout=setTimeout(()=>kill(child),Math.max(1,timeoutMs));
  const code=await new Promise<number|null>(resolve=>{child.once('error',e=>{err=String(e);resolve(null);});child.once('close',resolve);});
  clearTimeout(timeout);kill(child);active=null;return {ok:code===0,error:err};
}
async function probe(){
  state='starting';detail='Chromium-Sandbox wird geprüft.';publish();const tmp=scratch();
  try{const r=await childRun('sandbox-probe.ts',[],tmp,45000);state=r.ok?'ready':'blocked';detail=r.ok?'Chromium-Sandbox-Selbsttest bestanden.':'Sandbox-Selbsttest fehlgeschlagen. Prüfe Runner-Logs, User Namespaces, Seccomp und AppArmor.';if(!r.ok)console.error(detail,r.error);}
  catch(e){state='blocked';detail='Sandbox-Selbsttest fehlgeschlagen. Prüfe Runner-Logs.';console.error(detail,String(e));}
  finally{fs.rmSync(tmp,{recursive:true,force:true});publish();}
  console.log('HAF Runner: '+state+' – '+detail);
}
function blocked(job:any,plan:any,reason:string){return {sha256:job.sha256,sandbox_verified:false,results:job.browsers.flatMap(b=>plan.tests.map(t=>({id:t.id,requirement:t.requirement,browser:b,status:'blocked',error:reason})))};}
async function work(id:string){
  const d=path.join(input,id),target=path.join(out,id);
  if(!exists(path.join(d,'job.json'))||exists(path.join(target,'report.json')))return;
  let job:any,plan:any;
  try{job=read(path.join(d,'job.json'));plan=validatePlan(read(path.join(d,'plan.json')));if(job.id!==id||!Array.isArray(job.browsers)||!job.browsers.length||!job.browsers.every(b=>BROWSERS.includes(b))||!Number.isFinite(job.deadline)||sha(fs.readFileSync(path.join(d,'application.html')))!==job.sha256)throw Error('Ungültiger Auftrag');}catch{return;}
  if(Date.now()>=job.deadline)return;
  if(state!=='ready'){write(path.join(target,'report.json'),blocked(job,plan,detail));return;}
  const tmp=scratch();
  try{
    const localIn=path.join(tmp,'input'),localOut=path.join(tmp,'output');mkdir(localIn);mkdir(localOut);
    for(const file of ['job.json','plan.json','application.html'])fs.copyFileSync(path.join(d,file),path.join(localIn,file));
    const r=await childRun('browser.ts',[localIn,localOut],tmp,Math.min(600000,job.deadline-Date.now()-500));
    if(!exists(path.join(d,'job.json'))||stopping)return;
    const resultFile=path.join(localOut,'report.json');
    let report:any;
    if(r.ok&&exists(resultFile)){const st=fs.lstatSync(resultFile);if(st.isFile()&&st.size<20000000)report=read(resultFile);}
    if(!report){write(path.join(target,'report.json'),blocked(job,plan,'Browser-Runner fehlgeschlagen oder Zeitlimit. '+r.error));return;}
    // If the Chromium verification failed in this job, no results can authorize a release.
    if(report.sandbox_failed===true){state='blocked';detail='Chromium-Sandbox im Testlauf fehlgeschlagen. Prüfe Runner-Logs.';publish();console.error(detail);write(path.join(target,'report.json'),blocked(job,plan,detail));return;}
    mkdir(target);
    for(const name of fs.readdirSync(localOut)){if(!/^(preview\.png|(chromium|firefox|webkit)-\d+-failure\.png)$/.test(name))continue;const f=path.join(localOut,name),st=fs.lstatSync(f);if(st.isFile()&&st.size<10000000)fs.copyFileSync(f,path.join(target,name));}
    write(path.join(target,'report.json'),{...report,sandbox_verified:true});
  }catch(e){if(exists(path.join(d,'job.json')))write(path.join(target,'report.json'),blocked(job,plan,'Runner-Auftrag fehlgeschlagen. '+String(e).slice(0,500)));}
  finally{fs.rmSync(tmp,{recursive:true,force:true});}
}
publish();const heartbeat=setInterval(publish,2000);heartbeat.unref();
await probe();let nextProbe=Date.now()+30000;
while(!stopping){for(const id of dirs(input)){if(stopping)break;try{await work(id);}catch(e){console.error(String(e).slice(0,300));}}if(!stopping&&(state as SandboxState)==='blocked'&&Date.now()>=nextProbe){await probe();nextProbe=Date.now()+30000;}await sleep(300);}
clearInterval(heartbeat);state='offline';detail='Runner beendet.';publish();
