import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {randomUUID,createHash} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {inspect,apply,resume,rollback} from '../plugins/collab-workflow/scripts/upgrade.mjs';
import {checkProject} from '../plugins/collab-workflow/scripts/check-project.mjs';
const here=path.dirname(fileURLToPath(import.meta.url));
const fixtureRoot=path.join(here,'fixtures');
const [out,legacy=path.join(fixtureRoot,'0.3.5'),previous=path.join(fixtureRoot,'0.2.0'),version030=path.join(fixtureRoot,'0.3.0'),legacy010=path.join(fixtureRoot,'0.1.0'),version032=path.join(fixtureRoot,'0.3.2'),version033=path.join(fixtureRoot,'0.3.3'),version034=path.join(fixtureRoot,'0.3.4')]=process.argv.slice(2);
if(!out||!path.isAbsolute(out)||fs.existsSync(out))throw Error('Supply unused ABSOLUTE_OUTPUT');
const current=path.join(here,'../plugins/collab-workflow');
const resourceSource=fs.existsSync(path.join(legacy,'resources'))?legacy:current;
fs.mkdirSync(out,{recursive:true});const read=p=>JSON.parse(fs.readFileSync(p,'utf8').replace(/^\uFEFF/,'')),write=(p,v)=>{fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,typeof v==='string'?v:JSON.stringify(v,null,2)+'\n');};
const sha=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
function snapshot(root){const rows=[];function walk(d){for(const e of fs.readdirSync(d,{withFileTypes:true})){const p=path.join(d,e.name);if(e.isDirectory())walk(p);else rows.push([path.relative(root,p),sha(p)]);}}walk(root);return JSON.stringify(rows.sort());}
function fixture(name,source=legacy){const p=path.join(out,name),c=path.join(p,'.collab');fs.mkdirSync(c,{recursive:true});const resSource=fs.existsSync(path.join(source,'resources'))?source:resourceSource;fs.cpSync(path.join(resSource,'resources'),path.join(c,'resources'),{recursive:true});
 for(const rel of ['payload.lock.json','scripts/check-project.mjs','scripts/ledger-read.mjs']){fs.mkdirSync(path.dirname(path.join(c,rel)),{recursive:true});fs.copyFileSync(path.join(source,rel),path.join(c,rel));}
 if(fs.existsSync(path.join(source,'installation.template.json')))fs.copyFileSync(path.join(source,'installation.template.json'),path.join(c,'installation.json'));
 fs.cpSync(path.join(resSource,'resources/framework/protocol'),path.join(c,'protocol/releases/0.1.0'),{recursive:true});
 const config=read(path.join(resSource,'resources/framework/project/examples/code-project.json'));config.project_id=name;config.ledger.workspace=name;config.authority_docs=['README.md'];config.scope.write=[];config.review.mode='stage';config.acceptance.commands=[];config.acceptance.criteria=['Preserve custom criterion'];
 write(path.join(c,'project.json'),config);write(path.join(c,'hosts/policy.json'),read(path.join(resSource,'resources/framework/project/examples/host-policy.json')));write(path.join(c,'hosts/local.json'),read(path.join(resSource,'resources/framework/project/examples/host-local.json')));
 for(const [file,value]of Object.entries({cards:{cards:{existing:{status:'done',custom:'preserve'}}},receipts:{receipts:[],next_seq:5},members:{members:{}},notes:{notes:[{text:'historical note'}]},proposals:{proposals:{},next_seq:3},workers:{workers:{}}}))write(path.join(c,'ledger',name,file+'.json'),value);
 write(path.join(c,'testing/owner.json'),{schema_version:1,project_id:name,owner_id:randomUUID(),testing_root:'.collab/testing',created_at:new Date().toISOString()});
 for(const rel of ['artifacts','testing/runs'])fs.mkdirSync(path.join(c,rel),{recursive:true});
 for(const rel of ['README.md','AGENTS.md','.collab/README.md','.collab/handoff.md','src/app.js','.collab/artifacts/old-evidence.txt'])write(path.join(p,rel),'preserve '+rel+'\n');return p;}
