'use strict';
let run=null,pending=Promise.resolve(),delaySave,locked=false,timerRef,saveDirty=false;
const rowNow=()=>run.rows[run.at];
const countRight=()=>run.rows.filter(r=>r.done&&r.isCorrect).length;
const countDone=()=>run.rows.filter(r=>r.done).length;
const isStudy=()=>run.mode==='背题';
const isText=q=>!!q.blank_count||q.qtype.includes('填空')||isSubjective(q);
const digitKeys='1234567890';
function digitOptions(q){
 if(isText(q)||!/单选|多选|选择|判断/.test(q.qtype))return [];
 // Keep the original option positions, including image-only choices.
 return (q.options||[]).slice(0,digitKeys.length).map((_,i)=>hasChoice(q,i)?String.fromCharCode(65+i):'')
}
function choiceShortcutHint(q){
 const letters=digitOptions(q);
 if(!letters.length)return '字母键选择选项';
 const keys=quizKeys();
 if(q.qtype==='判断题'&&q.options.length===2&&choiceText(q.options[0],0)==='正确'&&choiceText(q.options[1],1)==='错误'){
  return `${keyTitle(keys.digit0)} 选正确，${keyTitle(keys.digit1)} 选错误，也可按 A、B`
 }
 if(letters.some((_,i)=>keys['digit'+i]!==digitKeys[i]))return letters.map((letter,i)=>letter?keyTitle(keys['digit'+i])+' 选 '+letter:'').filter(Boolean).join('，')+'，也可按字母键';
 const digits=letters.slice(0,9);
 const range=digits.every(Boolean)?`1–${digits.length} 选 A–${digits.at(-1)}`:
  digits.map((letter,i)=>letter?`${digitKeys[i]} 选 ${letter}`:'').filter(Boolean).join('，');
 return range+(letters[9]?'，0 选 J':'')+'，也可按字母键'
}
function blanks(q){return q.blank_count||1}
function humanAnswer(q,key,parts){
 if(parts?.length)return parts.join('、');
 if(isSubjective(q))return key;
 if(isText(q))return String(key||'').split(/[|；;\n]+/).map(p=>p.split(/~|\/\//)[0]).join('、');
 if(q.qtype.includes('判断'))return /^(正确|对|√|TRUE|A)$/i.test(key)?'正确':'错误';
 return key||'—'
}
function reviewAnswer(q,r){
 if(!r?.userAns)return '未作答';
 if(isText(q))return isSubjective(q)?r.userAns:r.userAns.split('|||').join('、');
 const shown=humanAnswer(q,displayChoice(q,r.userAns,r.order));
 if(isSelfGradedChoice(q)&&r.order?.some((n,i)=>n!==i)){
  return shown+'（原题 '+humanAnswer(q,displayChoice(q,r.userAns))+'）'
 }
 return shown
}
function formattedAnswer(q){
 let offset=0,index=0,block='',html='';
 for(const [end,style] of q.answer_layout){
  if(style==='right'||style==='below'){
   const photo=pictureGroup([q.explanation_figures[index]],'答案图 '+(++index));
   html+=style==='right'?'<div class="answerBeside"><div>'+block+'</div>'+photo+'</div>':block+photo;
   block='';continue
  }
  const text=esc(q.correct_answer.slice(offset,end));
  const tag=({bold:'strong',italic:'i',sub:'sub',sup:'sup'})[style];
  block+=tag?'<'+tag+'>'+text+'</'+tag+'>':text;
  offset=end
 }
 return html+block
}
function optionAnalysis(q,r){
 if(!q.option_explanations?.length)return '';
 const keyed=!isText(q),self=isSelfGradedChoice(q);
 const key=keyed&&!self?choiceKey(r.correctAns||q.correct_answer,q.options,q.qtype):'';
 const given=keyed&&r.userAns&&!r.manual?choiceKey(r.userAns,q.options,q.qtype):'';
 const edits=q.localEdits;
 const notice=(edits?.options||edits?.content||edits?.correct_answer)&&!edits.option_explanations?
  '<div class="orderNotice">本机已修改题目，以下理由沿用导入版。可在「编辑题目」中同步修订。</div>':'';
 const rows=keyed?orderedChoices(q,r.order).map((i,pos)=>{
  if(!hasChoice(q,i))return '';
  const source=String.fromCharCode(65+i),letter=String.fromCharCode(65+pos);
  const include=key.includes(source),miss=!self&&given&&given.includes(source)!==include;
  const status=self?(r.userAns?.includes(source)?'已选':''):include?'应选':'不选';
  const hint=miss?'<span class="choiceMistake">'+(include?'漏选':'误选')+'</span>':'';
  const label=choiceText(q.options[i],i)||'见选项图';
  return `<li class="choiceReason${include?' shouldPick':''}">
   <div class="reasonHeading"><span class="reasonLetter">${letter}</span>${status?'<span class="reasonLabel">'+status+'</span>':''}${hint}<strong>${richText(label)}</strong></div>
   <div class="reasonText">${richText(q.option_explanations[i])}</div></li>`
 }).join(''):q.option_explanations.map(s=>'<li class="choiceReason">'+richText(s)+'</li>').join('');
 return '<section class="choiceReasons"><h4>逐项解析</h4>'+notice+'<ol>'+rows+'</ol></section>'
}
function analysisHTML(q,r={},includePoints=true,controls=''){
 r=r||{};
 const formatted=q.answer_layout?.length>0;
 const key=r.correctAns||q.correct_answer||'';
 const answer=isSelfGradedChoice(q)?key:humanAnswer(q,isText(q)?key:displayChoice(q,key,r.order),r.parts);
 const reasons=optionAnalysis(q,r);
 const note=reasons?'逐项解析按本次顺序显示，原卷标注沿用原编号。':'解析沿用原题编号。';
 const mapping=r.order?.some((v,i)=>v!==i)?'<div class="orderNotice">'+note+'原题 → 本次　'+orderedChoices(q,r.order).map((_,i)=>{
  const c=String.fromCharCode(65+i);
  return c+' → '+displayChoice(q,c,r.order)
 }).join('　')+'</div>':'';
 const points=includePoints&&isSubjective(q)&&r.done!==false&&r.checks?.length?pointChecklist(q,r,null):'';
 const split=String(r.explanation||q.explanation||'').split(/\n依据[　 ]*/);
 const why=split[0].split('\n');
 if(!q.localEdits?.explanation&&!q.lesson&&!q.explanation_figures?.length&&!hasMath(split[0])&&why.length>1&&why[0].length<70&&!/存疑|原卷|歧义/.test(why[0]))why.shift();
 const body=formatted?formattedAnswer(q):richText(answer);
 const pictures=formatted?'':pictureGroup(q.explanation_figures,'解析图');
 return `<div class="explain"><b>参考答案</b><div class="answerText">${body}</div>${controls}${points}${mapping}<div class="why">${richText(why.join('\n'))}</div>${pictures}${split[1]?`<small class="source">${ic('BookOpen',15)}${esc(split[1])}</small>`:''}${reasons}</div>${lessonHTML(q)}`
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
function choiceText(text,index){
 const value=text.trim();
 if(value[0]!==String.fromCharCode(65+index)||/^[A-O][、.．]\s*[A-O](?:$|[、，,和与及或都均])/.test(value))return value;
 return value.replace(/^[A-O][.、．]\s*/,'').trim()
}
function choiceItem(q,i,chosen,key,seen,position=i){
 if(!hasChoice(q,i))return '';
 const original=String.fromCharCode(65+i),letter=String.fromCharCode(65+position);
 const graded=seen&&!isSelfGradedChoice(q);
 const sel=chosen.includes(original),right=graded&&key.includes(original);
 const mark=graded?(right?'hit':sel?'miss':''):sel?'picked':'';
 const text=choiceText(q.options[i],i);
 const photos=pictureGroup(q.option_figures?.[i],letter+' 选项图');
 const icon=right?(sel?ic('Check'):'<span class="choiceExpected">应选</span>'):graded&&sel?ic('X'):sel?ic('CircleCheck'):'';
 const control=`<button type="button" class="optionbtn ${mark}" data-do="select:${letter}" aria-pressed="${sel}" ${seen?'disabled':''}${text?'':' aria-label="选择 '+letter+'"'}>
  <span class="letter ${q.is_multi?'multi':''}">${letter}</span>${text?'<span class="choiceCopy">'+richText(text)+'</span>':''}${icon}</button>`;
 // Keep the preview buttons separate from the answer button, even after answers are locked.
 return photos?`<div class="pictureChoice ${mark}${text?'':' imageOnly'}">${control}${photos}</div>`:control
}
function reviewOptions(q,order){
 return orderedChoices(q,order).map((i,position)=>{
  if(!hasChoice(q,i))return '';
  const letter=String.fromCharCode(65+position),text=q.options[i];
  return '<p><b>'+letter+'.</b> '+richText(choiceText(text,i))+'</p>'+pictureGroup(q.option_figures?.[i],letter+' 选项图')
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

let activeSince=0;
function recordTime(){
 if(run&&activeSince){
  const r=rowNow();
  r.spentMs=(r.spentMs||0)+Math.max(0,Date.now()-activeSince)
 }
 activeSince=document.hidden?0:Date.now()
}
function occurrenceBadge(r){
 if(!r?.copies)return '';
 const text='出现 '+r.copies+' 次';
 return r.sources?.length?button('occurrences',text+ic('ChevronDown',13),null,'repeatCount','aria-label="'+text+'，查看来源"'):'<span class="repeatCount">'+text+'</span>'
}
function showOccurrences(){
 const {copies,sources}=rowNow();
 const list=sources.map(s=>'<li>'+esc(s)+'</li>').join('');
 modal('所选范围内出现 '+copies+' 次',`<p class="muted">含本题，共少练 ${copies-1} 道重复题。只记录当前这道题的作答，其他原题记录保持不变。</p>
 <ul class="repeatList">${list}</ul>${sources.length<copies?'<small>仅列出前 '+sources.length+' 条来源</small>':''}`)
}
function startQuiz(qs,name,mode,old=null,occurrences=null){
 if(!qs.length)return tell('本次没有可练习的题目');
 if(pop.open)pop.close();
 run={id:old?.id||null,at:Math.min(old?.current_index||0,qs.length-1),mode,name,started:Date.now(),elapsed:old?.data[0]?.seconds||0,rows:qs.map((q,i)=>{
 const src=old?.data[i]||{},info=occurrences?.[i];
 const row={question:q,done:src.done??!!src.correctAns,marked:false,isCorrect:false,userAns:'',draft:isText(q)?Array(blanks(q)).fill(''):[],...src};
 if(row.done||!isSelfGradedChoice(q)||mode==='背题')delete row.awaitingReview;
 if(info?.copies){row.copies=info.copies;if(info.sources)row.sources=info.sources}
 // A legacy session without order always used the original options.
 if(q.options?.length)row.order=old?orderedChoices(q,src.order):choiceOrder(q);
 if(isSubjective(q)){
  const points=answerPoints(q);
  row.checks=points.map((_,j)=>src.checks?.[j]??row.isCorrect);
  row.revealedCount=mode==='背题'?0:points.length
 }
 return row
 })};
 activeSince=document.hidden?0:Date.now();
 saveDirty=false;pending=Promise.resolve();screen='quiz';header();
 if(!location.hash.startsWith('#resume=')&&location.hash!=='#view=quiz')history.pushState({},'','./#view=quiz');
 if(old?.id)history.replaceState({},'','./#resume='+old.id);
 renderQuiz();focusAnswer('#inputs');
 clearInterval(timerRef);timerRef=setInterval(()=>{if($('#timer'))$('#timer').textContent=watch()},1000)
}
function elapsed(){return run.elapsed+Math.round((Date.now()-run.started)/1000)}
function watch(){let s=elapsed();return [Math.floor(s/60),s%60].map(n=>String(n).padStart(2,'0')).join(':')}
function retryRows(rows,name,mode){startSelection(rows.map(r=>r.question),name,mode,rows)}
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
document.addEventListener('visibilitychange',()=>{
 if(screen!=='quiz')return;
 recordTime();
 if(document.hidden&&saveDirty)syncSave()
});
window.addEventListener('beforeunload',e=>{if(screen==='quiz'&&saveDirty){e.preventDefault();e.returnValue=''}});
function jump(i){
 if(locked||i<0||i>=run.rows.length)return;
 if(pop.open)pop.close();
 recordTime();
 run.at=i;renderQuiz();focusAnswer('#inputs');if(run.id||saveDirty)syncSave()
}
function sheet(){
 return `<div class="section-head"><h2>答题卡</h2><span class="subtle">${countDone()} / ${run.rows.length}</span></div>${pctbar(countDone(),run.rows.length)}
 <div class="key">${[['right',isStudy()?'已看':'答对'],...isStudy()?[]:[['bad','答错']],['marked','标记']].map(([c,l])=>'<span><i class="'+c+'"></i>'+l+'</span>').join('')}</div>
 ${run.rows.some(r=>r.awaitingReview)?'<small>带下划线的题目待自评</small>':''}
 <div class="squares">${run.rows.map((r,i)=>`<button class="box ${r.done?(r.isCorrect||isStudy()?'right':'bad'):r.awaitingReview?'awaiting':''} ${r.marked?'marked':''} ${run.at===i?'current':''}" data-do="jump:${i}" aria-label="第 ${i+1} 题${r.awaitingReview?'，待自评':''}${r.marked?'，已标记':''}">${i+1}</button>`).join('')}</div>
 ${button('end',isStudy()?'结束背题':'结束练习','CheckCheck','outline full')}`
}
function showStem(q){return richText(q.content,!!q.blank_count)}
function questionInputs(q,r,seen,study=isStudy()){
 if(isText(q)){
  if(study)return '';
  const vals=r.done?(isSubjective(q)?[r.userAns]:r.userAns.split('|||')):r.draft;
  const label=q.blank_count?blankOrderHint(q):q.description?.split(' · ')[1]||'';
  const formula=/[∗δ=⁴]/.test(q.correct_answer);
  return `${label?'<small class="orderhint">'+esc(label.replace('分组不限序','每两空一组，组内顺序不限'))+'</small>':''}
 <div class="fields">${Array.from({length:blanks(q)},(_,i)=>`<label class="inputrow ${r.flags?.length&&!r.manual?(r.flags[i]?'hit':'miss'):''}"><span>${q.blank_count?'第 '+(i+1)+' 空':'作答'}</span>${q.blank_count?`<input autocomplete="off" autocapitalize="off" spellcheck="false" class="blank" data-pos="${i}" value="${esc(vals[i]||'')}" placeholder="填写答案" ${seen?'readonly':''}>`:`<textarea class="blank" data-pos="0" placeholder="写下要点，提交后对照答案自评" ${seen?'readonly':''}>${esc(vals[0]||'')}</textarea>`}${r.flags?.length&&!r.manual?ic(r.flags[i]?'Check':'X',17):''}</label>`).join('')}</div>
 ${!seen&&formula?'<div class="symbols">'+['δ','ω','τ','²','⁴','−','+','∗','(',')','='].map(c=>button('symbol:'+c,c,null,'small')).join('')+'</div>':''}`;
 }
 const chosen=r.done?(r.userAns||'').split(''):r.draft;
 const key=isSelfGradedChoice(q)?'':choiceKey(r.correctAns||q.correct_answer||'',q.options||[],q.qtype);
 return `${q.option_figures?'<div class="pictureHint">点击图片放大，点选项字母或文字作答</div>':''}<div class="options">${orderedChoices(q,r.order).map((i,pos)=>{
  return choiceItem(q,i,chosen,key,seen,pos)
 }).join('')}</div>`
}
function pointChecklist(q,r,prefix='point'){
 const points=answerPoints(q),n=points.length;
 const visible=Math.min(n,r.revealedCount??n);
 const right=points.filter((_,i)=>r.checks?.[i]).length;
 const weak=points.map((_,i)=>r.checks?.[i]?'':i+1).filter(Boolean);
 const score=pointScore(q,r.checks)+(q.score?' / '+q.score+' 分':'%');
 const heading=visible===n?'已掌握 '+right+' / '+n+'　自评 '+score:'已揭晓 '+visible+' / '+n;
 const list=points.slice(0,visible).map((point,i)=>{
  const checked=!!r.checks?.[i];
  const label='<span class="pointTick">'+(checked?ic('Check',16):'')+'</span><span class="pointIndex">'+(i+1)+'</span><span>'+richText(point)+'</span>';
  const cls='pointItem'+(checked?' mastered':'');
  return prefix?`<button type="button" role="checkbox" aria-checked="${checked}" class="${cls}" data-do="${esc(prefix)}:${i}">${label}</button>`:
   `<div class="${cls}">${label}</div>`
 }).join('');
 return `<div class="pointChecklist"><strong aria-live="polite">${heading}</strong>${prefix&&visible?'<small>勾选自己答出的要点，每条等分。</small>':''}
 ${list}${visible===n&&weak.length?'<small class="pointWeak">待巩固　第 '+weak.join('、')+' 点</small>':''}</div>`
}
function selfGradeLabel(r){
 if(isSubjective(r.question))return r.isCorrect?'全部取消':'全部掌握';
 return r.isCorrect?'我答错了':'我答对了'
}
function selfGradeButton(r,action='correct'){
 const label=selfGradeLabel(r);
 const key=quizKeys().accept;
 const title=label==='我答错了'?'标为错题':label;
 return button(action,label,null,'small link','aria-keyshortcuts="'+esc(key.replace('Ctrl','Control'))+'" title="'+title+' ('+esc(keyTitle(key))+')"')
}
function subjectiveFeedback(q,r){
 const study=isStudy(),n=answerPoints(q).length;
 const pending=study&&r.revealedCount<n;
 const intro=study?'回忆答案后，逐条核对要点。':r.isCorrect?'全部要点已掌握':r.manual?'继续巩固未勾选的要点':'对照答案自评，全部勾选后计为答对。';
 const reveal=pending?button('revealPoint',r.revealedCount?'揭晓下一要点':'揭晓第 1 点',null,'small primary')+
  (n-r.revealedCount>1?button('revealPoint:all','全部揭晓',null,'small outline'):''):'';
 const reset=study&&r.revealedCount?button('revealPoint:reset','重新背诵','RotateCcw','small link'):'';
 const mark=study?'':selfGradeButton(r);
 const controls=`<div class="pointHeader"><span>${intro}</span>${mark}</div>${pointChecklist(q,r)}
 ${reveal||reset?'<div class="actions pointActions">'+reveal+reset+'</div>':''}`;
 if(pending)return controls;
 return q.answer_layout?.length?analysisHTML(q,r,false,controls):controls+analysisHTML(q,r,false)
}
function feedbackHTML(q,r){
 if(isSubjective(q))return subjectiveFeedback(q,r);
 const submitted=!isStudy()&&!isText(q)?'<div class="submittedChoice">你的答案 <strong>'+esc(reviewAnswer(q,r))+'</strong></div>':'';
 if(r.awaitingReview)return '<div class="verdict" role="status"><strong>待自评 · 请对照解析判断对错</strong></div>'+submitted+analysisHTML(q,r);
 if(r.legacyReview)return '<div class="verdict"><strong>旧版自动判分，待复核</strong><span class="grow"></span>'+
  button('reviewChoices:'+run.id+':'+run.at,'重新自评',null,'small outline')+'</div>'+submitted+analysisHTML(q,r);
 const status=r.isCorrect?'回答正确':r.userAns||r.manual?'回答有误':'未作答，已记错';
 const verdict=isStudy()?'':`<div class="verdict">${ic(r.isCorrect?'CheckCircle2':'CircleX')}<strong>${status}${r.manual?'（自评）':''}</strong><span class="grow"></span>${selfGradeButton(r)}</div>`;
 return verdict+submitted+analysisHTML(q,r)
}
function renderQuiz(keepPosition=false){
 const r=rowNow(),q=r.question,seen=r.done||r.awaitingReview||isStudy();
 if(isStudy())r.done=true;
 const done=countDone(),n=run.rows.length,last=run.at===n-1;
 const firstMiss=run.rows.findIndex(a=>!a.done);
 const keys=quizKeys(),enterKey=keyTitle(keys.enter);
 const inputHint=isText(q)?(q.blank_count?'Tab 切换输入框　 Enter 切换或提交':'Enter 换行'):choiceShortcutHint(q)+'　 '+enterKey+' 提交';
 const acceptHint=seen&&!isStudy()?'　 '+keyTitle(keys.accept)+' '+(r.legacyReview?'重新自评':selfGradeLabel(r)):'';
 const reviewButtons=r.awaitingReview?button('decide:wrong','我答错了',null,'outline')+
  button('decide:correct','我答对了',null,'primary','aria-keyshortcuts="'+esc(keys.accept.replace('Ctrl','Control'))+'"'):'';
 const shortcuts=r.awaitingReview?esc(acceptHint):seen?enterKey+' 继续'+esc(acceptHint):inputHint+'　 '+keyTitle(keys.show)+' 看答案';
 const flagKey=keyTitle(keys.flag==='F'&&hasChoice(q,5)?'Shift+F':keys.flag);
 const next=done===n&&seen&&!isStudy()?'查看结果':last?(firstMiss>=0?'回到未做题':'完成'):'下一题';
 main.innerHTML=`<div class="quizbar">${button('leave',isStudy()?'返回':'暂停练习','ArrowLeft','link muted')}<span class="runname">${esc(run.name)}</span><span class="grow"></span>${!isStudy()?'<button id="saveState" class="hint" data-do="save">'+(run.id?'进度已保存':'')+'</button>':''}${ic('Timer',17)} <span id="timer">${watch()}</span>${button('sheet','答题卡','ListChecks','outline small sheetToggle')}</div>
 ${run.id?scoreReviewBar(sessions.find(s=>s.id===run.id)):''}
 <div class="quizgrid"><article class="card quiz"><div class="qline"><span class="seq"><b>${run.at+1}</b> / ${n}</span><span class="qtag">${esc(q.qtype)}</span><small>${esc(meta(q))}${q.score?'　'+q.score+' 分':''}</small><span class="grow"></span>${tool('flag',r.marked?'取消标记':'标记待复习','Flag',r.marked?'flagged':'')}</div>
 ${chapterPractice.caption(q)}
 <div class="stem">${showStem(q)}${occurrenceBadge(r)}</div>${figure(q)}<div id="inputs">${questionInputs(q,r,seen)}</div>
 ${window.personalTools?.(q,seen)||''}
 ${!seen&&isSelfGradedChoice(q)?'<div class="orderNotice">本题提交后查看解析，由你自评对错。</div>':''}
 ${seen?`<section class="feedback ${isStudy()||r.awaitingReview||r.legacyReview?'read':r.isCorrect?'ok':'oops'}">${editNotice(q,isStudy()?null:r)}${feedbackHTML(q,r)}</section>`:''}
 <div class="quizfoot">${r.awaitingReview?'':button('prev','上一题','ChevronLeft','outline',run.at===0?'disabled':'')}<span class="grow"></span>
 ${!seen?'<span id="pickedLetters" aria-live="polite"></span>'+button('show','看答案',null,'muted link','aria-keyshortcuts="'+keys.show.replace('Ctrl','Control')+'" title="看答案 ('+keyTitle(keys.show)+')"'):''}
 ${r.awaitingReview?reviewButtons:seen?button('next',next+ic('ArrowRight'),null,'primary'):button('submit','提交答案',null,'primary','id="submit"')}</div></article>
 <aside class="card sheet">${sheet()}</aside></div>
  <div class="shortcuts">${ic('Keyboard',16)}<span>${shortcuts}　 ${keyTitle(keys.prev)} ${keyTitle(keys.next)} 切题　 ${flagKey} 标记</span>${button('keySettings','快捷键设置',null,'small link')}</div>`;
 updateSubmit();if(!keepPosition)window.scrollTo({top:0,behavior:'instant'});
 if($('.box.current')){const grid=$('.squares'),b=$('.box.current');grid.scrollTop=Math.max(0,b.offsetTop-grid.offsetTop-100)}
}
function updateSubmit(){
 const btn=$('#submit');if(!btn)return;
 const r=rowNow(),q=r.question;
 btn.disabled=locked||!r.draft.length||r.draft.some(s=>!s.trim());
 const picked=!isText(q)&&r.draft.length?displayChoice(q,r.draft.join(''),r.order):'';
 $('#pickedLetters').textContent=picked?'已选 '+picked:'';
 $('[data-do="show"]',main).hidden=!!picked
}
let focusSlot=0;
// Keep the question visible on touch navigation. A hardware keyboard can
// still move straight into the answer field on the same device.
let touchNavigation=matchMedia('(pointer: coarse) and (hover: none)').matches;
document.addEventListener('pointerdown',e=>{touchNavigation=e.pointerType==='touch'},true);
document.addEventListener('keydown',()=>{touchNavigation=false},true);
function focusAnswer(container){
 focusSlot=0;
 if(touchNavigation||$('dialog[open]'))return;
 const fields=$$(container+' .blank:not([readonly]):not(:disabled)',main);
 const field=fields.find(el=>!el.value.trim())||fields.at(-1);
 if(!field)return;
 field.focus({preventScroll:true});
 field.setSelectionRange(field.value.length,field.value.length)
}
main.addEventListener('focusin',e=>{if(e.target.matches('.blank'))focusSlot=+e.target.dataset.pos});
main.addEventListener('input',e=>{if(screen==='quiz'&&e.target.matches('.blank')){rowNow().draft[+e.target.dataset.pos]=e.target.value;updateSubmit();saveSoon()}});
function selectOption(letter){
 const r=rowNow(),q=r.question;
 letter=originalLetter(letter,r.order);
 if(locked||r.done||r.awaitingReview||isText(q)||!hasChoice(q,letter.charCodeAt(0)-65))return;
 r.draft=q.is_multi?(r.draft.includes(letter)?r.draft.filter(k=>k!==letter):[...r.draft,letter].sort()):[letter];
 $('#inputs').innerHTML=questionInputs(q,r,false);updateSubmit();saveSoon()
}
async function submitPractice(reveal=false,selfVerdict){
 const row=rowNow(),q=row.question;
 const self=isSelfGradedChoice(q),deciding=self&&row.awaitingReview&&typeof selfVerdict==='boolean';
 if(locked||row.done||row.awaitingReview&&!deciding||!reveal&&$('#submit')?.disabled)return;
 const text=isText(q);
 // Capture a single snapshot before any dialog, storage operation or re-render.
 const ans=row.draft.join(text?'|||':'');
 let choiceCheck;
 if(!text){
  const shown=$$('#inputs .optionbtn[aria-pressed="true"] .letter').map(el=>el.textContent.trim()).join('');
  if(shown!==displayChoice(q,ans,row.order)||(!shown&&!reveal&&!deciding)){
   tell('本次选择未同步，请重新点选。未计入成绩。');return
  }
  choiceCheck={shown,order:row.order.slice()}
 }
 const skip=!self&&reveal&&(text||!ans);
 if(skip&&!(await ask('查看答案','这道题会计入错题，之后可以重新练习。','查看答案')))return;
 if(locked||row.done||row!==rowNow()||q!==row.question)return;
 locked=true;updateSubmit();clearTimeout(delaySave);
 try{
  const answer=skip?'':ans;
  recordTime();
  if(self&&!deciding){
   // Revealing the explanation must not create an attempt or a wrong answer.
   row.awaitingReview=true;row.userAns=answer;
   renderQuiz();saveDirty=true;await syncSave();
   $('.feedback')?.scrollIntoView({behavior:'instant',block:'start'});
   return
  }
  const seconds=Math.round((row.spentMs||0)/1000);
  const checks=isSubjective(q)?answerPoints(q).map(()=>false):undefined;
  if(checks&&gradeSubmission(q,answer).is_correct)checks.fill(true);
  const result=await api('submit','POST',{question_id:q.id,user_answer:answer,snapshot:q,seconds,checks,choiceCheck,selfVerdict});
  if(deciding){delete row.awaitingReview;row.manual=true}
  if(checks)row.checks=checks;
  Object.assign(row,{done:true,userAns:answer,correctAns:result.correct_answer,parts:result.display_parts,flags:result.blank_results,isCorrect:result.is_correct,record:result.record_id,archived:!!result.archived});
  renderQuiz();saveDirty=true;await syncSave();
  const a=$('.feedback');if(a&&a.getBoundingClientRect().bottom>window.innerHeight-55)a.scrollIntoView({behavior:'instant',block:'start'})
 }finally{locked=false;updateSubmit()}
}
function revealPoint(how){
 const r=rowNow(),q=r.question;
 if(!isStudy()||!isSubjective(q))return;
 const n=answerPoints(q).length;
 if(how==='reset'){r.checks.fill(false);r.revealedCount=0;r.isCorrect=false}
 else r.revealedCount=how==='all'?n:Math.min(n,r.revealedCount+1);
 $('.feedback',main).innerHTML=subjectiveFeedback(q,r);
 const focus=r.revealedCount===0?'revealPoint':'point:'+(r.revealedCount-1);
 $('[data-do="'+focus+'"]',main)?.focus({preventScroll:true})
}
async function correct(index){
 const r=rowNow();
 if(!r.done||locked)return;
 const checks=isSubjective(r.question)?r.checks.slice():undefined;
 if(index!==undefined){
  if(!checks||!Number.isInteger(index)||index<0||index>=r.revealedCount)return;
  checks[index]=!checks[index]
 }else checks?.fill(!r.isCorrect);
 const val=checks?checks.every(Boolean):!r.isCorrect;
 locked=true;
 try{
  if(r.record&&!r.archived)await api('review','POST',{record_id:r.record,question_id:r.question.id,is_correct:val,checks});
  if(checks)r.checks=checks;
  r.isCorrect=val;r.manual=true;
  renderQuiz(true);
  if(index!==undefined)$('[data-do="point:'+index+'"]',main)?.focus({preventScroll:true});
  if(isStudy())return;
  saveDirty=true;await syncSave();
  if(!r.record)tell('已更新本次练习的自评')
 }finally{locked=false}
}
async function pause(){
 if(locked)return;
 if(!isStudy()&&(run.id||run.rows.some(r=>r.done||r.awaitingReview||r.marked||r.draft.some(Boolean)))){
  await syncSave();if(saveDirty)return
 }
 location.assign('./')
}
async function finish(){
 if(locked)return;
 if(pop.open)pop.close();
 if(isStudy()){location.assign('./');return}
 const waiting=run.rows.findIndex(r=>r.awaitingReview);
 if(waiting>=0){jump(waiting);$('.feedback')?.scrollIntoView({block:'start'});tell('请先对这道题自评对错。');return}
 const n=run.rows.length,done=countDone(),right=countRight();
 if(done!==n){
  if(!(await ask('提前结束练习','还有 '+(n-done)+' 题未作答。成绩只统计已答题，未做题不计入错题。','结束练习')))return;
  if(!done){location.assign('./');return}
 }
 run.complete=true;saveDirty=true;await syncSave();if(saveDirty){run.complete=false;return}
 clearInterval(timerRef);screen='result';await refresh();header();history.replaceState({},'','./#view=result');
 const miss=run.rows.filter(r=>r.done&&!r.isCorrect),marked=run.rows.filter(r=>r.marked);
 main.innerHTML=`<article class="card finish"><div class="score" style="--score:${rate(right,done)}%"><b>${rate(right,done)}%</b></div><h1>本次练习完成</h1><p class="muted">已答 ${done} / ${n}　 答对 ${right} 题　 用时 ${watch()}</p><div class="actions">${miss.length?button('retry','重练错题 '+miss.length,'RotateCcw','primary'):''}${marked.length?button('marked','重练标记 '+marked.length,'Flag','outline'):''}${button('details:'+run.id,'查看答卷','FileText','outline')}${button('reload','回到首页','House','link')}</div>${studyHub.nextStep(run.rows)}</article>`;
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
const actionKeys={enter:'提交或继续',show:'看答案',accept:'改判对错 / 切换全部掌握',prev:'上一题',next:'下一题',flag:'标记待复习'};
const defaultKeys={enter:'Enter',show:'Ctrl+Enter',accept:"'",prev:'ArrowLeft',next:'ArrowRight',flag:'F'};
for(let i=0;i<digitKeys.length;i++)defaultKeys['digit'+i]=digitKeys[i];
const availableKeys=["'",'Enter','Ctrl+Enter','Shift+Enter','Space','ArrowLeft','ArrowRight','ArrowUp','ArrowDown',
 ...digitKeys,...'PQRSTUVWXYZ',...[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(c=>'Shift+'+c)];
function keyTitle(value){
 if(value==="'")return "' 单引号";
 const icons={ArrowLeft:'←',ArrowRight:'→',ArrowUp:'↑',ArrowDown:'↓',Space:'空格'};
 return icons[value]||value.replace('+',' + ')
}
function keyLabel(action){return actionKeys[action]||'选项 '+String.fromCharCode(65+Number(action.slice(5)))}
function keyConflict(keys){
 const used=new Map();
 for(const name of Object.keys(defaultKeys)){
  const value=keys[name];
  if(!availableKeys.includes(value)&&!(name==='flag'&&value==='F'))return '请选择可用快捷键';
  if(used.has(value))return keyLabel(used.get(value))+' 和 '+keyLabel(name)+' 不能同时使用 '+keyTitle(value);
  used.set(value,name)
 }
 return keys.flag==='F'&&used.has('Shift+F')?'使用 F 标记时，Shift + F 需要保留给有 F 选项的题目。':''
}
function quizKeys(){
 try{
  const keys={...defaultKeys,...JSON.parse(localStorage.getItem('tk.keys'))};
  return keyConflict(keys)?defaultKeys:keys
 }catch{return defaultKeys}
}
function keySettings(){
 const keys=quizKeys();
 const field=name=>{
  const values=name==='flag'?['F',...availableKeys]:availableKeys;
  return `<label><span>${keyLabel(name)}</span><select name="${name}">${values.map(v=>'<option value="'+v+'"'+(keys[name]===v?' selected':'')+'>'+keyTitle(v)+'</option>').join('')}</select></label>`
 };
 modal('练习快捷键',`<form id="keySettings">
 <p class="subtle">可按字母 A–O 选择选项。判断题与选项 A、B 共用快捷键，默认按 1、2。标记设为 F 时，遇到有 F 选项的题请用 Shift + F 标记。</p>
 <div class="keyFields">${Object.keys(actionKeys).map(field).join('')}</div>
 <details><summary>自定义前 10 个选项的按键</summary><div class="keyFields">${[...digitKeys].map((_,i)=>field('digit'+i)).join('')}</div></details>
 <p class="subtle">练习和模拟考试都可以用方向键跳过未答题。答题框里已有文字时，方向键用于移动光标。</p>
 <p class="subtle">练习和模拟考试共用改判键。答案揭晓后，按一次切换“我答对了”和“我答错了”（标为错题）。主观题按一次全部掌握，再按一次全部取消。</p>
 <div role="alert" class="keyError"></div><div class="foot"><button type="reset" class="btn link">恢复默认</button>
 <span class="grow"></span>${button('close','取消',null,'outline')}<button class="btn primary">保存</button></div></form>`);
 const form=$('#keySettings',pop);
 const draft=()=>Object.fromEntries(new FormData(form));
 const validate=()=>{
  const error=keyConflict(draft());
  $('.keyError',form).textContent=error;
  $('.primary',form).disabled=!!error;
  return !error
 };
 form.onchange=validate;
 form.onreset=e=>{
  e.preventDefault();
  for(const [name,key] of Object.entries(defaultKeys))form.elements.namedItem(name).value=key;
  validate()
 };
 form.onsubmit=e=>{
  e.preventDefault();
  if(!validate())return;
  try{localStorage.setItem('tk.keys',JSON.stringify(draft()))}
  catch{$('.keyError',form).textContent='浏览器无法保存设置，请检查本机存储。';return}
  pop.close();
  if(screen==='quiz'&&run)renderQuiz(true);
  tell('快捷键已保存')
 }
}
function keyChord(e){
 if(e.altKey||e.metaKey||e.isComposing)return '';
 const key=e.code==='Quote'||['‘','’','＇'].includes(e.key)?"'":e.key===' '?'Space':e.key.length===1?e.key.toUpperCase():e.key;
 return (e.ctrlKey?'Ctrl+':'')+(e.shiftKey?'Shift+':'')+key
}
// Only fire on a fresh press. A submitted, read-only answer can still have focus.
function selfGradeKey(e,toggle,dialog=null){
 if(e.defaultPrevented||keyChord(e)!==quizKeys().accept||$('dialog[open]')!==dialog)return;
 if(e.target.closest('input,textarea,select,[contenteditable]')&&!e.target.matches('#inputs .blank[readonly]'))return;
 if(!e.ctrlKey&&['Enter',' '].includes(e.key)&&e.target.closest('button,a,summary'))return;
 e.preventDefault();
 if(!e.repeat)toggle()
}
function customAction(e,q){
 const keys=quizKeys(),chord=keyChord(e);
 if(keys.flag==='F'){
  if(chord==='Shift+F')return 'flag';
  if(chord==='F'&&hasChoice(q,5))return ''
 }
 return Object.keys(actionKeys).find(name=>keys[name]===chord)||''
}
function keyboardChoice(e,q){
 const keys=quizKeys(),chord=keyChord(e);
 if(!chord||customAction(e,q))return '';
 const index=[...digitKeys].findIndex((_,i)=>keys['digit'+i]===chord);
 if(index>=0)return digitOptions(q)[index]||'';
 if(!e.ctrlKey&&/^[A-O]$/i.test(e.key)&&hasChoice(q,e.key.toUpperCase().charCodeAt(0)-65))return e.key.toUpperCase();
 return ''
}
function fieldHandlesKey(e,action){
 const field=e.target.closest('input,textarea,select,[contenteditable]');
 if(!field)return false;
 // An empty auto-focused answer has no caret movement to preserve.
 if((action==='prev'||action==='next')&&e.key.startsWith('Arrow')&&field.matches('#inputs .blank,#exInputs .blank')){
  return !field.readOnly&&field.value!==''
 }
 return true
}
function keyboard(e){
 if(e.altKey||e.metaKey||e.isComposing||!run)return;
 const q=rowNow().question,action=customAction(e,q);
 if(action==='accept'){
  const r=rowNow();
  if(locked||isStudy()||!r.done&&!r.awaitingReview)return;
  return selfGradeKey(e,()=>{
   if(r.legacyReview)return $('.verdict [data-do^="reviewChoices:"]',main)?.click();
   const action=r.awaitingReview?(e.target.closest('[data-do="decide:wrong"]')?'decide:wrong':'decide:correct'):'correct';
   $('[data-do="'+action+'"]',main)?.click()
  })
 }
 if(!e.ctrlKey&&fieldHandlesKey(e,action)){
  if(!locked&&!e.repeat&&e.key==='Enter'&&!e.shiftKey&&e.target.matches('input.blank')){
   e.preventDefault();
   if(rowNow().done)return eventMap.next().catch(x=>tell(x.message));
   const n=+e.target.dataset.pos;
   if($$('.blank')[n+1])$$('.blank')[n+1].focus();else $('#submit')?.click()
  }
  return
 }
 if(!e.ctrlKey&&['Enter',' '].includes(e.key)&&e.target.closest('button,a,summary'))return;
 if(action==='show'){
  e.preventDefault();
  if(locked||e.repeat||rowNow().done||rowNow().awaitingReview||isStudy())return;
  $('[data-do="show"]',main)?.click();
  const confirm=$('#confirm .primary',pop);
  if(confirm){
   // Holding the shortcut must not confirm the wrong-answer warning.
   confirm.addEventListener('keydown',ev=>{
    if(['Enter',' '].includes(ev.key)&&(ev.repeat||ev.ctrlKey||ev.shiftKey))ev.preventDefault()
   });
   confirm.focus()
  }
  return
 }
 if(locked||e.repeat)return;
 const letter=keyboardChoice(e,q);
 if(!action&&!letter)return;
 e.preventDefault();
 if(action==='enter'&&rowNow().awaitingReview)tell('请先对照解析，自评对错。');
 else if(action==='enter')(rowNow().done?next():submitPractice()).catch(x=>tell(x.message));
 else if(action==='prev')jump(run.at-1);
 else if(action==='next')jump(run.at+1);
 else if(action==='flag')eventMap.flag();
 else if(letter)selectOption(letter)
}
Object.assign(eventMap,{occurrences:showOccurrences,resume:id=>resume(+id),select:selectOption,submit:()=>submitPractice(),show:()=>submitPractice(true),correct:()=>correct(),save:syncSave,leave:pause,
 keySettings,revealPoint,point:i=>correct(+i),decide:v=>submitPractice(false,v==='correct'),
 flag:()=>{if(locked)return;rowNow().marked=!rowNow().marked;renderQuiz();if(!isStudy())saveSoon()},sheet:()=>modal('本次练习',sheet()),jump:i=>jump(+i),next,prev:()=>jump(run.at-1),end:finish,
 retry:()=>retryRows(run.rows.filter(r=>r.done&&!r.isCorrect),run.name.split(' · ')[0]+' · 重练错题','错题'),
 marked:()=>retryRows(run.rows.filter(r=>r.marked),run.name.split(' · ')[0]+' · 标记重练','标记'),
 symbol:c=>{let input=$$('.blank')[focusSlot]||$('.blank');if(input){input.focus();input.setRangeText(c,input.selectionStart,input.selectionEnd,'end');input.dispatchEvent(new Event('input',{bubbles:true}))}}
});
