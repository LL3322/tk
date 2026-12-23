'use strict';
let recent=[],historyFilter='all',searchSeq=0,wrongSeq=0;
const markName=(x)=>esc([x.scope,(x.description||'').split(' · ')[0]||'第 '+x.number+' 题',x.qtype].filter(Boolean).join('　'));
const titleBlock=(heading,aux='')=>`<div class="pagehead"><h1>${esc(heading)}</h1><span class="grow"></span>${aux}</div>`;
function solution(q,r){
 return `<div class="sol">${editNotice(q,r)}${figure(q)}${reviewOptions(q,r?.order)}${r?'<div class="student">你的答案　'+richText(reviewAnswer(q,r)||'未作答')+'</div>':''}${analysisHTML(q,r)}</div>`
}
function entry(q,r,buttons='',prefix=''){
 buttons+=editButton(q);
 return `<details class="entry" data-question="${q.id}"><summary><div><small>${prefix}${markName(q)}${r?.copies?'　出现 '+r.copies+' 次':''}</small><div class="stemsm">${richText(q.content)}</div></div>${ic('ChevronDown',17)}</summary>${solution(q,r)}${buttons?'<div class="entryops">'+buttons+'</div>':''}</details>`
}
function fieldSearch(id,placeholder){return `<label class="search">${ic('Search')}<input type="search" id="${id}" placeholder="${esc(placeholder)}" aria-label="${esc(placeholder)}"></label>`}
const contains=(q,t)=>[q.content,q.scope,q.tags,q.lesson?.title,meta(q),q.qtype,...(q.options||[])].join(' ').toLowerCase().includes(t.toLowerCase());
async function search(){
 const seq=++searchSeq;
 modal('题目检索',fieldSearch('find','输入题干、考点或试卷年份')+'<label class="editedFilter" hidden><input id="editedOnly" type="checkbox">仅看已修改的题目 <span id="editedCount"></span></label><div id="found"></div>','wide');
 const node=$('#find');node.focus();$('#found').textContent='正在读取题目…';
 const all=await fetchItems(bankItems());
 if(!node.isConnected||seq!==searchSeq)return;
 const edited=$('#editedOnly');
 function paint(){
  const n=all.filter(q=>q.localEdits).length;
  edited.parentElement.hidden=!n;
  if(!n)edited.checked=false;
  $('#editedCount').textContent='（'+n+'）';
  const curr=all.filter(q=>(!edited.checked||q.localEdits)&&contains(q,node.value.trim()));
  $('#found').innerHTML=`<div class="section-head"><small>当前题库匹配 ${curr.length} 题</small>${curr.length?button('searchPractice',dedupOn()?'去重练习 '+practiceCount(curr)+' 题':'练习这些题','Play','small link'):''}</div>`+curr.slice(0,80).map(q=>entry(q,undefined,button('single:'+q.id,'练习这道题','PenLine','small link'))).join('')+(curr.length>80?'<p>已列出前 80 题，可输入更多关键词。</p>':'');
  eventMap.searchPractice=()=>startSelection(curr,'关键词练习','顺序')
 }
 bindCorrections($('#found'),all,paint);
 node.oninput=edited.onchange=paint;paint()
}
async function wrongBook(toggle=false){
 const seq=++wrongSeq;
 const last=screen==='wrong'&&!toggle?['wrongBank','wrongType','wrongOrder','wrongFind'].map(k=>[k,$('#'+k)?.value]).filter(([,v])=>v):[];
 // Looking across banks is temporary and never changes the home selection.
 allWrongBanks=screen==='wrong'&&banks.length>1&&(toggle?!allWrongBanks:allWrongBanks);
 screen='wrong';header();
 const pool=await api('wrongbook');
 if(seq!==wrongSeq||screen!=='wrong')return;
 const available=allWrongBanks?banks:banks.filter(b=>selection.includes(b.id));
 const visible=new Set(available.map(b=>b.id));
 const wrongs=pool.filter(q=>visible.has(q.subject_id));
 const scopeName=allWrongBanks?'全部题库':available.map(b=>b.name).join('、');
 const scopeBar=banks.length?`<div class="wrongScope">
 <div><small>${allWrongBanks?'共 '+banks.length+' 个题库':'当前题库'}</small><strong>${esc(scopeName)}</strong></div>
 ${banks.length>1?button('toggleWrongScope',allWrongBanks?'只看当前题库':'查看全部错题',null,'small outline','aria-pressed="'+allWrongBanks+'"'):''}</div>`:'';
 const bankFilter=available.length>1?`<select id="wrongBank" aria-label="筛选题库"><option value="">${allWrongBanks?'全部题库':'所选题库'}</option>${available.map(x=>'<option value="'+x.id+'">'+esc(shortTitle(x.name))+'</option>').join('')}</select>`:'';
 recent=[];
 main.innerHTML=titleBlock('错题本',wrongs.length?button('wrongRun','重练错题','RotateCcw','primary'):'')+
 scopeBar+(!wrongs.length?empty(pool.length?'当前题库暂无错题':'暂时没有错题','答错的题目会收在这里，达到设置的连续答对次数后会自动移出。',button('reload','开始练习','Play','primary'),'CheckCircle2'):
 studyHub.wrongIntro(wrongs)+`<div class="card library"><div class="filters">${fieldSearch('wrongFind','搜索错题或考点')}${bankFilter}<select id="wrongType" aria-label="筛选题型"><option value="">全部题型</option>${uniq(wrongs.map(q=>q.qtype)).map(v=>'<option>'+esc(v)+'</option>').join('')}</select></div><div id="wrongList"></div></div>`);
 if(!wrongs.length)return;
 for(const [id,value] of last){
  const el=$('#'+id);
  if(!el)continue;
  if(id==='wrongType'&&![...el.options].some(opt=>opt.value===value))el.add(new Option(value,value));
  el.value=value
 }
 function filter(){
  const bank=+($('#wrongBank')?.value||0),type=$('#wrongType').value,term=$('#wrongFind').value.trim();
  recent=studyHub.sortWrong(wrongs).filter(x=>(!bank||x.subject_id===bank)&&(!type||x.qtype===type)&&contains(x,term));
  $('[data-do="wrongRun"]').disabled=!recent.length;
  if(dedupOn())$('[data-do="wrongRun"]').innerHTML=ic('RotateCcw')+'去重重练 '+practiceCount(recent)+' 题';
  studyHub.updateWrong(recent);
  $('#wrongList').innerHTML='<p class="muted">共 '+recent.length+' 题，点击题目查看解析</p>'+recent.map(q=>entry(q,undefined,
   button('memo:'+q.id,'笔记','NotebookText','link small')+button('single:'+q.id,'重练这道题','RotateCcw','link small')+button('removeWrong:'+q.id,'移出错题本','Check','link muted small'),'<em>错 '+q.wrong_count+' 次</em>　'+studyHub.wrongLabel(q)+'　'+esc(shortTitle(q.subject_name))+'　')).join('')
 }
 bindCorrections($('#wrongList'),wrongs,filter);
 $$('.filters input,.filters select,#wrongOrder').forEach(el=>el.oninput=filter);filter()
}
function updateSessionSelection(){
 const all=$('#allSessions'),count=$$('.recordid:checked',main).length,n=$$('.recordid',main).length;
 all.checked=count===n;
 all.indeterminate=count>0&&count<n;
 $('#sessionCount').textContent='已选 '+count+' / '+n+' 条';
 $('[data-do="deleteSessions"]',main).disabled=!count
}
function selectSessions(value){
 for(const box of $$('.recordid',main))box.checked=value??!box.checked;
 updateSessionSelection()
}
function scoreReviewBar(session){
 const count=session?.scoreReview?.length,legacy=session?.choiceReview?.length;
 const auto=count?'<div class="scoreReview"><span>'+count+' 题作答与参考答案一致，原记录为答错</span>'+
  button('reviewScores:'+session.id,'核对判分','ListChecks','small outline')+'</div>':'';
 return auto+(legacy?'<div class="scoreReview"><span>'+legacy+' 道自评题曾由旧版自动判分，成绩暂按原记录显示</span>'+
  button('reviewChoices:'+session.id,'重新自评','ListChecks','small outline')+'</div>':'')
}
async function reviewChoices(id,index){
 const current=screen==='quiz'&&run?.id===id;
 if(current){
  if(locked)return;
  await (saveDirty?syncSave():pending);if(saveDirty)return
 }
 await refresh();
 const rows=sessions.find(s=>s.id===id)?.choiceReview||[];
 const target=rows.find(r=>r.index===(index??(current?run.at:-1)))||(index===undefined?rows[0]:null);
 if(!target){
  if(pop.open)pop.close();
  if(current)await resume(id);else historyPage();
  return tell('这条记录已更新，请重新核对。')
 }
 const r=(await api('sessions/'+id)).data[target.index],q=r?.question;
 if(!r?.legacyReview||r.record!==target.record||r.userAns!==target.answer)return tell('答卷已变化，请重新打开练习记录。');
 const keys=quizKeys();
 modal('重新自评 · 练习第 '+(target.index+1)+' 题',
  '<p>旧版自动判为'+(target.right?'答对':'答错')+'。请对照解析确认，关闭窗口会保留原成绩。</p>'+
  '<small>题库第 '+q.number+' 题　'+markName(q)+'</small><div class="stemsm">'+showStem(q)+'</div>'+solution(q,r)+
  '<small>确认后同步更新成绩和错题本。可在设置里撤销最近一次自评，会替换上一次撤销记录。</small>'+
  '<div class="foot">'+button('rateLegacy:wrong','我答错了',null,'outline')+
   button('rateLegacy:right','我答对了',null,'primary','aria-keyshortcuts="'+esc(keys.accept.replace('Ctrl','Control'))+'"')+'</div>','wide legacyRating');
 const actions=$$('[data-do^="rateLegacy:"]',pop);
 const body=$('.popbody',pop);
 pop.scrollTop=0;body.tabIndex=-1;body.focus({preventScroll:true});
 body.onkeydown=e=>selfGradeKey(e,()=>actions[e.target.closest('[data-do="rateLegacy:wrong"]')?0:1].click(),pop);
 for(const btn of actions)btn.onclick=async()=>{
  if(btn.disabled)return;
  actions.forEach(b=>b.disabled=true);
  try{
   await libraryStore.rateLegacyChoice(id,target,q,btn.dataset.do==='rateLegacy:right');
   pop.close();await refresh();
   if(current)await resume(id);else historyPage();
   tell('已更新本题自评'+(rows.length>1?'，还有 '+(rows.length-1)+' 题待核对。':'。'))
  }catch(e){actions.forEach(b=>b.disabled=false);tell(e.message)}
 }
}
eventMap.reviewChoices=(id,index)=>reviewChoices(+id,index===undefined?undefined:+index);
async function reviewScores(id){
 const current=screen==='quiz'&&run?.id===id;
 if(current){
  if(locked)return;
  await syncSave();if(saveDirty)return
 }
 await refresh();
 const rows=sessions.find(s=>s.id===id)?.scoreReview;
 if(!rows?.length){
  if(current)renderQuiz(true);else historyPage();
  return tell('已核对，没有需要修正的判分。')
 }
 const list=rows.map(r=>'<li><strong>第 '+(r.index+1)+' 题</strong><span>你的答案 '+esc(r.shown)+'</span><span>参考答案 '+esc(r.reference)+'</span></li>').join('');
 modal('核对判分','<p>以下 '+rows.length+' 题的作答与参考答案相同，原记录为答错。选项按本次练习的顺序显示。</p>'+
  '<ul class="gradeCompare">'+list+'</ul><p class="muted">确认后将同步更新成绩、答题卡和错题本。手动改判和已编辑的题目保持原样。可在设置里撤销，最近一次撤销快照将被替换。</p>'+
  '<div class="foot">'+button('close','取消',null,'outline')+button('applyScoreReview','修正 '+rows.length+' 题',null,'primary')+'</div>');
 const apply=$('[data-do="applyScoreReview"]',pop);
 apply.onclick=async()=>{
  if(apply.disabled)return;
  apply.disabled=true;
  try{
   const count=await libraryStore.repairScores(id,rows);
   pop.close();await refresh();
   if(current)await resume(id);else historyPage();
   tell('已修正 '+count+' 题，答题卡和错题本已同步。')
  }catch(e){apply.disabled=false;tell(e.message)}
 }
}
eventMap.reviewScores=id=>reviewScores(+id);
function historyPage(){
 screen='history';header();
 const rows=sessions.filter(s=>historyFilter==='all'||(historyFilter==='done')===s.is_complete);
 main.innerHTML=titleBlock('练习记录')+
 `<div class="chips tabs">${[['all','全部'],['open','未完成'],['done','已完成']].map(([k,t])=>choice('history',k,t,k===historyFilter)).join('')}</div>`+
 (!rows.length?empty('这里还没有记录','作答后进度会自动保存在本机。',button('reload','开始练习','Play','primary'),'History'):
 `<div id="sessionList" class="card library">
 <div class="sessionTools">
 <label><input type="checkbox" id="allSessions" aria-label="全选当前列表的练习记录">全选</label>
 ${button('invertSessions','反选',null,'link small')}
 <small id="sessionCount" role="status"></small><small class="sessionTip">按住 Shift 可连续选择</small>
 ${button('deleteSessions','删除所选','Trash2','outline small','disabled')}
 </div>`+rows.map(s=>`<div class="record">
 <label class="sessionPick"><input class="recordid" type="checkbox" value="${s.id}">
 <span class="recinfo"><strong>${esc(s.name)}</strong><small>${esc(new Date(s.created_at.replace(' ','T')+'Z').toLocaleString('zh-CN',{hour12:false}))}　${esc(s.mode)}</small></span></label>
 <div class="recstat"><strong>${s.is_complete?'已完成':'未完成'}</strong><small>共 ${s.total_count} 题　答对 ${s.correct_count} 题</small></div>
 <div class="actions">${s.is_complete?'':button('resume:'+s.id,'继续','Play','primary small')}${button('details:'+s.id,'查看答卷',null,'small outline')}${tool('renameS:'+s.id,'重命名','Pencil')+tool('deleteS:'+s.id,'删除','Trash2')}</div>${scoreReviewBar(s)}</div>`).join('')+'</div>')
 if(!rows.length)return;
 const boxes=$$('.recordid',main);
 let anchor=-1;
 $('#allSessions').onchange=e=>selectSessions(e.target.checked);
 boxes.forEach((box,index)=>{
  box.onclick=e=>{
   if(e.shiftKey&&anchor!==-1){
    for(let i=Math.min(anchor,index);i<=Math.max(anchor,index);i++)boxes[i].checked=box.checked
   }
   anchor=index
  };
  box.onchange=updateSessionSelection
 });
 updateSessionSelection()
}
async function details(id){
 const detail=await api('sessions/'+id);
 const all=detail.data,miss=all.filter(r=>(r.done??!!r.correctAns)&&!r.isCorrect);
 modal(detail.name,`<div class="actions reviewops">${button('redoSession','全部重练','RotateCcw','primary small')}${miss.length?button('redoMiss','只练错题 '+miss.length,null,'outline small'):''}</div><div id="answerEntries"></div>`,'wide');
 const paint=()=>$('#answerEntries').innerHTML=all.map((r,i)=>entry(r.question,r,
  r.legacyReview?button('reviewChoices:'+id+':'+i,'重新自评','ListChecks','small outline'):'',
  '<em>'+(r.legacyReview?'旧版自动判分，待复核':(r.done??!!r.correctAns)?r.isCorrect?'答对':'答错':r.awaitingReview?'待自评':'未答')+'</em>　')).join('');
 bindCorrections($('#answerEntries'),all,paint,true);paint();
 eventMap.redoSession=()=>retryRows(all,detail.name+' · 重练','重练');
 eventMap.redoMiss=()=>retryRows(miss,detail.name+' · 错题','重练')
}
async function deleteSessions(ids){
 if(!ids.length)return tell('请先勾选练习记录');
 if(!await ask('删除练习记录','将删除所选 '+ids.length+' 条记录，操作无法撤销。','删除',null,true))return;
 await api('sessions/batch-delete','POST',{ids});await refresh();historyPage()
}
async function rename(path,name,heading){
 const value=await ask(heading,'请输入新名称。','保存',name);
 if(!value)return;await api(path+'/rename','PUT',{name:value});await refresh();screen==='history'?historyPage():manager()
}
function bookEntry(){
 const detail=courseBooks.length?'本机已存 '+courseBooks.length+' 套教材与课件，可阅读或查看关联题库。':'可先导入教材，也可先导入题库。配套资料会自动关联。';
 return '<button type="button" data-do="books" class="bookEntry">'+ic('BookOpen',23)+
  '<span><strong>教材管理</strong><small>'+detail+'</small></span>'+ic('ChevronRight',19)+'</button>'
}
function bankBookLinks(bank){
 return bank.courses.map(c=>button(c.available?'read:'+c.id:'bankBooks:'+bank.id,
  esc(c.available?c.title:'待导入教材 · '+c.id),'BookOpen','link small bankBook')).join('')
}
function linkedBanks(course){
 return banks.filter(b=>b.courses.some(c=>c.id===course))
}
function bookManager(filter=null,message=''){
 const missing=new Map(banks.flatMap(b=>b.courses.filter(c=>!c.available).map(c=>[c.id,c])));
 const all=courseBooks.concat([...missing.values()]);
 const subset=filter?all.filter(c=>filter.includes(c.id)):all;
 let hint='选择配套学习包 ZIP，只保存教材和课件原页。题库、答题记录和笔记保持不变。';
 if(filter?.length===0&&selection.length)hint='所选题库没有课程标识，无法自动匹配教材。你可以在「教材管理」中单独导入和阅读原页。';
 else if(filter?.length&&subset.some(c=>!c.available))hint='所选题库缺少配套原页。选择对应的学习包 ZIP 即可补齐，保留题库和进度。';
 else if(filter?.length>1)hint='所选题库关联了多套教材，请选择要阅读的课程。';
 const rows=subset.map(c=>{
  const links=linkedBanks(c.id);
  const state=c.available?c.volumes+' 份资料，'+c.pages+' 页 · '+c.id:'待导入 · '+c.id;
  const tools=c.available?button('read:'+c.id,'阅读','BookOpen','outline small')+
   button('deleteBook:'+c.id,'删除教材','Trash2','link small muted'):'';
  return '<section class="bookRow"><div><h3>'+esc(c.available?c.title:'尚未导入配套教材')+'</h3><small>'+esc(state)+'</small></div>'+
   '<div class="bookLinks">'+(links.length?'<strong>关联题库</strong><ul>'+links.map(b=>'<li>'+esc(b.name)+'</li>').join('')+'</ul>':'暂未关联题库。导入对应的题库后会自动关联。')+'</div>'+
   (tools?'<div class="actions">'+tools+'</div>':'')+'</section>'
 }).join('');
 modal('教材管理','<div class="bookShelf">'+(message?'<p role="status">'+esc(message)+'</p>':'')+
  '<div class="bookImport"><span>'+hint+'</span>'+button('uploadBook','仅导入教材','Folder','primary small')+'</div>'+
  (rows||(!all.length?'<p class="bookEmpty">本机暂无教材。教材可以单独阅读，也可以和配套题库一起使用。</p>':''))+
  (subset.length<all.length?button('books','查看全部教材','LibraryBig','link small'):'')+
  '<small class="bookHint">题库与教材按课程标识自动关联。备份保存阅读进度、书签和标注，原页需用 ZIP 重新导入。</small></div>','wide')
}
async function bookChanged(id,message){
 const inManager=pop.open&&!!$('.bookShelf',pop);
 await refresh();
 if(screen==='manage')manager();
 else if(screen==='home'){
  const hadChapters=chapterPractice.available();
  if(chapterPractice.reset()&&!hadChapters)mode='顺序';
  home()
 }
 courseReader.refreshPreviews(id);
 if(inManager)bookManager(null,message);
 else tell(message)
}
async function deleteBook(id){
 const item=courseBooks.find(c=>c.id===id);
 if(!item)return tell('教材已变更，请刷新页面。');
 const names=linkedBanks(id);
 const effects=names.length?'关联的 '+names.length+' 个题库将无法打开这些原页。':'';
 modal('删除教材','<div class="bookShelf"><p>将从本机移除「'+esc(item.title)+'」这套资料，共 '+item.volumes+' 份、'+item.pages+' 页。'+effects+'</p>'+
  (names.length?'<ul>'+names.map(b=>'<li>'+esc(b.name)+'</li>').join('')+'</ul>':'')+
  '<p>保留所有题库、练习进度、笔记和书签。可在设置中撤销最近一次删除，也可重新导入原页。</p>'+
  '<div class="foot">'+button('books','取消',null,'outline')+button('confirmBook','确认删除',null,'danger')+'</div></div>');
 const confirm=$('[data-do="confirmBook"]',pop);
 confirm.onclick=async()=>{
  confirm.disabled=true;
  try{
   await libraryStore.removeCourse(id,names.map(b=>b.id));
   await bookChanged(id,'已删除教材，保留题库和进度。')
  }catch(e){confirm.disabled=false;confirm.closest('.foot').before(e.message)}
 }
}
function manager(){
 screen='manage';header();
 main.innerHTML=titleBlock('题库管理',button('newGroup','新建分组','FolderPlus','outline small')+button('upload','选择文件','Folder','primary small'))+
 bookEntry()+
 `<div class="upload" id="drop"><div>${ic('Files',26)}<div><strong>导入题库、学习包或备份</strong><small>支持 JSON 和配套学习包 ZIP，无需解压。更新时可保留进度。</small>${pickerHint()}</div></div><div class="fileActions">${button('pasteBank','粘贴 JSON','ClipboardList','link small')}${banks.length?button('merge','合并进度','History','link small'):''}${button('settings','备份与恢复','Download','link small')}</div></div>
 ${conversionHelp()}
 <div class="section-head"><div class="flex"><input type="checkbox" id="allBanks" aria-label="选择全部题库"> 全选　${banks.length} 个题库</div><div class="actions">${button('moveMany','移动','FolderInput','small link')}${button('delMany','删除','Trash2','small link muted')}</div></div>`+
 groups.map(g=>`<section class="card group"><div class="section-head"><h2>${ic('Folder')}${esc(g.name)}</h2><div class="actions">${g.id===1?'':tool('renameG:'+g.id,'重命名分组','Pencil')+tool('delGroup:'+g.id,'删除分组','Trash2')}</div></div>
 ${g.subjects.length?g.subjects.map(b=>`<div class="record"><input type="checkbox" aria-label="选择${esc(b.name)}" class="bankid" value="${b.id}"><div class="recinfo"><strong>${esc(b.name)}</strong><small>${b.question_count} 道题</small>${bankBookLinks(b)}</div><div class="actions">${button('chooseBank:'+b.id,'去练习','Play','link small')}${tool('renameB:'+b.id,'重命名题库','Pencil')}${tool('moveOne:'+b.id,'移动到分组','FolderInput')}${tool('delBank:'+b.id,'删除题库','Trash2')}</div></div>`).join(''):'<p class="muted">此分组暂无题库</p>'}</section>`).join('');
 $('#allBanks').onchange=e=>$$('.bankid').forEach(x=>x.checked=e.target.checked);
 const box=$('#drop');
 box.ondragover=e=>{e.preventDefault();box.classList.add('drag')};box.ondragleave=()=>box.classList.remove('drag');
 box.ondrop=e=>{e.preventDefault();box.classList.remove('drag');importFile(e.dataTransfer.files[0])}
}
const checked=(s)=>$$(s+':checked').map(x=>+x.value);
function moveBank(ids){
 if(!ids.length)return tell('请先选择题库');
 modal('移动到分组',groups.map(g=>button('toGroup:'+g.id,esc(g.name),'Folder','full link')).join(''));
 eventMap.toGroup=async gid=>{for(let id of ids)await api('subjects/'+id+'/move','PUT',{group_id:+gid});pop.close();await refresh();manager()}
}
async function deleteBank(ids){
 if(!ids.length)return tell('请先选择题库');
 const associated=courseBooks.filter(c=>linkedBanks(c.id).some(b=>ids.includes(b.id)));
 const shared=associated.filter(c=>linkedBanks(c.id).some(b=>!ids.includes(b.id)));
 const removable=associated.filter(c=>!shared.includes(c));
 const pending=ask('删除题库','确认删除 '+ids.length+' 个题库？相关作答记录、题目笔记、收藏及涉及这些题的模拟卷将移除。已有练习答卷仍可查看。可从设置撤销最近一次删除。','确认删除',null,true);
 const titles=items=>items.map(c=>'「'+esc(c.title)+'」').join('、');
 const foot=$('#confirm .foot');
 if(shared.length)foot.insertAdjacentHTML('beforebegin','<p class="bookShared">其他题库仍在使用 '+titles(shared)+'，将保留这些教材。</p>');
 if(removable.length)foot.insertAdjacentHTML('beforebegin','<label class="bookDelete"><input type="checkbox" id="deleteBooks"><span>同时删除关联教材和课件<small>'+titles(removable)+'。不勾选将保留原页，书签和页笔记始终保留。</small></span></label>');
 const also=$('#deleteBooks');
 if(!await pending)return;
 const courses=also?.checked?removable.map(c=>c.id):[];
 await api('subjects/batch','DELETE',{ids,courses});
 await refresh();localStorage.setItem('tk.bank',selection.join(','));setDefaults();manager();
 tell(courses.length?'已删除题库和 '+courses.length+' 套教材，可在设置中撤销':'已删除题库，可在设置中撤销')
}
Object.assign(eventMap,{books:()=>bookManager(),bankBooks:id=>bookManager(banks.find(b=>b.id===+id)?.courses.map(c=>c.id)),
 uploadBook:()=>chooseFile('book'),pickBook:()=>chooseWithInput('book'),deleteBook});
