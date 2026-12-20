'use strict';
let run=null,pending=Promise.resolve(),delaySave,locked=false,timerRef,saveDirty=false;
const rowNow=()=>run.rows[run.at];
const countRight=()=>run.rows.filter(r=>r.done&&r.isCorrect).length;
const countDone=()=>run.rows.filter(r=>r.done).length;
const isStudy=()=>run.mode==='背题';
const isText=q=>!!q.blank_count||/填空|简答/.test(q.qtype);
const digitKeys='1234567890';
function digitOptions(q){
 if(isText(q)||!/单选|多选|选择/.test(q.qtype))return [];
 // Keep the original option positions, including image-only choices.
 return (q.options||[]).slice(0,digitKeys.length).map((_,i)=>hasChoice(q,i)?String.fromCharCode(65+i):'')
}
function choiceShortcutHint(q){
 const letters=digitOptions(q);
 if(!letters.length)return '字母键选择选项';
 const digits=letters.slice(0,9);
 const range=digits.every(Boolean)?`1–${digits.length} 选 A–${digits.at(-1)}`:
  digits.map((letter,i)=>letter?`${digitKeys[i]} 选 ${letter}`:'').filter(Boolean).join('，');
 return range+(letters[9]?'，0 选 J':'')+'，也可按字母键'
}
function blanks(q){return q.blank_count||1}
function humanAnswer(q,key,parts){
 if(parts?.length)return parts.join('、');
 if(q.qtype==='简答题')return key;
 if(isText(q))return String(key||'').split(/[|；;\n]+/).map(p=>p.split(/~|\/\//)[0]).join('、');
 if(q.qtype.includes('判断'))return /^(正确|对|√|TRUE|A)$/i.test(key)?'正确':'错误';
 return key||'—'
}
function analysisHTML(q,r={}){
 const key=r.correctAns||q.correct_answer||'';
 const answer=humanAnswer(q,key,r.parts);
 const split=String(r.explanation||q.explanation||'').split(/\n依据[　 ]*/);
 const why=split[0].split('\n');
 if(!q.lesson&&!q.explanation_figures?.length&&!hasMath(split[0])&&why.length>1&&why[0].length<70&&!/存疑|原卷|歧义/.test(why[0]))why.shift();
 return `<div class="explain"><b>参考答案</b><div class="answerText">${richText(answer)}</div><div class="why">${richText(why.join('\n'))}</div>${pictureGroup(q.explanation_figures,'解析图')}${split[1]?`<small class="source">${ic('BookOpen',15)}${esc(split[1])}</small>`:''}</div>${lessonHTML(q)}`
}
// Formatting is display-only. Grading, saved drafts and duplicate detection use the original strings.
const hasMath=value=>/\\[([]|\$/.test(value||'');
const formulaCache=new Map();
function typeset(tex,display=false){
 if(!window.katex||!tex||tex.length>4096)return '';
 const key=(display?'d':'i')+tex;
 if(formulaCache.has(key))return formulaCache.get(key);
 try{
  const math=katex.renderToString('\\displaystyle '+tex,{
   displayMode:false,output:'htmlAndMathml',throwOnError:true,trust:false,
   strict:'ignore',maxExpand:300,maxSize:12
  });
  const html='<span class="formula'+(display?' blockFormula':'')+'">'+math+'</span>';
  if(formulaCache.size>=128)formulaCache.delete(formulaCache.keys().next().value);
  if(html.length<50000)formulaCache.set(key,html);
  return html
 }catch{return ''}
}
// Older banks use compact Unicode symbols and slash fractions. Only parse recognized
// notation, keeping ordinary words, years, filenames, and ambiguous expressions as text.
function compactFormula(raw){
 if(raw.length>180||!/[₀-₉ₜₐₛᵢᴅᵐ⁰¹²³⁴-⁹∗ωδστΣ]|[tV]M|C[fi]|Rf|V[nULW]|[a-zA-Z]\([st]\)|sRC|C[DAS]\+C[DAS]/.test(raw))return '';
 if(/[a-zA-Z]{3,}/.test(raw.replace(/[tV]M(?:max|min)|sRC|exp\(/g,'')))return '';
 const src=raw.replace(/[－−]/g,'-').replace(/＋/g,'+').replace(/＝/g,'=').replace(/(Σᵢ) +(?=[A-Za-zδ])/g,'$1');
 const indices={'ₜ':'t','ₐ':'a','ₛ':'s','ᵢ':'i','ᴅ':'D','ᵐ':'m'};
 let at=0;
 function level(close,depth){
  if(depth>12)throw Error();
  let sum='',factors=[],top='';
  const join=()=>factors.map(f=>f.tex).join('');
  const grouped=()=>factors.length===1&&factors[0].inside?factors[0].inside:join();
  function finish(){
   if(top&&!factors.length)throw Error();
   sum+=top?'\\frac{'+top+'}{'+grouped()+'}':join();
   top='';factors=[]
  }
  while(at<src.length&&src[at]!==close){
   const c=src[at++];
   if(c==='|'){
    const inside=level('|',depth+1);
    if(!inside)throw Error();
    factors.push({tex:'\\left|'+inside+'\\right|'});continue
   }
   if(c==='('||c==='['){
    const end=c==='('?')':']',inside=level(end,depth+1);
    if(!inside)throw Error();
    factors.push({tex:'\\left'+c+inside+'\\right'+end,inside});continue
   }
   if(c==='/'){
    if(top||!factors.length)throw Error();
    top=grouped();factors=[];continue
   }
   if('+-=≈∗×'.includes(c)){finish();sum+=c==='∗'?'\\ast ':c;continue}
   if(/[₀-₉ₜₐₛᵢᴅᵐ⁰¹²³⁴-⁹]/.test(c)){
    if(!factors.length)throw Error();
    const last=factors.at(-1);
    const superscript=/[ᵐ⁰¹²³⁴-⁹]/.test(c);
    let index=c;
    if(!indices[c])while(at<src.length&&(superscript?/[⁰¹²³⁴-⁹]/:/[₀-₉]/).test(src[at]))index+=src[at++];
    last.tex+=(superscript?'^':'_')+'{'+(indices[c]||index.normalize('NFKC'))+'}';
    delete last.inside;continue
   }
   if(c==='*'&&src[at]==='('&&factors.length&&/[A-Z]$/.test(factors.at(-1).tex)){
    factors.at(-1).tex+='^{\\ast}';continue
   }
   if(!/[a-zA-Z0-9ωδστΣ]/.test(c))throw Error();
   let symbol=c==='Σ'?(src[at]==='ᵢ'?'\\sum ':'\\Sigma '):c;
   const next=src[at];
   if(c==='e'&&src.startsWith('xp(',at)){
    symbol='\\exp ';at+=2
   }else if(next==='M'&&'tV'.includes(c)){
    at++;
    const suffix=/^(max|min)/.exec(src.slice(at))?.[0]||'';
    at+=suffix.length;
    symbol+='_{M'+(suffix?'\\mathrm{'+suffix+'}':'')+'}'
   }else if(c==='C'&&next==='Σ'){
    symbol+='_{\\Sigma}';at++
   }else if(['Ci','Cf','CD','CA','CS','Rf','Vn','VU','VL','VW','A0'].includes(c+next)){
    symbol+='_{'+next+'}';at++
   }
   factors.push({tex:symbol})
  }
  if(close&&src[at++]!==close)throw Error();
  finish();return sum
 }
 try{return level('',0)}catch{return ''}
}
function richText(value,slots=false){
 const source=String(value??'');
 let blank=0;
 const plain=text=>{
  let out='',last=0;
  const chunks=/(?:Σᵢ +(?=[A-Za-zδ])|[A-Za-z0-9₀-₉ₜₐₛᵢᴅᵐ⁰¹²³⁴-⁹∗×ωδστΣ()\/\[\]＋+－−＝=≈|*-])+/g;
  for(const m of text.matchAll(chunks)){
   const tex=compactFormula(m[0]);
   if(!tex)continue;
   out+=esc(text.slice(last,m.index))+(typeset(tex)||esc(m[0]));
   last=m.index+m[0].length
  }
  return out+esc(text.slice(last))
 };
 function prose(text){
  if(!slots)return plain(text);
  return text.split(/_{2,}|＿{2,}|[（(][\s　_＿]*[）)]/g)
   .map((s,i)=>(i?'<span class="slot">'+(++blank)+'</span>':'')+plain(s)).join('')
 }
 const tokens=mathTokens();
 let html='',offset=0;
 for(const m of source.matchAll(tokens)){
  html+=prose(source.slice(offset,m.index));
  const tex=m[1]??m[2]??m[3]??m[4];
  html+=typeset(tex.trim(),!!(m[2]||m[3]))||esc(m[0]);
  offset=m.index+m[0].length
 }
 return html+prose(source.slice(offset))
}

// Picture fields are already checked on import. Legacy questions still have a single figure.
function pictureGroup(urls,label){
 if(!urls?.length)return '';
 const multi=urls.length>1;
 return `<div class="pictureGroup${multi?' pictureGrid':''}" role="group" aria-label="${label}">${urls.map((url,i)=>{
  const name=label+(multi?' '+(i+1)+' / '+urls.length:'');
  return `<button type="button" class="pictureThumb" aria-label="放大${name}" aria-haspopup="dialog">
   <img class="fig" loading="lazy" decoding="async" src="${esc(url)}" alt="${name}">
   <span class="expandPicture" aria-hidden="true">${multi?i+1:''}${ic('Maximize2',14)}</span></button>`
 }).join('')}</div>`
}
function figure(q){
 return pictureGroup(q.figures?.length?q.figures:q.figure?[q.figure]:[],'题干图')
}
function hasChoice(q,i){
 return !!(q.options?.[i]||q.option_figures?.[i]?.length)
}
function choiceText(text){
 return text.replace(/^[A-O][.、．]\s*/,'').trim()
}
function choiceItem(q,i,chosen,key,seen){
 if(!hasChoice(q,i))return '';
 const letter=String.fromCharCode(65+i),sel=chosen.includes(letter),right=seen&&key.includes(letter);
 const mark=seen?(right?'hit':sel?'miss':''):sel?'picked':'';
 const text=choiceText(q.options[i]);
 const photos=pictureGroup(q.option_figures?.[i],letter+' 选项图');
 const control=`<button type="button" class="optionbtn ${mark}" data-do="select:${letter}" aria-pressed="${sel}" ${seen?'disabled':''}${text?'':' aria-label="选择 '+letter+'"'}>
  <span class="letter ${q.is_multi?'multi':''}">${letter}</span>${text?'<span class="choiceCopy">'+richText(text)+'</span>':''}${right?ic('Check'):seen&&sel?ic('X'):sel?ic('CircleCheck'):''}</button>`;
 // Keep the preview buttons separate from the answer button, even after answers are locked.
 return photos?`<div class="pictureChoice ${mark}${text?'':' imageOnly'}">${control}${photos}</div>`:control
}
function reviewOptions(q){
 return (q.options||[]).map((text,i)=>{
  if(!hasChoice(q,i))return '';
  const letter=String.fromCharCode(65+i);
  return '<p><b>'+letter+'.</b> '+richText(choiceText(text))+'</p>'+pictureGroup(q.option_figures?.[i],letter+' 选项图')
 }).join('')
}
function openPicture(thumb){
 const images=$$('.fig',thumb.closest('.pictureGroup'));
 let index=images.indexOf($('img',thumb)),zoom=1;
 if(index<0)return;
 // A separate dialog leaves an open answer sheet or search dialog intact.
 const viewer=document.createElement('dialog');
 viewer.className='pictureViewer';
 viewer.setAttribute('aria-labelledby','pictureTitle');
 const control=(action,label,icon)=>`<button type="button" data-view="${action}" title="${label}" aria-label="${label}">${ic(icon,22)}</button>`;
 viewer.innerHTML=`<div class="pictureTop"><strong id="pictureTitle" aria-live="polite"></strong>${control('close','关闭大图','X')}</div>
  <div class="picturePane" tabindex="0" aria-label="点击图片放大或还原，放大后可拖动"><div><img draggable="false" alt=""></div></div>
  <div class="pictureTools">${images.length>1?control('prev','上一张','ChevronLeft'):''}
   ${control('smaller','缩小','Minus')}<button type="button" data-view="fit" title="适应屏幕" aria-label="适应屏幕">100%</button>${control('larger','放大','Plus')}
   ${images.length>1?control('next','下一张','ChevronRight'):''}</div>`;
 const pane=$('.picturePane',viewer),canvas=$('div',pane),photo=$('img',canvas),find=a=>$('[data-view="'+a+'"]',viewer);
 function scale(value,point){
  const rect=pane.getBoundingClientRect(),cx=pane.clientWidth/2,cy=pane.clientHeight/2;
  const x=point?point.clientX-rect.left:cx,y=point?point.clientY-rect.top:cy;
  const next=Math.max(1,Math.min(5,value)),ratio=next/zoom;
  const left=(pane.scrollLeft+x)*ratio-cx,top=(pane.scrollTop+y)*ratio-cy;
  canvas.style.width=canvas.style.height=(100*next)+'%';
  zoom=next;
  pane.scrollLeft=left;pane.scrollTop=top;
  find('fit').textContent=Math.round(zoom*100)+'%';
  find('smaller').disabled=zoom===1;find('larger').disabled=zoom===5;
  pane.classList.toggle('zoomed',zoom>1)
 }
 function show(n){
  index=n;
  const img=images[index];
  photo.src=img.src;
  photo.alt=img.alt;
  $('#pictureTitle',viewer).textContent=img.alt;
  if(images.length>1){find('prev').disabled=index===0;find('next').disabled=index===images.length-1}
  scale(1)
 }
 const actions={close:()=>viewer.close(),prev:()=>show(Math.max(0,index-1)),next:()=>show(Math.min(images.length-1,index+1)),
  larger:()=>scale(zoom+.5),smaller:()=>scale(zoom-.5),fit:()=>scale(1)};
 viewer.addEventListener('keydown',e=>{
  e.stopPropagation();
  const action=({ArrowLeft:'prev',ArrowRight:'next','+':'larger','=':'larger','-':'smaller','0':'fit'})[e.key];
  if(action&&!e.altKey&&!e.ctrlKey&&!e.metaKey){e.preventDefault();actions[action]()}
 });
 let drag=null,moved=false;
 pane.onpointerdown=e=>{
  moved=false;
  if(zoom<=1||e.pointerType!=='mouse'||e.button!==0)return;
  drag=[e.clientX,e.clientY,pane.scrollLeft,pane.scrollTop];
  pane.setPointerCapture(e.pointerId)
 };
 pane.onpointermove=e=>{
  if(!drag)return;
  const dx=drag[0]-e.clientX,dy=drag[1]-e.clientY;
  if(!moved&&Math.abs(dx)+Math.abs(dy)<4)return;
  moved=true;
  pane.scrollLeft=drag[2]+dx;pane.scrollTop=drag[3]+dy
 };
 pane.onlostpointercapture=pane.onpointercancel=pane.onpointerup=()=>{drag=null};
 viewer.onclick=e=>{
  const cmd=e.target.closest('[data-view]');
  if(cmd)return actions[cmd.dataset.view]();
  if(e.target===viewer)return viewer.close();
  if(pane.contains(e.target)&&!moved)scale(zoom>1?1:2,e)
 };
 viewer.onclose=()=>{viewer.remove();if(thumb.isConnected)thumb.focus({preventScroll:true})};
 document.body.append(viewer);viewer.showModal();show(index)
}
document.addEventListener('click',e=>{
 const thumb=e.target.closest('.pictureThumb');
 if(thumb)openPicture(thumb)
});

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
function showStem(q){return richText(q.content,!!q.blank_count)}
function questionInputs(q,r,seen){
 if(isText(q)){
  if(isStudy())return '';
  const vals=r.done?r.userAns.split('|||'):r.draft;
  const label=q.description?.split(' · ')[1]||'';
  const formula=/[∗δ=⁴]/.test(q.correct_answer);
  return `${label?'<small class="orderhint">'+esc(label.replace('分组不限序','每两空一组，组内顺序不限'))+'</small>':''}
 <div class="fields">${Array.from({length:blanks(q)},(_,i)=>`<label class="inputrow ${r.flags?.length&&!r.manual?(r.flags[i]?'hit':'miss'):''}"><span>${q.blank_count?'第 '+(i+1)+' 空':'作答'}</span>${q.blank_count?`<input autocomplete="off" autocapitalize="off" spellcheck="false" class="blank" data-pos="${i}" value="${esc(vals[i]||'')}" placeholder="填写答案" ${seen?'readonly':''}>`:`<textarea class="blank" data-pos="0" placeholder="写下要点，提交后对照答案自评" ${seen?'readonly':''}>${esc(vals[0]||'')}</textarea>`}${r.flags?.length&&!r.manual?ic(r.flags[i]?'Check':'X',17):''}</label>`).join('')}</div>
 ${!seen&&formula?'<div class="symbols">'+['δ','ω','τ','²','⁴','−','+','∗','(',')','='].map(c=>button('symbol:'+c,c,null,'small')).join('')+'</div>':''}`;
 }
 const chosen=r.done?(r.userAns||'').split(''):r.draft;
 let key=(r.correctAns||q.correct_answer||'').toUpperCase();
 if(q.qtype.includes('判断'))key=humanAnswer(q,key)==='正确'?'A':'B';
 return `${q.option_figures?'<div class="pictureHint">点击图片放大，点选项字母或文字作答</div>':''}<div class="options">${(q.options||[]).map((s,i)=>{
  return choiceItem(q,i,chosen,key,seen)
 }).join('')}</div>`
}
function renderQuiz(){
 const r=rowNow(),q=r.question,seen=r.done||isStudy();
 if(isStudy())r.done=true;
 const done=countDone(),n=run.rows.length,last=run.at===n-1;
 const firstMiss=run.rows.findIndex(a=>!a.done);
 const inputHint=isText(q)?(q.blank_count?'Tab 切换输入框　 Enter 切换或提交':'Enter 换行'):choiceShortcutHint(q)+'　 Enter 提交';
 const flagKey=hasChoice(q,5)?'Shift + F':'F';
 const next=done===n&&seen&&!isStudy()?'查看结果':last?(firstMiss>=0?'回到未做题':'完成'):'下一题';
 main.innerHTML=`<div class="quizbar">${button('leave',isStudy()?'返回':'暂停练习','ArrowLeft','link muted')}<span class="runname">${esc(run.name)}</span><span class="grow"></span>${!isStudy()?'<button id="saveState" class="hint" data-do="save">'+(run.id?'进度已保存':'')+'</button>':''}${ic('Timer',17)} <span id="timer">${watch()}</span>${button('sheet','答题卡','ListChecks','outline small sheetToggle')}</div>
 <div class="quizgrid"><article class="card quiz"><div class="qline"><span class="seq"><b>${run.at+1}</b> / ${n}</span><span class="qtag">${esc(q.qtype)}</span><small>${esc(meta(q))}${q.score?'　'+q.score+' 分':''}</small><span class="grow"></span>${tool('flag',r.marked?'取消标记':'标记待复习','Flag',r.marked?'flagged':'')}</div>
 <div class="stem">${showStem(q)}</div>${figure(q)}<div id="inputs">${questionInputs(q,r,seen)}</div>
 ${seen?`<section class="feedback ${isStudy()?'read':r.isCorrect?'ok':'oops'}">${isStudy()?'':`<div class="verdict">${ic(r.isCorrect?'CheckCircle2':'CircleX')}<strong>${q.qtype==='简答题'&&!r.manual&&!r.isCorrect?'请对照答案自评，暂记为错题':r.isCorrect?'回答正确':'回答有误'}${r.manual?'（自评）':''}</strong><span class="grow"></span>${button('correct',r.isCorrect?'标为错题':'我答对了',null,'small link')}</div>`}${analysisHTML(q,r)}</section>`:''}
 <div class="quizfoot">${button('prev','上一题','ChevronLeft','outline',run.at===0?'disabled':'')}<span class="grow"></span>
 ${!seen?button('show','看答案',null,'muted link','aria-keyshortcuts="Control+Enter" title="看答案 (Ctrl + Enter)"'):''}
 ${seen?button('next',next+ic('ArrowRight'),null,'primary'):button('submit','提交答案',null,'primary','id="submit"')}</div></article>
 <aside class="card sheet">${sheet()}</aside></div>
  <div class="shortcuts">${ic('Keyboard',16)}${seen?'Enter 继续':inputHint+'　 Ctrl + Enter 看答案'}　 ← → 切题　 ${flagKey} 标记</div>`;
 updateSubmit();window.scrollTo({top:0,behavior:'instant'});
 if($('.box.current')){const grid=$('.squares'),b=$('.box.current');grid.scrollTop=Math.max(0,b.offsetTop-grid.offsetTop-100)}
}
function updateSubmit(){const r=rowNow();if($('#submit'))$('#submit').disabled=locked||!r.draft.length||r.draft.some(s=>!s.trim())}
let focusSlot=0;
main.addEventListener('focusin',e=>{if(e.target.matches('.blank'))focusSlot=+e.target.dataset.pos});
main.addEventListener('input',e=>{if(screen==='quiz'&&e.target.matches('.blank')){rowNow().draft[+e.target.dataset.pos]=e.target.value;updateSubmit();saveSoon()}});
function selectOption(letter){
 const r=rowNow(),q=r.question;if(locked||r.done||isText(q)||!hasChoice(q,letter.charCodeAt(0)-65))return;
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
  const a=$('.feedback');if(a&&a.getBoundingClientRect().bottom>window.innerHeight-55)a.scrollIntoView({behavior:'instant',block:'start'})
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
 if(e.altKey||e.metaKey||e.isComposing||!run)return;
 if(e.ctrlKey){
  if(e.key!=='Enter'||e.shiftKey)return;
  e.preventDefault();
  if(locked||e.repeat||rowNow().done||isStudy())return;
  $('[data-do="show"]',main)?.click();
  const confirm=$('#confirm .primary',pop);
  if(confirm){
   // Holding the shortcut must not confirm the wrong-answer warning.
   confirm.addEventListener('keydown',ev=>{
    if(ev.key==='Enter'&&(ev.repeat||ev.ctrlKey))ev.preventDefault()
   });
   confirm.focus()
  }
  return
 }
 if(locked||e.repeat)return;
 if(e.target.matches('input,textarea')){
  if(e.key==='Enter'&&e.target.tagName!=='TEXTAREA'){
   e.preventDefault();
   if(rowNow().done)return eventMap.next().catch(x=>tell(x.message));
   const n=+e.target.dataset.pos;
   if($$('.blank')[n+1])$$('.blank')[n+1].focus();else $('#submit')?.click()
  }
  return
 }
 if(e.key==='Enter'&&e.target.closest('button,a,summary'))return;
 if(e.key==='Enter'){e.preventDefault();(rowNow().done?next():submit()).catch(x=>tell(x.message))}
 else if(e.key==='ArrowLeft')jump(run.at-1);
 else if(e.key==='ArrowRight')jump(run.at+1);
 else if(/^[0-9]$/.test(e.key)){
  const letter=digitOptions(rowNow().question)[digitKeys.indexOf(e.key)];
  if(letter)selectOption(letter)
 }
 else if(e.key.toUpperCase()==='F'&&(e.shiftKey||!hasChoice(rowNow().question,5)))eventMap.flag();
 else if(/^[a-o]$/i.test(e.key))selectOption(e.key.toUpperCase())
}
Object.assign(eventMap,{resume:id=>resume(+id),select:selectOption,submit:()=>submit(),show:()=>submit(true),correct,save:syncSave,leave:pause,
 flag:()=>{if(locked)return;rowNow().marked=!rowNow().marked;renderQuiz();if(!isStudy())saveSoon()},sheet:()=>modal('本次练习',sheet()),jump:i=>jump(+i),next,prev:()=>jump(run.at-1),end:finish,
 retry:()=>startQuiz(run.rows.filter(r=>r.done&&!r.isCorrect).map(r=>r.question),run.name.split(' · ')[0]+' · 重练错题','错题'),
 marked:()=>startQuiz(run.rows.filter(r=>r.marked).map(r=>r.question),run.name.split(' · ')[0]+' · 标记重练','标记'),
 symbol:c=>{let input=$$('.blank')[focusSlot]||$('.blank');if(input){input.focus();input.setRangeText(c,input.selectionStart,input.selectionEnd,'end');input.dispatchEvent(new Event('input',{bubbles:true}))}}
});
