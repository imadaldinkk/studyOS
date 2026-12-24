'use strict';
const KEY='studyos.v1';
const TYPES={video:['Video','Duration (minutes or mm:ss)'],text:['Text content','Reading time (minutes)'],textbook:['Textbook chapters','Number of chapters'],pdf:['PDF','Number of pages'],article:['Article','Number of articles'],other:['Other','Estimated minutes']};
const ACT=['Video','Reading','Textbook','PDF','Article','Revision','Practice','Assignment','Other'];
const COL=['#4453c4','#0f8f7e','#d08a1e','#b8434e','#7a55b8','#2f87b5','#6d8c3a','#c4568f','#848a9c'];
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const iso=d=>new Date(d-d.getTimezoneOffset()*6e4).toISOString().slice(0,10);
const ago=n=>{const d=new Date();d.setDate(d.getDate()-n);return iso(d)};
const monday=()=>ago((new Date().getDay()+6)%7);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const sum=(a,f)=>a.reduce((t,x)=>t+f(x),0);
const hrs=m=>(m/60).toFixed(1).replace(/\.0$/,'')+' h';

/* Estimates (all in minutes) */
const num=q=>String(q).includes(':')?String(q).split(':').reduce((t,p)=>t*60+ +p,0)/60:+q||0;
const RATE={video:2,text:2,textbook:60,pdf:10,article:20,other:1};
const resEst=r=>num(r.qty)*RATE[r.type]+(+r.adj||0);
function subEst(s){
  const video=sum(s.res.filter(r=>r.type==='video'),r=>num(r.qty))*2;
  const rest=sum(s.res,r=>r.type==='video'?+r.adj||0:resEst(r));
  return Math.max(0,Math.ceil(video/15-1e-9)*15+rest+(+s.adj||0));
}
const modEst=m=>sum(m.subs,subEst), courseEst=c=>sum(c.modules,modEst);
const subs=c=>c.modules.flatMap(m=>m.subs);
const progress=list=>list.length?Math.round(100*list.filter(s=>s.done).length/list.length):0;
const spent=(key,id)=>sum(db.logs.filter(l=>l[key]===id),l=>l.min);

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
function load(){
  let raw=null;
  try{raw=localStorage.getItem(KEY);if(raw){const d=JSON.parse(raw);if(!valid(d))throw 0;return d}}
  catch(e){canSave=false;alert('Saved data could not be read. It has been left untouched and nothing will be saved until you restore a backup.');return {courses:[],logs:[]}}
  return sample();
}
function save(){
  if(!canSave)return;
  try{localStorage.setItem(KEY,JSON.stringify(db))}catch(e){alert('Could not save in this browser. Export a backup from the Data page.')}
}

