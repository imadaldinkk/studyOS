'use strict';
const KEY='studyos.v1';
const TYPES=()=>[['video','Video','minutes or mm:ss',2],['text','Text content','reading minutes',2],['textbook','Textbook chapters','chapters',60],['pdf','PDF','pages',10],['article','Article','articles',20],['other','Other','minutes',1]].map(([id,name,unit,rate])=>({id,name,unit,rate,on:true}));
const typeOf=id=>db.types.find(t=>t.id===id)||{name:'Other',rate:1,unit:'minutes'};
const ACT=['Video','Reading','Textbook','PDF','Article','Revision','Practice','Assignment','Other','Quiz','Discussion'];
const COL=['#2e5e4e','#5b8a78','#94b5a7','#a8895c','#cdb893','#5f6b73','#9aa4ab','#7d5f6d','#c9c9c4','#b98532','#4f7a94'];
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const iso=d=>new Date(d-d.getTimezoneOffset()*6e4).toISOString().slice(0,10);
const ago=n=>{const d=new Date();d.setDate(d.getDate()-n);return iso(d)};
const monday=()=>ago((new Date().getDay()+6)%7);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const sum=(a,f)=>a.reduce((t,x)=>t+f(x),0);
const hrs=m=>(m/60).toFixed(1).replace(/\.0$/,'')+' h';

/* Estimates (all in minutes) */
const num=q=>String(q).includes(':')?String(q).split(':').reduce((t,p)=>t*60+ +p,0)/60:+q||0;
const resEst=r=>num(r.qty)*typeOf(r.type).rate+(+r.adj||0);
function subEst(s){
  const video=sum(s.res.filter(r=>r.type==='video'),r=>num(r.qty))*2;
  const rest=sum(s.res,r=>r.type==='video'?+r.adj||0:resEst(r));
  return Math.max(0,Math.ceil(video/15-1e-9)*15+rest+(+s.adj||0));
}
const modEst=m=>sum(m.subs,subEst), courseEst=c=>sum(c.modules,modEst);
const subs=c=>c.modules.flatMap(m=>m.subs);
const isDone=(s,r)=>!!(s.done||r.done);
const doneMin=s=>{const all=sum(s.res,resEst);return s.done?subEst(s):all?subEst(s)*sum(s.res.filter(r=>r.done),resEst)/all:0};
const progress=list=>{const t=sum(list,subEst);return t?Math.floor(100*sum(list,doneMin)/t+1e-9):list.length?Math.floor(100*list.filter(s=>s.done).length/list.length):0};
const setSub=(s,on)=>{s.done=on;s.res.forEach(r=>r.done=on)};
function setRes(s,r,on){s.res.forEach(x=>x.done=isDone(s,x));r.done=on;s.done=s.res.every(x=>x.done)}
const resSpent=id=>sum(db.logs,l=>sum((l.parts||[]).filter(p=>p.rid===id),p=>p.min));
const spent=(key,id)=>sum(db.logs.filter(l=>l[key]===id),l=>l.min);

/* Which activity each minute counts as. "Video" is the form default, so it follows the item type;
   any other choice (Revision, Practice...) is kept for the whole entry. */
const TYPEACT={video:'Video',text:'Reading',textbook:'Textbook',pdf:'PDF',article:'Article',quiz:'Quiz',discussion:'Discussion'};
const actOfType=id=>TYPEACT[id]||TYPEACT[typeOf(id).name.toLowerCase()]||typeOf(id).name;
function byActivity(l){
  const out=new Map(),put=(a,m)=>{if(m>0)out.set(a,(out.get(a)||0)+m)};
  const s=l.activity==='Video'&&l.sid&&find('sub',l.sid)?.item;
  let left=+l.min;
  if(s){
    let parts=l.parts||[];
    if(!parts.length&&s.res.length){const m=split(left,s.res.map(resEst));parts=s.res.map((r,i)=>({rid:r.id,min:m[i]}))}
    for(const p of parts){const r=s.res.find(r=>r.id===p.rid);if(r){put(actOfType(r.type),p.min);left-=p.min}}
  }
  put(l.activity,left);
  return [...out];
}

