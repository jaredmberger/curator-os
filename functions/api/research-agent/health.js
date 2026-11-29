// Read-only workflow health. No workflow dispatch or research content.
const base='https://api.github.com/repos/jaredmberger/Ocean-Liner-Curator/actions';
const maxAgeMinutes=1560;
export async function researchHealth(env){
 const checkedAt=new Date().toISOString();
 const result=(status,extra={})=>({schemaVersion:1,service:'historical-research-agent',status,checkedAt,maxAgeMinutes,...extra});
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),6500);
 const headers={accept:'application/vnd.github+json','user-agent':'CuratorOS-Health','X-GitHub-Api-Version':'2022-11-28'};
 if(env?.RESEARCH_HEALTH_GITHUB_TOKEN)headers.authorization='Bearer '+env.RESEARCH_HEALTH_GITHUB_TOKEN;
 async function read(path){const r=await fetch(base+path,{headers,signal:controller.signal});if(!r.ok)throw Error('GitHub unavailable');return r.json();}
 try{
 const data=await read('/workflows/historical-research-agent.yml/runs?event=schedule&per_page=5');
 const runs=data.workflow_runs;if(!Array.isArray(runs)||!runs.length)return result('unknown');
 const run=runs[0];if(!/^\d+$/.test(String(run.id)))return result('unknown');
 const age=Date.now()-Date.parse(run.created_at);if(!Number.isFinite(age)||age<0)return result('unknown');
 if(age>maxAgeMinutes*60000)return result('stale');
 if(run.status!=='completed')return result('attention',{phase:'running'});
 if(run.conclusion!=='success')return result('degraded',{phase:'workflow_failed'});
 const jobs=(await read('/runs/'+run.id+'/jobs?per_page=100')).jobs;
 if(!Array.isArray(jobs))return result('unknown');
 const research=jobs.find(j=>j.name==='research'),archive=jobs.find(j=>j.name==='Optional permanent private dossier archive');
 if(research?.conclusion==='skipped'&&jobs.find(j=>j.name==='guard')?.conclusion==='success')return result('healthy',{phase:'paused',lastSuccessAt:null});
 if(research?.conclusion!=='success'||archive?.conclusion!=='success')return result('unknown');
 return result('healthy',{phase:'completed',lastSuccessAt:run.updated_at});
 }catch{return result('unknown');}finally{clearTimeout(timer);}
}
export async function onRequestGet({env}){return Response.json(await researchHealth(env),{headers:{'cache-control':'no-store','x-robots-tag':'noindex, nofollow, noarchive'}});}
