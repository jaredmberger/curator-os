// Read-only workflow health. No workflow dispatch or research content.
const base='https://api.github.com/repos/jaredmberger/Ocean-Liner-Curator/actions';
const maxAgeMinutes=1560;
const CACHE_MS=300000;
const RETRY_MS=60000;
let lastGood=null, latest=null, nextCheck=0, pending=null;
export async function researchHealth(env){
 if(latest&&Date.now()<nextCheck)return latest;
 if(pending)return pending;
 pending=(async()=>{
  const observation=await probe(env);
  const success=observation.status!=='unknown';
  if(success)lastGood=observation;
  latest=success?observation:{...observation,lastObservation:lastGood?{status:lastGood.status,phase:lastGood.phase??null,checkedAt:lastGood.checkedAt,lastSuccessAt:lastGood.lastSuccessAt??null}:null};
  nextCheck=Date.now()+(success?CACHE_MS:observation.retryAfterMs??RETRY_MS);
  return latest;
 })();
 try{return await pending;}finally{pending=null;}
}
async function probe(env){
 const checkedAt=new Date().toISOString();
 const result=(status,extra={})=>({schemaVersion:1,service:'historical-research-agent',status,checkedAt,maxAgeMinutes,...extra});
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),6500);
 const headers={accept:'application/vnd.github+json','user-agent':'CuratorOS-Health','X-GitHub-Api-Version':'2022-11-28'};
 if(env?.RESEARCH_HEALTH_GITHUB_TOKEN)headers.authorization='Bearer '+env.RESEARCH_HEALTH_GITHUB_TOKEN;
 async function read(path){const r=await fetch(base+path,{headers,signal:controller.signal});if(!r.ok){
 const limited=r.status===429||(r.status===403&&(r.headers.get('x-ratelimit-remaining')==='0'||r.headers.has('retry-after')));
 const error=new Error(limited?'github_rate_limited':r.status===401||r.status===403?'github_access_denied':'github_http_error');
 if(limited){const retry=Number(r.headers.get('retry-after')||0)*1000;const reset=Number(r.headers.get('x-ratelimit-reset')||0)*1000-Date.now();error.retryAfterMs=Math.max(CACHE_MS,Math.min(3600000,Math.max(retry,reset)));}
 throw error;
 }return r.json();}
 try{
 const data=await read('/workflows/historical-research-agent.yml/runs?event=schedule&per_page=5');
 const runs=data.workflow_runs;if(!Array.isArray(runs)||!runs.length)return result('unknown',{reason:'no_scheduled_runs'});
 const run=runs[0];if(!/^\d+$/.test(String(run.id)))return result('unknown');
 const age=Date.now()-Date.parse(run.created_at);if(!Number.isFinite(age)||age<0)return result('unknown');
 if(age>maxAgeMinutes*60000)return result('stale');
 if(run.status!=='completed')return result('attention',{phase:'running'});
 if(run.conclusion!=='success')return result('degraded',{phase:'workflow_failed'});
 const jobs=(await read('/runs/'+run.id+'/jobs?per_page=100')).jobs;
 if(!Array.isArray(jobs))return result('unknown',{reason:'jobs_unavailable'});
 const research=jobs.find(j=>j.name==='research'),archive=jobs.find(j=>j.name==='Optional permanent private dossier archive');
 if(research?.conclusion==='skipped'&&jobs.find(j=>j.name==='guard')?.conclusion==='success')return result('healthy',{phase:'paused',lastSuccessAt:null});
 if(research?.conclusion!=='success'||archive?.conclusion!=='success')return result('unknown',{reason:'unexpected_job_results'});
 return result('healthy',{phase:'completed',lastSuccessAt:run.updated_at});
 }catch(error){return result('unknown',{reason:controller.signal.aborted?'github_timeout':['github_rate_limited','github_access_denied','github_http_error'].includes(error?.message)?error.message:'github_unavailable',retryAfterMs:error?.retryAfterMs??RETRY_MS});}finally{clearTimeout(timer);}
}
export async function onRequestGet({env}){return Response.json(await researchHealth(env),{headers:{'cache-control':'no-store','x-robots-tag':'noindex, nofollow, noarchive'}});}
