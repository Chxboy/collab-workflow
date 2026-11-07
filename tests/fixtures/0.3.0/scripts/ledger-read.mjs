// Explicit read-only ledger recipe. Never grants role or sends messages.
import path from 'node:path';import {spawnSync} from 'node:child_process';import {checkProject,safe} from './check-project.mjs';
try{
  const [root,command,...args]=process.argv.slice(2),ctx=checkProject(root),allowed={state:['card','filter-status'],brief:[]};
  if(!Object.hasOwn(allowed,command)||args.length%2)throw new Error('ledger-read.mjs ABSOLUTE_ROOT state|brief [--card ID]');
  for(let i=0;i<args.length;i+=2)if(!args[i].startsWith('--')||!allowed[command].includes(args[i].slice(2))||args[i+1].startsWith('--'))throw new Error('ledger option refused');
  const data=safe(root,'.collab/ledger');
  for(const [k,v]of Object.entries(process.env)){if(k.toUpperCase()==='TEAM_COLLAB_WORKSPACE'&&v&&v!==ctx.workspace)throw new Error('workspace environment conflict');if(k.toUpperCase()==='TEAM_COLLAB_DATA_DIR'&&v&&path.resolve(v)!==data)throw new Error('data environment conflict');}
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!['TEAM_COLLAB_DATA_DIR','TEAM_COLLAB_WORKSPACE','TEAM_ROLE','NODE_OPTIONS','NODE_PATH'].includes(k.toUpperCase())));
  Object.assign(env,{TEAM_COLLAB_DATA_DIR:data,TEAM_COLLAB_WORKSPACE:ctx.workspace});
  const result=spawnSync(process.execPath,[safe(root,'.collab/resources/runtime/team-cli/src/team.js'),command,...args],{cwd:root,env,shell:false,encoding:'utf8',timeout:20000});
  process.stdout.write(result.stdout||'');process.stderr.write(result.stderr||'');if(result.error)process.stderr.write(result.error.message+'\n');process.exitCode=result.status??1;
}catch(e){console.error(JSON.stringify({error:e.message}));process.exitCode=1;}
