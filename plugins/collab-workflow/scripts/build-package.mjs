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
// 托管文件清单＝0.1.0 基线清单 ∪ payload.lock 新增件；每件哈希按本包现势字节重算。
// （旧实现只重算 .collab/scripts/*，resources 沿用 0.1.0 哈希；一旦载荷有改动，
//  installation.template 会带着过期哈希，项目侧 check-project 的托管件校验必然失败。）
const srcOf=p=>{
  if(p.startsWith('.collab/resources/'))return p.slice(8);
  if(p.startsWith('.collab/protocol/releases/0.1.0/'))return 'resources/framework/protocol/'+p.split('/').pop();
  if(p.startsWith('.collab/scripts/'))return p.slice(8);
  if(p==='.collab/payload.lock.json')return 'payload.lock.json';
  throw Error('UNMAPPED_MANAGED_PATH '+p);
};
const baseline=read('compat/0.1.0.json').files.map(r=>r.path);
const known=new Set(baseline);
for(const row of read('payload.lock.json').files)if(!known.has('.collab/'+row.path)){known.add('.collab/'+row.path);baseline.push('.collab/'+row.path);}
const files=baseline.map(p=>({path:p,sha256:sha(path.join(root,srcOf(p)))}));
const protocolVersion=read('resources/framework/protocol/manifest.json').version;
const installation={plugin_version:version,protocol_version:protocolVersion,schema_version:2,managed_files:files};
save('project-release.json',{plugin_version:version,files,installation});save('installation.template.json',installation);
// payload.lock 是载荷字节的独立清单（不随构建重算）；与现势字节不符时拒绝构建，
// 避免"升级换了 runtime 但项目侧 payload.lock 仍旧"的自相矛盾包。
for(const row of read('payload.lock.json').files){if(!fs.existsSync(path.join(root,row.path))||sha(path.join(root,row.path))!==row.sha256)throw Error('PAYLOAD_LOCK_STALE '+row.path);}
const inventory=[];function walk(dir){for(const e of fs.readdirSync(dir,{withFileTypes:true})){const p=path.join(dir,e.name);if(e.isSymbolicLink())throw Error('Linked package');if(e.isDirectory()){if(e.name==='.mimosa')continue;walk(p);}else{const rel=path.relative(root,p).replace(/\\/g,'/');if(rel!=='package.manifest.json')inventory.push({path:rel,sha256:sha(p),bytes:fs.statSync(p).size});}}}
walk(root);inventory.sort((a,b)=>a.path.localeCompare(b.path));save('package.manifest.json',{name:'collab-workflow',version,state:'candidate',files:inventory});
// 构建清单来自工作树；工作树与 HEAD 不一致的文件一旦不随本次提交，发布快照就会过不了自己的包检查。
// 这里只警告不阻断（发版前由维护者决定提交或移出）。
let dirty=[];try{const s=require('node:child_process').execSync('git status --porcelain -- .',{cwd:root,encoding:'utf8'});dirty=s.split('\n').map(x=>x.trim()).filter(Boolean);}catch(e){}
console.log(JSON.stringify({action:'source-assembly',version,files:inventory.length,project_initialized:false,uncommitted_paths:dirty}));
