'use strict';
const $ = (s,el=document) => el.querySelector(s), $$=(s,el=document)=>[...el.querySelectorAll(s)];
const main=$('#main'), pop=$('#pop');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ic=(n,size=19)=>`<svg class="ico" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">${glyphs[n]||''}</svg>`;
const button=(act,label,icon,cls='',extra='')=>`<button type="button" data-do="${esc(act)}" class="btn ${cls}" ${extra}>${icon?ic(icon):''}${label}</button>`;
const tool=(act,title,icon,cls='')=>button(act,'',icon,'tool '+cls,`title="${esc(title)}" aria-label="${esc(title)}"`);
const uniq = xs => [...new Set(xs)];
const rate = (num,total) => total ? Math.round(num/total*100) : 0;
const empty=(title,body,cta='',icon='BookOpen')=>`<div class="empty">${ic(icon,36)}<h3>${esc(title)}</h3><p>${esc(body)}</p>${cta}</div>`;
const choice=(key,value,label,active)=>button(key+':'+value,esc(label),null,'chip'+(active?' on':''),`aria-pressed="${active}"`);
const pctbar=(a,b)=>`<div class="bar" role="progressbar" aria-label="已练进度" aria-valuenow="${rate(a,b)}" aria-valuemin="0" aria-valuemax="100"><i style="width:${rate(a,b)}%"></i></div>`;
const shortTitle = name => name;
const meta=q=>[q.scope, q.description?.split(' · ')[0] || '第 '+q.number+' 题'].filter(Boolean).join('　');
const titleOf=id=>banks.find(b=>b.id===id)?.name||'历史练习';
const eventMap=Object.create(null);
let learning={results:[],sessions:[]};
let banks=[],groups=[],total=[],sessions=[],courseBooks=[],screen='',tId,loaded=new Map();
let selection=[],scopes=[],kinds=[],limit=10,mode='随机',scopeMode='全部',range=[1,100],order='new';
function tell(msg){const t=$('#toast');t.textContent=msg;t.classList.add('shown');clearTimeout(tId);tId=setTimeout(()=>t.classList.remove('shown'),3200)}
async function fetchItems(items){
 const ids=uniq(items.map(q=>q.id)).filter(id=>!loaded.has(id));
 for(let i=0;i<ids.length;i+=300){
  const res=await api('questions?size=300&ids='+ids.slice(i,i+300).join(','));
  for(let q of res.items)loaded.set(q.id,q);
 }
 return items.map(q=>loaded.get(q.id)).filter(Boolean)
}
function modal(title,body,more=''){
 if(pop.open)pop.close();
 pop.className=more;
 pop.innerHTML=`<div class="pophead"><h2 id="popTitle">${esc(title)}</h2>${tool('close','关闭','X')}</div><div class="popbody">${body}</div>`;
 pop.showModal();
}
function ask(title,message,ok,init=null,danger=false){
 modal(title,`<form id="confirm"><p class="muted">${esc(message)}</p>${init===null?'':`<input required maxlength="140" aria-label="名称" id="promptName" autofocus value="${esc(init)}">`}<div class="foot">${button('close','取消')}<button class="btn ${danger?'danger':'primary'}">${esc(ok)}</button></div></form>`);
 return new Promise(resolve=>{
  pop.addEventListener('close',()=>resolve(null),{once:true});
  $('#confirm').onsubmit=e=>{e.preventDefault();const v=init===null?true:$('#promptName').value.trim();if(!v)return;resolve(v);pop.close()}
 })
}
let allWrongBanks=false;
function wrongScopeItems(){return screen==='wrong'&&allWrongBanks?total:bankItems()}
function wrongCount(){return wrongScopeItems().filter(q=>q.status==='wrong').length}
function header(){
 const mistakes=wrongCount();
 const nav=[['home','BookOpen','开始练习','./'],['wrong','BookMarked','错题本','./#view=wrong'],['history','History','练习记录','./#view=history'],...[['manage','Folders','题库管理','./#view=manage']]];
 $('#top').innerHTML=`<div class="wrap head"><a class="brand" href="./"><svg class="brandMark" aria-hidden="true" width="37" height="37" viewBox="0 0 44 44"><rect width="44" height="44" rx="13" fill="currentColor"/><path fill="white" d="M9 12Q16 11 22 15Q28 11 35 12V31Q28 30 22 34Q16 30 9 31Z"/><path fill="currentColor" opacity=".2" d="M22 15V33Q28 29 35 30V12Q28 11 22 15"/><path d="M7 23H15L18 19L22 27L26 17L29 23H37" stroke="currentColor" fill="none" stroke-width="2.5" stroke-linejoin="round"/></svg>题库练习</a>
 <nav>${nav.map(([v,g,t,h])=>`<a href="${h}" ${screen===v||screen==='quiz'&&v==='home'?'aria-current="page"':''}>${ic(g,18)}${t}${v==='wrong'&&mistakes?'<b>'+mistakes+'</b>':''}</a>`).join('')}</nav>
 <div class="helpers">${screen==='quiz'||screen==='exam'||!banks.length?'':tool('search','搜索题目 (Ctrl K)','Search')}${tool('theme','切换深浅模式',document.documentElement.dataset.theme==='dark'?'Sun':'Moon')}${tool('settings','设置','Settings')}</div></div>`;
}
async function refresh(){
 [groups,total,sessions,learning={results:[],sessions:[]},courseBooks=[]]=await libraryStore.summary();
 banks=groups.flatMap(g=>g.subjects);loaded.clear();
 const saved=(localStorage.getItem('tk.bank')||'').split(',').map(Number);
 selection=uniq(selection.length?selection:saved).filter(id=>banks.some(b=>b.id===id));
 if(!selection.length&&banks.length)selection=[banks[0].id]
}
function bankItems(){return total.filter(q=>selection.includes(q.bank))}
function setDefaults(){
 scopes=[];kinds=[];mode=chapterPractice.reset()?'顺序':'随机';scopeMode='全部';limit=10;
 range=[1,bankItems().reduce((n,r)=>Math.max(r.number,n),1)];
}
const practiceKey=q=>q.practiceGroup??'single-'+q.id;
const practicedKeys=items=>new Set(items.filter(q=>q.status!=='new').map(practiceKey));
function pickList(ignoreChapters=false){
 const items=bankItems(),seen=scopeMode==='未做'&&dedupOn()?practicedKeys(items):null;
 return items.filter(q=>(ignoreChapters||chapterPractice.includes(q))&&(!scopes.length||scopes.includes(q.scope))&&(!kinds.length||kinds.includes(q.type))
 &&(scopeMode==='全部'||scopeMode==='未做'&&q.status==='new'&&!seen?.has(practiceKey(q))||scopeMode==='错题'&&q.status==='wrong'||scopeMode==='题号'&&q.number>=range[0]&&q.number<=range[1]))
}
// Full questions from searches, notes and old records don't carry overview metadata.
function practiceEntries(items){
 if(items.every(q=>q.practiceGroup!=null))return items;
 const byId=new Map(total.map(q=>[q.id,q]));
 return items.map(q=>byId.get(q.id)||q)
}
function uniquePractice(items,preferAttempted=false){
 const grouped=new Map();
 for(const q of items){
  const key=practiceKey(q);
  if(!grouped.has(key))grouped.set(key,[]);
  grouped.get(key).push(q)
 }
 const multi=new Set(items.map(q=>q.bank)).size>1;
 return Array.from(grouped.values(),group=>{
  if(group.length===1)return group[0];
  const chosen=group.find(q=>q.status==='wrong')||(preferAttempted&&group.find(q=>q.status!=='new'))||group[0];
  const sources=group.slice(0,24).map(q=>[
   multi?titleOf(q.bank):'',scopeLabel(q.scope),'题库编号 '+q.number
  ].filter(Boolean).join(' · ').slice(0,512));
  return {...chosen,copies:group.length,sources}
 })
}
const dedupOn=()=>localStorage.getItem('tk.dedup')==='1';
function practiceCount(items){
 return dedupOn()?new Set(practiceEntries(items).map(practiceKey)).size:items.length
}
function startSelection(qs,title,mode,rows=null){
 const pool=dedupOn()?uniquePractice(practiceEntries(qs)):qs;
 const index=new Map(qs.map((q,i)=>[q.id,i]));
 const pick=pool.map(q=>qs[index.get(q.id)]);
 const info=pool.map(q=>q.copies?q:rows?.[index.get(q.id)]);
 const name=rows?title:title+' · '+pick.length+' 题';
 startQuiz(pick,name,mode,null,info)
}
const years=()=>uniq(bankItems().map(q=>q.scope));
const scopeLabel = v => (v||'未分范围').replace(/^(\d{4})(春|秋|外发)?$/,(all,y,t)=>y+' 年'+(t==='外发'?'外发卷':t?t+'季':''));
const qTypeLabel = v=>v.replace('项选择题','选题').replace(/题$/,'');
const typeList=(items)=>uniq(items.map(x=>x.type)).sort((a,b)=>['单选题','多选题','判断题','填空题','简答题','分析题'].indexOf(a)-['单选题','多选题','判断题','填空题','简答题','分析题'].indexOf(b));
function bookSummary(bank){
 const list=bank?.courses||[],ok=list.filter(x=>x.available);
 if(!list.length)return '未指定配套教材';
 if(!ok.length)return '待导入配套教材';
 const title=ok.length===1?ok[0].title:ok.length+' 套教材';
 return '已关联 '+title+(list.length>ok.length?'，另有 '+(list.length-ok.length)+' 套待导入':'')
}
function numberRun(nums){
 const out=[];
 for(let i=0;i<nums.length;i++){
  const lo=nums[i];
  while(nums[i+1]===nums[i]+1)i++;
  out.push(lo===nums[i]?String(lo):lo+'–'+nums[i])
 }
 return out.join('、')
}
// Compute missing numbers from the actual imported set. Never infer the
// last question of a paper from the last available photograph.
function paperChecks(items){
 const groups=new Map();
 for(const item of items){
  if(!item.paper&&!/^[12]\d{3}/.test(item.scope))continue;
  const key=JSON.stringify([item.bank,item.scope]);
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(item)
 }
 return [...groups.values()].map(rows=>{
  const {scope,bank}=rows[0],ps=rows.map(q=>q.paper).filter(Boolean).sort((a,b)=>a.number-b.number);
  const totals=uniq(ps.map(p=>p.total)),seen=new Set(ps.map(p=>p.number));
  if(!ps.length){
   const ids=rows.map(q=>Number(/^第\s*(\d+)\s*题/.exec(q.description||'')?.[1]));
   const limit=Math.max(...ids);
   const gaps=[];
   if(limit<=10000&&ids.every(Number.isInteger)&&new Set(ids).size===ids.length){
    const set=new Set(ids);
    for(let i=1;i<=limit;i++)if(!set.has(i))gaps.push(i)
   }
   return {scope,bank,unknown:true,text:'已收 '+rows.length+' 题，未标总题数',detail:gaps.length?'按题号未见第 '+numberRun(gaps)+' 题，可能有跳号。':'没有原卷总题数，暂无法确认是否齐全。'}
  }
  if(totals.length!==1||ps.length!==rows.length||seen.size!==ps.length)
   return {scope,bank,unknown:true,text:'原卷编号待核',detail:'总题数不一致、存在重复编号或有题目缺少原卷信息。'};
  const max=totals[0],missing=[],notes=[];
  for(let i=1;i<=max;i++)if(!seen.has(i))missing.push(i);
  const partial=ps.filter(p=>p.status==='partial'),sub=ps.filter(p=>p.status==='substitute');
  if(missing.length)notes.push('缺第 '+numberRun(missing)+' 题');
  if(sub.length)notes.push('第 '+numberRun(sub.map(p=>p.number))+' 题代练');
  if(partial.length)notes.push('第 '+numberRun(partial.map(p=>p.number))+' 题待核');
  return {scope,bank,full:!notes.length,max,count:seen.size,missing,partial,sub,
   text:'收录 '+seen.size+'/'+max+'　'+(notes.join('，')||'齐全'),
   detail:ps.filter(p=>p.note).map(p=>'第 '+p.number+' 题　'+p.note).join('\n')}
 })
}
function showCoverage(){
 const checks=paperChecks(bankItems());
 const known=checks.filter(x=>!x.unknown);
 const sum=f=>known.reduce((n,x)=>n+f(x),0);
 const info=known.length?'已核对 '+known.length+' 套，收录 '+sum(x=>x.count)+' / '+sum(x=>x.max)+' 个题号，缺 '+sum(x=>x.missing.length)+' 个。收录数含代练和待核题。':'当前试卷没有标明原卷题数。';
 modal('试卷完整度',`<p class="muted">${info}</p>${checks.map(x=>`<div class="coverageRow"><b>${esc(scopeLabel(x.scope))}</b>${selection.length>1?'<small>'+esc(titleOf(x.bank))+'</small>':''}
  <span class="coverage ${x.full?'full':x.unknown?'unknown':'warn'}">${esc(x.text)}</span>${x.detail?'<small>'+esc(x.detail)+'</small>':''}</div>`).join('')}<div class="foot">${button('close','关闭',null,'primary')}</div>`)
}
eventMap.coverage=showCoverage;
function home(){
 screen='home';header();
 if(!banks.length)return welcome();
 const arr=bankItems(),done=arr.filter(x=>x.status!=='new').length,ok=arr.filter(x=>x.correct??x.status==='right').length, ys=years();
 const name=selection.length===1?titleOf(selection[0]):selection.length+' 个题库';
 const checks=paperChecks(arr),papers=ys.length>0&&ys.every(y=>/^[12]\d{3}/.test(y));
 const unfinished=sessions.find(s=>!s.is_complete&&s.bankIds?.length&&s.bankIds.every(id=>selection.includes(id)));
 const displayName=shortTitle(name).replace(/\s*[（(]\d+\s*题[）)]\s*$/,'').trim()||name;
 main.innerHTML=`<section class="banner">
 <div class="billboard"><div class="bankTools">${button('banks','切换题库 '+ic('ChevronDown',15),'LibraryBig','switch')}${button('shelf','教材与课件','BookOpen','switch')}</div>
 <h1 title="${esc(name)}">${esc(displayName)}</h1>
 <p>${checks.length?checks.length+' 套试卷　':''}${papers?'':'共 '+ys.length+' 个范围　'}${arr.length} 道题</p>
 <div class="master">${pctbar(done,arr.length)}<span>已练 <b>${done}</b> / ${arr.length}</span><span>${done?'答对 '+ok+' 题':'尚未开始'}</span>${readiness()}</div></div>
 <img class="machine" alt="" src="./scope.svg"></section>
 ${unfinished?`<div class="resume">${ic('History')}<div><strong>继续上次练习</strong>　${esc(unfinished.name.startsWith(name+' · ')?unfinished.name.slice(name.length+3):unfinished.name)}　 第 ${unfinished.current_index+1} / ${unfinished.total_count} 题</div>${button('resume:'+unfinished.id,'继续','Play','small primary')}</div>`:''}
 ${studyHub.today(arr)}
 <div class="columns"><section class="card papers"><div class="section-head"><h2>${papers?'历年试卷':'按范围练习'}</h2>${button('sort',order==='new'?'从新到旧':'从旧到新','ArrowUpDown','link muted small byOrder')}${chapterPractice.available()?button('chapters','按章选题','BookOpen','link small jumpConfig chapterJump'):''}${button('toConfig','自选练习','SlidersHorizontal','link small jumpConfig')}</div>
 ${checks.length?'<div class="coverageHead">'+button('coverage','试卷完整度'+ic('ChevronRight',16),'FileText','link small')+'<small>'+checks.filter(x=>x.full).length+' 套齐全'+(checks.some(x=>x.unknown)?'　'+checks.filter(x=>x.unknown).length+' 套未核定':'')+'</small></div>':''}
 <div id="years"></div><div class="paperfoot">${button('allSeq',chapterPractice.available()?'全部按章练习':'全部顺序练习','ListOrdered','link')}${button('search','题目检索','Search','link muted')}</div></section>
 <section class="card build" id="builder"><div class="section-head"><h2>自选练习</h2>${button('reset','重置','RotateCcw','link muted small')}</div><div id="config"></div></section></div>`;
 renderPapers();renderConfig()
}
function renderPapers(){
 const all=bankItems(),ys=years(),checks=paperChecks(all);
 const isPaper=v=>checks.some(c=>c.scope===v);
 ys.sort((a,b)=>isPaper(a)!==isPaper(b)?(isPaper(a)?-1:1):isPaper(a)?(order==='new'?-1:1)*a.localeCompare(b,'zh-CN',{numeric:true}):0);
 $('#years').innerHTML=ys.map(v=>{
  const rs=all.filter(x=>x.scope===v),done=rs.filter(x=>x.status!=='new').length;
  const marks=checks.filter(c=>c.scope===v);
  const coverage=marks.map(c=>`<span class="coverage ${c.full?'full':c.unknown?'unknown':'warn'}">${marks.length>1?esc(titleOf(c.bank))+'　':''}${esc(c.text)}</span>`).join('');
  return `<button type="button" class="paper" data-do="paper:${years().indexOf(v)}" title="${rs.some(q=>q.paper)?'按原卷顺序练习，保留全部题目':'顺序练习本范围题目'}">
   <i class="pageglyph">${ic('FileText',23)}</i><span class="papername"><b>${esc(scopeLabel(v))}</b>${coverage}<small>${typeList(rs).map(t=>esc(qTypeLabel(t))+' '+rs.filter(x=>x.type===t).length).join('　')}</small></span>
   <span class="pDone"><small>${done===rs.length?'已完成':done?'已练 '+done:'未开始'}</small>${pctbar(done,rs.length)}</span><strong>${rs.length}<small> 题</small></strong><span class="arrow">${ic('ChevronRight',19)}</span></button>`
 }).join('')
}
function renderConfig(){
 const types=typeList(bankItems());
 $('#config').innerHTML=`<div class="option"><label>范围</label>${button('scope',(scopes.length?esc(scopes.map(scopeLabel).join('、')):'全部范围')+ic('ChevronDown',16),null,'drop')}</div>
 ${chapterPractice.control()}
 <div class="option"><label>题型</label><div class="chips">${choice('kind',-1,'全部',!kinds.length)}${types.map((v,i)=>choice('kind',i,qTypeLabel(v),kinds.includes(v))).join('')}</div></div>
 <div class="option"><label>筛选</label><div class="chips">${['全部','未做','错题','题号'].map(v=>choice('filter',v,v,scopeMode===v)).join('')}</div></div>
 ${scopeMode==='题号'?'<div class="option"><label>题号</label><div class="flex"><input aria-label="第几题开始" id="lo" type="number" min="1" value="'+range[0]+'"> 至 <input aria-label="最后一题" id="hi" type="number" min="1" value="'+range[1]+'"></div></div>':''}
 <div class="option"><label>模式</label><div class="chips modes">${['随机','顺序','背题'].map((v,i)=>button('mode:'+v, v,['Shuffle','ListOrdered','Eye'][i],'chip'+(v===mode?' on':''),'aria-pressed="'+(v===mode)+'"')).join('')}</div></div>
 <div class="option"><label for="amount">题量</label><div class="chips count">${[10,20,0].map(x=>choice('limit',x,x?x+' 题':'全部',limit===x)).join('')}<input id="amount" placeholder="自定" aria-label="自定题数" value="${[10,20,0].includes(limit)?'':limit}" type="number" min="1" max="500"></div></div>
 <label class="repeatSetting"><input type="checkbox" role="switch" id="dedup" ${dedupOn()?'checked':''}><span><b>重复题只练一次</b><small>每次新练习去重。选「未做」还会跳过已练过的同题。整卷、模考和续练保留原题。</small></span></label>
 <div id="startArea" aria-live="polite"></div>`;
 $('#dedup').onchange=e=>{localStorage.setItem('tk.dedup',e.target.checked?'1':'0');refreshPlan();refreshStart()};
 if($('#lo'))for(const input of [$('#lo'),$('#hi')])input.oninput=()=>{range=[+$('#lo').value,+$('#hi').value];refreshStart()};
 $('#amount').oninput=e=>{limit=Math.max(0,Math.floor(+e.target.value));$$('.count button').forEach(n=>n.classList.remove('on'));refreshStart()};
 refreshStart()
}
function refreshPlan(){
 const plan=$('.todayPlan');
 if(plan)plan.outerHTML=studyHub.today(bankItems())
}
function practicePool(items,dedup,byChapter){
 // Prefer the earliest copy in the chosen order. A wrong answer takes
 // precedence within its group, so place that representative again.
 const ordered=byChapter?chapterPractice.sort(items):items;
 if(!dedup)return ordered;
 const pool=uniquePractice(practiceEntries(ordered));
 return byChapter?chapterPractice.sort(pool):pool
}
function refreshStart(){
 const found=pickList(),on=dedupOn(),pool=practicePool(found,on,mode!=='随机'),n=pool.length,c=limit?Math.min(n,limit):n;
 const preferNew=on&&mode==='随机'&&c<n&&scopeMode==='全部';
 const summary=on?'原有 '+found.length+' 题，去重后 '+n+' 题'+(preferNew?'，优先抽未做题':''):'符合条件 '+n+' 题';
 $('#startArea').innerHTML=chapterPractice.preview(pool.slice(0,c))+`<div class="match">${n?summary:'没有符合条件的题目'}${mode==='背题'?'，直接看答案，不计成绩':''}</div>`+
 button('start',(mode==='背题'?'开始背题':'开始练习')+(n?'　'+c+' 题':'' )+ic('ArrowRight',19),null,'primary launch',!n?'disabled':'');
}
function picker(bank){
 const values=bank?selection.slice():scopes.slice();
 const opts=bank?groups.flatMap(g=>g.subjects.map(b=>[b.id,b.name,g.name+'　'+b.question_count+' 题\n'+bookSummary(b)])):years().map(v=>[v,scopeLabel(v),bankItems().filter(x=>x.scope===v).length+' 题']);
 modal(bank?'选择题库':'选择练习范围',`<div class="checklist">${opts.map(([id,label,d],i)=>`<label><input type="checkbox" value="${i}" ${(values.includes(id)||(!bank&&!values.length))?'checked':''}><span>${esc(label)}</span><small>${esc(d)}</small></label>`).join('')}</div><div class="foot">${button('toggleAll','全选 / 清空',null,'link muted')}<span class="grow"></span>${button('acceptScope','确定',null,'primary')}</div>`);
 eventMap.acceptScope=()=>{
  let ids=$$('.checklist :checked',pop).map(x=>opts[Number(x.value)][0]);
  if(!ids.length)return tell('请至少选择一项');
  pop.close();
  if(bank){selection=ids;localStorage.setItem('tk.bank',selection.join(','));setDefaults();home()}
  else{scopes=ids.length===opts.length?[]:ids;renderConfig()}
 }
}
function randomize(qs){const list=qs.slice();for(let i=list.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[list[i],list[j]]=[list[j],list[i]]}return list}
let launching=false;
async function launch(items,preset='顺序',size=0,dedup=dedupOn(),byChapter=false){
 if(launching||!items.length)return;
 launching=true;
 try{
  const ordered=byChapter&&preset!=='随机'&&chapterPractice.available();
  const pool=practicePool(items,dedup,ordered);
  let batch=preset==='随机'?randomize(pool):pool;
  if(dedup&&preset==='随机'&&size&&size<pool.length&&scopeMode==='全部'){
   // Keep the random order within each partition. Only use repeats to fill
   // the requested size when the unseen groups are running out.
   const seen=practicedKeys(bankItems());
   batch=batch.filter(q=>!seen.has(practiceKey(q))).concat(batch.filter(q=>seen.has(practiceKey(q))))
  }
  const pick=batch.slice(0,size||pool.length);
  const qs=await fetchItems(pick);
  if(qs.length!==pick.length)throw Error('题库已变更，请刷新后重试。');
  const represented=dedup?items:pick;
  const source=uniq(represented.map(x=>x.bank??x.subject_id)),extent=uniq(represented.map(x=>x.scope));
  const name=source.length===1?shortTitle(titleOf(source[0])):source.length+' 个题库';
  startQuiz(qs,name+' · '+(extent.length===1&&extent[0]?scopeLabel(extent[0])+' ':'')+(ordered?chapterPractice.summary(pick)+' · ':'')+(dedup?'去重 · ':'')+preset+' '+qs.length+' 题',preset,null,dedup?pick:null)
 }finally{launching=false}
}
Object.assign(eventMap,{
 toConfig:()=>$('#builder').scrollIntoView({block:'center'}),close:()=>pop.close(),theme:()=>eventMap.setTone(document.documentElement.dataset.theme==='dark'?'light':'dark'),
 banks:()=>picker(true),scope:()=>picker(false),toggleAll:()=>{const list=$$('.checklist input',pop),on=!list.every(n=>n.checked);list.forEach(x=>x.checked=on)},
 sort:()=>{order=order==='new'?'old':'new';home()},kind:i=>{const k=typeList(bankItems())[i];kinds=i==='-1'?[]:kinds.includes(k)?kinds.filter(x=>x!==k):[...kinds,k];if(kinds.length===typeList(bankItems()).length) kinds=[];renderConfig()},
 filter:x=>{scopeMode=x;renderConfig()},mode:x=>{mode=x;renderConfig()},limit:x=>{limit=Number(x);renderConfig()},reset:()=>{localStorage.removeItem('tk.dedup');setDefaults();refreshPlan();renderConfig()},
 paper:i=>{
  const scope=years()[i],items=bankItems().filter(x=>x.scope===scope);
  return launch(items,'顺序',0,dedupOn()&&!items.some(q=>q.paper))
 },
 allSeq:()=>launch(bankItems(),'顺序',0,dedupOn(),true),start:()=>launch(pickList(),mode,limit,dedupOn(),true), manage:()=>{location.href='./#view=manage'}
});
async function dispatch(e){
 const btn=e.target.closest('[data-do]');if(!btn||btn.disabled)return;
 const [name,...args]=btn.dataset.do.split(':');
 if(!eventMap[name])return;
 try{await eventMap[name](...args)}catch(err){console.error(err);tell(err.message)}
}
document.addEventListener('click',dispatch);
document.addEventListener('keydown',e=>{
 if(pop.open||document.querySelector('#reader[open],#courseBusy[open],#questionEditor[open]'))return;
 if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'&&screen!=='quiz'&&screen!=='exam'&&banks.length>0){e.preventDefault();eventMap.search();return}
 if(screen==='quiz')keyboard(e)
});
pop.addEventListener('click',e=>{if(e.target===pop&&!e.target.closest('.popbody')&&(e.clientX<pop.getBoundingClientRect().left||e.clientX>pop.getBoundingClientRect().right||e.clientY<pop.getBoundingClientRect().top||e.clientY>pop.getBoundingClientRect().bottom))pop.close()});
window.addEventListener('popstate',()=>location.reload());
window.addEventListener('pageshow',ev=>{if(ev.persisted)location.reload()});
async function boot(){
 try{
  await refresh();setDefaults();
  const params=new URLSearchParams(location.hash.slice(1));
  if(await window.examProfile?.boot())return;
  if(params.get('view')==='insights')studyHub.insights();
  else if(params.get('view')==='notes')await studyHub.notebook();
  else if(params.get('view')==='wrong')await wrongBook();
  else if(['history','result'].includes(params.get('view')))historyPage();
  else if(params.has('resume')&&sessions.some(x=>x.id===Number(params.get('resume'))))await resume(+params.get('resume'));
  else if(params.get('view')==='manage')manager();
  else home()
 }catch(err){console.error(err);main.innerHTML=empty('页面未能载入',err.message,button('reload','重新载入','RefreshCw','primary'))}
}
eventMap.reload=()=>location.assign('./');
document.addEventListener('DOMContentLoaded',boot);