/* Storage */
function sample(){
  const r=(type,title,qty)=>({id:uid(),type,title,qty,adj:0});
  const mk=(name,term,mod,sub,res,done)=>({id:uid(),sample:true,name,term,modules:[{id:uid(),name:mod,subs:[{id:uid(),name:sub,done,adj:0,res}]}]});
  const courses=[mk('Microeconomics','Term 1','Demand and supply','Elasticity',[r('video','Lecture 1','12:30'),r('video','Lecture 2','18'),r('textbook','Chapters 4–5',2)],true),
    mk('Business Statistics','Term 1','Probability','Distributions',[r('pdf','Class notes',14),r('article','Case reading',2),r('text','Summary page',20)],false)];
  const logs=[];
  [0,1,3,6,9,15,24,38].forEach((d,i)=>{const c=courses[i%2],m=c.modules[0];logs.push({id:uid(),sample:true,date:ago(d),cid:c.id,mid:m.id,sid:m.subs[0].id,activity:ACT[i%5],min:30+(i*25)%80,notes:''})});
  return {courses,logs};
}
const valid=d=>d&&Array.isArray(d.logs)&&Array.isArray(d.courses)&&d.courses.every(c=>Array.isArray(c.modules)&&c.modules.every(m=>Array.isArray(m.subs)&&m.subs.every(s=>Array.isArray(s.res))));
let db,canSave=true,view='Dashboard',open=null;
const flip=new Set(),upgrade=d=>(d.types||=TYPES(),d);
function load(){
  let raw=null;
  try{raw=localStorage.getItem(KEY);if(raw){const d=JSON.parse(raw);if(!valid(d))throw 0;return upgrade(d)}}
  catch(e){canSave=false;alert('Saved data could not be read. It has been left untouched and nothing will be saved until you restore a backup.');return upgrade({courses:[],logs:[]})}
  return upgrade(sample());
}
function save(){
  if(!canSave)return;
  try{localStorage.setItem(KEY,JSON.stringify(db))}catch(e){alert('Could not save in this browser. Export a backup from the Data page.')}
}

/* Views */
const ICONS={plus:'M12 5v14M5 12h14',edit:'M4 20h4L20 8l-4-4L4 16zM14 6l4 4',del:'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',back:'M19 12H5M11 6l-6 6 6 6',Dashboard:'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',Courses:'M4 5h6l2 2 2-2h6v14h-6l-2 2-2-2H4zM12 7v14',Log:'M12 4a8 8 0 100 16 8 8 0 100-16zM12 8v4l3 2',Analytics:'M5 20v-8M12 20V4M19 20v-11',Data:'M5 6c0-4 14-4 14 0s-14 4-14 0v12c0 4 14 4 14 0V6M5 12c0 4 14 4 14 0',theme:'M20 14A8 8 0 1110 4a7 7 0 0010 10z'};
const ic=n=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[n]}"/></svg>`;
const btn=(a,label,id='',cls='')=>`<button class="${cls}" data-a="${a}" data-id="${id}">${label}</button>`;
const add=(a,label,id='',cls='soft')=>btn(a,ic('plus')+label,id,cls);
const tools=(kind,id)=>['edit','del'].map(a=>`<button class="ib ${a}" data-a="${a}-${kind}" data-id="${id}" title="${a==='del'?'Delete':'Edit'}" aria-label="${a==='del'?'Delete':'Edit'}">${ic(a)}</button>`).join('');
const head=(t,extra='')=>`<div class="head"><h2>${t}</h2><div>${extra}</div></div>`;
const card=(t,body)=>`<section class="card"><h3>${t}</h3>${body||'<p class="mute">Nothing here yet.</p>'}</section>`;
const stats=a=>`<div class="stats">${a.map(([k,v])=>`<div><b>${v}</b><small>${k}</small></div>`).join('')}</div>`;
const bar=(v,max,cls='')=>`<div class="bar ${cls}"><i style="width:${max?Math.min(100,100*v/max):0}%"></i></div>`;
const hbars=rows=>{const max=Math.max(0,...rows.map(r=>r[1]));return rows.map(([n,v])=>`<div class="row"><span>${esc(n)}</span><small>${hrs(v)}</small></div>${bar(v,max)}`).join('')};
const cols=rows=>{const max=Math.max(1,...rows.map(r=>r[1]));return `<div class="cols">${rows.map(([n,v])=>`<div>${v?hrs(v):''}<i style="height:${75*v/max}%"></i>${n}</div>`).join('')}</div>`};
const versus=list=>{const max=Math.max(0,...list.flatMap(c=>[courseEst(c),spent('cid',c.id)]));return list.map(c=>`<div class="row"><span>${esc(c.name)}</span><small>${hrs(spent('cid',c.id))} actual of ${hrs(courseEst(c))} estimated</small></div>${bar(courseEst(c),max,'e')}${bar(spent('cid',c.id),max)}`).join('')};
function weeks(n){return [...Array(n)].map((_,i)=>{const d=new Date(monday()+'T12:00');d.setDate(d.getDate()-7*(n-1-i));const a=iso(d),e=new Date(d);e.setDate(e.getDate()+6);const b=iso(e);return [d.getDate()+'/'+(d.getMonth()+1),sum(db.logs.filter(l=>l.date>=a&&l.date<=b),l=>l.min)]})}
function months(n){return [...Array(n)].map((_,i)=>{const d=new Date();d.setDate(1);d.setMonth(d.getMonth()-(n-1-i));const k=iso(d).slice(0,7);return [d.toLocaleString('en',{month:'short'}),sum(db.logs.filter(l=>l.date.startsWith(k)),l=>l.min)]})}
function where(l){const c=db.courses.find(c=>c.id===l.cid),m=c?.modules.find(m=>m.id===l.mid),s=m?.subs.find(s=>s.id===l.sid);const parts=(l.parts||[]).map(p=>{const r=s?.res.find(r=>r.id===p.rid);return r&&p.min?esc(r.title)+' '+p.min+' min':''}).filter(Boolean);return [c,m,s].filter(Boolean).map(x=>esc(x.name)).join(' / ')+(parts.length?`<br><small>${parts.join(', ')}</small>`:'')}
const logTable=list=>list.length?`<table><tr><th>Date</th><th>Studied</th><th>Activity</th><th>Minutes</th><th></th></tr>${list.map(l=>`<tr><td>${esc(l.date)}</td><td>${where(l)}<br><small>${esc(l.notes)}</small></td><td>${byActivity(l).map(([a])=>esc(a)).join(', ')}</td><td>${+l.min}</td><td>${tools('log',l.id)}</td></tr>`).join('')}</table>`:'';
const newest=()=>[...db.logs].sort((a,b)=>b.date.localeCompare(a.date));
const totals=()=>[['Courses',db.courses.length],['Estimated study',hrs(sum(db.courses,courseEst))],['Actual study',hrs(sum(db.logs,l=>l.min))],['Completed',progress(db.courses.flatMap(subs))+'%']];

