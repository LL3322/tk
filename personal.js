'use strict';
// Only personal annotations and preferences live here. Question contents and attempts
// stay in the existing database. Only complete backups include the personal profile.
const studyHub=(()=>{
 const KEY='tk.personal.v1', prefs=['tk.theme','tk.skin','tk.shuffle','tk.dedup','tk.mastery','tk.keys'];
 const blank=()=>({version:1,items:{},pages:{},goal:10,priority:'balanced',deadline:'',font:100,spacing:0,accent:'blue'});
 const text=(s,len)=>typeof s==='string'?s.slice(0,len):'';
 const bounded=(n,min,max,def)=>Number.isInteger(n)&&n>=min&&n<=max?n:def;
 const pick=(x,arr)=>arr.includes(x)?x:arr[0];
 const dateString=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))?s:'';
 const pairs=obj=>obj&&typeof obj==='object'&&!Array.isArray(obj)?Object.entries(obj):[];
 const allowedPage=/^[\w-]{1,80}\.[\w-]{1,80}\.[1-9]\d{0,3}$/;
 function annotation(v,page){
  const a={note:text(v?.note,16000),at:bounded(v?.at,0,8640000000000000,0)};
  if(page){
   a.star=v?.star===true;
   a.marks=Array.isArray(v?.marks)?v.marks.filter(m=>Array.isArray(m)&&m.length===4&&m.every(n=>Number.isFinite(n)&&n>=0&&n<=100)&&m[0]+m[2]<=100.01&&m[1]+m[3]<=100.01).slice(0,100):[]
  }else a.folder=text(v?.folder,48).trim();
  return a
 }
 function normalize(v,ids){
  const p=blank();
  p.goal=bounded(v?.goal,1,200,10);
  p.priority=pick(v?.priority,['balanced','review','new']);
  p.deadline=dateString(v?.deadline);
  p.font=pick(v?.font,[100,90,110,125,140]);
  p.spacing=pick(v?.spacing,[0,1.6,2,2.3]);
  p.accent=pick(v?.accent,['blue','teal','plum']);
  for(const [key,item] of pairs(v?.items)){
   if(!/^[1-9]\d*$/.test(key))continue;
   const id=ids===undefined?+key:ids[key];
   if(Number.isSafeInteger(id)&&id>0){
    const row=annotation(item,false);
    if(p.items[id])combine(p.items,{[id]:row},false);
    else p.items[id]=row
   }
  }
  for(const [key,item] of pairs(v?.pages))if(allowedPage.test(key))p.pages[key]=annotation(item,true);
  return p
 }
 function read(){
  const value=localStorage.getItem(KEY);
  return value?normalize(JSON.parse(value)):blank()
 }
 let profile=blank();
 try{profile=read()}catch{tell('未能读取个人资料，请先导出备份并检查浏览器存储空间')}
 function appearance(){
  const root=document.documentElement;
  applyTheme();
  root.dataset.accent=root.dataset.skin==='classic'?profile.accent:'blue';
  root.dataset.type=profile.font===100?'':String(profile.font);
  root.style.setProperty('--study-zoom',profile.font/100);
  root.dataset.spacing=String(profile.spacing);
  root.style.setProperty('--study-spacing',profile.spacing||1.8);
  updateThemeControls()
 }
 appearance();
 function save(profileNext){
  try{localStorage.setItem(KEY,JSON.stringify(profileNext))}
  catch{throw Error('个人资料保存失败，请先检查浏览器可用空间。')}
  profile=profileNext
 }
 window.addEventListener('storage',e=>{
  if(e.key===KEY)profile=read();
  if([KEY,'tk.skin','tk.theme'].includes(e.key))appearance()
 });
 function combine(local,incoming,page){
  for(const [k,v] of Object.entries(incoming)){
   const prev=local[k];
   if(!prev){local[k]=v;continue}
   // Never discard a different note when merging two devices.
   const both=[prev.note,v.note].filter(Boolean);
   const separator='\n\n—— 合并笔记 ——\n\n';
   const note=uniq(both.flatMap(s=>s.split(separator))).join(separator);
   if(note.length>16000)throw Error('同一题或书页的两份笔记过长，请精简后再合并。');
   const merged={note,at:Math.max(prev.at,v.at)};
   if(page){
    merged.star=prev.star||v.star;
    merged.marks=uniq(prev.marks.concat(v.marks).map(m=>JSON.stringify(m))).map(m=>JSON.parse(m));
    if(merged.marks.length>100)throw Error('同一页的标记超过 100 处，请整理后再合并。')
   }else merged.folder=prev.folder||v.folder;
   local[k]=merged
  }
 }
 const isReadKey=k=>/^tk\.(?:lastCourse|lastVolume\.[\w-]{1,80}|read\.[\w-]{1,80}\.[\w-]{1,80})$/.test(k);
 const readingKeys=()=>Object.keys(localStorage).filter(isReadKey);
 window.tkProfile={
  export:()=>({ ...read(),reading:Object.fromEntries(readingKeys().map(k=>[k,localStorage.getItem(k)])),prefs:Object.fromEntries(prefs.map(k=>[k,localStorage.getItem(k)])),exam:window.examProfile?.export() }),
  import(data,mode,ids){
   if(!data||data.version!==1)throw Error('个人资料版本无法识别，请检查备份。');
   const incoming=normalize(data,ids),replace=mode==='replace';
   const next=replace?incoming:read();
   if(!replace){
    combine(next.items,incoming.items,false);combine(next.pages,incoming.pages,true)
   }
   const positions=pairs(data.reading).filter(([k,v])=>isReadKey(k)&&typeof v==='string'&&
    (k.startsWith('tk.read.')?/^[1-9]\d{0,3}$/.test(v):/^[\w-]{1,80}$/.test(v)));
   const restoreKeys=uniq([KEY,...prefs,'tk.exam.v1',...readingKeys(),...positions.map(x=>x[0])]);
   const before=restoreKeys.map(k=>[k,localStorage.getItem(k)]);
   const put=(k,v)=>v===null?localStorage.removeItem(k):localStorage.setItem(k,v);
   try{
    if(replace)for(const k of prefs){
     const v=data.prefs?.[k];
     if(v===null){put(k,null);continue}
     if(typeof v!=='string')continue;
     if(k==='tk.keys'){
      if(v.length>4096)throw Error('快捷键设置无效。');
      const keys=JSON.parse(v);
      if(!keys||typeof keys!=='object'||Array.isArray(keys))throw Error('快捷键设置无效。')
     }else if(k==='tk.skin'){
      if(!Object.hasOwn(skins,v))continue
     }else if(!(k==='tk.theme'?['light','dark']:k==='tk.mastery'?['1','2','3']:['0','1']).includes(v))continue;
     put(k,v)
    }
    if(replace&&data.reading)for(const k of readingKeys())put(k,null);
    for(const [k,v] of positions)if(replace||localStorage.getItem(k)===null)put(k,v);
    save(next);
    if(replace||data.exam!==undefined)window.examProfile?.import(data.exam,mode,ids);
    appearance()
   }catch(error){
    for(const [k] of before)localStorage.removeItem(k);
    for(const [k,v] of before)put(k,v);
    profile=read();appearance();throw error
   }
  }
 };
 const DAY=86400000;
 function calendar(t=Date.now()){
  const d=new Date(t);
  return Math.round(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/DAY)
 }
 const iso=d=>new Date(d*DAY).toISOString().slice(0,10);
 const shortDay=d=>iso(d).slice(5).replace('-','/');
 const limitStreak=()=>bounded(+localStorage.getItem('tk.mastery'),1,3,2);
 const item=id=>profile.items[id]||{folder:'',note:''};
 const tags=q=>uniq(String(q.tags||'').split(/[,，、;；\s|#]+/).map(x=>x.trim()).filter(x=>x&&!/^(标红|历年简答|\d{4}.*第\d+题)$/.test(x))).slice(0,20);
 const topics=q=>{const t=tags(q);return t.length?t:[q.topic||q.lesson?.title||'未标考点']};
 const deadline=()=>profile.deadline?Math.round(Date.parse(profile.deadline)/DAY)-calendar():null;
 const success=q=>q.correct??q.status==='right';
 function groupBy(rows,kind){
  const map=new Map();
  for(const q of rows){
   const keys=kind==='topic'?topics(q):[kind==='scope'?scopeLabel(q.scope):q.type];
   for(const k of keys){
    if(!map.has(k))map.set(k,{name:k,qs:[],ok:0,miss:0,review:0,fresh:0});
    const g=map.get(k);g.qs.push(q);
    if(q.status==='new')g.fresh++;
    else if(success(q))g.ok++;
    else g.miss++;
    if(q.status==='wrong')g.review++
   }
  }
  return map
 }
 // Break ties between equally useful new questions by alternating types and sources.
 // This keeps the first plan varied even when the imported bank is ordered by paper.
 function diversify(queue){
  const types=new Map(),sources=new Map(),slots=[],fresh=[];
  for(const [i,x] of queue.entries()){
   if(!x.fresh)continue;
   const {type,scope,bank}=x.q,key=JSON.stringify([type,bank,scope]);
   const turn=sources.get(key)||0;
   sources.set(key,turn+1);slots.push(i);fresh.push({x,i,turn})
  }
  fresh.sort((a,b)=>b.x.score-a.x.score||a.turn-b.turn||a.i-b.i);
  for(const entry of fresh){
   const type=entry.x.q.type;
   entry.round=types.get(type)||0;
   types.set(type,entry.round+1)
  }
  fresh.sort((a,b)=>b.x.score-a.x.score||a.round-b.round||a.turn-b.turn||a.i-b.i);
  slots.forEach((i,k)=>queue[i]=fresh[k].x)
 }
 function schedule(rows,grouped=false){
  const key=grouped?practiceKey:q=>q.id;
  const now=calendar(),ids=new Map(rows.map(q=>[q.id,key(q)])),latest=new Map(),todayIds=new Set();
  for(const r of learning.results){
   if(!ids.has(r.qid))continue;
   if(!r.historyOnly)latest.set(r.qid,r);
   if(r.at>0&&calendar(r.at)===now)todayIds.add(ids.get(r.qid))
  }
  if(grouped)rows=uniquePractice(rows,true);
  const groups=groupBy(rows,'topic'),until=deadline();
  const current=profile.priority,urgent=until!==null&&until>=0&&until<=3;
  const queue=rows.map(q=>{
   const r=latest.get(q.id),streak=q.streak||0,wrong=q.status==='wrong',fresh=q.status==='new';
   const age=r?.at?Math.max(0,now-calendar(r.at)):null;
   const gap=!success(q)?1:[1,1,3,7,14,30][Math.min(streak,5)];
   const due=!fresh&&q.status!=='removed'&&(age===null?wrong:age>=gap);
   const weakness=Math.max(...topics(q).map(t=>{
    const g=groups.get(t);return g.miss/(g.miss+g.ok+1)
   }));
   const label=wrong?(success(q)?'待巩固':q.wrong_count>1?'反复出错':'错题'):fresh?'新题':due?'到期复习':q.status==='removed'?'已移出':'回顾';
   // Separate answered-today and manually dismissed questions from the normal plan.
   const score=(wrong?85:due?69:fresh?54:10)+Math.min(5,q.wrong_count||0)*5+
    weakness*40+(due?Math.min(15,age||0):0)+(!urgent&&current==='new'&&fresh?55:0)+
    ((current==='review'||urgent)&&(wrong||due)?30:0)+(item(q.id).folder?4:0);
   return {q,label,age,gap,due,wrong,fresh,today:todayIds.has(key(q)),score,weakness,checks:r?.checks}
  }).sort((a,b)=>b.score-a.score||a.q.number-b.q.number);
  diversify(queue);
  const eligible=queue.filter(x=>!x.today&&x.q.status!=='removed');
  const goal=Math.min(profile.goal,eligible.length+todayIds.size),done=todayIds.size;
  const wanted=Math.max(0,goal-done);
  const batch=eligible.slice(0,wanted);
  if(current==='balanced'&&!urgent&&wanted>=3){
   const reserve=eligible.filter(x=>x.fresh).slice(0,Math.floor(wanted*.3));
   for(const x of reserve)if(!batch.includes(x)){
    let i=batch.length-1;while(i>=0&&batch[i].fresh)i--;
    if(i>=0)batch[i]=x
   }
  }
  return {queue,batch,goal,done,until,urgent,eligible}
 }
 const kindsOf=batch=>[['错题',batch.filter(x=>x.wrong)],['新题',batch.filter(x=>x.fresh)],['回顾',batch.filter(x=>!x.wrong&&!x.fresh)]].filter(x=>x[1].length);
 const intent=()=>({balanced:'均衡练习',review:'优先复习',new:'优先新题'})[profile.priority];
 const planText=plan=>!plan.goal?'暂无待练题':plan.done>=plan.goal?'今日目标已完成':!plan.batch.length?'今天没有更多待练题':kindsOf(plan.batch).map(([t,x])=>t+' '+x.length).join('　');
 const untilText=p=>p.until===null||p.until<0?'':p.until?'距目标日 '+p.until+' 天':'今天是目标日';
 const launchPlan=p=>p.batch.length?button('goPlan','开始今日练习 · '+p.batch.length+' 题','Play','primary'):button('insights','查看学习数据','ChartColumn','outline');
 function today(rows){
  const p=schedule(rows,dedupOn()),draft=window.examProfile?.hasDraft();
  return `<section class="todayPlan card" aria-label="今日计划">
   <div class="planMain"><div class="dayDial" style="--progress:${Math.min(100,rate(p.done,p.goal))}%">${ic(p.done>=p.goal?'Check':'Target',23)}</div>
   <div class="planLead"><h2>今日计划 <span>${p.done} / ${p.goal} 题</span></h2>
    <div class="planWhy">${[untilText(p),planText(p)].filter(Boolean).join('　')}</div></div>
    <div class="planLinks">${button('planInfo','推荐依据','CircleHelp','small link muted')}${button('preferences','调整计划','SlidersHorizontal','small link muted')}</div>
    ${launchPlan(p)}</div>
   <div class="hubTools">${[['exams',draft?'继续考试':'模拟考试','GraduationCap'],['insights','学习数据','ChartNoAxesCombined'],['notes','笔记收藏','NotebookText'],['focus','专项突破','Target']].map(a=>button(...a,'link')).join('')}</div>
   </section>`
 }
 function describe(x){
  const s=[x.label];
  if(x.q.wrong_count)s.push('曾错 '+x.q.wrong_count+' 次');
  if(x.age!==null)s.push(x.age?'上次在 '+x.age+' 天前':'今天已练');
  if(x.weakness>=.3)s.push('相关考点有错题');
  if(item(x.q.id).folder)s.push('已收藏');
  return s.join(' · ')
 }
 function planInfo(){
  const p=schedule(bankItems(),dedupOn());
  modal('今天为什么练这些题',`<p class="muted">${intent()} · 今日已练 ${p.done} 道不同的题，目标 ${p.goal} 题。${p.urgent?'临近目标日，增加了复习权重。':''}优先考虑反复出错的题、复习间隔、薄弱考点和收藏。优先级相同的新题会交替安排不同题型和范围。连续答对后，建议间隔 1、3、7、14、30 天复习。移出的错题不再自动推荐。</p>
   <p>${planText(p)}</p>${p.batch.map(x=>`<div class="planReason"><strong>${esc(scopeLabel(x.q.scope))} · 第 ${x.q.number} 题 · ${esc(qTypeLabel(x.q.type))}　${esc(topics(x.q)[0])}</strong><small>${describe(x)}</small></div>`).join('')}
   <div class="foot">${button('preferences','调整计划',null,'link')}${launchPlan(p)}</div>`)
 }
 function goPlan(){
  const p=schedule(bankItems(),dedupOn());
  if(!p.batch.length)return home();
  return launch(p.batch.map(x=>x.q),'今日计划')
 }

 function nextStep(rows){
  const set=new Set(rows.map(r=>r.question.id));
  const missed=new Set(rows.filter(r=>r.done&&!r.isCorrect).map(r=>r.question.id));
  if(!missed.size)return '';
  const pool=total.filter(q=>missed.has(q.id)).map(q=>({...q,status:'wrong',correct:false}));
  const weak=[...groupBy(pool,'topic').values()].filter(x=>x.name!=='未标考点').sort((a,b)=>b.miss-a.miss)[0];
  if(!weak)return '';
  const grouped=dedupOn(),seen=grouped?new Set(total.filter(q=>set.has(q.id)).map(practiceKey)):null;
  const banks=new Set(pool.map(x=>x.bank)),other=total.filter(q=>banks.has(q.bank)&&!set.has(q.id)&&!seen?.has(practiceKey(q))&&topics(q).includes(weak.name)&&q.status!=='removed');
  const src=schedule(other,grouped).queue.slice(0,5).map(x=>x.q);
  eventMap.followTopic=()=>launch(src,'同类巩固');
  return `<div class="nextStep"><small>建议再练</small><strong>${esc(weak.name)}</strong><div>本次有 ${weak.miss} 道相关题未答对</div>${src.length?button('followTopic','换 '+src.length+' 道同类题','Target','outline small'):button('insights','查看掌握情况','ChartColumn','link small')}</div>`
 }
 const choose=(id,label,values,value)=>`<label>${label}<select id="${id}">${values.map(([key,name])=>`<option value="${esc(key)}" ${key===value?'selected':''}>${esc(name)}</option>`).join('')}</select></label>`;
 function themeEntry(){
  const {skin,theme}=document.documentElement.dataset;
  return button('themes',`<span class="themeArt" data-art="${skin}"></span><strong>主题外观</strong><span class="themeCurrent">${skins[skin]} · ${theme==='dark'?'深色':'浅色'}</span>${ic('ChevronRight',17)}`,null,'themeEntry')
 }
 function updateThemeControls(){
  const {skin,theme}=document.documentElement.dataset;
  const dark=theme==='dark';
  $('meta[name="theme-color"]').content=getComputedStyle(document.documentElement).getPropertyValue('--blue').trim();
  const icon=$('#top [data-do="theme"]');
  if(icon)icon.innerHTML=ic(dark?'Sun':'Moon');
  const entry=$('.themeEntry',pop);
  if(entry)entry.outerHTML=themeEntry();
  if(!pop.classList.contains('themePicker'))return;
  for(const el of $$('[data-swatch]',pop))el.setAttribute('aria-pressed',el.dataset.swatch===skin);
  for(const el of $$('[data-tone]',pop))el.setAttribute('aria-pressed',el.dataset.tone===theme);
 }
 function themes(){
  const options=Object.entries(skins).map(([key,name])=>button('setSkin:'+key,
   `<span class="themeArt" data-art="${key}"><span class="themeCheck">${ic('Check',16)}</span></span>
    <span class="themeCaption"><strong>${name}</strong><span class="swatches" aria-hidden="true"><i></i><i></i><i></i></span></span>`,null,'themeTile',`data-swatch="${key}"`)).join('');
  modal('主题外观',`<div class="themeModes"><span>点选后自动保存</span><div role="group" aria-label="显示模式">
    ${button('setTone:light','浅色','Sun','small','data-tone="light"')}${button('setTone:dark','深色','Moon','small','data-tone="dark"')}</div></div>
    <div class="themeGrid" role="group" aria-label="选择主题">${options}</div>
    <div class="themeFoot">${button('settings','返回设置',null,'link')}${button('close','完成',null,'primary')}</div>`,'wide themePicker');
  updateThemeControls()
 }
 function setSkin(value){
  if(!Object.hasOwn(skins,value))return;
  localStorage.setItem('tk.skin',value);
  appearance()
 }
 function setTone(value){
  if(!['light','dark'].includes(value))return;
  localStorage.setItem('tk.theme',value);
  appearance()
 }
 function preferences(){
  modal('学习计划与显示',`<form id="profileForm">
   <div class="planForm">
    <label>每天练几道不同的题<input type="number" id="dailyGoal" inputmode="numeric" min="1" max="200" required value="${profile.goal}"></label>
    ${choose('priority','练习偏好',[['balanced','均衡练习'],['review','优先复习'],['new','优先新题']],profile.priority)}
    <label class="fullRow">目标日期（选填）<input type="date" id="deadline" value="${profile.deadline}"><small>最后 3 天优先巩固错题和到期题。每天按当前选中的题库统计。</small></label>
    <label class="fullRow shuffleSetting"><input type="checkbox" id="doShuffle" ${localStorage.getItem('tk.shuffle')==='1'?'checked':''}>打乱选择题选项</label>
    ${choose('typeSize','答题字号', [90,100,110,125,140].map(x=>[x,x+'%']),profile.font)}
    ${choose('spacing','行距',[[0,'默认'],[1.6,'紧凑'],[2,'宽松'],[2.3,'加宽']],profile.spacing)}
    ${document.documentElement.dataset.skin==='classic'?choose('accent','经典配色',[['blue','靛蓝'],['teal','松绿'],['plum','紫藤']],profile.accent):''}
    ${choose('tone','显示模式',[['light','浅色'],['dark','深色']],document.documentElement.dataset.theme)}
   </div>
   <div class="foot">${button('keySettings','快捷键','Keyboard','link')}<span class="grow"></span>${button('close','取消')}<button class="btn primary">保存设置</button></div>
  </form>`);
  $('#profileForm').onsubmit=e=>{
   e.preventDefault();
   try{
    const next={...read(),goal:+$('#dailyGoal').value,priority:$('#priority').value,deadline:$('#deadline').value,font:+$('#typeSize').value,spacing:+$('#spacing').value,accent:$('#accent')?.value||profile.accent};
    save(next);localStorage.setItem('tk.theme',$('#tone').value);localStorage.setItem('tk.shuffle',$('#doShuffle').checked?'1':'0');
    appearance();pop.close();
    if(screen==='home')home();else if(screen!=='exam')header();
    tell('已保存，选项顺序从下一次新练习生效')
   }catch(err){tell(err.message)}
  }
 }
 function wrongIntro(wrongs){
  return `<section class="card smartWrong"><div><h2>错题复习</h2><p class="muted" id="dueCount"></p></div>
   <select id="wrongOrder" aria-label="错题排序"><option value="smart">优先复习</option><option value="many">错误最多</option><option value="recent">最近作答</option><option value="due">仅看到期</option></select>
   ${button('wrongDue','复习到期题','Timer','outline small')}</section>`
 }
 let byId=new Map(),dueQuestions=[];
 function sortWrong(wrongs){
  const sorted=schedule(wrongScopeItems()).queue.filter(x=>x.wrong);
  byId=new Map(sorted.map(x=>[x.q.id,x]));
  const rows=new Map(wrongs.map(q=>[q.id,q]));
  const mode=$('#wrongOrder')?.value;
  if(mode==='recent')return wrongs;
  if(mode==='many')return wrongs.slice().sort((a,b)=>b.wrong_count-a.wrong_count);
  return sorted.filter(x=>mode!=='due'||x.due).map(x=>rows.get(x.q.id)).filter(Boolean)
 }
 function updateWrong(list){
  dueQuestions=list.filter(q=>byId.get(q.id)?.due);
  $('[data-do="wrongDue"]').disabled=!dueQuestions.length;
  $('#dueCount').textContent='已到期 '+dueQuestions.length+' 题'+(dedupOn()?'，去重后 '+practiceCount(dueQuestions)+' 题':'')+'，连续答对 '+limitStreak()+' 次自动移出。'
 }
 function wrongLabel(q){
  const x=byId.get(q.id);
  if(!x)return '';
  const missed=x.checks?.filter(a=>!a).length;
  return '连对 '+(q.streak||0)+' / '+limitStreak()+'　'+(x.due?'已到期':'建议 '+Math.max(1,x.gap-(x.age||0))+' 天后复习')+(missed?'　漏答 '+missed+' 点':'')
 }
 const minutes=s=>s<=0?'—':s<60?Math.ceil(s)+' 秒':Math.round(s/60)+' 分钟';
 function activity(rows,n){
  const days=new Map(),now=calendar();
  for(let i=n-1;i>=0;i--)days.set(now-i,{d:now-i,attempts:0,right:0,seconds:0});
  const ids=new Set(rows.map(q=>q.id));
  let timeless=0;
  for(const r of learning.results){
   if(!ids.has(r.qid))continue;
   if(!r.at){timeless++;continue}
   const day=days.get(calendar(r.at));if(!day)continue;
   day.attempts++;day.right+=Number(r.right);day.seconds+=r.seconds||0
  }
  const all=[...days.values()],sum=k=>all.reduce((a,d)=>a+d[k],0);
  const max=Math.max(1,...all.map(x=>x.attempts));
  return `<div class="section-head"><h2>近 ${n} 天</h2><div class="chips">${[7,14,30].map(v=>choice('trend',v,v+' 天',v===n)).join('')}</div></div>
   <div class="statTotal"><div><small>作答次数</small><b>${sum('attempts')}</b></div><div><small>正确率</small><b>${sum('attempts')?rate(sum('right'),sum('attempts'))+'%':'—'}</b></div><div><small>计入用时</small><b>${minutes(sum('seconds'))}</b></div></div>
   <div class="studyGraph" tabindex="0" aria-label="每天作答次数、用时和正确率，可横向滚动">${all.map(x=>`<div class="graphDay"><b>${x.attempts||'·'}</b><div class="graphTrack"><i style="height:${rate(x.attempts,max)}%"><i style="height:${rate(x.right,x.attempts)}%"></i></i></div><small>${x.d===now?'今天':shortDay(x.d)}</small><strong>${x.attempts?rate(x.right,x.attempts)+'%':'—'}</strong><small>${minutes(x.seconds)}</small></div>`).join('')}</div>
   <p class="graphNote"><i></i>答对　<i></i>答错　用时只计已记录的作答。${timeless?timeless+' 条旧记录没有日期，仅计入下方掌握情况。':''}</p>`
 }
 let grouped=[],dimension='topic',span=7,maxShown=40;
 function drawGraph(){
  $('#studyTrend').innerHTML=activity(bankItems(),span);
  const el=$('.studyGraph');el.scrollLeft=el.scrollWidth
 }
 function drawGroups(){
  const search=$('#topicQuery').value.trim().toLowerCase();
  const entries=grouped.map((g,i)=>[g,i]).filter(([g])=>g.name.toLowerCase().includes(search));
  $('#studyGroups').innerHTML=entries.slice(0,maxShown).map(([g,i])=>{
   const done=g.qs.length-g.fresh;
   return `<div class="topicLine"><div><strong>${esc(g.name)}</strong><small>答对 ${g.ok} / 已练 ${done}　待巩固 ${g.review}　未练 ${g.fresh}</small></div>
    <div class="topicRate">${pctbar(g.ok,done)}<b>${done?rate(g.ok,done)+'%':'—'}</b></div>
    ${button('topicGo:'+i,'练习 '+practiceCount(g.qs)+' 题',null,'outline small')}</div>`
  }).join('')+(entries.length>maxShown?button('moreGroups','查看更多','ChevronDown','link full'):'')+(!entries.length?'<p class="muted">当前范围里没有匹配内容。</p>':'')
 }
 function updateDimension(v){
  dimension=v;maxShown=40;
  grouped=[...groupBy(bankItems(),dimension).values()].sort((a,b)=>b.review-a.review||b.miss-a.miss||b.fresh-a.fresh||b.qs.length-a.qs.length);
  $('#studyTabs').innerHTML=[['topic','知识点'],['scope','章节 / 试卷'],['type','题型']].map(([k,t])=>choice('dimension',k,t,k===dimension)).join('');
  $('#topicQuery').value='';drawGroups()
 }
 function navigate(view){
  if(pop.open)pop.close();
  if(location.hash!=='#view='+view)history.pushState({},'','./#view='+view);
  screen=view;header();window.scrollTo(0,0)
 }
 const back=()=>button('reload','回到首页','ArrowLeft','link small');
 function insights(focus=false){
  navigate('insights');
  main.innerHTML=titleBlock('学习数据',back())+`<section class="card" id="studyTrend"></section>
   <section class="card topicPanel" id="focusPanel"><div class="section-head"><h2>掌握情况</h2><div id="studyTabs" class="chips"></div></div>
   <p class="muted">${esc(selection.map(titleOf).join('、'))} · 按每题最近一次作答统计，待巩固的项目排在前面。一个题目可涉及多个考点。</p>
   ${fieldSearch('topicQuery','查找考点、章节或题型')}<div id="studyGroups"></div></section>`;
  $('#topicQuery').oninput=()=>{maxShown=40;drawGroups()};
  updateDimension(dimension);drawGraph();
  if(focus)$('#focusPanel').scrollIntoView()
 }
 function topicGo(i){
  const g=grouped[i];
  const on=dedupOn(),seen=on?practicedKeys(bankItems()):null;
  const sorted=schedule(g.qs,on).queue.map(x=>x.q),weak=sorted.filter(q=>q.status==='wrong'),fresh=sorted.filter(q=>q.status==='new'&&!seen?.has(practiceKey(q)));
  modal(g.name,`<p class="muted">${on?'去重后 ':''}${sorted.length} 道题，${weak.length} 道待巩固，${fresh.length} 道未练。</p><div class="topicActions">${button('focusAll','优先练薄弱题 · 共 '+sorted.length+' 题','Target','primary full')}${weak.length?button('focusMiss','只练错题 · '+weak.length+' 题','RotateCcw','outline full'):''}${fresh.length?button('focusNew','只练新题 · '+fresh.length+' 题','Plus','outline full'):''}${button('focusRead','背诵本组','BookOpen','link full')}</div>`);
  eventMap.focusAll=()=>launch(sorted,'专项练习');
  eventMap.focusMiss=()=>launch(weak,'错题巩固');
  eventMap.focusNew=()=>launch(fresh,'新题练习');
  eventMap.focusRead=()=>launch(sorted,'背题')
 }

 function controls(q,seen){
  const a=item(q.id);
  return button('memo:'+q.id,a.note?'查看笔记':'记笔记','NotebookText','link small'+(a.note?'':' muted'))+
   button('favorite:'+q.id,a.folder?'已收藏':'收藏','Bookmark','link small'+(a.folder?' saved':' muted'))+
   (seen?button('related:'+q.id,'练同类题','Waypoints','link small'):'')+editButton(q)
 }
 window.personalTools=(q,seen)=>`<div class="personalTools" data-owner="${q.id}" data-seen="${seen}">${controls(q,seen)}</div>`;
 function saveItem(id,props){
  const next=read(),v={...next.items[id],...props,at:Date.now()};
  if(!v.note&&!v.folder)delete next.items[id];
  else next.items[id]=annotation(v,false);
  save(next);
  pop.close();
  if(screen==='notes')drawNotes();
  for(const node of $$('.personalTools[data-owner="'+id+'"]'))node.innerHTML=controls({id},node.dataset.seen==='true')
 }
 function memo(id){
  const a=item(id);
  modal('个人笔记',`<p class="muted">写下容易混淆的地方和下次解题的思路。笔记随完整备份保存。</p>
   <textarea id="memoText" autofocus maxlength="16000" aria-label="个人笔记" placeholder="在这里写笔记…">${esc(a.note)}</textarea>
   <div class="foot">${a.note?button('clearNote','删除','Trash2','link muted'):''}<span class="grow"></span>${button('close','取消')}${button('saveNote','保存笔记','Save','primary')}</div>`);
  eventMap.saveNote=()=>{
   const note=$('#memoText').value.trim();
   if(!note){$('#memoText').focus();return}
   saveItem(id,{note});tell('已保存到笔记收藏')
  };
  eventMap.clearNote=async()=>{if(await ask('删除这条笔记','收藏和作答进度会保留。','删除',null,true))saveItem(id,{note:''})}
 }
 const folders=()=>uniq(Object.values(profile.items).map(a=>a.folder).filter(Boolean));
 function favorite(id){
  const current=item(id).folder,all=uniq(['默认收藏',...folders()]);
  modal(current?'管理收藏':'收藏到',`<form id="favForm">
   ${choose('savedFolder','选择收藏夹',all.map(x=>[x,x]),current||all[0])}
   <label class="newFolder">或新建收藏夹<input maxlength="48" id="newFolder" placeholder="输入分类名称，如考前再看"></label>
   <div class="foot">${current?button('unfavorite','取消收藏',null,'link muted'):''}<span class="grow"></span><button class="btn primary">${current?'保存分类':'确认收藏'}</button></div></form>`);
  $('#favForm').onsubmit=e=>{
   e.preventDefault();
   try{const folder=$('#newFolder').value.trim()||$('#savedFolder').value;saveItem(id,{folder});tell('已收藏至「'+folder+'」')}
   catch(err){tell(err.message)}
  };
  eventMap.unfavorite=()=>{saveItem(id,{folder:''});tell('已取消收藏，个人笔记保留')}
 }
 let notesRows=[],shownNotes=[],limitNotes=25,category='all';
 function drawNotes(){
  const filter=$('#noteSearch').value.trim().toLowerCase();
  const list=uniq(notesRows.map(q=>item(q.id).folder).filter(Boolean));
  if(category.startsWith('folder:')&&!list.includes(category.slice(7)))category='all';
  $('#folderSelect').innerHTML=choose('noteFolder','',[['all','全部'],['note','有笔记'],['saved','全部收藏'],...list.map(f=>['folder:'+f,'收藏夹 · '+f])],category);
  $('#noteFolder').setAttribute('aria-label','选择笔记或收藏夹');
  $('#noteFolder').onchange=e=>{category=e.target.value;limitNotes=25;drawNotes()};
  shownNotes=notesRows.filter(q=>{
   const a=item(q.id);
   if(!a.folder&&!a.note)return false;
   return (category==='all'||category==='note'&&a.note||category==='saved'&&a.folder||category==='folder:'+a.folder)
    &&(contains(q,filter)||[a.note,a.folder].join(' ').toLowerCase().includes(filter))
  }).sort((a,b)=>item(b.id).at-item(a.id).at);
  $('#noteActions').innerHTML=`<small>共 ${shownNotes.length} 题</small><span class="grow"></span>${category.startsWith('folder:')?button('renameFolder','重命名','Pencil','small link'):''}${shownNotes.length?button('practiceNotes','练习所选范围','Play','small primary'):''}`;
  $('#noteList').innerHTML=shownNotes.length?shownNotes.slice(0,limitNotes).map(q=>{
   const a=item(q.id);
   return `<article class="noteRow"><small>${esc(titleOf(q.subject_id))} · ${markName(q)}${a.folder?'　'+ic('Bookmark',14)+' '+esc(a.folder):''}</small>
    <h3>${richText(q.content)}</h3>${a.note?'<div class="noteCopy">'+esc(a.note)+'</div>':''}
    <div class="noteOps">${controls(q,false)}${button('single:'+q.id,'练习本题','Play','link small')}</div>
    <details class="entry"><summary>展开原题和解析${ic('ChevronDown',17)}</summary>${solution(q)}</details></article>`
  }).join('')+(shownNotes.length>limitNotes?button('noteMore','查看更多','ChevronDown','full link'):''):empty('这里暂时没有题目','在练习时点击「记笔记」或「收藏」，就能在这里分类复习。',back(),'NotebookText')
 }
 async function notebook(){
  navigate('notes');
  main.innerHTML=titleBlock('笔记收藏',back())+`<section class="card myNotes"><div class="filters">${fieldSearch('noteSearch','搜索笔记、题干、收藏夹')}<div id="folderSelect"></div></div><div id="noteActions" class="actions"></div><div id="noteList">读取中…</div></section>`;
  const input=$('#noteSearch');
  notesRows=await fetchItems(total.filter(q=>item(q.id).note||item(q.id).folder));
  bindCorrections($('#noteList'),notesRows,drawNotes)
  if(!input.isConnected)return;
  input.oninput=()=>{limitNotes=25;drawNotes()};drawNotes()
 }
 async function renameFolder(){
  const old=category.slice(7),name=await ask('重命名收藏夹','所有题库中此分类的题目会一并移动。若名称已存在，将合并两组收藏。','保存',old);
  if(!name||name===old)return;
  if(name.length>48)return tell('收藏夹名称最多 48 个字符。');
  const next=read();
  for(const a of Object.values(next.items))if(a.folder===old)a.folder=name;
  save(next);category='folder:'+name;drawNotes()
 }
 function related(id){
  const source=total.find(x=>x.id===+id);if(!source)return tell('题目已不在本机题库中。');
  const on=dedupOn();
  const candidates=total.filter(x=>x.bank===source.bank&&x.id!==source.id&&x.status!=='removed'&&(!on||practiceKey(x)!==practiceKey(source)));
  const common=tags(source);
  const exact=candidates.filter(x=>source.topic&&source.topic===x.topic||tags(x).some(t=>common.includes(t)));
  const similar=exact.length?exact:candidates.filter(x=>x.scope===source.scope&&x.type===source.type);
  if(!similar.length)return tell('这个范围暂时没有其他同类题。');
  const rows=schedule(similar,on).queue.map(x=>x.q);
  modal('练同类题',`<p>${exact.length?'同知识点或相同讲解':'没有相同知识点，改看本范围的同题型'} · 共 ${rows.length} 题</p><p class="muted">优先练习错题和薄弱项。当前练习将暂停，可从练习记录继续。背题模式不保存进度。</p>
   <div class="foot">${button('close','留在本题')}${button('similarRun','开始练习 · '+Math.min(rows.length,10)+' 题','Play','primary')}</div>`);
  eventMap.similarRun=async()=>{
   if(locked)return;
   if(screen==='quiz'&&!isStudy()){await syncSave();if(saveDirty)return}
   return launch(rows,'同类练习',10)
  }
 }
 function pageNote(key){return annotation(profile.pages[key],true)}
 function savePage(key,props){
  if(!allowedPage.test(key))throw Error('无法定位当前页');
  const next=read(),a=annotation({...next.pages[key],...props,at:Date.now()},true);
  if(!a.note&&!a.star&&!a.marks.length)delete next.pages[key];else next.pages[key]=a;
  save(next)
 }
 Object.assign(eventMap,{planInfo,goPlan,preferences,themes,setSkin,setTone,insights:()=>insights(),focus:()=>insights(true),dimension:updateDimension,moreGroups:()=>{maxShown+=60;drawGroups()},
  trend:n=>{span=+n;drawGraph()},topicGo,wrongDue:()=>startSelection(dueQuestions,'到期错题','错题'),
  notes:notebook,memo,favorite,related,practiceNotes:()=>launch(shownNotes,'笔记收藏'),noteMore:()=>{limitNotes+=25;drawNotes()},renameFolder});
 return {today,themeEntry,nextStep,insights,notebook,wrongIntro,wrongLabel,sortWrong,updateWrong,pageNote,savePage,
  pages:course=>Object.entries(profile.pages).filter(([key])=>key.startsWith(course+'.')).sort((a,b)=>b[1].at-a[1].at)}
})();