/* Views */
const btn=(a,label,id='',cls='')=>`<button class="${cls}" data-a="${a}" data-id="${id}">${label}</button>`;
const tools=(kind,id)=>btn('edit-'+kind,'Edit',id,'link')+btn('del-'+kind,'Delete',id,'link del');
const head=(t,extra='')=>`<div class="head"><h2>${t}</h2><div>${extra}</div></div>`;
const card=(t,body)=>`<section class="card"><h3>${t}</h3>${body||'<p class="mute">Nothing here yet.</p>'}</section>`;
const stats=a=>`<div class="stats">${a.map(([k,v])=>`<div><b>${v}</b><small>${k}</small></div>`).join('')}</div>`;
const bar=(v,max,cls='')=>`<div class="bar ${cls}"><i style="width:${max?Math.min(100,100*v/max):0}%"></i></div>`;
const hbars=rows=>{const max=Math.max(0,...rows.map(r=>r[1]));return rows.map(([n,v])=>`<div class="row"><span>${esc(n)}</span><small>${hrs(v)}</small></div>${bar(v,max)}`).join('')};
const cols=rows=>{const max=Math.max(1,...rows.map(r=>r[1]));return `<div class="cols">${rows.map(([n,v])=>`<div>${v?hrs(v):''}<i style="height:${75*v/max}%"></i>${n}</div>`).join('')}</div>`};
const versus=list=>{const max=Math.max(0,...list.flatMap(c=>[courseEst(c),spent('cid',c.id)]));return list.map(c=>`<div class="row"><span>${esc(c.name)}</span><small>${hrs(spent('cid',c.id))} actual of ${hrs(courseEst(c))} estimated</small></div>${bar(courseEst(c),max,'e')}${bar(spent('cid',c.id),max)}`).join('')};
function weeks(n){return [...Array(n)].map((_,i)=>{const d=new Date(monday()+'T12:00');d.setDate(d.getDate()-7*(n-1-i));const a=iso(d),e=new Date(d);e.setDate(e.getDate()+6);const b=iso(e);return [d.getDate()+'/'+(d.getMonth()+1),sum(db.logs.filter(l=>l.date>=a&&l.date<=b),l=>l.min)]})}
function months(n){return [...Array(n)].map((_,i)=>{const d=new Date();d.setDate(1);d.setMonth(d.getMonth()-(n-1-i));const k=iso(d).slice(0,7);return [d.toLocaleString('en',{month:'short'}),sum(db.logs.filter(l=>l.date.startsWith(k)),l=>l.min)]})}
function where(l){const c=db.courses.find(c=>c.id===l.cid),m=c?.modules.find(m=>m.id===l.mid),s=m?.subs.find(s=>s.id===l.sid);return [c,m,s].filter(Boolean).map(x=>esc(x.name)).join(' / ')}
const logTable=list=>list.length?`<table><tr><th>Date</th><th>Studied</th><th>Activity</th><th>Minutes</th><th></th></tr>${list.map(l=>`<tr><td>${esc(l.date)}</td><td>${where(l)}<br><small>${esc(l.notes)}</small></td><td>${esc(l.activity)}</td><td>${+l.min}</td><td>${tools('log',l.id)}</td></tr>`).join('')}</table>`:'';
const newest=()=>[...db.logs].sort((a,b)=>b.date.localeCompare(a.date));
const totals=()=>[['Courses',db.courses.length],['Estimated study',hrs(sum(db.courses,courseEst))],['Actual study',hrs(sum(db.logs,l=>l.min))],['Submodules completed',progress(db.courses.flatMap(subs))+'%']];

