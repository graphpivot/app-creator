import fs from 'node:fs';
import path from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
export const id=()=>randomUUID().replaceAll('-','');
export const isId=(s:unknown)=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s);
export const sha=(s:string|Buffer)=>createHash('sha256').update(s).digest('hex');
export const now=()=>new Date().toISOString();
export const exists=fs.existsSync;
export const mkdir=(p:string)=>fs.mkdirSync(p,{recursive:true});
export const readText=(p:string)=>fs.readFileSync(p,'utf8');
export const read=(p:string):any=>JSON.parse(readText(p));
export function writeText(p:string,s:string){mkdir(path.dirname(p));const tmp=p+'.'+id()+'.tmp';fs.writeFileSync(tmp,s);fs.renameSync(tmp,p);}
export const write=(p:string,o:unknown)=>writeText(p,JSON.stringify(o,null,2));
export const dirs=(p:string)=>exists(p)?fs.readdirSync(p).filter(x=>isId(x)&&fs.statSync(path.join(p,x)).isDirectory()):[];
export const sleep=(ms:number)=>new Promise<void>(r=>setTimeout(r,ms));
export class HttpError extends Error {status:number;constructor(message:string,status=400){super(message);this.status=status;}}
export function check(condition:unknown,message:string,status=400):asserts condition {if(!condition)throw new HttpError(message,status);}
export function canonical(x:any):string {if(Array.isArray(x))return '['+x.map(canonical).join(',')+']';if(x!==null&&typeof x==='object')return '{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}';return JSON.stringify(x);}
export const hashObject=(x:any)=>sha(canonical(x));
export const esc=(s:unknown)=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const BROWSERS=['chromium','firefox','webkit'];
export const ACTIONS=['click','fill','select','upload','text','contains','value','visible','count','number','download_text','download_sha256'];
const ASSERTIONS=ACTIONS.slice(4);
export function validatePlan(p:any):any {check(p&&Array.isArray(p.requirements)&&Array.isArray(p.tests)&&p.requirements.length>=1&&p.requirements.length<=100&&p.tests.length>=1&&p.tests.length<=150,'1–100 Anforderungen und 1–150 Tests erforderlich');const req=new Set<string>(),tests=new Set<string>(),covered=new Set<string>();for(const r of p.requirements){check(r&&typeof r.id==='string'&&r.id.trim()&&!req.has(r.id)&&typeof r.description==='string'&&r.description.trim(),'Ungültige Anforderung');req.add(r.id);}for(const t of p.tests){check(t&&typeof t.id==='string'&&t.id.trim()&&!tests.has(t.id)&&req.has(t.requirement)&&typeof t.name==='string','Ungültiger Test');tests.add(t.id);covered.add(t.requirement);check(t.baseline===undefined||typeof t.baseline==='boolean','Baseline muss Boolean sein');check(Array.isArray(t.steps)&&t.steps.length>=1&&t.steps.length<=30&&t.steps.some(s=>s&&ASSERTIONS.includes(s.action)),'Jeder Test benötigt mindestens eine Assertion');for(const s of t.steps){check(s&&ACTIONS.includes(s.action)&&typeof s.selector==='string'&&s.selector.length>0&&s.selector.length<=500,'Ungültige Aktion / Selektor');if(['fill','select'].includes(s.action))check(typeof s.value==='string','value erforderlich');if(s.action==='upload'){check(typeof s.filename==='string'&&/^[\w. -]{1,100}$/.test(s.filename)&&!['.','..'].includes(s.filename),'Ungültiger Dateiname');check(s.base64!==undefined?typeof s.base64==='string'&&s.base64.length<=1400000&&/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(s.base64):typeof s.content==='string'&&s.content.length<=1000000,'Ungültiger Upload');}if(['text','contains','value','download_text','download_sha256'].includes(s.action))check(typeof s.expected==='string','Text-Sollwert fehlt');if(s.action==='count')check(Number.isInteger(s.expected)&&s.expected>=0,'count erwartet Ganzzahl');if(s.action==='number')check(typeof s.expected==='number'&&Number.isFinite(s.expected)&&(s.tolerance===undefined||(Number.isFinite(s.tolerance)&&s.tolerance>=0)),'Ungültiger numerischer Sollwert');}}check(req.size===covered.size,'Nicht alle Anforderungen besitzen Tests');return p;}