const ring=p=>`<div class="ring" style="--p:${p}" role="img" aria-label="${p}% complete"><span>${p}%</span></div>`;
function hero(){
  const all=db.courses.flatMap(subs),left=sum(all,subEst)-sum(all,doneMin);
  return `<section class="hero">${ring(progress(all))}<div><h3>${hrs(left)} of study left</h3><p>${all.filter(s=>s.done).length} of ${all.length} submodules completed. ${hrs(weeks(1)[0][1])} studied this week.</p></div></section>`;
}
const VIEWS={
Dashboard:()=>head('Dashboard',add('add-log','Record study time','','pri'))+hero()+stats(totals().slice(0,3))+`<div class="grid">${card('Weekly study hours',cols(weeks(8)))}${card('Estimated and actual',versus(db.courses))}</div>`+card('Recent study activity',logTable(newest().slice(0,6))),
Courses(){
  const c=db.courses.find(c=>c.id===open);
  if(c){const est=courseEst(c),did=sum(subs(c),doneMin);
    const box=(a,id,on,label)=>`<input type="checkbox" data-a="${a}" data-id="${id}" aria-label="${esc(label)} completed" ${on?'checked':''}>`;
    const fold=(id,name,isOpen,cls)=>`<button class="fold ${cls}" data-a="fold" data-id="${id}" aria-expanded="${isOpen}"><i>${isOpen?'▾':'▸'}</i>${esc(name)}</button>`;
    return head(esc(c.name),btn('back',ic('back')+'All courses')+' '+add('add-mod','Module',c.id,'pri'))+stats([['Completed',progress(subs(c))+'%'],['Remaining',hrs(est-did)],['Estimated',hrs(est)],['Actual',hrs(spent('cid',c.id))]])+bar(did,est)+`<div class="stack">${c.modules.map(m=>{const mo=!flip.has(m.id);return `<section class="card"><div class="row line"><span class="name">${box('done-mod',m.id,m.subs.length&&m.subs.every(x=>x.done),m.name)}${fold(m.id,m.name,mo,'big')}<small>${progress(m.subs)}% of ${hrs(modEst(m))}</small></span><span class="acts">${tools('mod',m.id)}${add('add-sub','Submodule',m.id)}</span></div>${mo?m.subs.map(s=>{const so=flip.has(s.id);return `<div class="sub"><div class="row line"><span class="name">${box('done',s.id,s.done,s.name)}${fold(s.id,s.name,so,s.done?'did':'')}<small>${subEst(s)} min${spent('sid',s.id)?', '+spent('sid',s.id)+' studied':''}</small></span><span class="acts">${tools('sub',s.id)}${btn('quick','Log time',s.id,'soft')}</span></div>${so?s.res.map(r=>`<div class="res row line"><span class="name">${box('done-res',r.id,isDone(s,r),r.title)}<span class="${isDone(s,r)?'did':''}">${esc(r.title)}</span><small>${esc(typeOf(r.type).name)}, ${Math.round(resEst(r))} min${resSpent(r.id)?', '+resSpent(r.id)+' studied':''}</small></span><span class="acts">${tools('res',r.id)}</span></div>`).join('')+add('add-res','Resource',s.id,'soft in'):''}</div>`}).join(''):''}</section>`}).join('')||card('Modules','')}</div>`}
  const terms=[...new Set(db.courses.map(c=>c.term))].sort((a,b)=>a.localeCompare(b,'en',{numeric:true}));
  return head('Courses',add('add-course','Add course','','pri'))+(terms.map(t=>`<h3>${esc(t)}</h3><div class="grid">${db.courses.filter(c=>c.term===t).map(c=>`<section class="card course"><div class="row line"><h3>${esc(c.name)}</h3>${ring(progress(subs(c)))}</div><small>${progress(subs(c))}% complete, ${hrs(courseEst(c)-sum(subs(c),doneMin))} remaining</small>${bar(spent('cid',c.id),courseEst(c))}${btn('view','Open course',c.id,'pri')} ${tools('course',c.id)}</section>`).join('')}</div>`).join('')||card('Start here','<p>Add your first course.</p>'));
},
'Study log':()=>head('Study log',add('add-log','Record study time','','pri'))+card('All entries',logTable(newest())),
Analytics(){
  const total=sum(db.logs,l=>l.min);let at=0;
  const mins=db.logs.flatMap(byActivity),names=[...new Set([...ACT,...mins.map(x=>x[0])])];
  const acts=names.map((a,i)=>[a,sum(mins.filter(x=>x[0]===a),x=>x[1]),COL[i%COL.length]]).filter(a=>a[1]);
  const stops=acts.map(([,v,c])=>`${c} ${at/total*100}% ${(at+=v)/total*100}%`).join();
  return head('Analytics')+stats(totals())+`<div class="grid">${card('Course hours',hbars(db.courses.map(c=>[c.name,spent('cid',c.id)])))}${card('Top 5 modules',hbars(db.courses.flatMap(c=>c.modules.map(m=>[c.name+' / '+m.name,spent('mid',m.id)])).filter(r=>r[1]).sort((a,b)=>b[1]-a[1]).slice(0,5)))}${card('Activity distribution',total?`<div class="row"><div class="pie" style="background:conic-gradient(${stops})"></div><div>${acts.map(([a,v,c])=>`<div><i class="dot" style="background:${c}"></i>${esc(a)}: ${hrs(v)} (${Math.round(100*v/total)}%)</div>`).join('')}</div></div>`:'')}${card('Estimated and actual',versus(db.courses))}${card('Weekly trend',cols(weeks(8)))}${card('Monthly trend',cols(months(6)))}${card('Course completion',db.courses.map(c=>`<div class="row"><span>${esc(c.name)}</span><small>${progress(subs(c))}%</small></div>${bar(progress(subs(c)),100)}`).join(''))}</div>`;
},
Settings:()=>head('Settings')+card('Resource types',`<p class="mute">Untick the ones you don’t use. Rename or change the minutes counted per unit.</p>${db.types.map(t=>`<div class="row line sub"><label class="pick"><input type="checkbox" data-a="show-type" data-id="${t.id}" ${t.on?'checked':''}>${esc(t.name)}<small>${t.rate} min × ${esc(t.unit)}</small></label><span>${tools('type',t.id)}</span></div>`).join('')}${add('add-type','Resource type')}`)+card('Backup and restore',`<p>Records live only in this browser. Export a backup regularly.</p><p>${btn('export','Export JSON','','pri')} ${btn('import','Restore from JSON')}</p><p>${btn('clear-sample','Remove sample data','','del')} ${btn('wipe','Erase everything','','del')}</p>`)
};
function render(){
  document.getElementById('nav').innerHTML=Object.keys(VIEWS).map(v=>btn('nav',ic({'Study log':'Log',Settings:'Data'}[v]||v)+v,v,v===view?'on':'')).join('');
  document.getElementById('app').innerHTML=VIEWS[view]();
}