const VIEWS={
Dashboard:()=>head('Dashboard',btn('add-log','Record study time','','pri'))+stats([...totals(),['This week',hrs(weeks(1)[0][1])]])+`<div class="grid">${card('Weekly study hours',cols(weeks(8)))}${card('Estimated and actual',versus(db.courses))}</div>`+card('Recent study activity',logTable(newest().slice(0,6))),
Courses(){
  const c=db.courses.find(c=>c.id===open);
  if(c)return head(esc(c.name),btn('back','All courses')+' '+btn('add-mod','Add module',c.id,'pri'))+stats([['Term',esc(c.term)],['Estimated',hrs(courseEst(c))],['Actual',hrs(spent('cid',c.id))],['Complete',progress(subs(c))+'%']])+`<div class="stack">${c.modules.map(m=>`<section class="card"><div class="row"><h3>${esc(m.name)}</h3><span><small>${hrs(modEst(m))} estimated, ${hrs(spent('mid',m.id))} actual</small> ${btn('add-sub','Add submodule',m.id,'link')}${tools('mod',m.id)}</span></div>${m.subs.map(s=>`<div class="sub"><div class="row"><span><input type="checkbox" data-a="done" data-id="${s.id}" aria-label="Completed" ${s.done?'checked':''}> <b>${esc(s.name)}</b></span><span><small>${subEst(s)} min estimated, ${spent('sid',s.id)} actual</small> ${btn('add-res','Add resource',s.id,'link')}${tools('sub',s.id)}</span></div>${s.res.map(r=>`<div class="res row"><span>${esc(r.title)} <small>${TYPES[r.type][0]}, ${esc(r.qty)}; ${+resEst(r).toFixed(1)} min${r.type==='video'?' before rounding':''}</small></span><span>${tools('res',r.id)}</span></div>`).join('')}</div>`).join('')}</section>`).join('')||card('Modules','')}</div>`;
  const terms=[...new Set(db.courses.map(c=>c.term))].sort((a,b)=>a.localeCompare(b,'en',{numeric:true}));
  return head('Courses',btn('add-course','Add course','','pri'))+(terms.map(t=>`<h3>${esc(t)}</h3><div class="grid">${db.courses.filter(c=>c.term===t).map(c=>`<section class="card"><h3>${esc(c.name)}</h3><small>${progress(subs(c))}% complete. ${hrs(spent('cid',c.id))} of ${hrs(courseEst(c))}</small>${bar(progress(subs(c)),100)}${btn('view','Open',c.id)} ${tools('course',c.id)}</section>`).join('')}</div>`).join('')||card('Start here','<p>Add your first course.</p>'));
},
'Study log':()=>head('Study log',btn('add-log','Record study time','','pri'))+card('All entries',logTable(newest())),
Analytics(){
  const total=sum(db.logs,l=>l.min);let at=0;
  const acts=ACT.map((a,i)=>[a,sum(db.logs.filter(l=>l.activity===a),l=>l.min),COL[i]]).filter(a=>a[1]);
  const stops=acts.map(([,v,c])=>`${c} ${at/total*100}% ${(at+=v)/total*100}%`).join();
  return head('Analytics')+stats(totals())+`<div class="grid">${card('Course hours',hbars(db.courses.map(c=>[c.name,spent('cid',c.id)])))}${card('Module hours',hbars(db.courses.flatMap(c=>c.modules.map(m=>[c.name+' / '+m.name,spent('mid',m.id)]))))}${card('Activity distribution',total?`<div class="row"><div class="pie" style="background:conic-gradient(${stops})"></div><div>${acts.map(([a,v,c])=>`<div><i class="dot" style="background:${c}"></i>${a}: ${hrs(v)} (${Math.round(100*v/total)}%)</div>`).join('')}</div></div>`:'')}${card('Estimated and actual',versus(db.courses))}${card('Weekly trend',cols(weeks(8)))}${card('Monthly trend',cols(months(6)))}${card('Course completion',db.courses.map(c=>`<div class="row"><span>${esc(c.name)}</span><small>${progress(subs(c))}%</small></div>${bar(progress(subs(c)),100)}`).join(''))}</div>`;
},
Data:()=>head('Data')+card('Backup and restore',`<p>Records live only in this browser. Export a backup regularly.</p><p>${btn('export','Export JSON','','pri')} ${btn('import','Restore from JSON')}</p><p>${btn('clear-sample','Remove sample data','','del')} ${btn('wipe','Erase everything','','del')}</p>`)
};
function render(){
  document.getElementById('nav').innerHTML=Object.keys(VIEWS).map(v=>btn('nav',v,v,v===view?'on':'')).join('');
  document.getElementById('app').innerHTML=VIEWS[view]();
}

