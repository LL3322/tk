'use strict';
let run=null,pending=Promise.resolve(),delaySave,locked=false,timerRef,saveDirty=false;
const rowNow=()=>run.rows[run.at];
const countRight=()=>run.rows.filter(r=>r.done&&r.isCorrect).length;
const countDone=()=>run.rows.filter(r=>r.done).length;
const isStudy=()=>run.mode==='背题';
const isText=q=>!!q.blank_count||/填空|简答/.test(q.qtype);
const digitOptions=q=>/单选|多选|选择/.test(q.qtype)?'ABCD'.slice(0,q.options.length):'';
function blanks(q){return q.blank_count||1}
function humanAnswer(q,key,parts){
 if(parts?.length)return parts.join('、');
 if(isText(q))return String(key||'').split(/[|；;\n]+/).map(p=>p.split(/~|\/\//)[0]).join('、');
 if(q.qtype.includes('判断'))return /^(正确|对|√|TRUE|A)$/i.test(key)?'正确':'错误';
 return key||'—'
}
function analysisHTML(q,r={}){
 const key=r.correctAns||q.correct_answer||'';
 const answer=humanAnswer(q,key,r.parts);
 const split=String(r.explanation||q.explanation||'').split(/\n依据[　 ]*/);
 const why=split[0].split('\n');
 if(why.length>1&&why[0].length<70&&!/存疑|原卷|歧义/.test(why[0]))why.shift();
 return `<div class="explain"><b>参考答案　${esc(answer)}</b><div class="why">${esc(why.join('\n'))}</div>${split[1]?`<small class="source">${ic('BookOpen',15)}${esc(split[1])}</small>`:''}</div>`
}
function figure(q){return /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(q.figure||'')?`<img class="fig" src="${q.figure}" alt="${esc(meta(q))} 题图">`:''}
function startQuiz(qs,name,mode,old=null){
 if(!qs.length)return tell('本次没有可练习的题目');
 if(pop.open)pop.close();
 run={id:old?.id||null,at:Math.min(old?.current_index||0,qs.length-1),mode,name,started:Date.now(),elapsed:old?.data[0]?.seconds||0,rows:qs.map((q,i)=>{
 const src=old?.data[i]||{};
 return {question:q,done:src.done??!!src.correctAns,marked:false,isCorrect:false,userAns:'',draft:isText(q)?Array(blanks(q)).fill(''):[],...src}
 })};
 saveDirty=false;pending=Promise.resolve();screen='quiz';header();
 if(!location.hash.startsWith('#resume=')&&location.hash!=='#view=quiz')history.pushState({},'','./#view=quiz');
 if(old?.id)history.replaceState({},'','./#resume='+old.id);
 renderQuiz();
 clearInterval(timerRef);timerRef=setInterval(()=>{if($('#timer'))$('#timer').textContent=watch()},1000)
}
function elapsed(){return run.elapsed+Math.round((Date.now()-run.started)/1000)}
function watch(){let s=elapsed();return [Math.floor(s/60),s%60].map(n=>String(n).padStart(2,'0')).join(':')}
async function resume(id){
 const old=await api('sessions/'+id);
 if(old.is_complete){historyPage();return details(id)}
 startQuiz(old.data.map(r=>r.question),old.name,old.mode,old)
}
function syncSave(){
 clearTimeout(delaySave);
 if(!run||isStudy())return Promise.resolve();
 const s=run,version=inputVersion;
 pending=pending.then(async()=>{
  const payload={name:s.name,mode:s.mode,total_count:s.rows.length,correct_count:s.rows.filter(r=>r.done&&r.isCorrect).length,current_index:s.at,is_complete:!!s.complete,is_loop:false,data:s.rows};
  s.rows[0].seconds=elapsed();
  const resp=await api('sessions'+(s.id?'/'+s.id:''),s.id?'PUT':'POST',payload);
  if(resp.id){s.id=resp.id;if(run===s&&screen==='quiz')history.replaceState({},'','./#resume='+s.id)}
  if(run===s&&version===inputVersion){saveDirty=false;const state=$('#saveState');if(state)state.textContent='进度已保存'}
 }).catch(e=>{saveDirty=true;tell('进度尚未保存，'+e.message);if($('#saveState'))$('#saveState').textContent='未保存，点此重试'});
 return pending
}
let inputVersion=0;
function saveSoon(){if(isStudy())return;inputVersion++;saveDirty=true;clearTimeout(delaySave);if($('#saveState'))$('#saveState').textContent='正在保存…';delaySave=setTimeout(syncSave,450)}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&screen==='quiz'&&saveDirty)syncSave()});
window.addEventListener('beforeunload',e=>{if(screen==='quiz'&&saveDirty){e.preventDefault();e.returnValue=''}});
function jump(i){
 if(locked||i<0||i>=run.rows.length)return;focusSlot=0;
 if(pop.open)pop.close();
 run.at=i;renderQuiz();if(run.id||saveDirty)syncSave()
}
function sheet(){
 return `<div class="section-head"><h2>答题卡</h2><span class="subtle">${countDone()} / ${run.rows.length}</span></div>${pctbar(countDone(),run.rows.length)}
 <div class="key">${[['right',isStudy()?'已看':'答对'],...isStudy()?[]:[['bad','答错']],['marked','标记']].map(([c,l])=>'<span><i class="'+c+'"></i>'+l+'</span>').join('')}</div>
 <div class="squares">${run.rows.map((r,i)=>`<button class="box ${r.done?(r.isCorrect||isStudy()?'right':'bad'):''} ${r.marked?'marked':''} ${run.at===i?'current':''}" data-do="jump:${i}" aria-label="第 ${i+1} 题${r.marked?'，已标记':''}">${i+1}</button>`).join('')}</div>
 ${button('end',isStudy()?'结束背题':'结束练习','CheckCheck','outline full')}`
}
function showStem(q){
 let n=0;
 if(!q.blank_count)return esc(q.content);
 return esc(q.content).replace(/_{2,}|＿{2,}|[（(][\s　_＿]*[）)]/g,()=>`<span class="slot">${++n}</span>`)
}
function questionInputs(q,r,seen){
 if(isText(q)){
  if(isStudy())return '';
  const vals=r.done?r.userAns.split('|||'):r.draft;
  const label=q.description?.split(' · ')[1]||'';
  const formula=/[∗δ=⁴]/.test(q.correct_answer);
  return `${label?'<small class="orderhint">'+esc(label.replace('分组不限序','每两空一组，组内顺序不限'))+'</small>':''}
 <div class="fields">${Array.from({length:blanks(q)},(_,i)=>`<label class="inputrow ${r.flags?.length&&!r.manual?(r.flags[i]?'hit':'miss'):''}"><span>${q.blank_count?'第 '+(i+1)+' 空':'作答'}</span>${q.blank_count?`<input autocomplete="off" autocapitalize="off" spellcheck="false" class="blank" data-pos="${i}" value="${esc(vals[i]||'')}" placeholder="填写答案" ${seen?'readonly':''}>`:`<textarea class="blank" data-pos="0" placeholder="写下你的答案" ${seen?'readonly':''}>${esc(vals[0]||'')}</textarea>`}${r.flags?.length&&!r.manual?ic(r.flags[i]?'Check':'X',17):''}</label>`).join('')}</div>
 ${!seen&&formula?'<div class="symbols">'+['δ','ω','τ','²','⁴','−','+','∗','(',')','='].map(c=>button('symbol:'+c,c,null,'small')).join('')+'</div>':''}`;
 }
 const chosen=r.done?(r.userAns||'').split(''):r.draft;
 let key=(r.correctAns||q.correct_answer||'').toUpperCase();
 if(q.qtype.includes('判断'))key=humanAnswer(q,key)==='正确'?'A':'B';
 return `<div class="options">${(q.options||[]).map((s,i)=>{
  if(!s)return '';
  const l=String.fromCharCode(i+65), sel=chosen.includes(l),right=seen&&key.includes(l);
  const mark=seen?(right?'hit':sel?'miss':''):sel?'picked':'';
  return `<button type="button" class="optionbtn ${mark}" data-do="select:${l}" aria-pressed="${sel}" ${seen?'disabled':''}><span class="letter ${q.is_multi?'multi':''}">${l}</span><span>${esc(s.replace(/^[A-O][.、．]\s*/,''))}</span>${right?ic('Check'):seen&&sel?ic('X'):sel?ic('CircleCheck'):''}</button>`
 }).join('')}</div>`
}
function renderQuiz(){
 const r=rowNow(),q=r.question,seen=r.done||isStudy();
 if(isStudy())r.done=true;
 const done=countDone(),n=run.rows.length,last=run.at===n-1;
 const firstMiss=run.rows.findIndex(a=>!a.done);
 const digits=digitOptions(q);
 const choiceHint=digits?`1–${digits.length} 选 A–${digits.at(-1)}，也可按字母键`:'字母键选择选项';
 const next=done===n&&seen&&!isStudy()?'查看结果':last?(firstMiss>=0?'回到未做题':'完成'):'下一题';
 main.innerHTML=`<div class="quizbar">${button('leave',isStudy()?'返回':'暂停练习','ArrowLeft','link muted')}<span class="runname">${esc(run.name)}</span><span class="grow"></span>${!isStudy()?'<button id="saveState" class="hint" data-do="save">'+(run.id?'进度已保存':'')+'</button>':''}${ic('Timer',17)} <span id="timer">${watch()}</span>${button('sheet','答题卡','ListChecks','outline small sheetToggle')}</div>
 <div class="quizgrid"><article class="card quiz"><div class="qline"><span class="seq"><b>${run.at+1}</b> / ${n}</span><span class="qtag">${esc(q.qtype)}</span><small>${esc(meta(q))}${q.score?'　'+q.score+' 分':''}</small><span class="grow"></span>${tool('flag',r.marked?'取消标记':'标记待复习','Flag',r.marked?'flagged':'')}</div>
 <div class="stem">${showStem(q)}</div>${figure(q)}<div id="inputs">${questionInputs(q,r,seen)}</div>
 ${seen?`<section class="feedback ${isStudy()?'read':r.isCorrect?'ok':'oops'}">${isStudy()?'':`<div class="verdict">${ic(r.isCorrect?'CheckCircle2':'CircleX')}<strong>${r.isCorrect?'回答正确':'回答有误'}${r.manual?'（自评）':''}</strong><span class="grow"></span>${button('correct',r.isCorrect?'标为错题':'我答对了',null,'small link')}</div>`}${analysisHTML(q,r)}</section>`:''}
 <div class="quizfoot">${button('prev','上一题','ChevronLeft','outline',run.at===0?'disabled':'')}<span class="grow"></span>
 ${!seen?button('show','看答案',null,'muted link'):''}
 ${seen?button('next',next+ic('ArrowRight'),null,'primary'):button('submit','提交答案',null,'primary','id="submit"')}</div></article>
 <aside class="card sheet">${sheet()}</aside></div>
 <div class="shortcuts">${ic('Keyboard',16)}${isText(q)?'Tab 切换输入框':choiceHint}　 Enter 提交或继续　 ← → 切题　 F 标记</div>`;
 updateSubmit();window.scrollTo({top:0,behavior:'instant'});
 if($('.box.current')){const grid=$('.squares'),b=$('.box.current');grid.scrollTop=Math.max(0,b.offsetTop-grid.offsetTop-100)}
}
function updateSubmit(){const r=rowNow();if($('#submit'))$('#submit').disabled=locked||!r.draft.length||r.draft.some(s=>!s.trim())}
let focusSlot=0;
main.addEventListener('focusin',e=>{if(e.target.matches('.blank'))focusSlot=+e.target.dataset.pos});
main.addEventListener('input',e=>{if(screen==='quiz'&&e.target.matches('.blank')){rowNow().draft[+e.target.dataset.pos]=e.target.value;updateSubmit();saveSoon()}});
function selectOption(letter){
 const r=rowNow(),q=r.question;if(locked||r.done||isText(q)||!q.options[letter.charCodeAt(0)-65])return;
 r.draft=q.is_multi?(r.draft.includes(letter)?r.draft.filter(k=>k!==letter):[...r.draft,letter].sort()):[letter];
 $('#inputs').innerHTML=questionInputs(q,r,false);updateSubmit();saveSoon()
}
async function submit(reveal=false){
 const row=rowNow(),q=row.question;
 if(locked||row.done||!reveal&&$('#submit')?.disabled)return;
 if(reveal&&!(await ask('查看答案','这道题会计入错题，之后可以重新练习。','查看答案')))return;
 locked=true;updateSubmit();clearTimeout(delaySave);
 try{
  const ans=reveal?'':row.draft.join(isText(q)?'|||':'');
  const result=await api('submit','POST',{question_id:q.id,user_answer:ans,snapshot:q});
  Object.assign(row,{done:true,userAns:ans,correctAns:result.correct_answer,parts:result.display_parts,flags:result.blank_results,isCorrect:result.is_correct,record:result.record_id,archived:!!result.archived});
  renderQuiz();saveDirty=true;await syncSave();
  const a=$('.feedback');if(a&&a.getBoundingClientRect().bottom>window.innerHeight-55)a.scrollIntoView({behavior:'instant',block:'center'})
 }finally{locked=false;updateSubmit()}
}
async function correct(){
 let r=rowNow();if(!r.done||locked)return;
 const val=!r.isCorrect;
 if(r.record&&!r.archived)await api('review','POST',{record_id:r.record,question_id:r.question.id,is_correct:val});
 r.isCorrect=val;r.manual=true;renderQuiz();await syncSave();
 if(!r.record)tell('已更新本次练习的自评')
}
async function pause(){
 if(locked)return;
 if(!isStudy()&&(run.id||run.rows.some(r=>r.done||r.marked||r.draft.some(Boolean)))){
  await syncSave();if(saveDirty)return
 }
 location.assign('./')
}
async function finish(){
 if(locked)return;
 if(pop.open)pop.close();
 if(isStudy()){location.assign('./');return}
 const n=run.rows.length,done=countDone(),right=countRight();
 if(done!==n){
  if(!(await ask('提前结束练习','还有 '+(n-done)+' 题未作答。成绩只统计已答题，未做题不计入错题。','结束练习')))return;
  if(!done){location.assign('./');return}
 }
 run.complete=true;saveDirty=true;await syncSave();if(saveDirty){run.complete=false;return}
 clearInterval(timerRef);screen='result';header();history.replaceState({},'','./#view=history');
 const miss=run.rows.filter(r=>r.done&&!r.isCorrect),marked=run.rows.filter(r=>r.marked);
 main.innerHTML=`<article class="card finish"><div class="score" style="--score:${rate(right,done)}%"><b>${rate(right,done)}%</b></div><h1>本次练习完成</h1><p class="muted">已答 ${done} / ${n}　 答对 ${right} 题　 用时 ${watch()}</p><div class="actions">${miss.length?button('retry','重练错题 '+miss.length,'RotateCcw','primary'):''}${marked.length?button('marked','重练标记 '+marked.length,'Flag','outline'):''}${button('details:'+run.id,'查看答卷','FileText','outline')}${button('reload','回到首页','House','link')}</div></article>`;
 window.scrollTo(0,0)
}
async function next(){
 if(locked)return;
 if(!isStudy()&&countDone()===run.rows.length)return finish();
 if(run.at<run.rows.length-1)return jump(run.at+1);
 const i=run.rows.findIndex(r=>!r.done);
 if(i>=0)return jump(i);
 return finish()
}
function keyboard(e){
 if(e.altKey||e.ctrlKey||e.metaKey||e.isComposing||locked||e.repeat||!run)return;
 if(e.target.matches('input,textarea')){
  if(e.key==='Enter'&&e.target.tagName!=='TEXTAREA'){
   e.preventDefault();
   if(rowNow().done)return eventMap.next().catch(x=>tell(x.message));
   const n=+e.target.dataset.pos;
   if($$('.blank')[n+1])$$('.blank')[n+1].focus();else $('#submit')?.click()
  }
  return
 }
 if(e.key==='Enter'&&e.target.closest('button,a'))return;
 if(e.key==='Enter'){e.preventDefault();(rowNow().done?next():submit()).catch(x=>tell(x.message))}
 else if(e.key==='ArrowLeft')jump(run.at-1);
 else if(e.key==='ArrowRight')jump(run.at+1);
 else if(/^[1-4]$/.test(e.key)){
  const letter=digitOptions(rowNow().question)[Number(e.key)-1];
  if(letter)selectOption(letter)
 }
 else if(e.key.toUpperCase()==='F'&&!rowNow().question.options?.[5])eventMap.flag();
 else if(/^[a-o]$/i.test(e.key))selectOption(e.key.toUpperCase())
}
Object.assign(eventMap,{resume:id=>resume(+id),select:selectOption,submit:()=>submit(),show:()=>submit(true),correct,save:syncSave,leave:pause,
 flag:()=>{if(locked)return;rowNow().marked=!rowNow().marked;renderQuiz();if(!isStudy())saveSoon()},sheet:()=>modal('本次练习',sheet()),jump:i=>jump(+i),next,prev:()=>jump(run.at-1),end:finish,
 retry:()=>startQuiz(run.rows.filter(r=>r.done&&!r.isCorrect).map(r=>r.question),run.name.split(' · ')[0]+' · 重练错题','错题'),
 marked:()=>startQuiz(run.rows.filter(r=>r.marked).map(r=>r.question),run.name.split(' · ')[0]+' · 标记重练','标记'),
 symbol:c=>{let input=$$('.blank')[focusSlot]||$('.blank');if(input){input.focus();input.setRangeText(c,input.selectionStart,input.selectionEnd,'end');input.dispatchEvent(new Event('input',{bubbles:true}))}}
});