/* Split minutes in proportion to weights; zero weights get the average */
function split(total,weights){
  const known=weights.filter(x=>x>0),avg=known.length?sum(known,x=>x)/known.length:1;
  const w=weights.map(x=>x>0?x:avg),all=sum(w,x=>x),exact=w.map(x=>total*x/all),out=exact.map(Math.floor);
  exact.map((x,i)=>[x-out[i],i]).sort((a,b)=>b[0]-a[0]).slice(0,total-sum(out,x=>x)).forEach(([,i])=>out[i]++);
  return out;
}
const modOf=v=>db.courses.find(c=>c.id===v.cid)?.modules.find(m=>m.id===v.mid);
const units=s=>s.res.length?s.res:[s];
function picked(v){return (modOf(v)?.subs||[]).flatMap(s=>{const all=sum(s.res,resEst);return units(s).filter(u=>v.picks.includes(u.id)).map(u=>({s,u,w:u===s?subEst(s):all?subEst(s)*resEst(u)/all:subEst(s)/s.res.length}))})}
const shares=v=>split(Math.floor(+v.min||0),picked(v).map(x=>x.w));
function preview(v){
  const p=picked(v);
  if(!p.length)return 'Tick what you finished. With nothing ticked, time goes to the module.';
  if(!(+v.min>=p.length))return 'Enter the total minutes to see the split.';
  const m=shares(v);return p.map((x,i)=>esc(x.u===x.s?x.s.name:x.u.title)+': '+m[i]+' min').join(' · ');
}
function checklist(v){
  return (modOf(v)?.subs||[]).map(s=>{const on=units(s).some(u=>v.picks.includes(u.id));
    return `<label class="pick"><input type="checkbox" name="sub" value="${s.id}" ${on?'checked':''}>${esc(s.name)}<small>${s.done?'done':subEst(s)+' min'}</small></label>`+(on?s.res.map(r=>`<label class="pick in"><input type="checkbox" name="pick" value="${r.id}" ${v.picks.includes(r.id)?'checked':''}>${esc(r.title)}<small>${isDone(s,r)?'done':Math.round(resEst(r))+' min'}</small></label>`).join(''):'')}).join('')||'<small>No submodules in this module yet.</small>';
}
const newRow=()=>({type:(db.types.find(t=>t.id==='video'&&t.on)||db.types.find(t=>t.on)||db.types[0]).id,title:'',qty:''});
const rowsHtml=rows=>`<fieldset><legend>Resources (optional)</legend>${rows.map((r,i)=>`<div class="rrow"><select data-i="${i}" data-k="type" aria-label="Resource type">${db.types.filter(t=>t.on||t.id===r.type).map(t=>`<option value="${t.id}" ${t.id===r.type?'selected':''}>${esc(t.name)}</option>`).join('')}</select><input data-i="${i}" data-k="title" placeholder="Title" aria-label="Title" value="${esc(r.title)}"><input data-i="${i}" data-k="qty" placeholder="${r.type==='video'?'mm:ss':esc(typeOf(r.type).unit)}" aria-label="Duration or amount" value="${esc(r.qty)}" pattern="\\d+(\\.\\d+)?|(\\d+:)?\\d+:[0-5]\\d" title="A number, or mm:ss for videos"><button type="button" class="ib" data-row="${i}" aria-label="Remove resource">✕</button></div>`).join('')}<button type="button" class="soft" data-row="add">${ic('plus')}Resource</button></fieldset>`;
/* Forms: field = [key, label, type, options(values)]. rapid = save and stay open for the next item */
function form(title,fields,values,done,rapid){
  const d=document.getElementById('dlg'),v={...values},added=[];
  const draw=()=>{
    d.innerHTML=`<form><h3>${title}</h3>${added.length?`<p class="ok" role="status">Added ${added.length}: ${added.map(esc).join(', ')}</p>`:''}${fields.map(([k,label,type='text',opts])=>{
      let el;
      if(type==='rows')return rowsHtml(v.rows);
      if(type==='picks')return `<fieldset><legend>${label}</legend>${checklist(v)}</fieldset><p id="split" class="ok">${preview(v)}</p>`;
      if(type==='unused')return `<fieldset><legend>${label}</legend>${(db.courses.find(c=>c.id===v.cid)?.modules||[]).map(m=>`<b>${esc(m.name)}</b>${m.subs.map(s=>`<label class="pick"><input type="checkbox" name="pick" value="${s.id}" ${v.picks.includes(s.id)?'checked':''}>${esc(s.name)}<small>${subEst(s)} min</small></label>`).join('')}`).join('')||'<small>This course has no submodules yet.</small>'}</fieldset><p id="split" class="ok">${preview(v)}</p>`;
      if(type==='check')return `<label class="pick"><input type="checkbox" name="${k}" ${v[k]?'checked':''}>${label}</label>`;
      if(type==='select'){const o=opts(v);if(!o.some(x=>x[0]===v[k]))v[k]=o[0]?.[0]??'';el=`<select name="${k}">${o.map(([a,b])=>`<option value="${esc(a)}" ${a===v[k]?'selected':''}>${esc(b)}</option>`).join('')}</select>`}
      else el=`<input name="${k}" type="${type}" value="${esc(v[k])}" ${['notes','adj','title'].includes(k)?'':'required'} ${k==='rate'?'step="any" min="0"':''} ${k==='min'?'min="1"':''} ${k==='qty'?'pattern="\\d+(\\.\\d+)?|(\\d+:)?\\d+:[0-5]\\d" title="A number, or mm:ss for videos"':''}>`;
      return `<label>${label}${el}</label>`}).join('')}${rapid?'<small>Enter adds and starts the next. ↓ and ↑ move between fields. Esc closes.</small>':''}<div class="row end"><button type="button" data-a="close">${rapid?'Close':'Cancel'}</button><button class="pri">${rapid?'Add and next':'Save'}</button></div></form>`;
    const f=d.querySelector('form');
    const at=(i,k)=>d.querySelector(`[data-i="${i}"][data-k="${k}"]`)?.focus?.();
    f.onclick=e=>{const b=e.target.closest?.('[data-row]');if(!b)return;const k=b.dataset.row;k==='add'?v.rows.push(newRow()):v.rows.splice(+k,1);draw();if(k==='add')at(v.rows.length-1,'qty')};
    const read=t=>{
      if(t.dataset?.i!==undefined){v.rows[t.dataset.i][t.dataset.k]=t.value;return}
      if(t.name==='pick')v.picks=t.checked?[...new Set([...v.picks,t.value])]:v.picks.filter(x=>x!==t.value);
      else v[t.name]=t.type==='checkbox'?t.checked:t.value;
      const p=v.picks&&document.getElementById('split');if(p)p.innerHTML=preview(v);
    };
    f.oninput=e=>read(e.target);
    f.onchange=e=>{const t=e.target;
      if(t.name==='sub'){const x=modOf(v).subs.find(x=>x.id===t.value),ids=units(x).map(u=>u.id),left=units(x).filter(u=>u===x?true:!isDone(x,u)).map(u=>u.id);
        v.picks=v.picks.filter(i=>!ids.includes(i)).concat(t.checked?(left.length?left:ids):[])}
      else read(t);
      if(v.picks&&(t.name==='cid'||t.name==='mid'))v.picks=[];
      if(t.tagName==='SELECT'||t.name==='sub'||t.name==='pick'){const top=d.querySelector('fieldset')?.scrollTop;draw();const box=d.querySelector('fieldset');if(box)box.scrollTop=top;if(t.dataset?.i!==undefined)at(t.dataset.i,'qty')}
    };
    f.onkeydown=e=>{const step={ArrowDown:1,ArrowUp:-1}[e.key];if(!step||e.target.tagName!=='INPUT'||e.target.type==='checkbox'||e.target.type==='date')return;
      const all=[...f.querySelectorAll('input')],next=all[all.indexOf(e.target)+step];if(next){e.preventDefault();next.focus();next.select?.()}};
    f.onsubmit=e=>{
      e.preventDefault();
      if(v.qty!==undefined&&v.type!=='video'&&String(v.qty).includes(':'))return alert('mm:ss is only for videos.');
      if(v.rows?.some(r=>r.type!=='video'&&r.qty.includes(':')))return alert('mm:ss is only for videos.');
      if(done({...v})===false)return;
      save();render();
      if(!rapid)return d.close();
      added.push(v.name||v.title||typeOf(v.type).name);
      for(const k of ['name','title','qty'])if(k in v)v[k]='';
      if('adj' in v)v.adj='';
      if(v.rows)v.rows=[newRow()];
      draw();d.querySelector(v.type?'[name=title]':'[name=name]')?.focus?.();
    };
  };
  draw();d.showModal();
}
const FIELDS={
  type:[['name','Name'],['unit','Counted in (pages, chapters, minutes…)'],['rate','Study minutes per unit','number']],
  course:[['name','Course name'],['term','Academic term']],
  mod:[['name','Module name']],
  sub:[['name','Submodule name'],['adj','Time in minutes (added to any resources)','number']],
  res:[['type','Resource type','select',v=>db.types.filter(t=>t.on||t.id===v.type).map(t=>[t.id,t.name])],['title','Title (optional)'],['qty','Amount (video: mm:ss; PDF: pages; chapters; or minutes)'],['adj','Manual adjustment (± minutes)','number']],
  log:[['date','Date','date'],['cid','Course','select',()=>db.courses.map(c=>[c.id,c.name])],
    ['mid','Module','select',v=>[['','Whole course'],...(db.courses.find(c=>c.id===v.cid)?.modules||[]).map(m=>[m.id,m.name])]],
    ['sid','Submodule','select',v=>[['','Whole module'],...(db.courses.find(c=>c.id===v.cid)?.modules.find(m=>m.id===v.mid)?.subs||[]).map(s=>[s.id,s.name])]],
    ['activity','Activity type (Video = follows each item’s type)','select',()=>ACT.map(a=>[a,a])],['min','Duration (minutes)','number'],['notes','Notes (optional)']]
};
const NEWLOG=[FIELDS.log[0],FIELDS.log[1],['mid','Module','select',v=>(db.courses.find(c=>c.id===v.cid)?.modules||[]).map(m=>[m.id,m.name])],['picks','Submodules','picks'],...FIELDS.log.slice(4)];
function addLogs({picks,...v}){
  const p=picked({...v,picks}),total=Math.round(+v.min);
  if(p.length>total){alert('Enter at least 1 minute per ticked item.');return false}
  const mins=shares({...v,picks}),bySub=new Map();
  p.forEach(({s,u},i)=>{const e=bySub.get(s)||{...v,id:uid(),sid:s.id,min:0,parts:[]};e.min+=mins[i];if(u===s)setSub(s,true);else{setRes(s,u,true);e.parts.push({rid:u.id,min:mins[i]})}bySub.set(s,e)});
  db.logs.push(...(p.length?bySub.values():[{...v,id:uid(),sid:'',min:total}]));
}
function reshare(l){
  const s=l.sid&&find('sub',l.sid)?.item,rs=(l.parts||[]).map(p=>s&&s.res.find(r=>r.id===p.rid)).filter(Boolean),m=split(l.min,rs.map(resEst));
  l.parts=rs.map((r,i)=>({rid:r.id,min:m[i]}));
}
/* Find an item and the list that holds it */
function find(kind,id){
  const mods=db.courses.flatMap(c=>c.modules),ss=mods.flatMap(m=>m.subs);
  const lists={type:[db.types],course:[db.courses],log:[db.logs],mod:db.courses.map(c=>c.modules),sub:mods.map(m=>m.subs),res:ss.map(s=>s.res)}[kind];
  for(const list of lists){const item=list.find(x=>x.id===id);if(item)return {list,item}}
}
const CHILD={mod:['course','modules'],sub:['mod','subs'],res:['sub','res']};
function edit(kind,id,parent,preset){
  const old=id&&find(kind,id).item;
  if(kind==='log'&&!db.courses.length)return alert('Add a course first.');
  const fields=!old&&kind==='log'?NEWLOG:!old&&kind==='sub'?[...FIELDS.sub,['rows','Resources','rows']]:FIELDS[kind];
  form((old?'Edit ':'Add ')+{course:'course',mod:'module',sub:'submodule',res:'resource',log:'study entry',type:'resource type'}[kind],fields,old||{date:iso(new Date()),adj:'',...(kind==='sub'?{rows:[newRow()]}:{}),...(kind==='log'?{picks:[],...preset}:{})},v=>{
    if(kind==='log'&&!old)return addLogs(v);
    if(kind==='log')v.min=+v.min;
    if(kind==='res'&&!v.title)v.title=typeOf(v.type).name;
    if(kind==='type')v.rate=+v.rate;
    if(old){Object.assign(old,v);if(kind==='log')reshare(old);return}
    const item={...v,id:uid(),...(kind==='course'?{modules:[]}:kind==='mod'?{subs:[]}:kind==='sub'?{res:[],done:false}:kind==='type'?{on:true}:{})};
    if(kind==='res'){const s=find('sub',parent).item;s.res.forEach(x=>x.done=isDone(s,x));s.done=false;flip.add(s.id)}
    const list=CHILD[kind]?find(CHILD[kind][0],parent).item[CHILD[kind][1]]:db[{log:'logs',type:'types'}[kind]||'courses'];
    if(kind==='sub'){item.res=v.rows.map(r=>({id:uid(),type:r.type,title:r.title||typeOf(r.type).name,qty:r.qty||0,adj:0}));delete item.rows}
    list.push(item);
  },!old&&['mod','sub','res'].includes(kind));
}
function remove(kind,id){
  if(kind==='type'&&db.courses.some(c=>subs(c).some(s=>s.res.some(r=>r.type===id))))return alert('This type is in use. Untick it to hide it instead.');
  if(!confirm('Delete this item and everything inside it, including its study entries?'))return;
  const {list,item}=find(kind,id);list.splice(list.indexOf(item),1);
  const key={course:'cid',mod:'mid',sub:'sid'}[kind];
  if(key)db.logs=db.logs.filter(l=>l[key]!==id);
  if(id===open)open=null;
}
function restore(){
  const i=document.createElement('input');i.type='file';i.accept='.json';
  i.onchange=async()=>{try{const d=JSON.parse(await i.files[0].text());if(!valid(d))throw 0;if(!confirm('Replace all current records with this backup?'))return;db=upgrade(d);canSave=true;open=null;save();render()}catch(e){alert('That file is not a valid StudyOS backup.')}};
  i.click();
}
const theme=t=>{document.documentElement.dataset.theme=t;try{localStorage.setItem(KEY+'.theme',t)}catch(e){}};
document.addEventListener('click',e=>{
  const t=e.target.closest('[data-a]');if(!t)return;
  const a=t.dataset.a,id=t.dataset.id,[verb,kind]=a.split('-');
  if(a==='close')return document.getElementById('dlg').close();
  if(a==='theme')return theme(document.documentElement.dataset.theme==='dark'?'light':'dark');
  if(a==='nav'){view=id;open=null}
  else if(a==='view'){view='Courses';open=id}
  else if(a==='back')open=null;
  else if(a==='done'){setSub(find('sub',id).item,t.checked);save()}
  else if(a==='done-mod'){find('mod',id).item.subs.forEach(s=>setSub(s,t.checked));save()}
  else if(a==='done-res'){const s=db.courses.flatMap(subs).find(s=>s.res.some(r=>r.id===id));setRes(s,s.res.find(r=>r.id===id),t.checked);save()}
  else if(a==='show-type'){find('type',id).item.on=t.checked;save()}
  else if(a==='fold'){flip.has(id)?flip.delete(id):flip.add(id)}
  else if(a==='quick'){for(const c of db.courses)for(const m of c.modules){const x=m.subs.find(x=>x.id===id);if(x)return edit('log',null,null,{cid:c.id,mid:m.id,picks:(units(x).filter(u=>u===x||!isDone(x,u)).length?units(x).filter(u=>u===x||!isDone(x,u)):units(x)).map(u=>u.id)})}}
  else if(a==='export'){const l=document.createElement('a');l.href=URL.createObjectURL(new Blob([JSON.stringify(db,null,2)],{type:'application/json'}));l.download='studyos-backup-'+iso(new Date())+'.json';l.click();return}
  else if(a==='import')return restore();
  else if(a==='clear-sample'){if(!confirm('Remove sample courses, including anything you added inside them?'))return;const ids=db.courses.filter(c=>c.sample).map(c=>c.id);db.courses=db.courses.filter(c=>!c.sample);db.logs=db.logs.filter(l=>!l.sample&&!ids.includes(l.cid));save()}
  else if(a==='wipe'){if(!confirm('Erase all courses and study entries? This cannot be undone.'))return;db={courses:[],logs:[],types:db.types};canSave=true;save()}
  else if(verb==='add')return edit(kind,null,id);
  else if(verb==='edit')return edit(kind,id);
  else if(verb==='del'){remove(kind,id);save()}
  render();
});
let saved;try{saved=localStorage.getItem(KEY+'.theme')}catch(e){}
theme(saved||'light');db=load();save();render();