/* Forms: field = [key, label, type, options(values)] */
function form(title,fields,values,done){
  const d=document.getElementById('dlg'),v={...values};
  const draw=()=>{
    d.innerHTML=`<form><h3>${title}</h3>${fields.map(([k,label,type='text',opts])=>{
      let el;
      if(type==='select'){const o=opts(v);if(!o.some(x=>x[0]===v[k]))v[k]=o[0]?.[0]??'';el=`<select name="${k}">${o.map(([a,b])=>`<option value="${esc(a)}" ${a===v[k]?'selected':''}>${esc(b)}</option>`).join('')}</select>`}
      else el=`<input name="${k}" type="${type}" value="${esc(v[k])}" ${k==='notes'?'':'required'} ${k==='min'?'min="1"':''} ${k==='qty'?'pattern="\\d+(\\.\\d+)?|(\\d+:)?\\d+:[0-5]\\d" title="A number, or mm:ss for videos"':''}>`;
      return `<label>${label}${el}</label>`}).join('')}<div class="row"><button type="button" data-a="close">Cancel</button><button class="pri">Save</button></div></form>`;
    const f=d.querySelector('form');
    f.oninput=e=>{v[e.target.name]=e.target.value};
    f.onchange=e=>{v[e.target.name]=e.target.value;if(e.target.tagName==='SELECT')draw()};
    f.onsubmit=e=>{e.preventDefault();if(v.qty!==undefined&&v.type!=='video'&&String(v.qty).includes(':'))return alert('mm:ss is only for videos.');done(v);d.close();save();render()};
  };
  draw();d.showModal();
}
const FIELDS={
  course:[['name','Course name'],['term','Academic term']],
  mod:[['name','Module name']],
  sub:[['name','Submodule name'],['adj','Manual adjustment (± minutes)','number']],
  res:[['type','Resource type','select',()=>Object.entries(TYPES).map(([k,t])=>[k,t[0]])],['title','Title'],['qty','Amount: video mm:ss or minutes; text minutes; chapters; PDF pages; articles; other minutes'],['adj','Manual adjustment (± minutes)','number']],
  log:[['date','Date','date'],['cid','Course','select',()=>db.courses.map(c=>[c.id,c.name])],
    ['mid','Module','select',v=>[['','Whole course'],...(db.courses.find(c=>c.id===v.cid)?.modules||[]).map(m=>[m.id,m.name])]],
    ['sid','Submodule','select',v=>[['','Whole module'],...(db.courses.find(c=>c.id===v.cid)?.modules.find(m=>m.id===v.mid)?.subs||[]).map(s=>[s.id,s.name])]],
    ['activity','Activity type','select',()=>ACT.map(a=>[a,a])],['min','Duration (minutes)','number'],['notes','Notes (optional)']]
};
/* Find an item and the list that holds it */
function find(kind,id){
  const mods=db.courses.flatMap(c=>c.modules),ss=mods.flatMap(m=>m.subs);
  const lists={course:[db.courses],log:[db.logs],mod:db.courses.map(c=>c.modules),sub:mods.map(m=>m.subs),res:ss.map(s=>s.res)}[kind];
  for(const list of lists){const item=list.find(x=>x.id===id);if(item)return {list,item}}
}
const CHILD={mod:['course','modules'],sub:['mod','subs'],res:['sub','res']};
function edit(kind,id,parent){
  const old=id&&find(kind,id).item;
  if(kind==='log'&&!db.courses.length)return alert('Add a course first.');
  form((old?'Edit ':'Add ')+{course:'course',mod:'module',sub:'submodule',res:'resource',log:'study entry'}[kind],FIELDS[kind],old||{date:iso(new Date()),adj:0},v=>{
    if(kind==='log')v.min=+v.min;
    if(old)return Object.assign(old,v);
    const item={...v,id:uid(),...(kind==='course'?{modules:[]}:kind==='mod'?{subs:[]}:kind==='sub'?{res:[],done:false}:{})};
    const list=CHILD[kind]?find(CHILD[kind][0],parent).item[CHILD[kind][1]]:db[kind==='log'?'logs':'courses'];
    list.push(item);
  });
}
function remove(kind,id){
  if(!confirm('Delete this item and everything inside it, including its study entries?'))return;
  const {list,item}=find(kind,id);list.splice(list.indexOf(item),1);
  const key={course:'cid',mod:'mid',sub:'sid'}[kind];
  if(key)db.logs=db.logs.filter(l=>l[key]!==id);
  if(id===open)open=null;
}
function restore(){
  const i=document.createElement('input');i.type='file';i.accept='.json';
  i.onchange=async()=>{try{const d=JSON.parse(await i.files[0].text());if(!valid(d))throw 0;if(!confirm('Replace all current records with this backup?'))return;db=d;canSave=true;open=null;save();render()}catch(e){alert('That file is not a valid StudyOS backup.')}};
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
  else if(a==='done'){find('sub',id).item.done=t.checked;save()}
  else if(a==='export'){const l=document.createElement('a');l.href=URL.createObjectURL(new Blob([JSON.stringify(db,null,2)],{type:'application/json'}));l.download='studyos-backup-'+iso(new Date())+'.json';l.click();return}
  else if(a==='import')return restore();
  else if(a==='clear-sample'){if(!confirm('Remove sample courses, including anything you added inside them?'))return;const ids=db.courses.filter(c=>c.sample).map(c=>c.id);db.courses=db.courses.filter(c=>!c.sample);db.logs=db.logs.filter(l=>!l.sample&&!ids.includes(l.cid));save()}
  else if(a==='wipe'){if(!confirm('Erase all courses and study entries? This cannot be undone.'))return;db={courses:[],logs:[]};canSave=true;save()}
  else if(verb==='add')return edit(kind,null,id);
  else if(verb==='edit')return edit(kind,id);
  else if(verb==='del'){remove(kind,id);save()}
  render();
});
let saved;try{saved=localStorage.getItem(KEY+'.theme')}catch(e){}
theme(saved||'light');db=load();save();render();
