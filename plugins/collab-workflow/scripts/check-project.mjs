// Read-only project checker; same relative layout works after copying to .collab/scripts.
import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';import {createHash} from 'node:crypto';
import {validateConfig} from '../resources/framework/tools/config.mjs';
const packageRoot=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const sha=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
export function safe(root,rel='.'){
  if(typeof root!=='string'||!path.isAbsolute(root)||typeof rel!=='string'||!rel||path.win32.isAbsolute(rel)||path.posix.isAbsolute(rel)||rel.replace(/\\/g,'/').split('/').includes('..')||/[:\0]/.test(rel))throw new Error('unsafe project path');
  const target=path.resolve(root,rel);let cursor=path.parse(target).root;
  for(const part of target.slice(cursor.length).split(path.sep).filter(Boolean)){cursor=path.join(cursor,part);try{const s=fs.lstatSync(cursor);if(s.isSymbolicLink()||(s.isFile()&&s.nlink>1))throw new Error('linked project path');}catch(e){if(e.code!=='ENOENT')throw e;}}return target;
}
const read=(root,rel)=>JSON.parse(fs.readFileSync(safe(root,rel),'utf8').replace(/^\uFEFF/,''));
// 账本绑定检查（2026-11-11）：声明路径必须与环境实际写入路径一致。
// 背景：runtime store.js 解析 TEAM_COLLAB_WORKSPACE 有值⇒<DATA_DIR>/<workspace>，无值⇒<DATA_DIR>/_default；
// 只给 DATA_DIR 会让 CLI 静默写进 _default，形成与 project.json 无关的第二账本。
export function ledgerBinding(root,project,env=process.env){
  const declared=project.ledger.path+'/'+project.ledger.workspace;
  const base=safe(root,project.ledger.path);
  const norm=p=>path.resolve(p).replace(/\\/g,'/').toLowerCase();
  const data=env.TEAM_COLLAB_DATA_DIR,ws=env.TEAM_COLLAB_WORKSPACE,conflicts=[],warnings=[];
  if(data&&norm(data)!==norm(base))conflicts.push('TEAM_COLLAB_DATA_DIR');
  if(ws&&ws!==project.ledger.workspace)conflicts.push('TEAM_COLLAB_WORKSPACE');
  if(!data)warnings.push('TEAM_COLLAB_DATA_DIR unset: runtime may use ../data/_default');
  if(!ws)warnings.push('TEAM_COLLAB_WORKSPACE unset: runtime may fall back to _default');
  const stray=safe(root,project.ledger.path+'/_default');
  if(fs.existsSync(stray))warnings.push('stray default ledger present: '+project.ledger.path+'/_default');
  return {declared,declared_base:base,env_data_dir:data||null,env_workspace:ws||null,ok:conflicts.length===0,conflicts,warnings};
}
export function checkProject(root,{initial=false,env=process.env}={}){
  safe(root);const project=read(root,'.collab/project.json'),policy=read(root,project.hosts?.policy),local=read(root,project.hosts?.local);
  const schemas={project:read(packageRoot,'resources/framework/project/project.schema.json'),policy:read(packageRoot,'resources/framework/project/host-policy.schema.json'),local:read(packageRoot,'resources/framework/project/host-local.schema.json')};
  const valid=validateConfig(project,policy,local,schemas);if(!valid.valid)throw new Error(valid.errors.join('; '));
  for(const rel of ['.collab/README.md','.collab/handoff.md',...project.authority_docs])if(!fs.statSync(safe(root,rel)).isFile())throw new Error('required file missing');
  for(const list of Object.values(project.scope))for(const rel of list)safe(root,rel);
  for(const c of project.acceptance.commands)safe(root,c.cwd);
  const protocol=project.protocol.path;if(sha(safe(root,protocol+'/manifest.json'))!==project.protocol.manifest_sha256)throw new Error('protocol manifest hash mismatch');
  for(const row of read(root,protocol+'/manifest.json').files)if(sha(safe(root,protocol+'/'+row.path))!==row.sha256)throw new Error('protocol file hash mismatch');
  const lock=read(root,'.collab/payload.lock.json');for(const row of lock.files)if(sha(safe(root,'.collab/'+row.path))!==row.sha256)throw new Error('payload mismatch '+row.path);
  const installationPath=safe(root,'.collab/installation.json');
  if(fs.existsSync(installationPath)){
    const installation=read(root,'.collab/installation.json');
    if(!['0.2.0','0.3.0','0.3.1','0.3.2','0.3.3','0.3.4','0.3.5','0.3.6','0.4.0','0.4.1'].includes(installation.plugin_version)||!['0.1.0','0.1.1'].includes(installation.protocol_version)||installation.schema_version!==2||!Array.isArray(installation.managed_files))throw new Error('installation record invalid');
    for(const row of installation.managed_files)if(!row.path.startsWith('.collab/')||sha(safe(root,row.path))!==row.sha256)throw new Error('installation managed file mismatch');
  }
  const owner=read(root,'.collab/testing/owner.json');if(owner.schema_version!==1||owner.project_id!==project.project_id||typeof owner.owner_id!=='string'||!/^[0-9a-f-]{36}$/i.test(owner.owner_id)||owner.testing_root!=='.collab/testing'||typeof owner.created_at!=='string'||!Number.isFinite(Date.parse(owner.created_at)))throw new Error('testing owner invalid');
  for(const rel of ['.collab/artifacts','.collab/testing/runs'])if(!fs.statSync(safe(root,rel)).isDirectory())throw new Error('required directory missing');
  const ledger=project.ledger.path+'/'+project.ledger.workspace;
  const binding=ledgerBinding(root,project,env);
  if(!binding.ok)throw new Error('ledger environment conflicts with declared path: '+binding.conflicts.join(', ')+' (declared='+binding.declared+')');
  const baseline={'cards.json':{cards:{}},'receipts.json':{receipts:[],next_seq:1},'members.json':{members:{}},'notes.json':{notes:[]},'proposals.json':{proposals:{},next_seq:1},'workers.json':{workers:{}}};
  for(const [file,empty]of Object.entries(baseline)){const v=read(root,ledger+'/'+file);if(initial&&JSON.stringify(v)!==JSON.stringify(empty))throw new Error('initial ledger not empty '+file);}
  return {status:'PASS_SCOPED',structure:'PASS',runtime_verified:false,ledger_bound:Boolean(process.env.TEAM_COLLAB_DATA_DIR&&process.env.TEAM_COLLAB_WORKSPACE),root,project_id:project.project_id,ledger:safe(root,ledger),workspace:project.ledger.workspace,initial,host:local.host_id,payload_files:lock.files.length,commands_declared:project.acceptance.commands.length,ledger_binding:binding,gate_review_enforced:false,live_hosts_verified:false};
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){try{const [root,flag,...extra]=process.argv.slice(2);if(extra.length||(flag&&flag!=='--initial'))throw new Error('check-project.mjs ABSOLUTE_ROOT [--initial]');console.log(JSON.stringify(checkProject(root,{initial:flag==='--initial'}),null,2));}catch(e){console.error(JSON.stringify({error:e.message}));process.exitCode=1;}}