const kept=p=>['README.md','AGENTS.md','src/app.js','.collab/project.json','.collab/hosts/local.json','.collab/hosts/policy.json','.collab/handoff.md','.collab/testing/owner.json','.collab/artifacts/old-evidence.txt','.collab/ledger/'+path.basename(p)+'/cards.json'].map(r=>[r,sha(path.join(p,r))]);
function adopt(p,source){for(const n of ['check-project.mjs','ledger-read.mjs'])fs.copyFileSync(path.join(source,'scripts',n),path.join(p,'.collab/scripts',n));fs.copyFileSync(path.join(source,'installation.template.json'),path.join(p,'.collab/installation.json'));return p;}
const cases=[];async function test(name,fn){try{await fn();cases.push({name,pass:true});}catch(e){cases.push({name,pass:false,error:e.stack});}}
await test('inspect is read-only and recognizes legacy and fresh current',()=>{const p=fixture('inspect'),before=snapshot(p);assert.equal(inspect(p).from,'0.3.5');assert.equal(inspect(p).to,'0.3.6');assert.equal(snapshot(p),before);
 const fresh=fixture('fresh',current),pkg=current;for(const n of ['check-project.mjs','ledger-read.mjs'])fs.copyFileSync(path.join(pkg,'scripts',n),path.join(fresh,'.collab/scripts',n));fs.copyFileSync(path.join(pkg,'installation.template.json'),path.join(fresh,'.collab/installation.json'));const after=snapshot(fresh);assert.equal(inspect(fresh).status,'UP_TO_DATE');assert.equal(snapshot(fresh),after);});
await test('upgrade preserves custom configuration nonempty ledger and evidence',()=>{const p=fixture('preserve'),before=kept(p);const result=apply(p,inspect(p));assert.equal(result.status,'UPGRADED');assert.deepEqual(kept(p),before);assert.equal(inspect(p).status,'UP_TO_DATE');});
await test('same plan repeat is idempotent',()=>{const p=fixture('repeat'),plan=inspect(p);const a=apply(p,plan),before=snapshot(p),b=apply(p,plan);assert.equal(a.transaction,b.transaction);assert.equal(snapshot(p),before);});
await test('rollback quarantines new marker and supports upgrading again',()=>{const p=fixture('rollback'),plan=inspect(p),before=kept(p),a=apply(p,plan);assert.equal(rollback(p,a.transaction).status,'ROLLED_BACK');assert.ok(fs.existsSync(path.join(p,'.collab/installation.json')),'installation restored');assert.ok(fs.existsSync(path.join(p,'.collab/artifacts/upgrades',a.transaction)));assert.deepEqual(kept(p),before);const b=apply(p,inspect(p));assert.notEqual(a.transaction,b.transaction);});
await test('modified script missing payload forged lock and unknown version refuse',()=>{for(const mode of ['script','payload','lock','version']){const p=fixture('conflict-'+mode),rel=mode==='script'?'scripts/ledger-read.mjs':mode==='payload'?'resources/framework/protocol/CORE.md':'payload.lock.json';if(mode==='version')write(path.join(p,'.collab/installation.json'),{plugin_version:'9.9.9'});else if(mode==='payload')fs.renameSync(path.join(p,'.collab',rel),path.join(p,'.collab/artifacts/retained-core.md'));else fs.appendFileSync(path.join(p,'.collab',rel),'\nchanged');const before=snapshot(p);assert.throws(()=>inspect(p));assert.equal(snapshot(p),before);}});
await test('source conflict stale and forged plans cannot write',async()=>{const p=fixture('stale'),plan=inspect(p);const forged=structuredClone(plan);forged.changes[0].path='README.md';const before=snapshot(p);assert.throws(()=>apply(p,forged));assert.equal(snapshot(p),before);fs.appendFileSync(path.join(p,'.collab/handoff.md'),'new note');const stale=snapshot(p);assert.throws(()=>apply(p,plan));assert.equal(snapshot(p),stale);
 const source=current,copy=path.join(out,'conflicting-package');fs.cpSync(source,copy,{recursive:true});fs.appendFileSync(path.join(copy,'README.md'),'changed');const imported=await import(pathToFileURL(path.join(copy,'scripts/upgrade.mjs')).href);assert.throws(()=>imported.inspect(p),/PACKAGE_CHANGED/);assert.equal(snapshot(p),stale);});
await test('interrupted mixed states resume; third hash and fixed conflict reject before writes',()=>{const p=fixture('resume'),a=apply(p,inspect(p)),tx=path.join(p,'.collab/artifacts/upgrades',a.transaction);fs.copyFileSync(path.join(tx,'before/0'),path.join(p,'.collab/scripts/check-project.mjs'));const txr=read(path.join(tx,'transaction.json'));const instIdx=txr.plan.changes.findIndex(c=>c.path==='.collab/installation.json');fs.copyFileSync(path.join(tx,'before/'+instIdx),path.join(p,'.collab/installation.json'));const r=txr;r.status='applying';write(path.join(tx,'transaction.json'),r);assert.equal(resume(p,a.transaction).status,'UPGRADED');fs.appendFileSync(path.join(p,'.collab/scripts/ledger-read.mjs'),'\nchanged');const before=snapshot(p);assert.throws(()=>resume(p,a.transaction));assert.throws(()=>rollback(p,a.transaction));assert.equal(snapshot(p),before);
 const q=fixture('fixed-conflict'),b=apply(q,inspect(q));fs.appendFileSync(path.join(q,'.collab/resources/framework/protocol/CORE.md'),'changed');const unchanged=snapshot(q);assert.throws(()=>rollback(q,b.transaction));assert.equal(snapshot(q),unchanged);});
