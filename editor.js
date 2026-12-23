'use strict';
// The editor has its own dialog so the search, answer sheet or quiz behind it stays put.
function editButton(q){
 const info=q.subject_id===undefined?total.find(t=>t.id===q.id):q;
 return !info||info.subject_id===0?'':button('editQuestion:'+q.id,'编辑题目','Pencil','link small'+(info.localEdits||info.edited?' corrected':' muted'))
}
function editNotice(q,r){
 if(!q.localEdits){
  if(r?.done&&r.userAns&&!r.manual&&!isSubjective(q)&&!isSelfGradedChoice(q)&&gradeSubmission(q,r.userAns).is_correct!==r.isCorrect)
   return '<div class="editNotice">当前参考答案与当时的判分不一致，历史成绩未改动。</div>';
  return ''
 }
 return '<div class="editNotice">'+ic('Pencil',15)+(r?.done?'本机已修改，显示修订后的题目和答案。对错和成绩保留当时的记录。':'本机已修改，可在编辑时恢复原题。')+'</div>'
}
function replaceQuestion(target,q){
 delete target.localEdits;delete target.answer_layout;delete target.option_explanations;
 Object.assign(target,q)
}
function replaceRow(row,q){
 row.question=q;
 if(row.done){
  const result=gradeSubmission(q,row.userAns||'');
  Object.assign(row,{correctAns:result.correct_answer,flags:result.blank_results,parts:result.display_parts})
 }
 if(isSubjective(q)){
  const points=answerPoints(q);
  row.checks=points.map((_,i)=>row.checks?.[i]??false);
  row.revealedCount=Math.min(row.revealedCount??points.length,points.length)
 }
}
function bindCorrections(list,items,draw,rows=false){
 if(!list)return;
 list.dataset.editList='';
 list.addEventListener('corrected',({detail:q})=>{
  const matches=items.filter(x=>(rows?x.question:x).id===q.id);
  if(!matches.length)return;
  const open=new Set($$('details.entry[open]',list).map(el=>el.dataset.question));
  for(const target of matches)rows?replaceRow(target,q):replaceQuestion(target,q);
  draw();
  for(const el of $$('details.entry',list))if(open.has(el.dataset.question))el.open=true
 })
}
async function showCorrection(q){
 // Keep existing object references alive, including a filtered list's practice action.
 if(loaded.has(q.id))replaceQuestion(loaded.get(q.id),q);
 const summary=await api('overview');
 total=summary;
 if(run&&['quiz','result'].includes(screen)){
  for(const r of run.rows)if(r.question.id===q.id)replaceRow(r,q);
  if(screen==='quiz')renderQuiz(true)
 }
 for(const el of $$('[data-edit-list]'))el.dispatchEvent(new CustomEvent('corrected',{detail:q}));
 if(screen==='home'&&$('#config')){refreshPlan();renderConfig()}
}
(()=>{
 const dialog=$('#questionEditor'),get=s=>$(s,dialog),all=s=>$$(s,dialog);
 const letter=i=>String.fromCharCode(65+i);
 const field=(name,value,attrs,rows=2,max=80000)=>`<label class="editField"><span>${esc(name)}</span><textarea rows="${rows}" maxlength="${max}" ${attrs}>${esc(value)}</textarea></label>`;
 const norm=s=>String(s??'').replace(/\r\n?/g,'\n');
 function keyFields(q){
  if(isSelfGradedChoice(q))return field('自评参考答案',q.correct_answer,'id="editAnswer"',4);
  if(q.blank_count)return `<small>每空单独填写，同一空的多种正确写法用 ~ 隔开。${esc(blankOrderHint(q)||'')}</small>`+
   splitAnswers(q.correct_answer).map((s,i)=>field('第 '+(i+1)+' 空',s,'data-edit-blank="'+i+'"',1)).join('');
  if(isSubjective(q))return field('参考答案',q.correct_answer,'id="editAnswer"',4)+
   (q.answer_layout?'<small>改动答案文字后将使用普通排版，配图保留在文字下方。恢复原题可取回原排版。</small>':'')+
   (q.points||[]).map((s,i)=>field('得分点 '+(i+1),s,'data-edit-point="'+i+'"',1)).join('');
  const key=choiceKey(q.correct_answer,q.options,q.qtype);
  return `<fieldset class="editKeys"><legend>正确选项${q.is_multi?'（可多选）':''}</legend>${q.options.map((_,i)=>{
   if(!hasChoice(q,i))return '';
   const c=letter(i);
   return `<label><input type="${q.is_multi?'checkbox':'radio'}" name="correct" data-edit-key="${c}" value="${c}" ${key.includes(c)?'checked':''}><span>${c}</span></label>`
  }).join('')}</fieldset>`
 }
 function fields(q,reveal){
  const lesson=q.lesson;
  return `<div class="editContext"><strong>${esc(titleOf(q.subject_id))}</strong><small>${esc([q.qtype,meta(q)].join(' · '))}</small></div>
   ${field('题干',q.content,'id="editStem"',3)}
   ${q.blank_count?'<small>保留原来的 '+q.blank_count+' 个空，用 ____ 表示。不要改动公式中的下划线。</small>':''}
   ${figure(q)}
   ${!isText(q)?`<fieldset class="editOptions"><legend>选项 <small>按原题顺序排列</small></legend>${q.options.map((s,i)=>!hasChoice(q,i)?'':field(letter(i),s,'data-edit-option="'+i+'"',1)+pictureGroup(q.option_figures?.[i],letter(i)+' 选项图')).join('')}</fieldset>`:''}
   <details class="editAnswers" ${reveal?'open':''}><summary>答案与解析${ic('ChevronDown',17)}</summary>
   ${keyFields(q)}
   ${field('解析',q.explanation,'id="editExplanation"',3)}
   ${pictureGroup(q.explanation_figures,'解析图')}
   ${!isText(q)||q.option_explanations?`<details class="editLesson"><summary>逐项解析${ic('ChevronDown',17)}</summary>
    <small>${isText(q)?'请保留题干中的原选项标注。':isSelfGradedChoice(q)?'按原选项顺序说明不同判断条件。':'按原题顺序填写理由，系统自动标注应选或不选。'}修改题目后，请同步检查理由。</small>
    ${(isText(q)?q.option_explanations:q.options).map((s,i)=>field(isText(q)?'第 '+(i+1)+' 条':letter(i)+' · '+(choiceText(s,i)||'选项图'),q.option_explanations?.[i]||'','data-edit-reason="'+i+'"',2,6000)).join('')}
    <small>请填全每一项。原题没有逐项解析时，也可以全部留空。</small></details>`:''}
   ${lesson?`<details class="editLesson"><summary>知识点讲解${ic('ChevronDown',17)}</summary>
    ${field('知识点标题',lesson.title,'id="editTopic"',1)}
    ${lesson.sections.map(([h,t],i)=>field('小标题 '+(i+1),h,'data-edit-heading="'+i+'"',1)+field('讲解 '+(i+1),t,'data-edit-text="'+i+'"',3)).join('')}
    <small>原教材和课件的页码链接保持不变。</small></details>`:''}
   </details>
   <small class="editInfo">只改本机这道题，原文件不变。${isSelfGradedChoice(q)?'修改后仍由你自评':'新作答按修改后的答案判分'}，历史成绩保留。导出完整备份可带走修改。</small>`
 }
 function collect(base){
  const changes={};
  const take=(k,v)=>{if(norm(base[k])!==v)changes[k]=v};
  take('content',get('#editStem').value);
  take('explanation',get('#editExplanation').value);
  const reasons=all('[data-edit-reason]').map(x=>x.value);
  if(base.option_explanations||reasons.some(s=>s.trim())){
   if(reasons.some(s=>!s.trim()))throw Error('请在「逐项解析」中为每个选项填写理由。');
   if(reasons.some((s,i)=>s!==norm(base.option_explanations?.[i])))changes.option_explanations=reasons
  }
  if(!isText(base)){
   const options=base.options.map((s,i)=>get('[data-edit-option="'+i+'"]')?.value??s);
   if(options.some((s,i)=>s!==norm(base.options[i])))changes.options=options;
   if(isSelfGradedChoice(base))take('correct_answer',get('#editAnswer').value);
   else{
    const key=all('[data-edit-key]:checked').map(x=>x.value).join('');
    if(key!==choiceKey(base.correct_answer,base.options,base.qtype))changes.correct_answer=key
   }
  }else if(base.blank_count){
   const parts=all('[data-edit-blank]').map(x=>x.value.trim());
   const old=splitAnswers(base.correct_answer);
   if(parts.some((s,i)=>s!==old[i])){
    if(parts.some(s=>!s||/[|；;\r\n]/.test(s)))throw Error('请逐空填写答案。同一空的不同写法用 ~ 隔开。');
    changes.correct_answer=parts.join('|')
   }
  }else{
   take('correct_answer',get('#editAnswer').value);
   if(base.points?.length){
    const points=all('[data-edit-point]').map(x=>x.value);
    if(points.some((s,i)=>s!==norm(base.points[i])))changes.points=points
   }
  }
  if(base.lesson){
   const title=get('#editTopic').value;
   const sections=all('[data-edit-heading]').map((el,i)=>[el.value,get('[data-edit-text="'+i+'"]').value]);
   if(norm(base.lesson.title)!==title||sections.some((p,i)=>p.some((s,j)=>s!==norm(base.lesson.sections[i][j]))))changes.lesson={title,sections}
  }
  return changes
 }
 function preview(base,changes,reveal){
  const q={...base,...changes,localEdits:changes};
  if(changes.lesson)q.lesson={...base.lesson,...changes.lesson};
  if(changes.correct_answer!==undefined)delete q.answer_layout;
  const key=isText(q)||isSelfGradedChoice(q)?q.correct_answer:choiceKey(q.correct_answer,q.options,q.qtype);
  return `<div class="stemsm">${showStem(q)}</div>${figure(q)}${reviewOptions(q)}
   ${reveal?analysisHTML(q,{correctAns:key}):'<small>答案已折叠。返回编辑并展开「答案与解析」即可一起预览。</small>'}`
 }
 async function editQuestion(id){
  if(dialog.open||screen==='exam'||screen==='quiz'&&locked)return;
  const path='questions/'+Number(id),{original,item}=await api(path+'/edit');
  if(dialog.open||screen==='exam'||screen==='quiz'&&locked)return;
  const reveal=screen!=='quiz'||rowNow().done||rowNow().awaitingReview||isStudy();
  dialog.innerHTML=`<form id="editForm">
   <div class="pophead"><h2 id="editorTitle">编辑题目</h2>
    <button type="button" class="btn link small" id="previewQuestion">预览</button></div>
   <div class="editBody"><div id="editFields">${fields(item,reveal)}</div><div id="editPreview" hidden></div></div>
   <div class="editFoot"><div role="status" id="editStatus"></div><div class="actions">
    <button type="button" class="btn link muted small" id="resetQuestion">${ic('RotateCcw',16)}恢复原题</button>
    <span class="grow"></span><button type="button" class="btn outline" id="cancelQuestion">取消</button>
    <button type="submit" class="btn primary" id="saveQuestion">保存修改</button>
   </div></div></form>`;
  const form=get('form'),panel=get('#editFields'),sample=get('#editPreview'),body=get('.editBody'),status=get('#editStatus');
  const message=(s,error=false)=>{status.textContent=s;status.classList.toggle('error',error)};
  let busy=false,position=0;
  function showFields(){
   panel.hidden=false;sample.hidden=true;sample.replaceChildren();get('#previewQuestion').textContent='预览';body.scrollTop=position
  }
  get('#previewQuestion').onclick=()=>{
   if(!sample.hidden){showFields();return}
   try{
    sample.innerHTML=preview(original,collect(original),get('.editAnswers').open);
    position=body.scrollTop;panel.hidden=true;sample.hidden=false;body.scrollTop=0;
    get('#previewQuestion').textContent='返回编辑'
   }catch(e){message(e.message,true)}
  };
  get('#cancelQuestion').onclick=()=>{if(!busy)dialog.close()};
  get('#resetQuestion').onclick=()=>{
   const open=get('.editAnswers').open;
   if(!sample.hidden)showFields();
   panel.innerHTML=fields(original,open);body.scrollTop=0;
   message('已填回导入时的原题，保存后生效。')
  };
  form.oninput=()=>message('');
  dialog.oncancel=e=>{if(busy)e.preventDefault()};
  dialog.onkeydown=e=>{
   if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();form.requestSubmit()}
  };
  form.onsubmit=async e=>{
   e.preventDefault();if(busy)return;
   busy=true;message('正在保存…');form.inert=true;
   let saved;
   try{
    saved=await api(path,'PUT',{snapshot:item,changes:collect(original)});
    await showCorrection(saved);
    dialog.close();
    tell(saved.localEdits?'修改已保存在本机':item.localEdits?'已恢复原题':'题目没有改动')
   }catch(err){
    if(saved){dialog.close();tell('修改已保存，刷新后可查看。');console.error(err);return}
    if(!sample.hidden)showFields();
    message(err.message,true)
   }finally{busy=false;form.inert=false}
  };
  dialog.onclose=()=>{if(!dialog.open)dialog.replaceChildren()};
  dialog.showModal()
 }
 eventMap.editQuestion=editQuestion
})();
