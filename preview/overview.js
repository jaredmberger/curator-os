
const BUTTON=document.querySelector('#overview');
const APP=document.querySelector('#app');

const KEYS={
  records:'curatoros.rebuilt.catalog',
  recordMeta:'curatoros.project.storeMeta',
  researchMeta:'curatoros.research.storeMeta',
  queueState:'curatoros.research.queue.state',
  queueCustom:'curatoros.research.queue.custom',
  conclusions:'curatoros.research.conclusions',
  promotions:'curatoros.knowledge.promotions',
  pendingChanges:'curatoros.project.pendingChanges'
};

const QUEUE_FIELDS=['originalOperator','builder','launchDate','maidenVoyageDate','grossTonnage','length','beam','fate','routes','serviceEras','completedDate'];

BUTTON?.addEventListener('click',function(){activate();render();});
window.addEventListener('curatoros:records-changed',refreshIfOpen);
window.addEventListener('curatoros:research-queue-changed',refreshIfOpen);
window.addEventListener('curatoros:conclusions-changed',refreshIfOpen);
window.addEventListener('curatoros:promotions-changed',refreshIfOpen);
window.addEventListener('curatoros:project-store-status',refreshIfOpen);
window.addEventListener('curatoros:research-store-status',refreshIfOpen);

function activate(){
  document.querySelectorAll('.nav .active').forEach(function(x){x.classList.remove('active');});
  if(BUTTON)BUTTON.classList.add('active');
}
function refreshIfOpen(){if(BUTTON&&BUTTON.classList.contains('active'))render();}
function read(key,fallback){try{return JSON.parse(localStorage.getItem(key)||'null')??fallback;}catch{return fallback;}}
function records(){var v=read(KEYS.records,[]);return Array.isArray(v)?v:[];}
function array(key){var v=read(key,[]);return Array.isArray(v)?v:[];}
function object(key){var v=read(key,{});return v&&typeof v==='object'&&!Array.isArray(v)?v:{};}
function has(v){return Array.isArray(v)?v.length>0:v!=null&&String(v).trim()!=='';}
function hasEvidence(r,f){return !!(r&&((r.fieldEvidence&&r.fieldEvidence[f])||(r.evidence&&r.evidence[f])));}
function hasRel(r,t){return Array.isArray(r&&r.relationships)&&r.relationships.some(function(x){return (x.relationship||x.type)===t;});}

function queueCount(){
  var state=object(KEYS.queueState),count=0;
  records().filter(function(x){return x&&((x.type==='ship')||String(x.id||'').startsWith('ship:'));}).forEach(function(r){
    QUEUE_FIELDS.forEach(function(field){
      var missing=!has(r&&r.data&&r.data[field]);
      var gap=!missing&&!hasEvidence(r,field);
      if(!missing&&!gap)return;
      var type=missing?'missing-field':'evidence-gap';
      var id=String(r.id)+'|'+type+'|'+field;
      if(((state[id]&&state[id].status)||'open')!=='done')count++;
    });
    if(has(r&&r.data&&r.data.builder)&&!hasRel(r,'built_by')){
      var id=String(r.id)+'|relationship-gap|builder';
      if(((state[id]&&state[id].status)||'open')!=='done')count++;
    }
  });
  count+=array(KEYS.queueCustom).filter(function(x){return !['done','removed'].includes((x&&x.status)||'open');}).length;
  return count;
}

function localSummary(){
  var all=records();
  var ships=all.filter(function(x){return x&&((x.type==='ship')||String(x.id||'').startsWith('ship:'));}).length;
  var conclusions=array(KEYS.conclusions);
  var promotions=array(KEYS.promotions);
  return{
    records:all.length,
    ships:ships,
    queue:queueCount(),
    conclusions:conclusions.filter(function(x){return ((x&&x.status)||'candidate')==='candidate';}).length,
    ready:promotions.filter(function(x){return x&&x.status==='ready';}).length,
    pendingChanges:array(KEYS.pendingChanges).length,
    projectPermanent:object(KEYS.recordMeta).permanent===true,
    researchPermanent:object(KEYS.researchMeta).permanent===true
  };
}

