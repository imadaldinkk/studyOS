'use strict';
/* Runs from the bookmark, on the portal. Reads only; never opens quiz or exam pages. */
async function portalSync(app){
  const LMS='https://iimbx.edu.in';
  const cid=(decodeURIComponent(location.href).match(/course-v1:[^/?#]+/)||[])[0];
  if(!cid)return alert('Open your course page on the portal first, then click Sync.');
  if(location.origin!==LMS){alert('Switching to the course server. When the page loads, click Sync again.');location.href=LMS+'/courses/'+cid+'/bookmarks/';return}
  const box=document.body.appendChild(document.createElement('div'));
  box.style.cssText='position:fixed;top:10px;right:10px;z-index:99999;background:#2e5e4e;color:#fff;padding:12px;font:14px sans-serif';
  const get=async u=>{const r=await fetch(u,{credentials:'include'});if(!r.ok)throw new Error(r.status+' on '+u.split('?')[0]);return r};
  const lastCue=async m=>{const u=m.transcriptTranslationUrl;if(!u)return 0;const t=await(await get(u.replace('__lang__',m.transcriptLanguage||'en'))).json();return t.end&&t.end.length?t.end[t.end.length-1]/1000:0};
  const probe=url=>new Promise(ok=>{const v=document.createElement('video'),end=x=>{clearTimeout(t);ok(x);v.removeAttribute('src')},t=setTimeout(()=>end(0),8000);v.preload='metadata';v.onloadedmetadata=()=>end(isFinite(v.duration)?v.duration:0);v.onerror=()=>end(0);v.src=url});
  const length=async m=>{if(m.duration)return m.duration;for(const u of m.sources||[])if(/\.(mp4|webm)/i.test(u)){const x=await probe(u);if(x)return x}try{return await lastCue(m)}catch(e){return 0}};
  const chapters=text=>{if(!/textbook|reading|read |refer/i.test(text))return 0;const set=new Set();for(const hit of text.matchAll(/chapters?\s*((?:\d+(?:\s*(?:,|&|and|-|–|to)\s*)*)+)/gi))for(const part of hit[1].split(/,|&|and/)){const [a,b]=(part.match(/\d+/g)||[]).map(Number);for(let i=a;i&&i<=(b||a)&&i<a+40;i++)set.add(i)}return set.size};
  try{
    box.textContent='Reading course list...';
    const me=await(await get('/api/user/v1/me')).json();
    const d=await(await get('/api/courses/v1/blocks/?course_id='+encodeURIComponent(cid)+'&username='+encodeURIComponent(me.username)+'&depth=all&requested_fields=children,completion&student_view_data=video')).json();
    const B=d.blocks,kids=b=>(b.children||[]).map(i=>B[i]).filter(Boolean);
    const root=B[d.root],out={name:root.display_name,modules:[]};
    const clock=s=>Math.floor(s/60)+':'+String(Math.round(s%60)).padStart(2,'0');
    for(const ch of kids(root)){
      const mod={name:ch.display_name,subs:[]};out.modules.push(mod);
      for(const seq of kids(ch)){
        box.textContent='Reading '+seq.display_name;
        const res=[],quiz=[],exam=/assessment|exam|quiz/i.test(seq.display_name);
        for(const v of kids(seq)){
          const parts=kids(v),probs=parts.filter(p=>p.type==='problem');
          quiz.push(...probs);
          let doc=null;
          if(!probs.length&&!exam)try{doc=new DOMParser().parseFromString(await(await get('/xblock/'+v.id)).text(),'text/html')}catch(e){}
          for(const p of parts){
            const el=doc&&doc.querySelector('[data-usage-id="'+p.id+'"]');
            const item={pid:p.id,title:p.display_name};
            if(p.type==='discussion'||/^\s*discussion/i.test(p.display_name||v.display_name)){res.push({...item,type:'discussion',qty:1});continue}
            if(p.type==='video'){
              let sec=p.student_view_data&&p.student_view_data.duration;
              const m=el&&el.querySelector('[data-metadata]');
              if(!sec&&m)try{sec=await length(JSON.parse(m.getAttribute('data-metadata')))}catch(e){}
              res.push({...item,type:'video',qty:sec?clock(sec):0});
            }else if(p.type==='html'&&el){
              el.querySelectorAll('script,style').forEach(x=>x.remove());
              const words=el.textContent.trim().split(/\s+/).length;
              const pdfs=el.querySelectorAll('a[href*=".pdf"]');
              pdfs.forEach((a,i)=>res.push({...item,pid:p.id+'#'+i,type:'pdf',title:a.textContent.trim()||'PDF',qty:0}));
              const ch=chapters(el.textContent);
              if(ch)res.push({...item,pid:p.id+'#ch',type:'textbook',title:'Textbook reading',qty:ch});
              if(words>80)res.push({...item,type:'text',qty:Math.max(1,Math.round(words/200))});
            }else if(p.type==='pdf'){res.push({...item,type:'pdf',qty:0})}
          }
        }
        if(quiz.length)res.push({pid:seq.id+'#quiz',type:'quiz',title:seq.display_name,qty:1});
        else if(exam&&!res.length)res.push({pid:seq.id+'#quiz',type:'quiz',title:seq.display_name,qty:1});
        mod.subs.push({name:seq.display_name,res});
      }
    }
    location.href=app+'#sync='+encodeURIComponent(JSON.stringify(out));
  }catch(e){box.textContent='Sync failed: '+e.message}
}

/* Runs inside StudyOS: adds new items only. */
function mergeSync(data,replaceManual){
  const num=(s,re)=>(String(s).match(re)||[])[1];
  const same=(a,b,re)=>{const x=num(a,re),y=num(b,re);return x&&y?x===y:a.trim().toLowerCase()===b.trim().toLowerCase()};
  let c=db.courses.find(c=>c.name.trim().toLowerCase()===data.name.trim().toLowerCase());
  if(!c)db.courses.push(c={id:uid(),name:data.name,term:'',modules:[]});
  let quiz=db.types.find(t=>t.id==='quiz'||t.name.toLowerCase()==='quiz');
  if(!quiz)db.types.push(quiz={id:'quiz',name:'Quiz',unit:'quizzes',rate:20,on:true});
  let disc=db.types.find(t=>t.name.toLowerCase()==='discussion');
  if(!disc)db.types.push(disc={id:'discussion',name:'Discussion',unit:'discussions',rate:10,on:true});
  if(!db.syncTicksCleared){
    const logged=new Set(db.logs.flatMap(l=>(l.parts||[]).map(p=>p.rid)));
    for(const x of c.modules.flatMap(m=>m.subs)){
      if(db.logs.some(l=>l.sid===x.id&&!(l.parts||[]).length))continue;
      x.res.forEach(r=>{if(r.pid&&!logged.has(r.id))r.done=false});
      if(x.res.some(r=>r.pid))x.done=x.res.every(r=>r.done);
    }
    db.syncTicksCleared=true;
  }
  const kind=t=>t==='quiz'?quiz.id:t==='discussion'?disc.id:['video','text','pdf','textbook'].includes(t)?t:'other';
  let added=0,blank=0,fixed=0;
  for(const dm of data.modules){
    let m=c.modules.find(m=>same(m.name,dm.name,/module\s*(\d+)/i));
    if(!m)c.modules.push(m={id:uid(),name:dm.name,subs:[]});
    for(const ds of dm.subs){
      const re=/^\s*M?(\d+\.\d+)/i,n=num(ds.name,re);
      let s=m.subs.find(s=>same(s.name,ds.name,re));
      if(!s)m.subs.push(s={id:uid(),name:n?'M'+n+ds.name.replace(re,''):ds.name,adj:'',done:false,res:[]});
      for(const r of ds.res){
        const x=s.res.find(x=>x.pid===r.pid);if(!x)continue;
        if(!num(x.qty,/([1-9])/)&&num(r.qty,/([1-9])/)){x.qty=r.qty;fixed++}
        if(r.type==='discussion'&&x.type!==disc.id){x.type=disc.id;x.qty=1;fixed++}
        if(!num(x.qty,/([1-9])/))blank++;
      }
      if(s.res.some(r=>!r.pid))continue;
      if(!s.res.length&&+s.adj&&ds.res.length){if(!replaceManual)continue;s.adj=''}
      for(const r of ds.res){
        if(s.res.some(x=>x.pid===r.pid))continue;
        s.res.forEach(x=>x.done=isDone(s,x));
        s.res.push({id:uid(),pid:String(r.pid),type:kind(r.type),title:String(r.title),qty:r.qty,adj:0,done:s.done});
        s.done=s.res.every(x=>x.done);added++;if(!num(r.qty,/([1-9])/))blank++;
      }
    }
  }
  return {added,blank,fixed};
}

function takeSync(){
  if(!location.hash.startsWith('#sync='))return;
  const raw=location.hash.slice(6);history.replaceState(null,'',location.pathname);
  if(!canSave)return alert('Restore your backup first.');
  let data;try{data=JSON.parse(decodeURIComponent(raw))}catch(e){return alert('Sync data was incomplete. Try again.')}
  if(!confirm('Add new items from "'+data.name+'"?'))return;
  const replace=confirm('Some submodules may have minutes you typed by hand.\n\nOK: replace those minutes with portal items.\nCancel: keep them and skip those submodules.');
  const before=JSON.stringify(db);
  try{const r=mergeSync(data,replace);save();render();alert(r.added+' items added, '+r.fixed+' updated. '+r.blank+' have no length or page count: please fill those in.')}
  catch(e){db=JSON.parse(before);alert('Sync failed. Nothing was changed.')}
}

/* Textbook entries with no count: count the chapters in the title, e.g. "Chapter 1, 2, 8" = 3. */
const plainSave=save;
save=function(){
  for(const s of db.courses.flatMap(subs))for(const r of s.res){
    if(r.type!=='textbook'||+r.qty||!/chap|ch\./i.test(r.title))continue;
    const set=new Set();
    for(const [,a,b] of r.title.matchAll(/(\d+)(?:\s*(?:-|–|to)\s*(\d+))?/g))for(let i=+a;i<=+(b||a)&&i<+a+40;i++)set.add(i);
    if(set.size)r.qty=set.size;
  }
  plainSave();
};

const settingsView=VIEWS.Settings;
VIEWS.Settings=()=>settingsView()+card('Portal sync',`<p>Drag this button to your bookmarks bar, then click it on your course page.</p><p><a href="javascript:${encodeURIComponent('('+portalSync.toString()+')('+JSON.stringify(location.origin+location.pathname)+')')}" onclick="alert('Drag me to the bookmarks bar.');return false">Sync to StudyOS</a></p>`);
window.addEventListener('hashchange',takeSync);
takeSync();
