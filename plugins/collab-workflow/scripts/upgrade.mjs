// Explicit project upgrade operations. No discovery, network, deletion or ledger mutation.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash,randomUUID} from 'node:crypto';
import {safe,checkProject} from './check-project.mjs';
const pkg=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const digest=b=>createHash('sha256').update(b).digest('hex');
const json=p=>JSON.parse(fs.readFileSync(p,'utf8').replace(/^\uFEFF/,''));
const bytes=v=>Buffer.from(JSON.stringify(v,null,2)+'\n');
const hash=p=>fs.existsSync(p)?digest(fs.readFileSync(p)):null;
const at=(root,rel)=>safe(root,rel);
function write(p,b){
 fs.mkdirSync(path.dirname(p),{recursive:true});
 // Complete and verify a sibling first. Interrupted temporary files are kept.
 const temp=at(path.dirname(p),path.basename(p)+'.pending-'+randomUUID());
 fs.writeFileSync(temp,b,{flag:'wx'});
 if(hash(temp)!==digest(b))throw Error('STAGED_WRITE_MISMATCH');
 fs.renameSync(temp,p);
}
function packageInfo(){
 const m=json(path.join(pkg,'package.manifest.json'));
 for(const r of m.files)if(hash(at(pkg,r.path))!==r.sha256)throw Error('PACKAGE_CHANGED '+r.path);
 return {version:m.version,hash:hash(path.join(pkg,'package.manifest.json'))};
}
function definitions(){
 const current=json(path.join(pkg,'project-release.json'));
 const versions={};
 for(const file of fs.readdirSync(path.join(pkg,'compat'))){if(!file.endsWith('.json'))continue;const rel=json(path.join(pkg,'compat',file));versions[rel.plugin_version]=rel;}
 versions[current.plugin_version]=current;
 return {current,versions};
}
function definition(version){const value=definitions().versions[version];if(!Object.hasOwn(definitions().versions,version))throw Error('UNKNOWN_VERSION');return value;}
// —— 载荷升级白名单（2026-11-13 用户裁定）——
// 只允许自动替换 runtime 可执行件与托管脚本；协议正文、schema/CONFIG 与示例不进自动替换。
const SCRIPT_ROWS=['.collab/scripts/check-project.mjs','.collab/scripts/ledger-read.mjs'];
const PAYLOAD_PREFIX='.collab/resources/runtime/';
const INSTALL_ROW='.collab/installation.json';
const PAYLOAD_LOCK='.collab/payload.lock.json';
const sourceOf=p=>p.startsWith('.collab/scripts/')?'scripts/'+p.slice('.collab/scripts/'.length):p.startsWith('.collab/resources/')?p.slice('.collab/'.length):p===PAYLOAD_LOCK?'payload.lock.json':null;
const upgradable=p=>SCRIPT_ROWS.includes(p)||p.startsWith(PAYLOAD_PREFIX)||p===PAYLOAD_LOCK;
const protocolLike=p=>p.startsWith('.collab/resources/framework/')||p.startsWith('.collab/protocol/');
// 对外暴露的范围判定（供测试与文档核对）：安装记录可替换；协议正文/账本/业务文件不可。
export const upgradeScope=p=>p===INSTALL_ROW||upgradable(p);
const versionChain=()=>Object.keys(definitions().versions).sort((a,b)=>{const pa=a.split('.').map(Number),pb=b.split('.').map(Number);for(let i=0;i<3;i++){if(pa[i]!==pb[i])return pa[i]-pb[i];}return 0;});
const previousOf=version=>{const chain=versionChain(),i=chain.indexOf(version);return i>0?chain[i-1]:null;};
const installationHash=release=>release.installation?digest(bytes(release.installation)):null;
function validateFiles(root,rows){for(const r of rows)if(hash(at(root,r.path))!==r.sha256)throw Error('LOCAL_CONFLICT '+r.path);}
function state(root){
 at(root);
 const installed=at(root,'.collab/installation.json');
 const version=fs.existsSync(installed)?json(installed).plugin_version:'0.1.0';
 const release=definition(version);
 if(version==='0.1.0'&&fs.existsSync(installed))throw Error('UNKNOWN_INSTALLATION_RECORD');
 validateFiles(root,release.files);
 if(hash(installed)!==installationHash(release))throw Error('INSTALLATION_RECORD_CHANGED');
 checkProject(root);
 return version;
}
function protectedState(root){
 const rows=[];
 for(const rel of ['.collab/project.json','.collab/hosts/policy.json','.collab/hosts/local.json','.collab/handoff.md','.collab/README.md','.collab/testing/owner.json','AGENTS.md'])rows.push({path:rel,sha256:hash(at(root,rel))});
 const ledger=json(at(root,'.collab/project.json')).ledger;
 for(const name of ['cards','receipts','members','notes','proposals','workers']){const rel=ledger.path+'/'+ledger.workspace+'/'+name+'.json';rows.push({path:rel,sha256:hash(at(root,rel))});}
 return rows;
}
export function inspect(root){
 const info=packageInfo(),from=state(root),{current}=definitions();
 if(from===info.version)return {status:'UP_TO_DATE',project:path.resolve(root),version:from};
 const chain=versionChain(),i=chain.indexOf(from),j=chain.indexOf(info.version);
 if(j-i!==1)throw Error('STEP_REQUIRED: 当前 '+from+' 需先升级到 '+(i>=0&&chain[i+1]?chain[i+1]:'（未知下一版）')+' 再升 '+info.version+'（逐版升级）');
 const changes=SCRIPT_ROWS.map(p=>({path:p,before:hash(at(root,p)),after:hash(path.join(pkg,sourceOf(p))),source:sourceOf(p)}));
 for(const row of current.files.filter(r=>upgradable(r.path)&&!SCRIPT_ROWS.includes(r.path)).sort((a,b)=>a.path.localeCompare(b.path))){
  const before=hash(at(root,row.path));
  if(before!==row.sha256)changes.push({path:row.path,before,after:row.sha256,source:sourceOf(row.path)});
 }
 changes.push({path:INSTALL_ROW,before:hash(at(root,INSTALL_ROW)),after:installationHash(current),source:null});
 const protocol_changes=current.files.filter(r=>protocolLike(r.path)&&hash(at(root,r.path))!==r.sha256).map(r=>r.path).sort();
 const plan={schema_version:1,project:path.resolve(root),from,to:info.version,package_sha256:info.hash,protected:protectedState(root),changes,protocol_changes};
 return {status:'UPGRADE_AVAILABLE',...plan,plan_id:digest(bytes(plan))};
}
function txPath(root,id){if(!/^[a-f0-9]{64}(?:-[1-9][0-9]*)?$/.test(id))throw Error('INVALID_TRANSACTION');return at(root,'.collab/artifacts/upgrades/'+id);}
function readTx(root,id){packageInfo();const dir=txPath(root,id),record=json(at(dir,'transaction.json'));
 if(record.plan.plan_id!==id.split('-')[0]||record.plan.project!==path.resolve(root)||record.plan.package_sha256!==packageInfo().hash)throw Error('TRANSACTION_BINDING');
 const {plan_id,status,...body}=record.plan;if(digest(bytes(body))!==plan_id)throw Error('TRANSACTION_CHANGED');
 const paths=record.plan.changes.map(r=>r.path);
 if(paths[paths.length-1]!==INSTALL_ROW||new Set(paths).size!==paths.length||!paths.every(p=>p===INSTALL_ROW||upgradable(p)))throw Error('TRANSACTION_SCOPE');
 const {current}=definitions(),previous=definition(record.plan.from);
 if(record.plan.to!==current.plugin_version||record.plan.from===record.plan.to)throw Error('TRANSACTION_VERSION');
 validateFiles(root,previous.files.filter(r=>!paths.includes(r.path)));
 for(const [i,r] of record.plan.changes.entries()){
  const isInstall=r.path===INSTALL_ROW;
  const expectedBefore=isInstall?installationHash(previous):previous.files.find(x=>x.path===r.path)?.sha256;
  const expectedAfter=isInstall?digest(bytes(current.installation)):hash(path.join(pkg,sourceOf(r.path)));
  if(r.before!==expectedBefore||r.after!==expectedAfter)throw Error('TRANSACTION_HASH');
  if(hash(at(dir,'staged/'+i))!==r.after||(r.before!==null&&hash(at(dir,'before/'+i))!==r.before))throw Error('BACKUP_CHANGED');
 }
 return {dir,record};
}
function saveTx(dir,record){write(at(dir,'transaction.json'),bytes(record));}
function verifyProtected(root,plan){for(const r of plan.protected)if(hash(at(root,r.path))!==r.sha256)throw Error('PROJECT_CHANGED '+r.path);}
export function apply(root,plan){
 if(plan.status!=='UPGRADE_AVAILABLE')throw Error('NO_UPGRADE_PLAN');
 let id=plan.plan_id,dir=txPath(root,id),generation=0;
 while(fs.existsSync(at(dir,'transaction.json'))){
  const previous=readTx(root,id).record;
  if(JSON.stringify(previous.plan)!==JSON.stringify(plan))throw Error('TRANSACTION_PLAN_MISMATCH');
  if(previous.status!=='rolled_back')return resume(root,id);
  id=plan.plan_id+'-'+(++generation);dir=txPath(root,id);
 }
 const actual=inspect(root);if(JSON.stringify(actual)!==JSON.stringify(plan))throw Error('STALE_OR_CHANGED_PLAN');
 // Refuse any artifact collision, even an interrupted preparation before transaction creation.
 if(fs.existsSync(dir))throw Error('PREPARATION_INCOMPLETE: preserve this directory and inspect manually');
 const {current}=definitions();
 for(const [i,r]of plan.changes.entries()){
  if(r.before!==null)write(at(dir,'before/'+i),fs.readFileSync(at(root,r.path)));
  write(at(dir,'staged/'+i),r.source?fs.readFileSync(at(pkg,r.source)):bytes(current.installation));
 }
 saveTx(dir,{schema_version:1,plan,status:'prepared',completed:[]});
 return resume(root,id);
}
export function resume(root,id){
 const {dir,record}=readTx(root,id);
 if(record.status==='rolled_back')throw Error('TRANSACTION_ROLLED_BACK');
 if(record.status==='rolling_back')throw Error('ROLLBACK_IN_PROGRESS: continue rollback');
 if(!['prepared','applying','committed'].includes(record.status))throw Error('UNKNOWN_TRANSACTION_STATE');
 verifyProtected(root,record.plan);
 if(record.status==='committed'){
  for(const r of record.plan.changes)if(hash(at(root,r.path))!==r.after)throw Error('COMMITTED_STATE_CHANGED '+r.path);
  state(root);return {status:'UPGRADED',version:record.plan.to,transaction:id};
 }
 // Check all preimages before making any further change.
 for(const r of record.plan.changes){const h=hash(at(root,r.path));if(h!==r.before&&h!==r.after)throw Error('RESUME_CONFLICT '+r.path);}
 record.status='applying';saveTx(dir,record);
 for(const [i,r]of record.plan.changes.entries()){
  record.intent=i;saveTx(dir,record);
  if(hash(at(root,r.path))!==r.after)write(at(root,r.path),fs.readFileSync(at(dir,'staged/'+i)));
  record.completed=[...new Set([...record.completed,i])];saveTx(dir,record);
 }
 state(root);verifyProtected(root,record.plan);record.status='committed';saveTx(dir,record);
 return {status:'UPGRADED',version:record.plan.to,transaction:id};
}
export function rollback(root,id){
 const {dir,record}=readTx(root,id);
 if(record.status==='rolled_back'){state(root);return {status:'ALREADY_ROLLED_BACK',transaction:id};}
 if(!['prepared','applying','committed','rolling_back'].includes(record.status))throw Error('UNKNOWN_TRANSACTION_STATE');
 // Accept known old/new states to recover a partially applied or rolled-back transaction.
 for(const r of record.plan.changes){const h=hash(at(root,r.path));if(h!==r.before&&h!==r.after)throw Error('ROLLBACK_CONFLICT '+r.path);}
 record.status='rolling_back';saveTx(dir,record);
 for(const [i,r]of [...record.plan.changes.entries()].reverse()){
  const target=at(root,r.path);if(hash(target)===r.before)continue;
  if(r.before===null){const q=at(dir,'quarantine/'+i);if(fs.existsSync(q))throw Error('QUARANTINE_COLLISION');fs.mkdirSync(path.dirname(q),{recursive:true});fs.renameSync(target,q);}
  else write(target,fs.readFileSync(at(dir,'before/'+i)));
 }
 state(root);record.status='rolled_back';saveTx(dir,record);return {status:'ROLLED_BACK',version:record.plan.from,transaction:id};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{const [action,root,flag,value,...extra]=process.argv.slice(2);if(extra.length)throw Error('Unexpected arguments');let result;
 if(action==='inspect'&&!flag)result=inspect(root);
 else if(action==='apply'&&flag==='--plan'&&value)result=apply(root,json(path.resolve(value)));
 else if(action==='resume'&&flag==='--transaction'&&value)result=resume(root,value);
 else if(action==='rollback'&&flag==='--transaction'&&value)result=rollback(root,value);
 else throw Error('Use inspect PROJECT | apply PROJECT --plan PLAN | resume/rollback PROJECT --transaction ID');
 console.log(JSON.stringify(result,null,2));}catch(e){console.error(JSON.stringify({status:'BLOCKED',error:e.message}));process.exitCode=1;}
}
