// Rebuild metadata from this package only; never initialize or upgrade a project.
import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';import {createHash} from 'node:crypto';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const sha=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const read=p=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8').replace(/^\uFEFF/,''));
const save=(p,v)=>fs.writeFileSync(path.join(root,p),JSON.stringify(v,null,2)+'\n');
if(process.argv.length>2)throw Error('No external maintenance-root argument: package is self-contained');
const version=read('package.json').version;
if(!/^\d+\.\d+\.\d+$/.test(version))throw Error('Invalid release version');
for(const name of ['plugin.json','.zcode-plugin/plugin.json']){const m=read(name);m.version=version;save(name,m);}
const files=read('compat/0.1.0.json').files.map(r=>({...r,sha256:r.path.startsWith('.collab/scripts/')?sha(path.join(root,r.path.slice(8))):r.sha256}));
const installation={plugin_version:version,protocol_version:'0.1.0',schema_version:2,managed_files:files};
save('project-release.json',{plugin_version:version,files,installation});save('installation.template.json',installation);
const inventory=[];function walk(dir){for(const e of fs.readdirSync(dir,{withFileTypes:true})){const p=path.join(dir,e.name);if(e.isSymbolicLink())throw Error('Linked package');if(e.isDirectory())walk(p);else{const rel=path.relative(root,p).replace(/\\/g,'/');if(rel!=='package.manifest.json')inventory.push({path:rel,sha256:sha(p),bytes:fs.statSync(p).size});}}}
walk(root);inventory.sort((a,b)=>a.path.localeCompare(b.path));save('package.manifest.json',{name:'collab-workflow',version,state:'candidate',files:inventory});console.log(JSON.stringify({action:'source-assembly',version,files:inventory.length,project_initialized:false}));