await test('rollback interruption direction and linked path refusal',()=>{const p=fixture('rollback-interrupted'),a=apply(p,inspect(p)),tx=path.join(p,'.collab/artifacts/upgrades',a.transaction),r=read(path.join(tx,'transaction.json'));r.status='rolling_back';write(path.join(tx,'transaction.json'),r);fs.mkdirSync(path.join(tx,'quarantine'));fs.copyFileSync(path.join(p,'.collab/installation.json'),path.join(tx,'quarantine/2'));const interrupted=snapshot(p);assert.throws(()=>resume(p,a.transaction),/ROLLBACK_IN_PROGRESS/);assert.equal(snapshot(p),interrupted);assert.equal(rollback(p,a.transaction).status,'ROLLED_BACK');
 const q=fixture('links'),original=path.join(q,'.collab/scripts'),moved=path.join(out,'outside-link-target');fs.renameSync(original,moved);fs.symlinkSync(moved,original,process.platform==='win32'?'junction':'dir');assert.throws(()=>inspect(q),/linked/i);});
await test('non-adjacent versions are refused with STEP_REQUIRED',()=>{
 for(const source of [legacy010,previous,version030,version032,version033,version034]){const p=fixture('step-'+path.basename(source).replace(/./g,''),source);const before=snapshot(p);assert.throws(()=>inspect(p),/STEP_REQUIRED/);assert.equal(snapshot(p),before);}});
