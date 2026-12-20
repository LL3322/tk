'use strict';
let recent=[],wrongs=[],historyFilter='all',searchSeq=0;
const markName=(x)=>esc([x.scope,(x.description||'').split(' · ')[0]||'第 '+x.number+' 题',x.qtype].filter(Boolean).join('　'));
const titleBlock=(heading,aux='')=>`<div class="pagehead"><h1>${esc(heading)}</h1><span class="grow"></span>${aux}</div>`;
function solution(q,r){
 return `<div class="sol">${figure(q)}${reviewOptions(q,r?.order)}${r?'<div class="student">你的答案　'+richText(reviewAnswer(q,r)||'未作答')+'</div>':''}${analysisHTML(q,r)}</div>`
}
function entry(q,r,buttons='',prefix=''){
 return `<details class="entry"><summary><div><small>${prefix}${markName(q)}</small><div class="stemsm">${richText(q.content)}</div></div>${ic('ChevronDown',17)}</summary>${solution(q,r)}${buttons?'<div class="entryops">'+buttons+'</div>':''}</details>`
}
function fieldSearch(id,placeholder){return `<label class="search">${ic('Search')}<input type="search" id="${id}" placeholder="${esc(placeholder)}" aria-label="${esc(placeholder)}"></label>`}
const contains=(q,t)=>[q.content,q.scope,q.tags,q.lesson?.title,meta(q),q.qtype,...(q.options||[])].join(' ').toLowerCase().includes(t.toLowerCase());
async function search(){
 const seq=++searchSeq;
 modal('题目检索',fieldSearch('find','输入题干、考点或试卷年份')+'<div id="found"></div>','wide');
 const node=$('#find');node.focus();$('#found').textContent='正在读取题目…';
 const all=await fetchItems(bankItems());
 if(!node.isConnected||seq!==searchSeq)return;
 function paint(){
  const curr=all.filter(q=>contains(q,node.value.trim()));
  $('#found').innerHTML=`<div class="section-head"><small>当前题库匹配 ${curr.length} 题</small>${curr.length?button('searchPractice','练习这些题','Play','small link'):''}</div>`+curr.slice(0,80).map(q=>entry(q,undefined,button('single:'+q.id,'练习这道题','PenLine','small link'))).join('')+(curr.length>80?'<p>已列出前 80 题，可输入更多关键词。</p>':'');
  eventMap.searchPractice=()=>startQuiz(curr,'关键词练习 · '+curr.length+' 题','顺序')
 }
 node.oninput=paint;paint()
}
async function wrongBook(){
 const last=screen==='wrong'?['wrongBank','wrongType','wrongOrder','wrongFind'].map(k=>[k,$('#'+k)?.value]).filter(([,v])=>v):[];
 screen='wrong';header();wrongs=await api('wrongbook');
 main.innerHTML=titleBlock('错题本',wrongs.length?button('wrongRun','重练错题','RotateCcw','primary'):'')+
 (!wrongs.length?empty('暂时没有错题','答错的题目会收在这里，达到设置的连续答对次数后会自动移出。',button('reload','开始练习','Play','primary'),'CheckCircle2'):
 studyHub.wrongIntro(wrongs)+`<div class="card library"><div class="filters">${fieldSearch('wrongFind','搜索错题或考点')}<select id="wrongBank" aria-label="筛选题库"><option value="">全部题库</option>${banks.map(x=>'<option value="'+x.id+'">'+esc(shortTitle(x.name))+'</option>').join('')}</select><select id="wrongType" aria-label="筛选题型"><option value="">全部题型</option>${uniq(wrongs.map(q=>q.qtype)).map(v=>'<option>'+esc(v)+'</option>').join('')}</select></div><div id="wrongList"></div></div>`);
 if(!wrongs.length)return;
 for(const [id,value] of last){
  const el=$('#'+id);
  if(id==='wrongType'&&![...el.options].some(opt=>opt.value===value))el.add(new Option(value,value));
  el.value=value
 }
 function filter(){
  recent=studyHub.sortWrong(wrongs).filter(x=>(!$('#wrongBank').value||x.subject_id===+$('#wrongBank').value)&&(!$('#wrongType').value||x.qtype===$('#wrongType').value)&&contains(x,$('#wrongFind').value.trim()));
  $('[data-do="wrongRun"]').disabled=!recent.length;
  studyHub.updateWrong(recent);
  $('#wrongList').innerHTML='<p class="muted">共 '+recent.length+' 题，点击题目查看解析</p>'+recent.map(q=>entry(q,undefined,
   button('memo:'+q.id,'笔记','NotebookText','link small')+button('single:'+q.id,'重练这道题','RotateCcw','link small')+button('removeWrong:'+q.id,'移出错题本','Check','link muted small'),'<em>错 '+q.wrong_count+' 次</em>　'+studyHub.wrongLabel(q)+'　'+esc(shortTitle(q.subject_name))+'　')).join('')
 }
 $$('.filters input,.filters select,#wrongOrder').forEach(el=>el.oninput=filter);filter()
}
function historyPage(){
 screen='history';header();
 const rows=sessions.filter(s=>historyFilter==='all'||(historyFilter==='done')===s.is_complete);
 main.innerHTML=titleBlock('练习记录',rows.length?button('deleteSessions','删除所选','Trash2','outline small'):'')+
 `<div class="chips tabs">${[['all','全部'],['open','未完成'],['done','已完成']].map(([k,t])=>choice('history',k,t,k===historyFilter)).join('')}</div>`+
 (!rows.length?empty('这里还没有记录','作答后进度会自动保存在本机。',button('reload','开始练习','Play','primary'),'History'):
 '<div class="card library">'+rows.map(s=>`<div class="record">
 ${'<input aria-label="选择这条记录" class="recordid" type="checkbox" value="'+s.id+'">'}
 <div class="recinfo"><strong>${esc(s.name)}</strong><small>${esc(new Date(s.created_at.replace(' ','T')+'Z').toLocaleString('zh-CN',{hour12:false}))}　${esc(s.mode)}</small></div>
 <div class="recstat"><strong>${s.is_complete?'已完成':'未完成'}</strong><small>共 ${s.total_count} 题　答对 ${s.correct_count} 题</small></div>
 <div class="actions">${s.is_complete?'':button('resume:'+s.id,'继续','Play','primary small')}${button('details:'+s.id,'查看答卷',null,'small outline')}${tool('renameS:'+s.id,'重命名','Pencil')+tool('deleteS:'+s.id,'删除','Trash2')}</div></div>`).join('')+'</div>')
}
async function details(id){
 const detail=await api('sessions/'+id);
 const all=detail.data,miss=all.filter(r=>(r.done??!!r.correctAns)&&!r.isCorrect);
 modal(detail.name,`<div class="actions reviewops">${button('redoSession','全部重练','RotateCcw','primary small')}${miss.length?button('redoMiss','只练错题 '+miss.length,null,'outline small'):''}</div>`+all.map((r,i)=>entry(r.question,r,'','<em>'+((r.done??!!r.correctAns)?r.isCorrect?'答对':'答错':'未答')+'</em>　')).join(''),'wide');
 eventMap.redoSession=()=>startQuiz(all.map(r=>r.question),detail.name+' · 重练','重练');
 eventMap.redoMiss=()=>startQuiz(miss.map(r=>r.question),detail.name+' · 错题','重练')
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
function manager(){
 screen='manage';header();
 main.innerHTML=titleBlock('题库管理',button('newGroup','新建分组','FolderPlus','outline small')+button('upload','选择文件','Folder','primary small'))+
 `<div class="upload" id="drop"><div>${ic('Files',26)}<div><strong>导入题库、学习包或备份</strong><small>支持 JSON 和配套学习包 ZIP，无需解压。更新时可保留进度。</small>${pickerHint()}</div></div><div class="fileActions">${button('pasteBank','粘贴 JSON','ClipboardList','link small')}${banks.length?button('merge','合并进度','History','link small'):''}${button('settings','备份与恢复','Download','link small')}</div></div>
 ${conversionHelp()}
 <div class="section-head"><div class="flex"><input type="checkbox" id="allBanks" aria-label="选择全部题库"> 全选　${banks.length} 个题库</div><div class="actions">${button('moveMany','移动','FolderInput','small link')}${button('delMany','删除','Trash2','small link muted')}</div></div>`+
 groups.map(g=>`<section class="card group"><div class="section-head"><h2>${ic('Folder')}${esc(g.name)}</h2><div class="actions">${g.id===1?'':tool('renameG:'+g.id,'重命名分组','Pencil')+tool('delGroup:'+g.id,'删除分组','Trash2')}</div></div>
 ${g.subjects.length?g.subjects.map(b=>`<div class="record"><input type="checkbox" aria-label="选择${esc(b.name)}" class="bankid" value="${b.id}"><div class="recinfo"><strong>${esc(b.name)}</strong><small>${b.question_count} 道题</small></div><div class="actions">${button('chooseBank:'+b.id,'去练习','Play','link small')}${tool('renameB:'+b.id,'重命名题库','Pencil')}${tool('moveOne:'+b.id,'移动到分组','FolderInput')}${tool('delBank:'+b.id,'删除题库','Trash2')}</div></div>`).join(''):'<p class="muted">此分组暂无题库</p>'}</section>`).join('');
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
 if(!await ask('删除题库','确认删除 '+ids.length+' 个题库？相关作答记录、笔记、收藏及涉及这些题的模拟卷将移除。已有练习答卷仍可查看。可从设置撤销最近一次删除。','确认删除',null,true))return;
 await api('subjects/batch','DELETE',{ids});
 await refresh();setDefaults();manager()
}
Object.assign(eventMap,{settings,search,details,copyPrompt,backup:downloadBackup,restore:()=>chooseFile(true),
 pasteBank:()=>pasteJSON(),pasteBackup:()=>pasteJSON(true),
 pickBank:()=>chooseWithInput(),pickBackup:()=>chooseWithInput(true),
 single:async id=>{const q=loaded.get(+id)||await api('questions/'+id);startQuiz([q],shortTitle(titleOf(q.subject_id))+' · 单题练习','单题')},
 wrongRun:()=>startQuiz(recent,'错题本 · '+recent.length+' 题','错题'),
 removeWrong:async id=>{await api('wrongbook/'+id,'DELETE');await refresh();await wrongBook();tell('已移出错题本')},
 history:v=>{historyFilter=v;historyPage()},deleteS:id=>deleteSessions([+id]),deleteSessions:()=>deleteSessions(checked('.recordid')),
 renameS:id=>rename('sessions/'+id,sessions.find(s=>s.id===+id).name,'重命名练习'),
 renameG:id=>rename('groups/'+id,groups.find(g=>g.id===+id).name,'重命名分组'),
 renameB:id=>rename('subjects/'+id,titleOf(+id),'重命名题库'),
 chooseBank:id=>{localStorage.setItem('tk.bank',id);location.assign('./')},
 newGroup:async()=>{const name=await ask('新建分组','输入课程或学期名称。','创建','');if(!name)return;await api('groups','POST',{name});await refresh();manager()},
 delGroup:async id=>{if(!await ask('删除分组','组内题库会移入默认组。','删除分组',null,true))return;await api('groups/'+id,'DELETE');await refresh();manager()},
 delBank:id=>deleteBank([+id]),delMany:()=>deleteBank(checked('.bankid')),moveOne:id=>moveBank([+id]),moveMany:()=>moveBank(checked('.bankid')),
 upload:()=>chooseFile(),format:bankFormat
});