Object.assign(eventMap,{settings,search,details,copyPrompt,backup:downloadBackup,restore:()=>chooseFile(true),
 pasteBank:()=>pasteJSON(),pasteBackup:()=>pasteJSON(true),
 pickBank:()=>chooseWithInput(),pickBackup:()=>chooseWithInput(true),
 single:async id=>{const q=loaded.get(+id)||await api('questions/'+id);startQuiz([q],shortTitle(titleOf(q.subject_id))+' · 单题练习','单题')},
 toggleWrongScope:()=>wrongBook(true),wrongRun:()=>startSelection(recent,'错题本','错题'),
 removeWrong:async id=>{await api('wrongbook/'+id,'DELETE');await refresh();await wrongBook();tell('已移出错题本')},
 history:v=>{if(v!==historyFilter){historyFilter=v;historyPage()}},invertSessions:()=>selectSessions(),
 deleteS:id=>deleteSessions([+id]),deleteSessions:()=>deleteSessions(checked('.recordid')),
 renameS:id=>rename('sessions/'+id,sessions.find(s=>s.id===+id).name,'重命名练习'),
 renameG:id=>rename('groups/'+id,groups.find(g=>g.id===+id).name,'重命名分组'),
 renameB:id=>rename('subjects/'+id,titleOf(+id),'重命名题库'),
 chooseBank:id=>{localStorage.setItem('tk.bank',id);location.assign('./')},
 newGroup:async()=>{const name=await ask('新建分组','输入课程或学期名称。','创建','');if(!name)return;await api('groups','POST',{name});await refresh();manager()},
 delGroup:async id=>{if(!await ask('删除分组','组内题库会移入默认组。','删除分组',null,true))return;await api('groups/'+id,'DELETE');await refresh();manager()},
 delBank:id=>deleteBank([+id]),delMany:()=>deleteBank(checked('.bankid')),moveOne:id=>moveBank([+id]),moveMany:()=>moveBank(checked('.bankid')),
 upload:()=>chooseFile(),format:bankFormat
});