async function fetchSystem(){
  var controller=new AbortController();
  var timer=setTimeout(function(){controller.abort();},7000);
  try{
    var response=await fetch('/api/device/v1/status',{cache:'no-store',credentials:'same-origin',signal:controller.signal});
    if(!response.ok)throw new Error('HTTP '+response.status);
    var payload=await response.json();
    if(payload&&payload.contractVersion!==1)throw new Error('Unsupported device status contract');
    return payload;
  }catch{return null;}finally{clearTimeout(timer);}
}

function stateLabel(v){return ({healthy:'Healthy',attention:'Attention',degraded:'Degraded',partial:'Partial',unknown:'Unknown'})[v]||'Unknown';}
function publicLabel(v){return ({online:'Online',suspect:'Suspect',offline:'Offline',unknown:'Unknown'})[v]||'Unknown';}
function esc(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c];});}

function attentionItems(local,system){
  var items=[];
  if(!local.projectPermanent)items.push({kind:'warning',title:'Project Records are not confirmed durable',detail:'CuratorOS is currently relying on a local/cache state for Project Records.',workspace:'records',action:'Open Project Records'});
  if(!local.researchPermanent)items.push({kind:'warning',title:'Research State is not confirmed durable',detail:'Research workflow state is currently local/cache rather than confirmed KV.',workspace:'research-queue',action:'Open Research Queue'});
  if(system&&system.system&&system.system.state&&system.system.state!=='healthy')items.push({kind:'system',title:'System state: '+stateLabel(system.system.state),detail:String(system.system.activeIncidentCount||0)+' active incident'+(system.system.activeIncidentCount===1?'':'s')+' · public site '+publicLabel(system.system.publicSite).toLowerCase()+'.',href:'https://ops.oceanlinercurator.com/',action:'Open Curator Ops'});
  if(system&&system.devices&&Number(system.devices.stale||0)>0)items.push({kind:'system',title:String(system.devices.stale)+' hardware device'+(system.devices.stale===1?'':'s')+' stale',detail:'A physical CuratorOS device has stopped reporting within its expected interval.',href:'https://ops.oceanlinercurator.com/devices',action:'Review devices'});
  if(local.conclusions>0)items.push({kind:'work',title:String(local.conclusions)+' conclusion'+(local.conclusions===1?'':'s')+' awaiting review',detail:'Supported research conclusions are waiting for a curatorial decision.',workspace:'conclusion-review',action:'Review conclusions'});
  if(local.ready>0)items.push({kind:'work',title:String(local.ready)+' promotion package'+(local.ready===1?'':'s')+' ready',detail:'Reviewed knowledge is waiting for final incorporation.',workspace:'incorporation-review',action:'Open incorporation review'});
  if(local.pendingChanges>0)items.push({kind:'work',title:String(local.pendingChanges)+' pending record change'+(local.pendingChanges===1?'':'s'),detail:'Project Record changes are staged and waiting to be resolved in the records workflow.',workspace:'records',action:'Open Project Records'});
  return items;
}

function attentionCard(item){
  var action=item.href
    ?'<a href="'+esc(item.href)+'" target="_blank" rel="noopener">'+esc(item.action)+'</a>'
    :'<button type="button" data-overview-open="'+esc(item.workspace)+'">'+esc(item.action)+'</button>';
  return '<article class="overview-attention-card '+esc(item.kind)+'"><div><strong>'+esc(item.title)+'</strong><p>'+esc(item.detail)+'</p></div>'+action+'</article>';
}

function bind(){
  document.querySelectorAll('[data-overview-open]').forEach(function(button){
    button.addEventListener('click',function(){if(window.CuratorOSNavigate)window.CuratorOSNavigate.open(button.dataset.overviewOpen);});
  });
  var refresh=document.querySelector('[data-overview-refresh]');
  if(refresh)refresh.addEventListener('click',render);
}

