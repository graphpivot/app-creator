import {createHash,timingSafeEqual} from 'node:crypto';
import type {IncomingMessage,ServerResponse} from 'node:http';

// In Traefik mode the public Host comes from the routed request, not an ENV
// domain or forwarded-header chain. HTTPS termination and routing are the
// ingress's responsibility. Never publish this backend port directly.
export function accessSettings(env:NodeJS.ProcessEnv){
  const mode=env.HAF_PROXY_MODE||'local';
  if(mode!=='local'&&mode!=='traefik')throw new Error('Unknown HAF_PROXY_MODE');
  const proxy=mode==='traefik';
  const required=proxy||env.HAF_REQUIRE_AUTH==='true';
  const user=env.HAF_AUTH_USER||'';
  const password=env.HAF_AUTH_PASSWORD||'';
  if(required||user||password){
    if(!user||user.includes(':')||/[\x00-\x1f\x7f]/.test(user)||password.length<24||/^(change|replace|example|dein|your)/i.test(password))throw new Error('Set HAF_AUTH_USER and a unique random HAF_AUTH_PASSWORD (at least 24 characters)');
  }
  // The optional allowlist is only for local HTTP mode. Traefik owns public routing.
  const hosts=new Set((env.HAF_ALLOWED_HOSTS||'localhost,127.0.0.1,[::1]').split(',').map(x=>x.trim().toLowerCase()).filter(Boolean));
  return {enabled:required||!!user||!!password,user,password,proxy,hosts};
}

// Validate a Host authority before constructing an origin. Reject lists,
// credentials, escapes, path fragments and ambiguous/duplicate headers.
export function requestOrigin(req:IncomingMessage,settings:ReturnType<typeof accessSettings>):string|null{
  const values=req.headersDistinct.host;
  if(values?.length!==1)return null;
  const host=values[0];
  const match=/^(\[[0-9a-fA-F:.]+\]|[a-zA-Z0-9](?:[a-zA-Z0-9.-]*[a-zA-Z0-9])?)(?::([0-9]{1,5}))?$/.exec(host);
  if(!match||host.length>260)return null;
  if(match[2]&&(Number(match[2])<1||Number(match[2])>65535))return null;
  const hostname=match[1].toLowerCase();
  if(!hostname.startsWith('[')&& (hostname.length>253||hostname.split('.').some(label=>!/^([a-z0-9]|[a-z0-9][a-z0-9-]{0,61}[a-z0-9])$/.test(label))))return null;
  try{
    const url=new URL((settings.proxy?'https://':'http://')+host);
    // Reject alternate numeric IP spellings and other URL normalizations.
    if(url.hostname!==hostname)return null;
    if(!settings.proxy&&!settings.hosts.has(hostname))return null;
    return url.origin;
  }catch{return null;}
}

export function validWriteOrigin(req:IncomingMessage,settings:ReturnType<typeof accessSettings>,expected:string):boolean{
  const origins=req.headersDistinct.origin;
  const site=req.headersDistinct['sec-fetch-site'];
  // Same-site is not sufficient: sibling subdomains are different origins.
  if(site&&(site.length!==1||site[0]!=='same-origin'))return false;
  if(!origins)return !settings.proxy&&!site; // local non-browser CLI compatibility only
  return origins.length===1&&origins[0]===expected;
}
const digest=(s:string)=>createHash('sha256').update(s).digest();
export function authorize(req:IncomingMessage,res:ServerResponse,settings:ReturnType<typeof accessSettings>){
  if(!settings.enabled)return true;
  const auth=req.headers.authorization||'';
  const match=/^Basic ([A-Za-z0-9+/]+={0,2})$/i.exec(auth);
  const decoded=match?Buffer.from(match[1],'base64').toString('utf8'):'';
  if(timingSafeEqual(digest(decoded),digest(settings.user+':'+settings.password)))return true;
  res.writeHead(401,{'WWW-Authenticate':'Basic realm="HAF", charset="UTF-8"','Content-Type':'application/json; charset=utf-8'});
  res.end(JSON.stringify({detail:'Anmeldung erforderlich'}));
  return false;
}
