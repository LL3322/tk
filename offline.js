'use strict';
// Blanks inside math delimiters belong to the formula, not the response fields.
const mathTokens=()=>/\\\(([\s\S]*?)\\\)|\\\[([\s\S]*?)\\\]|\$\$([\s\S]+?)\$\$|\$([^\n$]+?)\$/g;
const libraryStore=(()=>{
 const fresh=()=>({next:2,groups:[{id:1,name:'默认分组'}],banks:[],questions:[],results:[],sessions:[]});
 let dbPromise;
 function connect(){
  if(!dbPromise)dbPromise=new Promise((resolve,reject)=>{
   const req=indexedDB.open('tk-practice-v1',1);
   req.onupgradeneeded=()=>req.result.createObjectStore('library');
   req.onerror=()=>reject(Error('请允许网站在浏览器中保存数据，并使用普通浏览窗口。'));
   req.onsuccess=()=>{req.result.onversionchange=()=>{req.result.close();dbPromise=null};resolve(req.result)}
  });
  return dbPromise
 }
 async function transact(write,fn){
  const db=await connect();
  return new Promise((resolve,reject)=>{
   const tx=db.transaction('library',write?'readwrite':'readonly'),store=tx.objectStore('library');
   const req=store.get('v1');
   let value;
   req.onsuccess=()=>{
    try{
     const state=req.result||fresh();
     value=fn(state);
     if(write)store.put(state,'v1')
    }catch(e){reject(e);tx.abort()}
   };
   tx.oncomplete=()=>resolve(value);
   tx.onabort=()=>reject(Error(tx.error?.name==='QuotaExceededError'?'设备存储空间不足，请先导出备份。':'保存失败，请检查浏览器的存储权限。'))
  })
 }
 function need(b,msg='文件格式不正确，请选择完整的题库或备份文件。'){if(!b)throw Error(msg)}
 function num(n,min=1){need(Number.isSafeInteger(n)&&n>=min&&n<Number.MAX_SAFE_INTEGER);return n}
 function str(s='',max=80000){need(typeof s==='string'&&s.length<=max);return s}
 function label(s){const v=str(s,256).trim();need(v);return v}
 function list(a,max=200000){need(Array.isArray(a)&&a.length<=max);return a}
 function pictures(items,where){
  if(items===undefined)return [];
  need(Array.isArray(items),where+'应为图片数组。');
  for(const [i,url] of items.entries()){
   const label=where+'第 '+(i+1)+' 张图';
   need(typeof url==='string'&&url.length<=8000000,label+'应为不超过 8000000 个字符的图片字符串。');
   need(/^(?:data:image\/png;base64,iVBORw0KGgo|data:image\/jpeg;base64,\/9j\/)[A-Za-z0-9+/]*={0,2}$/.test(url),
    label+'必须是内嵌的 PNG 或 JPEG，请检查图片编码。')
  }
  return items
 }
 // Check the actual bytes before opening a write transaction, including when restoring a backup.
 async function checkPictures(qs){
  const seen=new Set();
  for(const q of qs){
   const groups=[['题干',q.figure?[q.figure]:q.figures],['解析',q.explanation_figures]];
   (q.option_figures||[]).forEach((items,i)=>groups.push(['选项 '+String.fromCharCode(65+i),items]));
   for(const [name,items] of groups){
    if(!items)continue;
    for(const [i,url] of items.entries()){
     if(seen.has(url))continue;
     const image=new Image();
     try{
      await new Promise((ok,fail)=>{image.onload=ok;image.onerror=fail;image.src=url});
      seen.add(url)
     }catch{
      throw Error('第 '+q.number+' 题的'+name+'第 '+(i+1)+' 张图无法显示，请重新提取原图。')
     }finally{image.removeAttribute('src')}
    }
   }
  }
 }
 function question(q){
  const {number,qtype,content,correct_answer,score=0}=q;
  need(['单选题','多选题','填空题','简答题','判断题'].includes(qtype),'不支持此题型。');
  need(str(content).trim()&&str(correct_answer).trim()&&Number.isFinite(score)&&score>=0);
  let options=list(q.options||[],15).map(v=>str(v));
  if(qtype==='判断题'&&!options.length)options=['正确','错误'];
  const at='第 '+num(number)+' 题的';
  const figures=pictures(q.figures,at+'题干图');
  const explanation_figures=pictures(q.explanation_figures,at+'解析图');
  const slotsByOption=q.option_figures===undefined?[]:q.option_figures;
  need(Array.isArray(slotsByOption)&&(!slotsByOption.length||slotsByOption.length===options.length),
   at+' option_figures 必须与 options 逐项对应，无图的选项请保留 []。');
  const option_figures=slotsByOption.map((items,i)=>pictures(items,at+'选项 '+String.fromCharCode(i+65)+' 的图'));
  if(!['填空题','简答题'].includes(qtype)){
   const filled=options.filter((v,i)=>v.trim()||option_figures[i]?.length);
   need(filled.length>=2&&(!option_figures.length||filled.length===options.length),at+'选项不完整，纯图片选项需提供对应图片。')
  }
  const blank_count=qtype==='填空题'?splitAnswers(correct_answer).length:0;
  const slots=qtype==='填空题'?(content.replace(mathTokens(),' ').match(/_{2,}|＿{2,}|[（(][\s　_＿]*[）)]/g)||[]).length:0;
  if(qtype==='填空题')need(blank_count&&blank_count<=80&&(!slots||slots===blank_count),'请检查填空题的空数。');
  need(!q.figure||!figures.length,at+'题干图请统一放入 figures，不要同时填写 figure。');
  // Preserve the exact legacy shape for duplicate detection, including re-imports using figures:[...].
  const figure=q.figure?pictures([q.figure],at+'题干图')[0]:figures.length===1?figures[0]:'';
  const item={number,qtype,score,scope:str(q.scope,256),tags:str(q.tags),description:str(q.description),content,correct_answer,
   explanation:str(q.explanation),options,figure,blank_count,is_multi:qtype==='多选题'};
  if(figures.length>1)item.figures=figures;
  if(option_figures.some(items=>items.length))item.option_figures=option_figures;
  if(explanation_figures.length)item.explanation_figures=explanation_figures;
  return item
 }
 async function install(data){
  need(data?.format==='tk.bank'&&data.version===1,'请选择 .json 手机题库或备份文件。');
  const name=label(data.name),qs=list(data.questions,10000).map(question);
  need(qs.length&&new Set(qs.map(q=>q.number)).size===qs.length,'题库为空或存在重复题号。');
  await checkPictures(qs);
  return transact(true,s=>{
   const material=JSON.stringify(qs);
   for(const bank of s.banks){
    const old=s.questions.filter(q=>q.subject_id===bank.id).map(({id,subject_id,...rest})=>rest);
    if(JSON.stringify(old)===material)return {id:bank.id,name:bank.name,count:qs.length,duplicate:true}
   }
   let title=name,n=2;
   while(s.banks.some(b=>b.name===title))title=name.slice(0,235)+' ('+(n++)+')';
   const id=s.next++;
   s.banks.push({id,name:title,group_id:1});
   for(const q of qs)s.questions.push({id:s.next++,subject_id:id,...q});
   return {id,name:title,count:qs.length}
  })
 }
 function packSession(data,id,created_at){
  const rows=list(data.data,10000).map(r=>({
   qid:num(r.qid??r.question?.id),done:!!r.done,marked:!!r.marked,isCorrect:!!r.isCorrect,manual:!!r.manual,
   draft:list(r.draft,80).map(x=>str(x)),userAns:str(r.userAns,200000),record:r.record?num(r.record):0,
   seconds:num(r.seconds??0,0)
  }));
  need(rows.length&&num(data.current_index,0)<rows.length);
  need(typeof created_at==='string'&&Number.isFinite(Date.parse(created_at+'Z')));
  return {id,name:str(data.name,4000),mode:label(data.mode),data:rows,created_at,current_index:data.current_index,
   is_complete:!!data.is_complete,correct_count:rows.filter(r=>r.done&&r.isCorrect).length,total_count:rows.length}
 }
 function validateBackup(bundle){
  need(bundle?.format==='tk.backup'&&bundle.version===1,'请选择题库练习导出的备份文件。');
  const raw=bundle.state,used=new Set(),s=fresh();
  function unique(id){need(!used.has(num(id)));used.add(id);return id}
  s.groups=list(raw.groups).map(g=>({id:unique(g.id),name:label(g.name)}));
  const groupIds=new Set(s.groups.map(g=>g.id));
  need(groupIds.has(1));
  s.banks=list(raw.banks).map(b=>{need(groupIds.has(b.group_id));return {id:unique(b.id),name:label(b.name),group_id:b.group_id}});
  const bankIds=new Set(s.banks.map(b=>b.id));
  s.questions=list(raw.questions).map(q=>{
   need(q.subject_id===0||bankIds.has(q.subject_id));
   return {id:unique(q.id),subject_id:q.subject_id,...question(q)}
  });
  const qs=new Map(s.questions.map(q=>[q.id,q]));
  s.results=list(raw.results,1000000).map(r=>{
   need(qs.get(r.qid)?.subject_id&&typeof r.right==='boolean');
   return {id:unique(r.id),qid:r.qid,right:r.right,removed:!!r.removed}
  });
  s.sessions=list(raw.sessions).map(x=>{
   const out=packSession(x,unique(x.id),x.created_at);
   for(const r of out.data)need(qs.has(r.qid));
   return out
  });
  s.next=num(raw.next);
  for(const id of used)need(id<s.next);
  return s
 }
 function prune(s){
  const retained=new Set(s.sessions.flatMap(x=>x.data.map(r=>r.qid)));
  s.questions=s.questions.filter(q=>q.subject_id||retained.has(q.id))
 }
 function route(s,path,method,data){
  const [url,search]=path.split('?'),[kind,key,act]=url.split('/'),id=+key;
  const find=(items,k=id)=>{const x=items.find(r=>r.id===k);need(x,'内容已变更，请返回首页重试。');return x};
  const questions=new Map(s.questions.map(q=>[q.id,q]));
  const active=s.questions.filter(q=>q.subject_id);
  const latest=new Map(),errors=new Map();
  for(const r of s.results){
   latest.set(r.qid,r);
   if(!r.right)errors.set(r.qid,(errors.get(r.qid)||0)+1)
  }
  const status=q=>{const r=latest.get(q.id);return !r?'new':r.right||r.removed?'right':'wrong'};
  if(method==='GET'){
   switch(kind){
    case 'groups':return s.groups.map(g=>({...g,subjects:s.banks.filter(b=>b.group_id===g.id).map(b=>({...b,question_count:active.filter(q=>q.subject_id===b.id).length}))}));
    case 'overview':return active.map(q=>({id:q.id,bank:q.subject_id,number:q.number,type:q.qtype,scope:q.scope,tags:q.tags,status:status(q)}));
    case 'sessions':{
     if(!key)return s.sessions.map(({data,...info})=>info);
     const x=find(s.sessions);
     return {...x,data:x.data.map(r=>{
      const question=questions.get(r.qid),grade=r.done?evaluate(question,r.userAns):{};
      return {...r,question,archived:!question.subject_id,correctAns:grade.correct_answer,parts:grade.display_parts,flags:grade.blank_results}
     })}
    }
    case 'questions':if(key)return find(s.questions);
     return {items:new URLSearchParams(search).get('ids').split(',').map(k=>questions.get(+k)).filter(Boolean)};
    case 'wrongbook':return active.filter(q=>status(q)==='wrong').map(q=>({...q,wrong_count:errors.get(q.id),subject_name:find(s.banks,q.subject_id).name})).sort((a,b)=>latest.get(b.id).id-latest.get(a.id).id);
   }
  }
  if(kind==='submit'){
   const q=questions.get(data.question_id),snap=data.snapshot;
   need(q&&q.content===snap.content&&q.correct_answer===snap.correct_answer,'题库已变更，请刷新页面。');
   const result=evaluate(q,data.user_answer);
   if(!q.subject_id)return {...result,archived:true};
   const record={id:s.next++,qid:q.id,right:result.is_correct};
   s.results.push(record);return {...result,record_id:record.id}
  }
  if(kind==='review'){
   const r=find(s.results,data.record_id);
   need(r.qid===data.question_id);
   r.right=data.is_correct;r.removed=false;return true
  }
  if(kind==='wrongbook'&&method==='DELETE'){
   const r=latest.get(id);if(r)r.removed=true;return true
  }
  if(act==='rename'&&['subjects','sessions','groups'].includes(kind)){
   find(kind==='subjects'?s.banks:s[kind]).name=label(data.name);return true
  }
  if(kind==='sessions'){
   if(key==='batch-delete'){
    s.sessions=s.sessions.filter(v=>!data.ids.includes(v.id));prune(s);return true
   }
   const old=key?find(s.sessions):null;
   const saved=packSession(data,old?old.id:s.next++,old?.created_at||new Date().toISOString().slice(0,-1));
   need(saved.data.every(r=>questions.has(r.qid)),'题库已变更，请返回首页。');
   s.sessions=s.sessions.filter(x=>x.id!==saved.id);s.sessions.unshift(saved);
   return {id:saved.id}
  }
  if(kind==='groups'&&method==='POST'){s.groups.push({id:s.next++,name:label(data.name)});return true}
  if(kind==='groups'&&id!==1&&method==='DELETE'){
   s.groups=s.groups.filter(g=>g.id!==id);
   for(const b of s.banks)if(b.group_id===id)b.group_id=1;
   return true
  }
  if(kind==='subjects'&&act==='move'){find(s.banks).group_id=find(s.groups,data.group_id).id;return true}
  if(kind==='subjects'&&method==='DELETE'){
   s.banks=s.banks.filter(b=>b.id!==id);
   for(const q of active)if(q.subject_id===id)q.subject_id=0;
   s.results=s.results.filter(r=>questions.get(r.qid).subject_id);
   for(const x of s.sessions)for(const row of x.data)if(!questions.get(row.qid).subject_id)row.record=0;
   prune(s);return true
  }
  throw Error('操作未完成，请刷新后重试。')
 }
 return {
  api:(path,method='GET',data)=>transact(method!=='GET',s=>route(s,path,method,data)),
  summary:()=>transact(false,s=>['groups','overview','sessions'].map(path=>route(s,path,'GET'))),
  backup:()=>transact(false,state=>({format:'tk.backup',version:1,created:new Date().toISOString(),state})),
  restore:async state=>{await checkPictures(state.questions);return transact(true,s=>Object.assign(s,state))},validateBackup,install
 }
})();
const api=libraryStore.api;