let renderGeneration=0;
async function render(){
  const generation=++renderGeneration;
  if(!APP)return;
  activate();
  var local=localSummary();
  APP.innerHTML='<section class="panel overview-loading"><span class="eyebrow">Operator overview</span><h3>CuratorOS at a glance</h3><p>Loading current operational state…</p></section>';
  var system=await fetchSystem();
  if(generation!==renderGeneration||!BUTTON||!BUTTON.classList.contains('active'))return;
  local=localSummary();
  var attention=attentionItems(local,system);
  var systemState=(system&&system.system&&system.system.state)||'unknown';
  var incidents=Number((system&&system.system&&system.system.activeIncidentCount)||0);
  var devices=system&&system.devices;


  APP.innerHTML=
    '<div class="command-center">'+
    '<section class="overview-hero"><div><span class="eyebrow">Institutional command center</span><h3>Overview</h3><p>Research, knowledge and stewardship.</p></div><button type="button" data-overview-refresh>Refresh</button></section>'+
    '<section class="panel command-state"><h3>Institutional state</h3><div class="command-metrics">'+
    '<button type="button" data-overview-open="records"><span>Project Records</span><strong>'+local.records+'</strong><small>'+local.ships+' ship records · '+(local.projectPermanent?'Durable KV confirmed':'Durability unconfirmed')+'</small></button>'+
    '<div><span>Research state</span><strong>'+(local.researchPermanent?'Durable':'Unconfirmed')+'</strong><small>'+(local.researchPermanent?'KV confirmed':'Local/cache state')+'</small></div>'+
    '<a href="https://ops.oceanlinercurator.com/"><span>System health</span><strong>'+esc(stateLabel(systemState))+'</strong><small>'+(system?incidents+' active incidents':'Status unavailable')+'</small></a></div></section>'+
    '<section class="panel overview-attention"><div class="overview-section-head"><h3>Needs attention</h3><span class="command-count">'+attention.length+'</span></div><div class="overview-attention-list">'+(attention.length?attention.map(attentionCard).join(''):'<p class="overview-clear">No pending decisions or confirmed warnings surfaced.</p>')+'</div></section>'+
    '<section class="panel command-work"><h3>Research &amp; knowledge</h3><div class="command-work-links">'+
    '<button type="button" data-overview-open="research-queue"><strong>Open Research Queue items</strong><span>'+local.queue+' →</span></button>'+
    '<button type="button" data-overview-open="records"><strong>Project Records</strong><span>→</span></button>'+
    '<button type="button" data-overview-open="research-desk"><strong>Research Desk</strong><span>→</span></button>'+
    '<a href="./source-watch.html"><strong>Source Watch</strong><span>→</span></a>'+
    '<a href="./research-library.html"><strong>Historical Research Library</strong><span>→</span></a>'+
    '<a href="./stewardship.html"><strong>Stewardship Dashboard</strong><span>→</span></a>'+
    '<button type="button" data-overview-open="conclusion-review"><strong>Conclusions awaiting review</strong><span>→</span></button>'+
    '<button type="button" data-overview-open="incorporation-review"><strong>Ready for incorporation</strong><span>→</span></button>'+
    '</div></section>'+
    '<details class="panel command-operations"><summary>Operational monitoring</summary><div class="command-work-links">'+
    '<a href="https://oceanliners.net/"><strong>Public site</strong><span>'+esc(publicLabel(system?.system?.publicSite))+'</span></a>'+
    '<a href="https://ops.oceanlinercurator.com/devices"><strong>Physical devices</strong><span>'+(!devices||devices.available===false?'Unavailable':esc(String(devices.online??0)+' online · '+String(devices.stale??0)+' stale'))+'</span></a>'+
    '<a href="https://ops.oceanlinercurator.com/"><strong>Curator Ops</strong><span>→</span></a></div></details></div>';
  bind();
}

setTimeout(function(){if(BUTTON)BUTTON.click();},0);