await test('0.3.5 upgrade rollback and repeat restore exact adopted files',()=>{
 const p=adopt(fixture('from032'),legacy),before=kept(p),managed=['check-project.mjs','ledger-read.mjs'].map(n=>['.collab/scripts/'+n,sha(path.join(p,'.collab/scripts',n))]);managed.push(['.collab/installation.json',sha(path.join(p,'.collab/installation.json'))]);
 const initial=snapshot(p),plan=inspect(p);assert.equal(plan.from,'0.3.5');assert.equal(plan.to,'0.3.6');assert.equal(plan.changes.at(-1).path,'.collab/installation.json');assert.equal(snapshot(p),initial);
 const a=apply(p,plan);assert.equal(a.version,'0.3.6');assert.deepEqual(kept(p),before);assert.equal(apply(p,plan).transaction,a.transaction);
 const back=rollback(p,a.transaction);assert.equal(back.version,'0.3.5');for(const [rel,h]of managed)assert.equal(sha(path.join(p,rel)),h);assert.deepEqual(kept(p),before);assert.equal(inspect(p).from,'0.3.5');assert.equal(rollback(p,a.transaction).status,'ALREADY_ROLLED_BACK');
});
await test('0.3.5 partial apply and rollback use original installation preimage',()=>{
 const p=adopt(fixture('partial'),legacy),a=apply(p,inspect(p)),tx=path.join(p,'.collab/artifacts/upgrades',a.transaction),record=read(path.join(tx,'transaction.json'));
 for(const i of [0,record.plan.changes.length-1])fs.copyFileSync(path.join(tx,'before/'+i),path.join(p,record.plan.changes[i].path));record.status='applying';write(path.join(tx,'transaction.json'),record);assert.equal(resume(p,a.transaction).version,'0.3.6');
 const applied=read(path.join(tx,'transaction.json'));applied.status='rolling_back';write(path.join(tx,'transaction.json'),applied);fs.copyFileSync(path.join(tx,'before/'+(record.plan.changes.length-1)),path.join(p,'.collab/installation.json'));const before=snapshot(p);assert.throws(()=>resume(p,a.transaction),/ROLLBACK_IN_PROGRESS/);assert.equal(snapshot(p),before);assert.equal(rollback(p,a.transaction).version,'0.3.5');
});
await test('0.3.5 modified self-reported installation cannot impersonate trusted release',()=>{
 const p=adopt(fixture('forge'),legacy);fs.appendFileSync(path.join(p,'.collab/scripts/check-project.mjs'),'\n// custom');const installed=read(path.join(p,'.collab/installation.json'));installed.managed_files.find(r=>r.path==='.collab/scripts/check-project.mjs').sha256=sha(path.join(p,'.collab/scripts/check-project.mjs'));write(path.join(p,'.collab/installation.json'),installed);const before=snapshot(p);assert.throws(()=>inspect(p),/LOCAL_CONFLICT/);assert.equal(snapshot(p),before);
});
await test('payload delta is upgraded and rolled back while protocol files stay untouched',async()=>{
 // 构造一个"下一版"包：0.3.6 冻结为 compat，版本改 0.3.7，只改一个 runtime 文件。
 const sim=path.join(out,'sim-package');fs.cpSync(current,sim,{recursive:true});
 const release=read(path.join(sim,'project-release.json'));write(path.join(sim,'compat/0.3.6.json'),{plugin_version:'0.3.6',files:release.files,installation:release.installation});
 for(const f of ['package.json','plugin.json','.zcode-plugin/plugin.json']){const j=read(path.join(sim,f));j.version='0.3.7';write(path.join(sim,f),j);}
 fs.appendFileSync(path.join(sim,'resources/runtime/team-cli/src/store.js'),'\n// simulated next-version change\n');
 const simLock=read(path.join(sim,'payload.lock.json'));for(const row of simLock.files)row.sha256=sha(path.join(sim,row.path));write(path.join(sim,'payload.lock.json'),simLock);
 const simChecker=path.join(sim,'scripts/check-project.mjs');fs.writeFileSync(simChecker,fs.readFileSync(simChecker,'utf8').replace("'0.3.6']","'0.3.6','0.3.7']"));
 const {spawnSync}=await import('node:child_process');
 const build=spawnSync(process.execPath,[path.join(sim,'scripts/build-package.mjs')],{encoding:'utf8'});
 assert.equal(build.status,0,build.stderr);
 const p=fixture('payload-delta',current);
 const simUpgrade=await import(pathToFileURL(path.join(sim,'scripts/upgrade.mjs')).href);
 const plan=simUpgrade.inspect(p);
 assert.equal(plan.from,'0.3.6');assert.equal(plan.to,'0.3.7');
 const payloadRow=plan.changes.find(r=>r.path==='.collab/resources/runtime/team-cli/src/store.js');
 assert.ok(payloadRow,'payload row must be planned');
 assert.equal(plan.changes.at(-1).path,'.collab/installation.json');
 assert.deepEqual(plan.protocol_changes,[],'protocol files must not be listed as changes');
 const protocolBefore=sha(path.join(p,'.collab/resources/framework/protocol/CORE.md'));
 const beforeBytes=fs.readFileSync(path.join(p,payloadRow.path));
 const a=simUpgrade.apply(p,plan);
 assert.equal(a.status,'UPGRADED');
 assert.equal(sha(path.join(p,payloadRow.path)),payloadRow.after);
 assert.equal(sha(path.join(p,'.collab/resources/framework/protocol/CORE.md')),protocolBefore);
 const back=simUpgrade.rollback(p,a.transaction);
 assert.equal(back.version,'0.3.6');
 assert.deepEqual(fs.readFileSync(path.join(p,payloadRow.path)),beforeBytes);
});
await test('fresh current empty-ledger fixtures accept all three host configurations',()=>{
 for(const host of ['dsh','codex','zcode']){
  const p=adopt(fixture('initial-'+host,current),current),config=read(path.join(p,'.collab/project.json'));config.review.mode='off';write(path.join(p,'.collab/project.json'),config);const local=read(path.join(p,'.collab/hosts/local.json'));local.host_id=host;write(path.join(p,'.collab/hosts/local.json'),local);
  for(const [n,v]of Object.entries({cards:{cards:{}},receipts:{receipts:[],next_seq:1},members:{members:{}},notes:{notes:[]},proposals:{proposals:{},next_seq:1},workers:{workers:{}}}))write(path.join(p,'.collab/ledger',config.ledger.workspace,n+'.json'),v);
  const before=snapshot(p),result=checkProject(p,{initial:true});assert.equal(result.host,host);assert.equal(result.initial,true);assert.equal(result.payload_files,22);assert.equal(inspect(p).status,'UP_TO_DATE');assert.equal(snapshot(p),before);
 }
});
const passed=cases.filter(x=>x.pass).length,result={status:passed===cases.length?'PASS_SCOPED':'FAIL',passed,total:cases.length,scope:'isolated file operations and synthetic host configurations; no native host loading or model initialization',cases,output:out};write(path.join(out,'results.json'),result);console.log(JSON.stringify(result,null,2));process.exitCode=passed===cases.length?0:1;
