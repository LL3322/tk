'use strict';
// Exam runs are separate from practice sessions. No question material is copied
// to localStorage. Only the final marking pass writes to the learning record.
(()=>{
 const KEY='tk.exam.v1', MAX_PAPERS=30, MAX_SIZE=1200000, MAX_RUN=480000, MAX_UNITS=500;
 const types=['填空题','单选题','简答题','分析题','多选题','判断题'];
 const preset=[[20,20],[15,30],[6,30],[3,20],[0,0],[0,0]];
 const isBlank=t=>t==='填空题', unit=t=>isBlank(t)?'空':'题';
 const count=q=>isBlank(q.type)?q.blank_count:1;
 const sum=(a,f)=>a.reduce((s,x)=>s+f(x),0);
 const score=n=>String(Number((n/100).toFixed(2)));
 const maxOf=p=>sum(p.rows,r=>r.max), earned=p=>sum(p.rows,r=>r.got);
 const filled=r=>r.draft.some(v=>v.trim());
 const done=r=>filled(r)&&r.draft.every(v=>v.trim());
 const expiry=p=>p.minutes?p.start+p.minutes*60000:Infinity;
 const duration=n=>{
  const s=Math.max(0,Math.floor(n/1000));
  return [s>=3600?Math.floor(s/3600):null,Math.floor(s/60)%60,s%60].filter(v=>v!==null).map(v=>String(v).padStart(2,'0')).join(':')
 };
 const date=n=>new Date(n).toLocaleString('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
 const summary=p=>`${p.rows.length} 题　${duration(p.end-p.start)}　${date(p.end)}`;
 const title=p=>p.nuclear?'核电子期末模拟':'自定模拟考试';
 const invalid=()=>{throw Error('模拟考试数据异常，请检查备份。')};
 const int=(v,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(v)&&v>=min&&v<=max?v:invalid();
 const array=(v,max)=>Array.isArray(v)&&v.length<=max?v:invalid();

 // Whitelist incoming fields. A partial ID map cannot safely restore a whole
 // paper, including its score weights and the order of any shuffled choices.
 function unpack(raw,idMap){
  if(!raw)return {draft:null,history:[]};
  const mapIds=idMap!==undefined;
  function paper(p,finished){
   if(!p||typeof p.id!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(p.id))invalid();
   const start=int(p.start,1,8640000000000000),end=int(p.end,0,8640000000000000);
   if((finished&&!end)||(end&&end<start))invalid();
   const rows=array(p.rows,MAX_UNITS).map(r=>{
    if(!types.includes(r.type))invalid();
    const old=int(r.id,1),id=mapIds?int(idMap[old]??0):old;
    const units=int(r.units,1,isBlank(r.type)?80:1);
    const draft=array(r.draft,80).map(x=>typeof x==='string'&&x.length<=4000?x:invalid());
    const checks=array(r.checks,80).map(Boolean),order=array(r.order,15).map(i=>int(i,0,r.order.length-1));
    if(new Set(order).size!==order.length||isBlank(r.type)&&(draft.length!==units||draft.some(x=>x.includes('|||'))))invalid();
    const max=int(r.max,1,1000000);
    return {id,type:r.type,units,draft,order,marked:!!r.marked,checks,max,ms:int(r.ms),got:int(r.got,0,max),right:!!r.right}
   });
   if(rows.some(r=>!r.id))return null;
   if(new Set(rows.map(r=>r.id)).size!==rows.length||sum(rows,r=>r.units)>MAX_UNITS)invalid();
   const out={id:p.id,nuclear:!!p.nuclear,start,end,minutes:int(p.minutes,0,720),
    at:int(p.at,0,rows.length-1),stamp:int(p.stamp,start),rev:int(p.rev),rows};
   if(JSON.stringify(out).length>MAX_RUN)invalid();
   return out
  }
  const history=array(raw.history,MAX_PAPERS).map(p=>paper(p,true)).filter(Boolean);
  const draft=raw.draft?paper(raw.draft,false):null;
  return {draft,history}
 }
 function read(){
  const raw=localStorage.getItem(KEY);
  return unpack(raw?JSON.parse(raw):null)
 }
 function write(state){
  if(state.draft&&JSON.stringify(state.draft).length>MAX_RUN)throw Error('答卷过长，请精简作答内容后再保存。');
  state.history=state.history.slice(0,MAX_PAPERS);
  let text=JSON.stringify(state);
  while(text.length>MAX_SIZE&&state.history.length>1){state.history.pop();text=JSON.stringify(state)}
  try{localStorage.setItem(KEY,text)}catch{throw Error('本机存储空间不足，答卷未保存。请释放空间后重试。')}
 }
 function restore(data,mode='replace',idMap){
  const next=unpack(data,idMap),prior=mode==='merge'?read():{draft:null,history:[]};
  const byId=new Map([...next.history,...prior.history].map(p=>[p.id,p]));
  const history=[...byId.values()].sort((a,b)=>b.end-a.end);
  const draft=[prior.draft,next.draft].find(p=>p&&!byId.has(p.id))||null;
  write({draft,history})
 }
 let current=null,qs=[],busy=false,clock,dirty=false,review=[],pos=0,config;
 function persist(){
  const state=read();
  if(state.draft?.id!==current.id||state.draft.rev!==current.rev)throw Error('此卷已在其他页面更新，请刷新后继续。');
  current.rev++;
  try{write({draft:current,history:state.history});dirty=false}
  catch(err){current.rev--;throw err}
 }
 function save(){
  const el=$('#exSaved');dirty=true;
  try{persist();if(el)el.textContent='进度已保存';return true}
  catch(e){if(el)el.textContent='未保存，点此重试';tell(e.message);return false}
 }
 window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});
 function page(view,html){
  if(pop.open)pop.close();
  if(screen!=='exam'){screen='exam';header()}
  const hash='#view='+view;
  if(location.hash!==hash)history[location.hash.startsWith('#view=exam')?'replaceState':'pushState']({},'',hash);
  main.innerHTML=html;window.scrollTo(0,0)
 }
 function reset(){
  clearInterval(clock);current=null;qs=[];review=[];pos=0;dirty=false
 }
 // A multi-blank item stays intact. Backtrack a reachable sum using each
 // question at most once, even when greedy sampling would miss an exact match.
 function totals(pool,target,all=false){
  const prev=Array(target+1);prev[0]=true;
  let reached=0;
  for(const q of pool){
   const n=count(q);
   if(n>target)continue;
   reached=Math.min(reached+n,target);
   for(let j=reached;j>=n;j--)if(!prev[j]&&prev[j-n])prev[j]=q;
   if(!all&&prev[target])break
  }
  return prev
 }
 function sample(pool,n,t){
  const shuffled=randomize(pool);
  if(!isBlank(t))return shuffled.slice(0,n);
  const back=totals(shuffled,n),picked=[];
  while(n){
   const q=back[n];if(!q)throw Error('无法按完整题目凑足空数，请调整填空数量。');
   picked.push(q);n-=count(q)
  }
  return picked
 }
 function configure(nuclear){
  reset();
  const pool=bankItems().filter(q=>!scopes.length||scopes.includes(q.scope));
  const sections=types.map(type=>{
   const list=pool.filter(q=>q.type===type);
   return {type,list,available:sum(list,count),sums:isBlank(type)?totals(list,MAX_UNITS,true):null}
  });
  const names=selection.map(titleOf).join('、');
  config={sections,nuclear:nuclear??/核电子|HDZ/i.test(names)};
  const rows=sections.map(({type,sums,available},i)=>{
   let n=Math.min([10,10,3,2,5,5][i],available);
   if(sums&&available){
    while(n>0&&!sums[n])n--;
    if(!n)n=sums.findIndex((v,j)=>j&&v)
   }
   const [amount,marks]=config.nuclear?preset[i]:[n,n*[1,2,5,10,3,1][i]];
   const field=(kind,value,label,max,step=1)=>`<input id="ex${kind}${i}" aria-label="${type}${label}" inputmode="${step===1?'numeric':'decimal'}" type="number" step="${step}" min="0" max="${max}" required value="${value}">`;
   return `<div class="exLine" data-section="${i}"><span>${type}<small>可用 ${available} ${unit(type)}</small></span>
    ${field('N',amount,'数量',MAX_UNITS)}${field('M',marks,'总分',10000,0.01)}<span class="exPer"></span></div>`
  }).join('');
  const active=read().draft;
  page('exams',`<div class="pagehead"><h1>模拟考试</h1><span class="grow"></span>${button('exHistory','考试记录','History','outline small')}</div>
  ${active?`<div class="exPending card"><div><b>${active.end?'已交卷，待完成评分':'有一份未交的试卷'}</b><small>${title(active)}　${date(active.start)} 开考</small></div>${button('exResume',active.end?'继续评分':'继续考试','Play','primary small')}${button('exDiscard','放弃',null,'link muted small')}</div>`:''}
  <div class="exPlan"><section class="card"><div class="section-head"><h2>试卷设置</h2>${button('banks','切换题库','LibraryBig','link small')}</div>
  <p class="exBank">${esc(names)}　${scopes.length?esc(scopes.map(scopeLabel).join('、')):'全部范围'}</p>
  <div class="chips">${choice('exTemplate',1,'核电子期末',config.nuclear)}${choice('exTemplate',0,'按现有题型组卷',!config.nuclear)}</div>
  <div id="exSettings">
  <div class="exLine exHead"><span>题型</span><span>数量</span><span>总分</span><span>每题 / 空</span></div>${rows}</div>
  <p class="exNotes">数量填 0 即不考该题型。填空按空数抽取，保留整题。同类题均分，分值尾差按 0.01 分分配。</p></section>
  <aside class="card exAside"><label class="flex" for="exMinutes">${ic('Timer')}<strong>限时</strong><span class="grow"></span><input id="exMinutes" inputmode="numeric" type="number" min="0" max="720" required value="${config.nuclear?120:30}"> 分钟</label>
  <p class="exNotes">填 0 不限时。关页后继续计时，到时自动交卷。</p>
  <div id="exTotal" aria-live="polite"></div><div id="exIssues" role="status"></div>${button('exStart','开始考试','Play','primary launch')}
  <p class="exNotes">答题时自动保存，交卷后统一批改。填空按答对的空数计分，多选须全对。简答和分析题逐项自评，有争议的选择题和判断题对照解析自评对错。未答题计零分，未得满分的题记入错题本。</p></aside></div>`);
  for(const input of $$('.exPlan input'))input.oninput=validate;
  validate()
 }
 function validate(){
  const problems=[],parts=[];
  let units=0,marks=0;
  for(const [i,sec] of config.sections.entries()){
   const {type,list,available,sums}=sec;
   const countField=$('#exN'+i),markField=$('#exM'+i),line=countField.parentNode;
   const n=countField.valueAsNumber,max=Math.round(markField.valueAsNumber*100);
   const before=problems.length;
   markField.disabled=n===0;
   if(!countField.validity.valid)problems.push(type+'数量应为 0 至 '+MAX_UNITS+' 的整数');
   else if(n){
    if(!markField.validity.valid||max<n)problems.push(type+'总分不超过 10000，每'+unit(type)+'至少 0.01 分');
    if(n>available)problems.push(type+'还缺 '+(n-available)+' '+unit(type));
    else if(sums&&!sums[n]){
     const lower=sums.slice(0,n).findLastIndex(Boolean),higher=sums.findIndex((v,j)=>j>n&&v);
     problems.push('整题无法凑出 '+n+' 空，可选 '+[lower,higher].filter(v=>v>=0).join(' 或 ')+' 空')
    }
    parts.push({type,list,n,max});units+=n;marks+=Number.isFinite(max)?max:0
   }
   line.classList.toggle('exInvalid',problems.length>before);
   $('.exPer',line).textContent=n&&max?(max%n?'≈ ':'')+score(max/n):'—'
  }
  const minutes=$('#exMinutes').valueAsNumber;
  if(!$('#exMinutes').validity.valid)problems.push('限时应为 0 至 720 的整数');
  if(!units)problems.push('请至少选择一个题型');
  if(units>MAX_UNITS)problems.push('每卷最多 '+MAX_UNITS+' 题，填空按空数计');
  if($('.exPending'))problems.push('请先完成或放弃上次的考试');
  $('#exIssues').innerHTML=problems.map(x=>'<p>'+esc(x)+'</p>').join('');
  const blanks=parts.find(p=>isBlank(p.type))?.n||0;
  $('#exTotal').innerHTML=`<span>${[blanks?blanks+' 空':'',units>blanks?(units-blanks)+' 题':''].filter(Boolean).join(' ＋ ')||'0 题'}</span><strong>${score(marks)} <small>分</small></strong>`;
  $('[data-do="exStart"]').disabled=busy||problems.length>0;
  return problems.length?null:{parts,minutes}
 }

 async function start(){
  if(busy)return;
  const plan=validate();if(!plan)return;
  busy=true;$('[data-do="exStart"]').disabled=true;
  try{
   const rows=[];
   for(const {type,n,max,list} of plan.parts){
    let used=0,paid=0;
    for(const q of sample(list,n,type)){
     const units=count(q);used+=units;
     const total=Math.round(used*max/n);
     rows.push({id:q.id,type,units,max:total-paid,marked:false,ms:0,got:0,right:false});
     paid=total
    }
   }
   const questions=await fetchItems(rows);
   if(!$('#exSettings'))return;
   if(questions.length!==rows.length)throw Error('题库已变化，请刷新页面重新组卷。');
   rows.forEach((r,i)=>{
    const q=questions[i];
    r.order=choiceOrder(q);r.draft=isText(q)?Array(r.units).fill(''):[];
    r.checks=answerPoints(q).map(()=>false)
   });
   const state=read();
   if(state.draft)throw Error('已有一份未完成的试卷，请刷新页面后继续。');
   const start=Date.now(),id=crypto.randomUUID?.()||'exam-'+start+'-'+Math.random().toString(36).slice(2);
   const draft={id,nuclear:config.nuclear,start,minutes:plan.minutes,end:0,at:0,stamp:start,rev:0,rows};
   write({...state,draft});current=draft;qs=questions
  }finally{busy=false;if($('#exSettings'))validate()}
  take()
 }
 function tick(){
  if(screen!=='exam'){reset();return}
  if(!current||current.end||busy)return;
  const now=Date.now(),left=expiry(current)-now;
  if(left<=0){seal();return}
  const el=$('#exClock');
  if(el){
   el.classList.toggle('exUrgent',left<=60000);
   el.textContent=current.minutes?duration(Math.ceil(left/1000)*1000):duration(now-current.start)
  }
 }
 function timedOut(){return Date.now()>=expiry(current)}
 function editable(){
  if(screen!=='exam'||!current||busy||current.end||!$('#exInputs'))return false;
  if(timedOut()){seal();return false}
  return true
 }
 function track(stamp=Date.now()){
  const until=Math.max(current.stamp,Math.min(stamp,expiry(current)));
  current.rows[current.at].ms+=until-current.stamp;
  current.stamp=until
 }
 function take(){
  if(current.end)return mark();
  if(timedOut())return seal();
  clearInterval(clock);clock=setInterval(tick,500);
  showQuestion()
 }
 function answerSheet(){
  const {rows,at}=current,num=rows.filter(done).length;
  return `<div class="section-head"><h2>答题卡</h2><span class="subtle">已答完 ${num} / ${rows.length}</span></div>${pctbar(num,rows.length)}
  <div class="key"><span><i class="exAll"></i>已答完</span><span><i class="exSome"></i>部分作答</span><span><i class="marked"></i>标记</span></div>
  <div class="squares">${rows.map((r,i)=>`<button type="button" class="box ${done(r)?'exAll':filled(r)?'exSome':''} ${i===at?'current':''} ${r.marked?'marked':''}" data-do="exJump:${i}" aria-label="第 ${i+1} 题，${done(r)?'已完成':filled(r)?'部分作答':'未作答'}${r.marked?'，已标记':''}">${i+1}</button>`).join('')}</div>
  ${button('exFinish','交卷','CheckCheck','outline full')}`
 }
 function fields(q,r){
  return questionInputs(q,r,false,false).replaceAll('data-do="select:','data-do="exSelect:')
 }
 function showQuestion(){
  const {rows,at}=current,q=qs[at],r=rows[at],last=at===rows.length-1;
  page('exam',`<div class="quizbar exBar">${button('exLeave','暂离','ArrowLeft','link muted')}
   <span class="runname">${title(current)}</span><span class="grow"></span>
   <button class="hint" id="exSaved" data-do="exSave">${dirty?'未保存，点此重试':'进度已保存'}</button>
   ${ic('Timer',17)}<b id="exClock" role="timer" aria-label="${current.minutes?'剩余时间':'已用时间'}"></b>
   ${button('exSheet','答题卡','ListChecks','outline small sheetToggle')}${button('exFinish','交卷',null,'primary small')}</div>
   <div class="quizgrid exTake"><article class="card quiz"><div class="qline"><span class="seq"><b>${at+1}</b> / ${rows.length}</span>
   <span class="qtag">${r.type}</span><small>${isBlank(r.type)?r.units+' 空　':''}${score(r.max)} 分</small><span class="grow"></span>
   ${tool('exFlag',r.marked?'取消标记':'标记待检查','Flag',r.marked?'flagged':'')}</div>
   <div class="stem">${showStem(q)}</div>${figure(q)}<div id="exInputs">${fields(q,r)}</div>
   <div class="quizfoot">${button('exJump:'+(at-1),'上一题','ChevronLeft','outline',at===0?'disabled':'')}<span class="grow"></span>
    ${last?button('exFinish','检查交卷','CheckCheck','primary'):button('exJump:'+(at+1),'下一题'+ic('ArrowRight'),null,'primary')}</div></article>
   <aside class="card sheet">${answerSheet()}</aside></div>
   <div class="shortcuts">${ic('Keyboard',16)}${isText(q)?'Tab 切换输入框':choiceShortcutHint(q)}　可随时切题修改答案</div>`);
  for(const field of $$('#exInputs .blank'))field.maxLength=field.tagName==='TEXTAREA'?4000:400;
  tick();scrollSheet(main);focusAnswer('#exInputs')
 }
 function scrollSheet(el){
  const grid=$('.squares',el),box=$('.box.current',el);
  if(box)grid.scrollTop=Math.max(0,box.offsetTop-grid.clientHeight/2)
 }
 function changed(){
  track();save();
  const el=$('.exTake .sheet');el.innerHTML=answerSheet();scrollSheet(el)
 }
 function move(i){
  if(!editable()||i<0||i>=current.rows.length)return;
  track();current.at=i;save();showQuestion()
 }
 function select(letter){
  if(!editable())return;
  const q=qs[current.at],r=current.rows[current.at];
  const value=originalLetter(letter,r.order);
  if(isText(q)||!hasChoice(q,value.charCodeAt(0)-65))return;
  r.draft=q.is_multi?r.draft.includes(value)?r.draft.filter(c=>c!==value):[...r.draft,value].sort():[value];
  $('#exInputs').innerHTML=fields(q,r);changed()
 }
 function flag(){
  if(!editable())return;
  const r=current.rows[current.at];r.marked=!r.marked;
  const btn=$('[data-do="exFlag"]');
  btn.classList.toggle('flagged',r.marked);btn.title=r.marked?'取消标记':'标记待检查';btn.setAttribute('aria-label',btn.title);changed()
 }
 main.addEventListener('input',e=>{
  if(!e.target.matches('#exInputs .blank')||!editable())return;
  const r=current.rows[current.at],v=e.target.value;
  if(isBlank(r.type)&&v.includes('|||')){e.target.value=v.replaceAll('|||','');tell('请分空填写答案')}
  const i=+e.target.dataset.pos,previous=r.draft[i];
  r.draft[i]=e.target.value;
  if(JSON.stringify(current).length>MAX_RUN-20000&&previous.length<r.draft[i].length){
   r.draft[i]=previous;e.target.value=previous;tell('已达整卷字数上限，请精简长答案。');return
  }
  changed()
 });
 document.addEventListener('visibilitychange',()=>{if($('#exInputs'))tick()});
 document.addEventListener('keydown',e=>{
  if(screen!=='exam'||!current||e.isComposing||e.altKey||e.metaKey||$('dialog[open]'))return;
  if(e.target.closest('input,textarea,select,[contenteditable]'))return;
  if($('#exPoints'))return selfGradeKey(e,()=>check());
  if($('#exVerdict'))return selfGradeKey(e,()=>{
   const value=current.rows[current.at].checks[0];
   judgeChoice(value===undefined?!e.target.closest('[data-do="exJudge:no"]'):!value)
  });
  if(!$('#exInputs')||e.repeat)return;
  const q=qs[current.at],action=customAction(e,q);
  if(action==='enter'&&e.target.closest('button,a,summary'))return;
  if(['next','prev','enter'].includes(action)){e.preventDefault();move(current.at+(action==='prev'?-1:1))}
  else if(action==='flag'){e.preventDefault();flag()}
  else{
   const key=keyboardChoice(e,q);if(key){e.preventDefault();select(key)}
  }
 });
 async function finish(){
  if(!editable())return;
  const left=current.rows.filter(r=>!done(r)).length;
  const answer=await ask('确认交卷',`${left?'还有 '+left+' 题未答完。':'已答完全部题目。'}交卷后无法修改答案，未答部分计零分。`,'确认交卷');
  if(answer&&editable())seal()
 }
 async function leave(){
  if(!editable())return;
  const warning=current.minutes?'计时不会暂停。离开期间到时，系统会在下次打开时自动交卷。':'未交卷时不计成绩。';
  if(await ask('暂离考试',warning+'可从首页继续本次考试。','保存并离开')&&editable()){
   track();if(save())configure(current.nuclear)
  }
 }
 function userAnswer(r){return r.draft.join(isBlank(r.type)?'|||':'')}
 const needsReview=q=>isSubjective(q)||isSelfGradedChoice(q);
 // An empty checklist is pending. Only an explicit [false] is a rejected answer.
 const pendingChoice=(r,i)=>filled(r)&&isSelfGradedChoice(qs[i])&&r.checks.length!==1;
 function grade(){
  for(const [i,r] of current.rows.entries()){
   const q=qs[i];
   if(isSelfGradedChoice(q)){
    r.right=filled(r)&&r.checks[0]===true;
    r.got=r.right?r.max:0
   }else if(isSubjective(q)){
    r.right=filled(r)&&r.checks.length>0&&r.checks.every(Boolean);
    r.got=filled(r)?Math.round(pointScore(q,r.checks,r.max/100)*100):0
   }else{
    const result=gradeSubmission(q,userAnswer(r));
    r.right=filled(r)&&result.is_correct;
    r.got=isBlank(r.type)?Math.round(r.max*result.blank_results.filter(Boolean).length/r.units):r.right?r.max:0
   }
  }
 }
 function seal(){
  if(!current||current.end||busy)return;
  clearInterval(clock);
  for(const dialog of $$('dialog[open]'))dialog.close();
  track();current.end=current.stamp;
  grade();
  const first=current.rows.findIndex((r,i)=>needsReview(qs[i])&&filled(r));
  current.at=Math.max(0,first);
  save();mark()
 }
 function markingRows(){return current.rows.map((r,i)=>needsReview(qs[i])&&filled(r)?i:-1).filter(n=>n>=0)}
 function verdictButtons(r){
  const key=quizKeys().accept;
  const action=(right,label)=>button('exJudge:'+(right?'yes':'no'),label,null,
   r.checks[0]===right?'primary':'outline','aria-pressed="'+(r.checks[0]===right)+'"');
  return `<div class="exNotes">对照解析自评，按 ${esc(keyTitle(key))} 可切换对错。</div>
  <div class="actions" id="exVerdict" role="group" aria-label="自评对错" aria-keyshortcuts="${esc(key.replace('Ctrl','Control'))}">
   ${action(true,'我答对了')}${action(false,'我答错了')}
  </div>`
 }
 function credit(r){
  return pendingChoice(r,current.at)?'待自评':score(r.got)+' / '+score(r.max)+' 分'
 }
 function examPoints(q,r){
  const toggle=selfGradeButton({question:q,isCorrect:r.right},'exToggleAll');
  return `<div class="pointHeader"><span>按 ${esc(keyTitle(quizKeys().accept))} 切换全部要点</span>${toggle}</div>`+
   pointChecklist({...q,score:r.max/100},r,'exPoint')
 }
 function judgeChoice(right){
  if(busy||!current?.end||!$('#exVerdict'))return;
  const r=current.rows[current.at];
  if(!filled(r)||!isSelfGradedChoice(qs[current.at]))return;
  r.checks=[right];grade();save();
  for(const btn of $$('#exVerdict button')){
   const selected=(btn.dataset.do==='exJudge:yes')===right;
   btn.classList.toggle('primary',selected);btn.classList.toggle('outline',!selected);
   btn.setAttribute('aria-pressed',String(selected))
  }
  $('#exCredit').textContent=credit(r);
  $('#exAdvance').disabled=false
 }
 function mark(){
  const list=markingRows();
  if(!list.length)return commit();
  if(!list.includes(current.at))current.at=list[0];
  const {at,rows}=current,index=list.indexOf(at),r=rows[at],q=qs[at];
  grade();
  const auto=rows.reduce((n,x,i)=>n+(needsReview(qs[i])?0:x.got),0);
  const choice=isSelfGradedChoice(q),answer={...r,userAns:userAnswer(r)};
  const heading=choice?q.qtype+'自评':'主观题自评';
  const hint=choice?'请根据解析判断自己的答案是否正确。':'请勾选自己答到的要点，未勾选的要点计零分。';
  const advance='id="exAdvance"'+(pendingChoice(r,at)?' disabled':'');
  page('exam',`<div class="pagehead"><h1>${heading}</h1><span class="grow"></span>${button('exSaveMark','稍后继续',null,'outline small')}</div>
  <div class="exGrading"><div class="exMarkInfo">${current.end>=expiry(current)?'时间已到，已自动交卷':'已交卷'}。自动评分部分得 ${score(auto)} 分。${hint}完成自评后记入学习记录。</div>
  <article class="card quiz"><div class="qline"><span class="qtag">${q.qtype}</span><b>第 ${at+1} 题</b><span class="grow"></span><span class="muted">自评 ${index+1} / ${list.length}</span></div>
  <div class="stem">${showStem(q)}</div>${figure(q)}
  ${choice?'<div class="exOptions">'+reviewOptions(q,r.order)+'</div>':''}
  <div class="exYours"><b>我的答案</b><div>${richText(reviewAnswer(q,answer))}</div></div>
  ${choice?'':'<div id="exPoints">'+examPoints(q,r)+'</div>'}
  <div class="feedback">${analysisHTML(q,answer,false)}</div>
  ${choice?verdictButtons(r):''}
  <div class="quizfoot">${button('exGrade:'+(index-1),'上一题',null,'outline',index?'':'disabled')}<span class="grow"></span><b id="exCredit" aria-live="polite">${credit(r)}</b>
   ${index===list.length-1?button('exCommit','完成自评',null,'primary',advance):button('exGrade:'+(index+1),'下一题',null,'primary',advance)}</div>
  </article></div>`)
 }
 function check(i){
  if(busy||!current?.end||!$('#exPoints'))return;
  const r=current.rows[current.at],q=qs[current.at];
  if(i===undefined)r.checks.fill(!r.checks.every(Boolean));
  else r.checks[i]=!r.checks[i];
  grade();save();
  $('#exPoints').innerHTML=examPoints(q,r);
  $('#exCredit').textContent=credit(r);
  const action=i===undefined?'exToggleAll':'exPoint:'+i;
  $('[data-do="'+action+'"]')?.focus({preventScroll:true})
 }

 async function commit(){
  if(busy||!current?.end)return;
  const pending=current.rows.findIndex(pendingChoice);
  if(pending>=0){
   current.at=pending;save();mark();tell('请先对这道题自评对错。');return
  }
  busy=true;const paper=current;
  try{
   grade();
   if(!save())throw Error('本次提交未能保存。请检查存储空间或刷新后重试。');
   page('exam','<div class="card empty">正在汇总成绩…</div>');
   const rows=paper.rows.map((r,i)=>({question_id:r.id,snapshot:qs[i],user_answer:userAnswer(r),
    is_correct:r.right,seconds:Math.round(r.ms/1000),checks:r.checks}));
   await api('submit-exam','POST',{id:paper.id,submittedAt:paper.end,rows});
   const state=read();
   if(state.draft?.id===paper.id)state.draft=null;
   write({draft:state.draft,history:[paper,...state.history.filter(p=>p.id!==paper.id)]});
   try{await refresh();header()}catch{tell('成绩已保存。请刷新页面查看更新后的题库统计。')}
   report()
  }catch(err){
   page('exam',empty('答卷已锁定，成绩尚未保存',err.message,
    button('exCommit','重新保存','RefreshCw','primary')+button('exams','返回考试设置',null,'link')))
  }finally{busy=false}
 }
 function records(){
  reset();
  const list=read().history;
  page('examHistory',`<div class="pagehead"><h1>考试记录</h1><span class="grow"></span>${button('exams','新建考试','Plus','primary small')}</div>
  <div class="card exArchive">${list.length?list.map(p=>`<button class="paper" data-do="exResult:${p.id}"><i class="pageglyph">${ic('FileText',23)}</i><span class="papername"><b>${title(p)}</b><small>${summary(p)}</small></span>
   <strong>${score(earned(p))} <small>/ ${score(maxOf(p))} 分</small></strong><span class="arrow">${ic('ChevronRight',18)}</span></button>`).join(''):empty('还没有考试记录','交卷并完成评分后，可在这里查看成绩和逐题复盘。')}
  <p class="exNotes">本机最多保留最近 ${MAX_PAPERS} 份试卷。答卷较长时，最早的记录会提前移出。删除原题库后，只保留得分和作答数据。</p></div>`)
 }
 function groupReport(type){
  const items=current.rows.filter(r=>r.type===type);
  if(!items.length)return '';
  const max=sum(items,r=>r.max),got=sum(items,r=>r.got),pct=rate(got,max);
  return `<div class="exGroup"><span>${type}<small>${sum(items,r=>r.units)} ${unit(type)}</small></span>
  <div><div class="bar"><i style="width:${pct}%"></i></div></div><b>${pct}%</b><span>${score(got)} / ${score(max)} 分</span></div>`
 }
 const filters={all:()=>true,miss:r=>!r.right,flag:r=>r.marked,skip:r=>!filled(r)};
 function report(){
  const p=current,rows=p.rows,num=rows.length,got=earned(p),max=maxOf(p);
  const counts=fn=>rows.filter(fn).length;
  const partial=counts(r=>!r.right&&r.got>0);
  const actions=[['all','全部题目'],['miss','失分题'],['skip','未作答'],['flag','已标记']].map(([key,label])=>{
   const n=counts(filters[key]);
   return n?button('exReview:'+key,label+' '+n,null,key==='all'?'primary':'outline'):''
  }).join('');
  const missing=rows.some((r,i)=>!qs[i]);
  page('examResult&id='+p.id,`<div class="pagehead"><h1>考试成绩</h1><span class="grow"></span>${button('exHistory','考试记录','History','outline small')}</div>
  <div class="exPlan exReport"><section class="card"><div class="section-head"><h2>分题型得分</h2><small>得分率　 /　 得分</small></div>
  ${types.map(groupReport).join('')}
  <h3>逐题复盘</h3><div class="actions">${actions}</div>${missing?'<p class="exNotes">部分原题已移除，相关题目仅能查看作答和得分。</p>':''}</section>
  <aside class="card exAside"><h2>${title(p)}</h2><small>${date(p.end)} ${p.end>=expiry(p)?'自动交卷':'交卷'}</small>
  <div class="exResult"><strong>${score(got)}</strong> / ${score(max)} 分</div><p>共 ${num} 题　用时 ${duration(p.end-p.start)}</p>
  <p class="exNotes">全对 ${counts(r=>r.right)} 题，部分得分 ${partial} 题，零分 ${num-counts(r=>r.right)-partial} 题。${rows.some(r=>r.checks.length)?'总分包含自评得分。':''}</p>
  ${button('exams','再组一卷','RotateCcw','outline full')}${button('reload','回到首页','House','link full')}</aside></div>`)
 }
 function inspect(index){
  if(index<0||index>=review.length)return;
  pos=index;
  const at=review[pos],r=current.rows[at],q=qs[at],ans=userAnswer(r),last=pos===review.length-1;
  const data={...r,userAns:ans};
  let body='';
  if(q){
   if(isBlank(r.type)){
    const result=gradeSubmission(q,ans);
    data.parts=result.display_parts;
    body=r.draft.map((v,i)=>`<div class="exBlank ${result.blank_results[i]?'exHit':'exMiss'}">${ic(result.blank_results[i]?'Check':'X',17)} 第 ${i+1} 空　${richText(v||'未答')}</div>`).join('')
   }else body=filled(r)?richText(reviewAnswer(q,data)):'未作答'
  }else body=esc(r.draft.join('、')||'未作答');
  page('examResult&id='+current.id,`<div class="quizbar">${button('exReport','返回成绩','ArrowLeft','link')}<span class="grow"></span>复盘 ${pos+1} / ${review.length}</div>
  <div class="quizgrid"><article class="card quiz"><div class="qline"><b>第 ${at+1} 题</b><span class="qtag">${r.type}</span><span class="grow"></span>
   <strong class="${r.right?'exHit':'exMiss'}">${score(r.got)} / ${score(r.max)} 分</strong></div>
   ${q?`<div class="stem">${showStem(q)}</div>${figure(q)}<div class="exOptions">${reviewOptions(q,r.order)}</div>`:'<p class="exNotes">原题已移除。</p>'}
   <div class="exYours"><b>我的答案</b><div>${body}</div>${q&&isSelfGradedChoice(q)&&filled(r)&&r.checks.length===1?'<b>自评'+(r.right?'正确':'错误')+'</b>':''}</div>
   ${q?`<div class="feedback">${analysisHTML({...q,score:r.max/100},data)}</div><small>${esc(meta(q))}</small>`:''}
   <div class="quizfoot">${button('exLook:'+(pos-1),'上一题','ChevronLeft','outline',pos===0?'disabled':'')}<span class="grow"></span>
    ${last?button('exReport','返回成绩',null,'primary'):button('exLook:'+(pos+1),'下一题'+ic('ArrowRight'),null,'primary')}</div>
   </article><aside class="card sheet"><h2>复盘题号</h2><div class="key"><span><i class="right"></i>全对</span><span><i class="bad"></i>失分</span></div>
   <div class="squares">${review.map((k,j)=>`<button class="box ${current.rows[k].right?'right':'bad'} ${k===at?'current':''}" data-do="exLook:${j}">${k+1}</button>`).join('')}</div></aside></div>`);
  scrollSheet(main)
 }
 async function openPaper(id){
  if(busy)return;
  const state=read(),paper=id?state.history.find(p=>p.id===id):state.draft;
  if(!paper)return id?records():configure();
  busy=true;
  try{
   const items=await fetchItems(paper.rows);
   const byId=new Map(items.map(q=>[q.id,q]));
   const list=paper.rows.map(r=>{
    let q=byId.get(r.id);
    // Old exams retain their original answer layout and point checklist.
    if(q&&r.type==='分析题'&&isSelfGradedChoice(q)){
     const old=q.review_previous||q.previous_version;
     if(old?.qtype===r.type)q={...old,id:q.id,subject_id:q.subject_id}
    }
    return q&&q.qtype===r.type&&(!isBlank(r.type)||r.units===q.blank_count)&&
     (isText(q)?r.draft.length===r.units:r.order.length===q.options.length)?q:null
   });
   if(!id&&list.some(q=>!q?.subject_id)){
    configure();tell('试卷中的题目已被移除或变更，请恢复原备份或放弃此卷。');return
   }
   if(!id)for(const [i,q] of list.entries()){
    const r=paper.rows[i];
    if(isSelfGradedChoice(q)){
     if(!paper.end||!filled(r)||r.checks.length!==1)r.checks=[];
     continue
    }
    const points=answerPoints(q);
    if(r.checks.length!==points.length)r.checks=points.map(()=>false)
   }
   current=paper;qs=list
  }finally{busy=false}
  if(id)report();else take()
 }
 async function discard(){
  const old=read().draft;
  if(!old||!await ask('放弃这份试卷','本次作答将被清除，不计成绩，无法撤销。','确认放弃',null,true))return;
  const state=read();
  if(state.draft?.id!==old.id||state.draft.rev!==old.rev)throw Error('此卷已更新，请刷新页面。');
  write({...state,draft:null});configure(config.nuclear)
 }
 async function boot(){
  const params=new URLSearchParams(location.hash.slice(1)),view=params.get('view');
  let draft;
  try{draft=read().draft}catch{if(!view?.startsWith('exam'))return false;throw Error('无法读取考试记录，请检查存储权限和备份。')}
  if(view==='exam'||!view&&draft&&!draft.end&&Date.now()>=expiry(draft))await openPaper();
  else if(view==='exams')configure();
  else if(view==='examHistory')records();
  else if(view==='examResult')await openPaper(params.get('id'));
  else return false;
  return true
 }
 Object.assign(eventMap,{
  exams:()=>screen==='home'&&read().draft?openPaper():configure(),exTemplate:v=>configure(v==='1'),exStart:start,exResume:()=>openPaper(),exDiscard:discard,
  exSheet:()=>{if(editable()){modal('模拟考试',answerSheet());scrollSheet(pop)}},
  exLeave:leave,exJump:i=>move(+i),exFlag:flag,exSelect:select,exSave:save,exFinish:finish,
  exPoint:i=>check(+i),exToggleAll:()=>check(),exJudge:v=>judgeChoice(v==='yes'),exGrade:i=>{current.at=markingRows()[+i];save();mark()},
  exSaveMark:()=>{if(save())location.assign('./')},exCommit:commit,exHistory:records,exResult:openPaper,
  exReview:key=>{review=current.rows.map((r,i)=>filters[key](r)?i:-1).filter(i=>i>=0);inspect(0)},
  exLook:i=>inspect(+i),exReport:report
 });
 window.examProfile={export:read,import:restore,boot,stop:reset,hasDraft(){try{return !!read().draft}catch{return false}}}
})();
