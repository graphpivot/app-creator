import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {accessSettings,requestOrigin,validWriteOrigin} from '../src/access.ts';
import {sleep} from '../src/shared.ts';
const password='0123456789abcdef0123456789abcdef';
const domain='haf.example.invalid';
const origin='https://'+domain;
const opts={HAF_PROXY_MODE:'traefik',HAF_AUTH_USER:'admin',HAF_AUTH_PASSWORD:password};
const proxy=accessSettings(opts);
const request=(headersDistinct:Record<string,string[]>)=>({headersDistinct} as http.IncomingMessage);
test('Dokploy: no domain ENV needed, mandatory strong credentials',()=>{
  for(const invalid of [{HAF_AUTH_PASSWORD:''},{HAF_AUTH_PASSWORD:'short'},{HAF_AUTH_PASSWORD:'replace-with-a-long-password'},{HAF_AUTH_USER:'a:b'},{HAF_PROXY_MODE:'unknown'}])assert.throws(()=>accessSettings({...opts,...invalid}));
  assert.equal(proxy.enabled,true);
  assert.equal(accessSettings({...opts,HAF_REQUIRE_AUTH:'false'}).enabled,true);
  assert.equal(accessSettings({}).enabled,false);
});
test('Host parsing: dynamic domains, ports, duplicate and malformed headers, no forwarded-header trust',()=>{
  for(const h of [domain,'new.example.invalid','localhost','127.0.0.1','[::1]'])assert.equal(requestOrigin(request({host:[h]}),proxy),'https://'+h);
  assert.equal(requestOrigin(request({host:['HAF.Example.Invalid:443']}),proxy),origin);
  assert.equal(requestOrigin(request({host:[domain+':8443']}),proxy),origin+':8443');
  for(const h of ['evil.invalid@'+domain,'evil.invalid/'+domain,'evil.invalid\\'+domain,'foo..bar','-foo.bar','foo-.bar','foo_bar','foo:65536','foo:0','foo:','foo%2ebar','foo,bar','127.1','0x7f000001','[invalid]','foo?bar','foo#bar'])assert.equal(requestOrigin(request({host:[h]}),proxy),null,h);
  assert.equal(requestOrigin(request({}),proxy),null);
  assert.equal(requestOrigin(request({host:[domain,'evil.invalid']}),proxy),null);
  assert.equal(requestOrigin(request({host:[domain],'x-forwarded-host':['evil.invalid'],'x-forwarded-proto':['http'],forwarded:['host=evil.invalid;proto=http']}),proxy),origin);
  const local=accessSettings({});
  assert.equal(requestOrigin(request({host:['127.0.0.1:8765']}),local),'http://127.0.0.1:8765');
  assert.equal(requestOrigin(request({host:[domain]}),local),null);
});
test('Origin protection: no missing, null, foreign or duplicate origin in proxy mode',()=>{
  for(const o of [undefined,['null'],['http://'+domain],['https://evil.invalid'],[origin+'/'],[origin,origin]])assert.equal(validWriteOrigin(request(o?{origin:o}:{}),proxy,origin),false);
  for(const site of ['cross-site','same-site','none'])assert.equal(validWriteOrigin(request({origin:[origin],'sec-fetch-site':[site]}),proxy,origin),false);
  assert.equal(validWriteOrigin(request({origin:[origin],'sec-fetch-site':['same-origin']}),proxy,origin),true);
  assert.equal(validWriteOrigin(request({origin:[origin]}),proxy,origin),true);
  assert.equal(validWriteOrigin(request({}),accessSettings({}),origin),true);
  assert.equal(validWriteOrigin(request({'sec-fetch-site':['same-origin']}),accessSettings({}),origin),false);
});
test('Dokploy HTTP integration: auth, two domains without restart, CSRF and health',async()=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'haf-deploy-'));
  const reservation=http.createServer();reservation.listen(0,'127.0.0.1');await once(reservation,'listening');const port=(reservation.address() as any).port;await new Promise<void>(r=>reservation.close(()=>r()));
  const child=spawn(process.execPath,['--experimental-strip-types','src/server.ts'],{env:{...process.env,...opts,HAF_PUBLIC_ORIGIN:'',HAF_ALLOWED_HOSTS:'localhost',HAF_PORT:String(port),HAF_HOST:'127.0.0.1',HAF_DATA:temp,HAF_QUEUE_IN:path.join(temp,'in'),HAF_QUEUE_OUT:path.join(temp,'out'),HAF_AI_KEY:'test-private-key'},stdio:['ignore','ignore','pipe']});
  const closed=once(child,'close');let stderr='';child.stderr.on('data',x=>stderr+=x);
  const auth='Basic '+Buffer.from('admin:'+password).toString('base64');
  function call(route:string,headers:Record<string,string|string[]>={},method='GET',payload?:string){return new Promise<{status:number,headers:http.IncomingHttpHeaders,body:string}>((resolve,reject)=>{const r=http.request({hostname:'127.0.0.1',port,path:route,method,headers:{host:domain,...headers}},res=>{const chunks:Buffer[]=[];res.on('data',b=>chunks.push(b));res.on('end',()=>resolve({status:res.statusCode!,headers:res.headers,body:Buffer.concat(chunks).toString()}));});r.on('error',reject);r.end(payload);});}
  try{
    let ready=false;for(let i=0;i<100;i++){try{ready=(await call('/api/health',{host:'localhost'})).status===200;if(ready)break;}catch{}await sleep(40);}assert.ok(ready,stderr);
    const health=await call('/api/health');assert.equal(JSON.parse(health.body).version,'0.5.0');
    for(const route of ['/','/app.js','/demo.json','/api/config','/api/projects','/api/projects/fake/export']){const r=await call(route);assert.equal(r.status,401);assert.match(String(r.headers['www-authenticate']),/Basic/);}
    assert.equal((await call('/api/config',{authorization:'Basic '+Buffer.from('admin:wrong').toString('base64')})).status,401);
    const config=await call('/api/config',{authorization:auth});assert.equal(config.status,200);assert.ok(!config.body.includes(password));assert.ok(!config.body.includes('test-private-key'));
    const headers={authorization:auth,'content-type':'application/json','sec-fetch-site':'same-origin'};
    const post=(h:Record<string,string|string[]>)=>call('/api/projects',{...headers,...h},'POST',JSON.stringify({name:'Deployment demo'}));
    const ui=await call('/',{authorization:auth});assert.equal(ui.status,200);assert.equal(ui.headers['referrer-policy'],'same-origin');
    assert.equal((await post({origin})).status,200);
    const newHost='new.example.invalid', newOrigin='https://'+newHost;
    assert.equal((await call('/',{authorization:auth,host:newHost})).status,200);
    assert.equal((await post({host:newHost,origin:newOrigin})).status,200);
    assert.equal((await post({host:newHost,origin})).status,403);
    for(const bad of [{},{origin:'null'},{origin:'http://'+domain},{origin:'https://evil.invalid'},{origin,'sec-fetch-site':'same-site'},{origin:'https://evil.invalid','x-forwarded-host':'evil.invalid','x-forwarded-proto':'https'},{origin:['https://evil.invalid',origin]},{host:'evil.invalid@'+domain,origin}])assert.equal((await post(bad)).status,403,JSON.stringify(bad));
    assert.equal((await post({origin,authorization:''})).status,401);
    const list=await call('/api/projects',{authorization:auth});assert.equal(JSON.parse(list.body).length,2);
  }finally{child.kill();await closed;fs.rmSync(temp,{recursive:true,force:true});}
});
