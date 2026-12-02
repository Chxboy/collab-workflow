// Read-only schema subset and route planner. No filesystem, process-global config or execution.
export const SUPPORTED_KEYWORDS=['type','const','enum','properties','required','additionalProperties','items','minItems','uniqueItems','minLength','pattern','anyOf'];
const error=m=>{throw new Error(m);};
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
function inspect(schema){
  if(!object(schema))error('schema must be object');
  for(const k of Object.keys(schema))if(!SUPPORTED_KEYWORDS.includes(k))error('unsupported schema keyword: '+k);
  if(schema.properties)for(const s of Object.values(schema.properties))inspect(s);
  if(schema.items)inspect(schema.items);
  if(object(schema.additionalProperties))inspect(schema.additionalProperties);
  if(schema.anyOf)for(const s of schema.anyOf)inspect(s);
}
function matchesType(value,type){return type==='null'?value===null:type==='object'?object(value):type==='array'?Array.isArray(value):type==='integer'?Number.isInteger(value):typeof value===type;}
function check(value,schema,at,errors){
  if(schema.type && !(Array.isArray(schema.type)?schema.type:[schema.type]).some(t=>matchesType(value,t)))errors.push(at+': type');
  if(Object.hasOwn(schema,'const')&&JSON.stringify(value)!==JSON.stringify(schema.const))errors.push(at+': const');
  if(schema.enum&&!schema.enum.some(v=>JSON.stringify(v)===JSON.stringify(value)))errors.push(at+': enum');
  if(schema.anyOf&&!schema.anyOf.some(s=>{const e=[];check(value,s,at,e);return !e.length;}))errors.push(at+': anyOf');
  if(typeof value==='string'){
    if(schema.minLength!==undefined&&value.length<schema.minLength)errors.push(at+': minLength');
    if(schema.pattern&&!new RegExp(schema.pattern).test(value))errors.push(at+': pattern');
  }
  if(Array.isArray(value)){
    if(schema.minItems!==undefined&&value.length<schema.minItems)errors.push(at+': minItems');
    if(schema.uniqueItems&&new Set(value.map(v=>JSON.stringify(v))).size!==value.length)errors.push(at+': uniqueItems');
    if(schema.items)value.forEach((v,i)=>check(v,schema.items,at+'['+i+']',errors));
  }
  if(object(value)){
    for(const key of schema.required||[])if(!Object.hasOwn(value,key))errors.push(at+'.'+key+': required');
    for(const [key,v]of Object.entries(value)){
      if(Object.hasOwn(schema.properties||{},key))check(v,schema.properties[key],at+'.'+key,errors);
      else if(schema.additionalProperties===false)errors.push(at+'.'+key+': additional property');
      else if(object(schema.additionalProperties))check(v,schema.additionalProperties,at+'.'+key,errors);
    }
  }
}
export function validateSchema(value,schema){inspect(schema);const errors=[];check(value,schema,'$',errors);return {valid:errors.length===0,errors};}
export function validateConfig(project,policy,local,schemas){
  const results=[validateSchema(project,schemas.project),validateSchema(policy,schemas.policy),validateSchema(local,schemas.local)];
  const errors=results.flatMap((r,i)=>r.errors.map(e=>['project','policy','local'][i]+e));
  if(errors.length)return {valid:false,errors};
  for(const host of policy.allowed)if(!project.hosts.allowed.includes(host))errors.push('policy host outside project allowance');
  if(!project.hosts.allowed.includes(local.host_id)||!policy.allowed.includes(local.host_id))errors.push('local host not allowed');
  for(const group of [local.capabilities.map(c=>c.type),local.endpoints.map(e=>e.id),local.tools.map(t=>t.id)])if(new Set(group).size!==group.length)errors.push('duplicate capability/endpoint/tool');
  for(const cap of local.capabilities){
    const validTime=typeof cap.checked_at==='string'&&Number.isFinite(Date.parse(cap.checked_at));
    if(cap.checked_at!==null&&!validTime)errors.push('invalid capability checked_at');
    if(cap.availability==='available'&&(!cap.evidence?.trim()||!validTime))errors.push('available capability requires evidence and checked_at');
  }
  for(const tool of local.tools)if(tool.executable!==null&&!/^(?:[A-Za-z]:[/\\]|\\\\[^\\]+\\[^\\]+|\/)/.test(tool.executable))errors.push('local tool path must be absolute');
  for(const command of project.acceptance.commands)if(!local.tools.some(t=>t.id===command.executable))errors.push('acceptance executable missing local tool binding');
  return {valid:errors.length===0,errors};
}
export function planRoute({project,policy,local,schemas,task,current}){
  const valid=validateConfig(project,policy,local,schemas);if(!valid.valid)error(valid.errors.join('; '));
  if(!object(task)||!['light','heavy','stage'].includes(task.kind)||typeof task.id!=='string'||!/^[A-Za-z0-9_-]+$/.test(task.id))error('invalid task');
  const bindingCurrent=object(current)&&['machine_id','session_id','binding_id'].every(k=>typeof current[k]==='string'&&current[k].length>0&&current[k]===local[k])&&current.project_id===project.project_id&&local.bound_project_id===project.project_id;
  const eligible=type=>local.endpoints.find(e=>bindingCurrent&&e.type===type&&typeof e.address==='string'&&e.address.trim()&&local.capabilities.some(c=>c.type===type&&c.availability==='available'&&c.evidence?.trim())&&e.authorization?.allowed===true&&e.authorization.task_id===task.id&&e.authorization.project_id===project.project_id&&e.authorization.basis.trim());
  const mode=project.review.mode;
  const triggered=(task.kind==='heavy'&&['heavy','heavy-and-stage'].includes(mode))||(task.kind==='stage'&&['stage','heavy-and-stage'].includes(mode));
  const endpoint=policy.route_priority.map(eligible).find(Boolean);
  return {project_id:project.project_id,host:local.host_id,task_id:task.id,task_kind:task.kind,binding_current:bindingCurrent,
    execution:policy.route_priority.includes('subagent')&&eligible('subagent')?'subagent':'single-session',acceptance_source:project.kind==='code'?'project-tests-and-criteria':'document-criteria',acceptance:project.acceptance,
    review:{triggered,route:triggered?(endpoint?.type||(policy.manual_fallback?'manual':'unavailable')):'off',endpoint:triggered?(endpoint?.id||null):null,status:triggered?'pending-review':'not-required'},
    self_check:true,adjudicator_verification:true,execution_performed:false,gate_review_enforced:false,
    limitations:['Configuration evidence is not a live capability probe.','Binding comparison is not authentication.','This plan sends nothing and does not execute acceptance commands.']};
}
