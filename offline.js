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
     value=fn(state,store);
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
 function courseId(value){
  need(/^[a-z0-9_-]{1,80}$/i.test(str(value,80)),'学习包标识无效。');return value
 }
 function lesson(raw){
  const sections=list(raw.sections,12).map(pair=>{
   need(list(pair,2).length===2&&str(pair[1],6000).trim(),'知识点讲解格式不正确。');
   return [label(pair[0]),pair[1]]
  });
  need(sections.length,'知识点讲解不能为空。');
  const data={title:label(raw.title),sections};
  if(raw.refs?.length){
   data.course=courseId(raw.course);
   data.refs=list(raw.refs,16).map(ref=>{
    const pages=list(ref.pages,30).map(n=>num(n));need(pages.length);
    return {volume:courseId(ref.volume),label:label(ref.label),pages}
   })
  }
  return data
 }
 async function readCourse(id,pages=false){
  const db=await connect();
  return new Promise((resolve,reject)=>{
   const store=db.transaction('library','readonly').objectStore('library');
   const req=id?store.get((pages?'media:':'index:')+courseId(id)):store.getAllKeys();
   req.onsuccess=()=>resolve(id?req.result:req.result.filter(x=>typeof x==='string'&&x.startsWith('index:')).map(x=>x.slice(6)));
   req.onerror=()=>reject(Error('无法读取本机学习包。'))
  })
 }
 async function removeCourse(id){
  courseId(id);
  return transact(true,(s,store)=>{store.delete('index:'+id);store.delete('media:'+id)})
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
  if(q.lesson!==undefined)item.lesson=lesson(q.lesson);
  return item
 }
 // Compare the material that affects grading. A sequence number alone is never identity.
 function matchKey(q){
  const rule=q.qtype==='填空题'?['前两空顺序不限','分组不限序','顺序不限'].find(x=>q.description.includes(x)):'';
  return JSON.stringify([q.scope,q.qtype,q.content.trim(),q.options,q.correct_answer.trim(),rule,
   q.figure||'',q.figures||[],q.option_figures||[]])
 }
 function banksByContent(state,keyOf=matchKey){
  const byId=new Map(state.banks.map(b=>[b.id,{bank:b,items:[],index:new Map(),done:new Set()}]));
  const ids=new Map();
  for(const q of state.questions){
   const b=byId.get(q.subject_id);if(!b)continue;
   b.items.push(q);ids.set(q.id,b);
   const key=keyOf(q);
   if(!b.index.has(key))b.index.set(key,[]);
   b.index.get(key).push(q)
  }
  for(const r of state.results)ids.get(r.qid)?.done.add(r.qid);
  return [...byId.values()]
 }
 function matchBanks(from,to){
  const pairs=new Map();
  let ambiguous=0;
  const lhs=from.index.size<=to.index.size?from.index:to.index;
  for(const key of lhs.keys()){
   const a=from.index.get(key),b=to.index.get(key);
   if(!a||!b)continue;
   if(a.length===1&&b.length===1){pairs.set(a[0].id,b[0].id);continue}
   // Repeated stems require a unique source label on both sides.
   const labels=items=>{
    const m=new Map();
    for(const q of items)if(q.description)m.set(q.description,m.has(q.description)?null:q);
    return m
   };
   const left=labels(a),right=labels(b);
   for(const q of a){
    const t=right.get(q.description);
    if(t&&left.get(q.description)===q)pairs.set(q.id,t.id);
    else ambiguous++
   }
  }
  if(!pairs.size)return;
  let done=0,both=0;
  for(const [id,qid] of pairs)if(from.done.has(id)){done++;if(to.done.has(qid))both++}
  return {from,to,pairs,ambiguous,done,both}
 }
 function candidates(sources,targets){
  const rows=[];
  for(const a of sources)for(const b of targets){
   const row=matchBanks(a,b);
   if(row)rows.push(row)
  }
  return rows.sort((a,b)=>b.pairs.size-a.pairs.size||
   Number(b.from.bank.name===b.to.bank.name)-Number(a.from.bank.name===a.to.bank.name)||b.done-a.done)
 }
 function unchanged(s,prior){
  need(JSON.stringify(s)===JSON.stringify(prior),'预览后本机记录已变化，请重新选择文件。')
 }
 function sameBank(s,qs){
  const material=JSON.stringify(qs);
  for(const bank of s.banks){
   const old=s.questions.filter(q=>q.subject_id===bank.id).map(({id,subject_id,...rest})=>rest);
   if(JSON.stringify(old)===material)return {id:bank.id,name:bank.name,count:qs.length,duplicate:true}
  }
 }
 function updateBank(s,plan){
  const {from,to,pairs}=plan,id=from.bank.id;
  const known=new Map([...pairs].map(([old,num])=>[num,old]));
  const used=new Set(to.items.map(q=>q.number));
  const next=to.items.map(({id:num,subject_id,...q})=>({id:known.get(num)||s.next++,subject_id:id,...q}));
  // Never discard old-only questions or change the ids referenced by practice sessions.
  let spare=1;
  for(const q of from.items)if(!pairs.has(q.id)){
   let number=q.number;
   if(used.has(number)){while(used.has(spare))spare++;number=spare++}
   used.add(number);next.push({...q,number})
  }
  need(next.length<=10000,'合并后超过单个题库 10000 题的上限，请分开导入。');
  const at=s.questions.findIndex(q=>q.subject_id===id);
  s.questions=[...s.questions.slice(0,at),...next,...s.questions.slice(at).filter(q=>q.subject_id!==id)];
  validateBackup({format:'tk.backup',version:1,state:s});
  return {id,count:next.length,updated:true,added:to.items.length-pairs.size,retained:plan.done}
 }
 async function install(data,pick,media=null){
  const commit=fn=>transact(true,(s,store)=>{
   const value=fn(s);
   if(media){
    const id=courseId(media.index.id);
    store.put(media.index,'index:'+id);
    store.put(media.blob,'media:'+id)
   }
   return value
  });
  need(data?.format==='tk.bank'&&data.version===1,'请选择 .json 手机题库或备份文件。');
  const name=label(data.name),qs=list(data.questions,10000).map(question);
  need(qs.length&&new Set(qs.map(q=>q.number)).size===qs.length,'题库为空或存在重复题号。');
  await checkPictures(qs);
  if(pick){
   const prior=await transact(false,s=>s);
   const dup=sameBank(prior,qs);
   if(dup)return media?commit(s=>{unchanged(s,prior);return dup}):dup;
   const file=banksByContent({banks:[{id:1,name}],questions:qs.map(q=>({id:q.number,...q,subject_id:1})),results:[]});
   const rows=candidates(banksByContent(prior),file).filter(x=>!x.ambiguous);
   if(rows.length){
    const choice=await pick(rows);
    if(!choice)return;
    if(choice!=='new'){
     need(rows.includes(choice));
     return commit(s=>{unchanged(s,prior);return updateBank(s,choice)})
    }
   }
  }
  return commit(s=>{
   const duplicate=sameBank(s,qs);if(duplicate)return duplicate;
   let title=name,n=2;
   while(s.banks.some(b=>b.name===title))title=name.slice(0,235)+' ('+(n++)+')';
   const id=s.next++;
   s.banks.push({id,name:title,group_id:1});
   for(const q of qs)s.questions.push({id:s.next++,subject_id:id,...q});
   return {id,name:title,count:qs.length}
  })
 }
 // A backup's numeric ids only have meaning inside that file. Map both kinds of
 // references before appending any history, and deduplicate repeated imports.
 function attempts(state,map){
  const linked=new Map(),rows=[];
  const records=new Map(state.results.map(r=>[r.id,r.qid]));
  for(const x of state.sessions){
   const data=[];let at=0;
   for(const [i,r] of x.data.entries()){
    const qid=map.get(r.qid);
    if(!qid)continue;
    const record=records.get(r.record)===r.qid?r.record:0;
    // Two devices may have given different answers in the very same saved slot.
    // Treat that slot as a single attempt and use the chosen side for its answer.
    if(record)linked.set(record,JSON.stringify([x.created_at,x.mode,qid]));
    if(i<x.current_index)at++;
    data.push({...r,qid,record})
   }
   if(!data.length)continue;
   data[0].seconds=x.data[0].seconds;
   rows.push({...x,data,current_index:Math.min(at,data.length-1)})
  }
  const counts=new Map(),entries=[];
  for(const r of state.results){
   const qid=map.get(r.qid);if(!qid)continue;
   // Older records may survive deletion of their session. Use an occurrence
   // count for those, so repeated imports never multiply their wrong counts.
   const base=linked.get(r.id)||JSON.stringify([qid,r.right]);
   const n=(counts.get(base)||0)+1;counts.set(base,n);
   entries.push({key:base+'#'+n,r,qid})
  }
  return {rows,entries}
 }
 function sessionIdentity(x){
  return JSON.stringify([x.created_at,x.mode,x.data.map(r=>r.qid)])
 }
 function mergeRecords(s,backup,plan,preferFile){
  const {pairs,to,from}=plan;
  const existing=attempts(s,new Map([...pairs.values()].map(id=>[id,id])));
  const incoming=attempts(backup,pairs);
  const seen=new Map(existing.entries.map(t=>[t.key,t.r]));
  const ids=new Map(),added=[],latest=new Map();
  for(const {key,r,qid} of incoming.entries){
   let dest=seen.get(key);
   if(!dest){
    dest={...r,id:s.next++,qid};added.push(dest)
   }else if(preferFile){
    dest.right=r.right;dest.removed=r.removed
   }
   ids.set(r.id,dest.id);latest.set(qid,dest)
  }
  // Results have no timestamps. Their array order, not the numeric id,
  // determines the current status. Keep local status unless explicitly changed.
  if(preferFile){
   const last=new Set(latest.values());
   s.results=[...s.results.filter(r=>!last.has(r)),...added.filter(r=>!last.has(r)),...last]
  }else if(added.length)s.results=added.concat(s.results);
  const sessions=new Map(),targetIds=new Set(pairs.values());
  for(const x of s.sessions){
   const data=x.data.filter(r=>targetIds.has(r.qid));
   if(!data.length)continue;
   const key=sessionIdentity({...x,data});
   if(!sessions.has(key))sessions.set(key,x)
  }
  let imported=0,extended=0;
  for(const x of incoming.rows){
   const key=sessionIdentity(x);
   const data=x.data.map(r=>({...r,record:ids.get(r.record)||0}));
   const prior=sessions.get(key);
   if(prior){
    // Compare just the selected bank, preserving any other part of a mixed session.
    const mixed=prior.data.length!==data.length;
    let changed=false,slot=0;
    const full=prior.data.map((local,i)=>{
     if(!targetIds.has(local.qid))return local;
     const file=data[slot++];
     const choose=file.done&&!local.done || file.done===local.done&&
      (preferFile||!local.done&&!local.draft.some(Boolean)&&file.draft.some(Boolean));
     const row={...(choose?file:local),marked:file.marked||local.marked,seconds:mixed&&i?local.seconds:Math.max(file.seconds,local.seconds)};
     if(JSON.stringify(row)!==JSON.stringify(local))changed=true;
     return row
    });
    if(changed||preferFile||x.is_complete&&!prior.is_complete){
     const advance=!mixed&&(preferFile||x.data.filter(r=>r.done).length>prior.data.filter(r=>r.done).length);
     const current_index=advance?x.current_index:prior.current_index;
     const copy=packSession({...prior,data:full,current_index,is_complete:prior.is_complete||(!mixed&&x.is_complete)},prior.id,prior.created_at);
     if(JSON.stringify(prior)!==JSON.stringify(copy)){Object.assign(prior,copy);extended++}
    }
    continue
   }
   let name=x.name;
   if(name.startsWith(from.bank.name+' · '))name=(to.bank.name+name.slice(from.bank.name.length)).slice(0,4000);
   const item=packSession({...x,name,data},s.next++,x.created_at);
   s.sessions.push(item);sessions.set(key,item);imported++
  }
  if(imported)s.sessions.sort((a,b)=>Date.parse(b.created_at+'Z')-Date.parse(a.created_at+'Z'));
  validateBackup({format:'tk.backup',version:1,state:s});
  return {id:to.bank.id,added:added.length,imported,extended,matched:pairs.size}
 }
 async function applyMerge(prior,backup,plans,pick,allowRestore){
  const choice=await pick(plans);
  if(!choice)return;
  if(choice==='restore')return allowRestore?'restore':undefined;
  need(plans.includes(choice.plan));
  return transact(true,s=>{
   unchanged(s,prior);
   return mergeRecords(s,backup,choice.plan,choice.preferFile===true)
  })
 }
 async function mergeBackup(backup,pick){
  const prior=await transact(false,s=>s);
  const plans=candidates(banksByContent(backup),banksByContent(prior));
  return applyMerge(prior,backup,plans,pick,true)
 }
 // A progress transfer carries no question material. Use the file merge's exact
 // identity rules, including the source label needed to disambiguate repeats.
 async function progressKeys(questions){
  need(globalThis.crypto?.subtle,'当前浏览器不支持生成题目标识，请用 HTTPS 地址打开题库。');
  const encoder=new TextEncoder(),rows=[];
  async function digest(text){
   const bytes=await crypto.subtle.digest('SHA-256',encoder.encode(text));
   return btoa(String.fromCharCode(...new Uint8Array(bytes,0,16))).slice(0,22)
  }
  // Limit outstanding work to one question. A single image can be several MB.
  for(const q of questions){
   const key=await digest(matchKey(q));
   const description=q.description?await digest(JSON.stringify(q.description)):'';
   rows.push({id:q.id,subject_id:q.subject_id,key,description})
  }
  return rows
 }
 async function exportProgress(bankId){
  const state=await transact(false,s=>s),bank=state.banks.find(b=>b.id===bankId);
  need(bank,'找不到这个题库，请刷新后重试。');
  const questions=state.questions.filter(q=>q.subject_id===bank.id);
  const ids=new Map(questions.map(q=>[q.id,q.id]));
  // Restrict mixed sessions to this bank while keeping the cursor and timer.
  const {rows,entries}=attempts(state,ids);
  need(rows.length||entries.length,'这个题库还没有可转移的作答或答卷。');
  need(questions.length<=10000&&rows.reduce((n,x)=>n+x.data.length,0)<=1000000,'记录过多，请改用文件备份。');
  return {
   format:'tk.progress',version:1,bank:{id:bank.id,name:bank.name},
   questions:(await progressKeys(questions)).map(q=>[q.id,q.key,q.description]),
   results:entries.map(({r})=>[r.id,r.qid,(r.right?1:0)|(r.removed?2:0)]),
   sessions:rows.map(x=>[x.id,x.name,x.mode,x.created_at,x.current_index,x.is_complete?1:0,
    x.data.map(r=>[r.qid,(r.done?1:0)|(r.marked?2:0)|(r.isCorrect?4:0)|(r.manual?8:0),
     r.draft,r.userAns,r.record,r.seconds])])
  }
 }
 function readProgress(bundle){
  const used=new Set([1]),qids=new Set(),records=new Map();
  const unique=id=>{need(!used.has(num(id)));used.add(id);return id};
  const tuple=(values,n)=>{need(list(values,n).length===n);return values};
  const flags=(value,max)=>{need(num(value,0)<=max);return value};
  const digest=value=>{need(/^[a-zA-Z0-9+/]{21}[AQgw]$/.test(str(value,22)));return value};
  const bank={id:unique(bundle.bank?.id),name:label(bundle.bank.name)};
  const questions=list(bundle.questions,10000).map(v=>{
   const [id,key,desc]=tuple(v,3);
   qids.add(unique(id));
   return {id,subject_id:bank.id,key:digest(key),description:desc===''?'':digest(desc)}
  });
  const results=list(bundle.results,1000000).map(v=>{
   const [id,qid,bits]=tuple(v,3);
   need(qids.has(qid));flags(bits,3);records.set(unique(id),qid);
   return {id,qid,right:!!(bits&1),removed:!!(bits&2)}
  });
  let slots=0;
  const sessions=list(bundle.sessions).map(v=>{
   const [id,name,mode,created_at,current_index,complete,rows]=tuple(v,7);
   str(created_at,64);flags(complete,1);list(rows,10000);
   slots+=rows.length;need(slots<=1000000);
   const data=rows.map(row=>{
    const [qid,bits,draft,userAns,record,seconds]=tuple(row,6);
    flags(bits,15);need(qids.has(qid));
    need(record===0||((bits&1)&&records.get(record)===qid));
    return {qid,done:bits&1,marked:bits&2,isCorrect:bits&4,manual:bits&8,
     draft,userAns,record,seconds:num(seconds,0)}
   });
   return packSession({name,mode,current_index,is_complete:complete,data},unique(id),created_at)
  });
  need(questions.length&&(results.length||sessions.length));
  return {banks:[bank],questions,results,sessions}
 }
 async function mergeProgress(bundle,pick){
  need(bundle?.format==='tk.progress'&&bundle.version===1,'请粘贴题库生成的进度码。');
  let backup;
  try{backup=readProgress(bundle)}catch{throw Error('进度码不完整或内容异常，请重新复制。')}
  const prior=await transact(false,s=>s);
  const questions=await progressKeys(prior.questions.filter(q=>q.subject_id));
  const byDigest=state=>banksByContent(state,q=>q.key);
  const plans=candidates(byDigest(backup),byDigest({...prior,questions}));
  for(const row of plans)row.unmatchedDone=row.from.done.size-row.done;
  return applyMerge(prior,backup,plans,pick,false)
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
  readCourse,removeCourse,exportProgress,mergeProgress,
  api:(path,method='GET',data)=>transact(method!=='GET',s=>route(s,path,method,data)),
  summary:()=>transact(false,s=>['groups','overview','sessions'].map(path=>route(s,path,'GET'))),
  backup:()=>transact(false,state=>({format:'tk.backup',version:1,created:new Date().toISOString(),state})),
  restore:async state=>{await checkPictures(state.questions);return transact(true,s=>Object.assign(s,state))},validateBackup,install,mergeBackup
 }
})();
const api=libraryStore.api;

