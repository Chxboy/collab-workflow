// Finite package/DSH stub check. Read-only; never initializes projects or tests live hosts.
import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';import {createHash} from 'node:crypto';import assert from 'node:assert/strict';
import {SKILLS,createProvider,apply,parseSkill} from '../index.js';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');const read=p=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8'));const hash=p=>createHash('sha256').update(fs.readFileSync(path.join(root,p))).digest('hex');
const cases=[];async function test(name,fn){try{await fn();cases.push({name,pass:true});}catch(e){cases.push({name,pass:false,error:e.message});}}
const expectedSkills=['collab-onboard','collab-completion-check','collab-parallel-work','collab-context-handoff','collab-upgrade','collab-design','collab-core','collab-designer','collab-executor','collab-arbitrator'];
await test('three host manifests and six named discoverable skills',()=>{
  const p=read('plugin.json'),z=read('.zcode-plugin/plugin.json'),d=read('package.json');assert.equal(p.name,z.name);assert.equal(p.name,d.name);assert.match(p.version,/^\d+\.\d+\.\d+$/);assert.equal(d.license,'0BSD');assert.equal(d.author,'Chxboy');assert.ok(fs.readFileSync(path.join(root,'LICENSE'),'utf8').includes('Copyright © 2026 Chxboy'));assert.equal(z.version,p.version);assert.equal(d.version,p.version);assert.equal(read('project-release.json').plugin_version,p.version);assert.equal(read('installation.template.json').plugin_version,p.version);assert.equal(read('package.manifest.json').version,p.version);assert.deepEqual(SKILLS,expectedSkills);assert.equal(z.skills,'./skills');assert.equal(d.dsh.bundle.patch,'./cordis.patch.yml');
  const directories=fs.readdirSync(path.join(root,'skills'),{withFileTypes:true}).filter(e=>e.isDirectory()).map(e=>e.name).sort();assert.deepEqual(directories,[...expectedSkills].sort());
  assert.equal(p.extensions['com.openai'].onboardingSkill,'./skills/collab-onboard/SKILL.md');
  for(const name of SKILLS){const text=fs.readFileSync(path.join(root,'skills',name,'SKILL.md'),'utf8');assert.equal(parseSkill(text).name,name);assert.ok(parseSkill(text).body.trim());}
  assert.throws(()=>parseSkill('---\nname: fake\ndescription: desc\nunknown: value\n---\nbody'));
});
await test('DSH list/get and stub registration do not escape package',async()=>{
  const provider=createProvider(),list=await provider.list();assert.deepEqual(list.map(c=>c.name),expectedSkills);
  for(const candidate of list){const dir=path.join(root,'skills',candidate.name),file=path.join(dir,'SKILL.md'),parsed=parseSkill(fs.readFileSync(file,'utf8'));assert.equal(candidate.provider,'collab-workflow');assert.equal(candidate.invocation.modelInvocable,true);assert.equal(candidate.invocation.userInvocable,true);assert.equal(candidate.locator.dir,dir);assert.equal(candidate.path,file);assert.equal(candidate.resourceBase.path,dir);assert.equal(candidate.description,parsed.description);const got=await provider.get(candidate);assert.equal(got.name,candidate.name);assert.equal(got.content,parsed.body);assert.equal(got.path,file);assert.equal(got.resourceBase.path,dir);}
  assert.equal(await provider.get({...list[0],locator:{dir:path.dirname(root)}}),undefined);
  assert.equal(await provider.get({...list[0],name:'unknown'}),undefined);
  assert.equal(await provider.get({...list[0],provider:'other'}),undefined);
  let registered;apply({skills:{registerProvider(factory){registered=factory();}}});assert.deepEqual((await registered.list()).map(c=>c.name),expectedSkills);
});
await test('upstream source locks licenses and fixed payload fingerprints',()=>{
  const sources=read('sources.lock.json');assert.equal(sources.length,9);
  for(const row of sources){assert.equal(hash(row.bundled),row.sha256);assert.ok(/^[a-f0-9]{40}$/.test(row.commit));assert.equal(Object.hasOwn(row,'local'),false);}
  for(const repo of ['obra-superpowers','muratcankoylan-context','learn-skill'])assert.ok(fs.readFileSync(path.join(root,'third_party',repo,'LICENSE'),'utf8').includes('MIT'));
  const payload=read('payload.lock.json');assert.equal(payload.files.length,22);for(const row of payload.files)assert.equal(hash(row.path),row.sha256);
});
await test('package fingerprint exact inventory and onboarding references',()=>{
  const all=[];function walk(dir){for(const e of fs.readdirSync(dir,{withFileTypes:true})){const p=path.join(dir,e.name);assert.equal(e.isSymbolicLink(),false);if(e.isDirectory()){if(e.name==='.mimosa')continue;walk(p);}else{const relative=path.relative(root,p).replace(/\\/g,'/');if(relative!=='package.manifest.json')all.push(relative);}}}walk(root);
  const manifest=read('package.manifest.json');assert.deepEqual(all.sort(),manifest.files.map(x=>x.path).sort());for(const row of manifest.files)assert.equal(hash(row.path),row.sha256);
  for(const p of ['resources/framework/protocol/CORE.md','resources/framework/protocol/ROLES.md','resources/framework/project/CONFIG.md','resources/framework/project/TESTING.md','scripts/check-project.mjs','scripts/ledger-read.mjs','references/role-routing.md','skills/collab-design/SKILL.md','ADAPTATIONS.md'])assert.ok(fs.statSync(path.join(root,p)).isFile());
  assert.equal(all.some(p=>p.startsWith('third_party/')&&p.endsWith('/SKILL.md')),false);
});
const passed=cases.filter(c=>c.pass).length;console.log(JSON.stringify({status:passed===cases.length?'PASS_SCOPED':'FAIL',passed,total:cases.length,scope:'package inventory, source integrity, DSH stub contract only',not_verified:['DSH runtime load','Codex plugin discovery','ZCode plugin discovery','project initialization by a model'],excluded:['live peer communication'],cases},null,2));process.exitCode=passed===cases.length?0:1;
