// DSH list/get contract adapted from learn-skill API; no project writes or execution.
import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';
export const name='collab-workflow';export const inject=['skills'];
const root=path.dirname(fs.realpathSync(fileURLToPath(import.meta.url)));
export const SKILLS=['collab-onboard','collab-completion-check','collab-parallel-work','collab-context-handoff','collab-upgrade','collab-design','collab-core','collab-designer','collab-executor','collab-arbitrator'];
export function parseSkill(text){
  const match=/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/.exec(text);if(!match)throw new Error('simple skill frontmatter required');
  const fields={};for(const line of match[1].split(/\r?\n/)){
    const item=/^(name|description): (.+)$/.exec(line);if(!item||Object.hasOwn(fields,item[1]))throw new Error('unsupported or duplicate frontmatter');fields[item[1]]=item[2];
  }
  if(!/^[a-z][a-z0-9-]+$/.test(fields.name||'')||!fields.description?.trim())throw new Error('invalid skill metadata');
  return {...fields,body:match[2]};
}
function metadata(skill){
  const dir=path.join(root,'skills',skill),file=path.join(dir,'SKILL.md');
  if(fs.realpathSync(dir)!==dir||fs.realpathSync(file)!==file)throw new Error('linked skill refused');
  const parsed=parseSkill(fs.readFileSync(file,'utf8'));if(parsed.name!==skill)throw new Error('skill identity mismatch');
  return {name:parsed.name,description:parsed.description,invocation:{modelInvocable:true,userInvocable:true},source:'bundled',provider:name,rank:600,locator:{dir},resourceBase:{kind:'directory',path:dir},path:file,content:parsed.body};
}
export function createProvider(){return {name,async list(){return SKILLS.map(skill=>{const {content,...candidate}=metadata(skill);return candidate;});},async get(candidate){
  if(candidate?.provider!==name||!SKILLS.includes(candidate?.name))return undefined;
  const actual=metadata(candidate.name);
  if(candidate.locator?.dir!==actual.locator.dir||candidate.path!==actual.path||candidate.resourceBase?.path!==actual.resourceBase.path)return undefined;
  return actual;
}};}
export function apply(ctx){if(typeof ctx.skills?.registerProvider!=='function')throw new Error('DSH skills provider API unavailable');const provider=createProvider();return ctx.skills.registerProvider(()=>provider);}
