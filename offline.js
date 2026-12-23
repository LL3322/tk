'use strict';
// Blanks inside math delimiters belong to the formula, not the response fields.
const mathTokens=()=>/\\\(([\s\S]*?)\\\)|\\\[([\s\S]*?)\\\]|\$\$([\s\S]+?)\$\$|\$([^\n$]+?)\$/g;
// Page labels are independent of the physical addresses used by the ZIP, notes and bookmarks.
function validPagination(value,length=5000){
 const {first,last,contents}=value||{};
 return Number.isSafeInteger(first)&&Number.isSafeInteger(last)&&first>=1&&last>=first&&last<=length&&
  (contents===undefined||Number.isSafeInteger(contents)&&contents>0&&contents<first)
}
function volumeTitle(v,range){
 return range?v.title.replace(/[（(]PDF\s*页码[）)]$/i,''):v.title
}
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
 async function transact(write,fn,keys=[],withBooks=false){
  const db=await connect();
  return new Promise((resolve,reject)=>{
   const tx=db.transaction('library',write?'readwrite':'readonly'),store=tx.objectStore('library');
   const extra=keys.map(key=>store.get(key));
   // Read the small indexes in the same snapshot as the banks. Never enumerate media blobs.
   const books=withBooks&&store.getAll(IDBKeyRange.bound('index:','index:\uffff'));
   const req=store.get('v1');
   let value;
   req.onsuccess=()=>{
    try{
     const state=req.result||fresh();
     // Recover self-assessment labels lost on import by an older offline shell.
     // The first normal write persists them along with the existing question IDs.
     for(const q of state.questions)if(q.self_grade===undefined&&labeledSelfGrade(q))q.self_grade=true;
     value=fn(state,store,extra.map(r=>r.result),books?books.result:[]);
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
 function mastery(){
  const n=Number(localStorage.getItem('tk.mastery'));
  return [1,2,3].includes(n)?n:2
 }
 function checksOf(value){
  return list(value,80).map(v=>{need(typeof v==='boolean');return v})
 }
 function rowExtras(r){
  const out={};
  if(r.awaitingReview===true&&!r.done)out.awaitingReview=true;
  if(r.copies!=null){
   out.copies=num(r.copies,2);
   if(r.sources!=null)out.sources=list(r.sources,24).map(v=>str(v,512))
  }
  if(r.order!=null){
   const order=list(r.order,15).map(i=>num(i,0));
   need(order.every(i=>i<order.length)&&new Set(order).size===order.length,'选项顺序无效。');
   out.order=order
  }
  if(r.checks!=null)out.checks=checksOf(r.checks);
  if(r.spentMs!=null)out.spentMs=num(r.spentMs,0);
  if(r.revealedCount!=null){
   need(num(r.revealedCount,0)<=80);
   out.revealedCount=r.revealedCount
  }
  return out
 }
 function resultExtras(r){
  const out={at:num(r.at??0,0),seconds:num(r.seconds??0,0)};
  need(out.at<=8640000000000000);
  if(r.uid!=null)out.uid=label(r.uid);
  if(r.examId!=null)out.examId=label(r.examId);
  if(r.checks!=null)out.checks=checksOf(r.checks);
  if(r.historyOnly===true)out.historyOnly=true;
  return out
 }
 function newResult(s,qid,right,data,extra={}){
  need(typeof right==='boolean','未取得有效判分，本题没有计入成绩。请刷新后重试。');
  // A copied result remains identifiable even after its session was deleted.
  const uid=crypto.randomUUID?.()||Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
  const record={id:s.next++,qid,right,removed:false,...resultExtras({
   uid,at:Date.now(),seconds:data.seconds,checks:data.checks,...extra
  })};
  s.results.push(record);
  return record
 }
 // A manual removal ends this round of review without turning it into a correct answer.
 // Other-device history contributes to statistics, but not to the selected streak.
 function learningState(results){
  const byId=new Map(),goal=mastery();
  for(const r of results){
   let v=byId.get(r.qid);
   if(!v){
    v={status:'new',correct:false,streak:0,wrong_count:0,attempts:0,at:0,last:0};
    byId.set(r.qid,v)
   }
   v.attempts++;
   if(!r.right)v.wrong_count++;
   if(r.historyOnly)continue;
   v.last=r.id;v.at=r.at||0;v.correct=r.right;
   v.streak=r.right?(v.status==='removed'?1:v.streak+1):0;
   v.status=r.removed?'removed':!r.right||v.status==='wrong'&&v.streak<goal?'wrong':'right'
  }
  return byId
 }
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
  for(const q of qs.flatMap(q=>[q,q.previous_version,q.review_previous].filter(Boolean))){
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
  if(raw.course!==undefined)data.course=courseId(raw.course);
  if(raw.refs?.length){
   need(data.course,'原页索引缺少课程标识。');
   data.refs=list(raw.refs,16).map(ref=>{
    const pages=list(ref.pages,30).map(n=>num(n));need(pages.length);
    const out={volume:courseId(ref.volume),label:label(ref.label),pages};
    if(ref.pagination!==undefined){
     need(validPagination(ref.pagination),'教材印刷页码范围无效。');
     const {first,last,contents}=ref.pagination;
     out.pagination={first,last,...(contents?{contents}:{})}
    }
    return out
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
 function bookRange(v,id,items){
  if(v.offset!==0||v.id!=='book')return;
  if(validPagination(v.pagination,v.pages.length))return v.pagination;
  // A new bank can supply the mapping for a book installed from an older ZIP.
  for(const q of items){
   if(!q.subject_id||q.lesson?.course!==id)continue;
   const source=q.lesson.refs?.find(r=>r.volume===v.id&&validPagination(r.pagination,v.pages.length));
   if(source)return source.pagination
  }
  // Legacy scans explicitly marked as PDF-numbered. Use only an unambiguous
  // contents / chapter one / final references sequence. Leave slide decks alone.
  if(!/PDF\s*页码/i.test(v.title)||!v.toc?.length)return;
  const contents=v.toc.find(([,t])=>t.trim()==='目录')?.[0];
  const first=v.toc.find(([,t])=>chapterHeading(t)?.number===1)?.[0];
  const [last,title]=v.toc.at(-1);
  const range={first,last,contents};
  if(contents&&title.trim()==='参考文献'&&validPagination(range,v.pages.length))return range
 }
 function courseInfo(index,items){
  const {id,volumes}=index;
  const book=volumes.find(v=>v.id==='book');
  const pagination=book&&bookRange(book,id,items);
  return {id,title:volumeTitle(volumes[0],volumes[0]===book&&pagination),volumes:volumes.length,available:true,
   ...(pagination?{pagination}:{}),
   pages:volumes.reduce((n,v)=>n+v.pages.length,0)}
 }
 // Older banks cite printed pages. The local course TOC uses physical pages.
 // Only the main textbook is eligible, never a chapter number on a slide deck.
 const bookLabel=/教材|课本|教科书|textbook/i;
 const slideLabel=/课件|幻灯片|讲义|slides?|ppt/i;
 function chapterHeading(text){
  const m=/^第\s*([\d０-９]+|[零〇一二三四五六七八九十百]+)\s*章[\s、.．:：-]*(.*)$/u.exec(text.trim());
  if(!m)return;
  let number=Number(m[1].normalize('NFKC'));
  if(Number.isNaN(number)){
   let digit=0;
   number=0;
   for(const ch of m[1]){
    if(ch==='十'||ch==='百'){
     number+=(digit||1)*(ch==='十'?10:100);digit=0
    }else digit=Math.max(0,'零一二三四五六七八九'.indexOf(ch))
   }
   number+=digit
  }
  if(Number.isSafeInteger(number)&&number>0)return {number,title:m[2].trim()}
 }
 function chapterIndex({volumes}){
  const v=volumes.find(v=>v.id==='book')||volumes[0];
  if(!v||!Array.isArray(v.toc)||slideLabel.test(v.id+' '+v.title)&&!bookLabel.test(v.title))return;
  const pages=new Array(v.pages.length+1);
  let current;
  for(const [start,text] of [...v.toc].sort((a,b)=>a[0]-b[0])){
   const heading=chapterHeading(text);
   if(!heading&&!/^(附录|参考文献|索引|后记|appendix|references|index)/i.test(text.trim()))continue;
   if(current)pages.fill(current.chapter,current.start,start);
   current=heading?{chapter:heading,start}:null
  }
  if(current)pages.fill(current.chapter,current.start);
  return {id:v.id,offset:v.offset,pages}
 }
 function chapterInfo(q,books){
  const course=q.lesson?.course;
  if(q.chapter)return {course,chapter:q.chapter};
  const book=books.get(course);
  let hasBookRefs=false;
  for(const ref of q.lesson?.refs||[]){
   if(slideLabel.test(ref.label))continue;
   if(ref.volume==='book'||bookLabel.test(ref.label)||ref.volume===book?.id)hasBookRefs=true;
   if(ref.volume!==book?.id)continue;
   for(const page of ref.pages){
    const chapter=book.pages[page+book.offset];
    if(chapter)return {course,chapter,chapterFromPage:true}
   }
  }
  return {course,hasBookRefs}
 }
 function bankCourses(items,books){
  const ids=new Set(items.map(q=>q.lesson?.course).filter(Boolean));
  return Array.from(ids,id=>books.find(b=>b.id===id)||{id,title:id,available:false,volumes:0,pages:0})
 }
 const courseKeys=id=>['index:'+courseId(id),'media:'+id];
 function storeCourse(s,store,media){
  const {index,blob}=media;
  const [indexKey,mediaKey]=courseKeys(index.id);
  const limits=new Map(index.volumes.map(v=>[v.id,v.pages.length-v.offset]));
  for(const q of s.questions){
   if(!q.subject_id||q.lesson?.course!==index.id)continue;
   for(const ref of q.lesson.refs||[]){
    need(ref.pages.every(p=>p<=limits.get(ref.volume)),'该学习包缺少已关联题库引用的原页。请使用配套版本。')
   }
  }
  store.put(index,indexKey);
  store.put(blob,mediaKey)
 }
 async function installCourse(media){
  const id=courseId(media.index.id);
  const install=(s,store)=>storeCourse(s,store,media);
  // The ZIP's bank is never installed via this path. Existing progress and selection stay in place.
  if(await readCourse(id))return protectedChange('更新教材',install,courseKeys(id));
  return transact(true,(s,store,[index])=>{
   need(!index,'其他页面刚刚导入了同一课程，请刷新后再更新教材。');
   return install(s,store)
  },['index:'+id])
 }
 function removeCourse(id,linked=[]){
  const keys=courseKeys(id);
  return protectedChange('删除教材',(s,store,loadProfile,local,[index])=>{
   need(index,'该教材已移除，请刷新页面。');
   need(!s.questions.some(q=>q.subject_id&&q.lesson?.course===id&&!linked.includes(q.subject_id)),
    '有新的题库关联了这套教材，请刷新页面后再删除。');
   keys.forEach(key=>store.delete(key))
  },keys)
 }
 const slotCount=s=>(s.replace(mathTokens(),' ').match(/_{2,}|＿{2,}|[（(][\s　_＿]*[）)]/g)||[]).length;
 function optionReasons(q,value){
  const msg='第 '+q.number+' 题的逐项解析须按原顺序为每个选项填写一条理由，每条最多 6000 字。';
  // A self-graded problem may contain alternatives in the stem, without a choice key.
  const keyed=['单选题','多选题','判断题'].includes(q.qtype);
  need(Array.isArray(value)&&value.length>=2&&value.length<=15&&(!keyed||value.length===q.options.length)&&
   value.every(s=>typeof s==='string'&&s.trim()&&s.length<=6000),msg);
  return value.slice()
 }
 function question(q){
  const {number,qtype,content,correct_answer,score=0}=q;
  need(['单选题','多选题','填空题','简答题','分析题','判断题'].includes(qtype),'不支持此题型。');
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
  if(!['填空题','简答题','分析题'].includes(qtype)){
   const filled=options.filter((v,i)=>v.trim()||option_figures[i]?.length);
   need(filled.length>=2&&(!option_figures.length||filled.length===options.length),at+'选项不完整，纯图片选项需提供对应图片。')
  }
  const blank_count=qtype==='填空题'?splitAnswers(correct_answer).length:0;
  const slots=qtype==='填空题'?slotCount(content):0;
  if(qtype==='填空题')need(blank_count&&blank_count<=80&&(!slots||slots===blank_count),'请检查填空题的空数。');
  need(!q.figure||!figures.length,at+'题干图请统一放入 figures，不要同时填写 figure。');
  // Preserve the exact legacy shape for duplicate detection, including re-imports using figures:[...].
  const figure=q.figure?pictures([q.figure],at+'题干图')[0]:figures.length===1?figures[0]:'';
  const item={number,qtype,score,scope:str(q.scope,256),tags:str(q.tags),description:str(q.description),content,correct_answer,
   explanation:str(q.explanation),options,figure,blank_count,is_multi:qtype==='多选题'};
  if(q.self_grade!==undefined){
   need(typeof q.self_grade==='boolean'&&(!q.self_grade||['单选题','多选题','判断题'].includes(qtype)),at+'选项自评设置无效。');
  }
  if(q.self_grade||labeledSelfGrade(item))item.self_grade=true;
  // Keep migration metadata separate from the displayed and graded fields.
  if(q.blank_groups!==undefined){
   need(qtype==='填空题',at+'换序组仅用于填空题。');
   item.blank_groups=blankGroups(q,blank_count)
  }
  if(q.paper!==undefined){
   const p=q.paper;
   need(p&&item.scope&&Number.isInteger(p.total)&&p.total>0&&p.total<=10000&&
    Number.isInteger(p.number)&&p.number>=1&&p.number<=p.total&&
    ['verified','partial','substitute'].includes(p.status??'verified'),at+'原卷题号、总题数或收录状态有误。');
   item.paper={number:p.number,total:p.total,status:p.status??'verified',note:str(p.note,500)}
  }
  if(q.original_scope!==undefined)item.original_scope=str(q.original_scope,256);
  // Exact previous edition of an item with a corrected prompt or format.
  // Never use an ordinal by itself to transfer progress.
  for(const field of ['previous_version','review_previous']){
   const old=q[field];
   if(old===undefined)continue;
   if(field==='review_previous')need(item.self_grade&&q.previous_version&&old?.qtype==='分析题',at+'自评题的旧题型有误。');
   need(old&&typeof old==='object'&&!Array.isArray(old)&&old.previous_version===undefined&&old.review_previous===undefined&&
    old.original_scope===undefined&&old.original_answer===undefined&&old.scope===item.scope&&
    old.description?.split(' · ')[0]===item.description.split(' · ')[0],at+'上一版题目来源不一致。');
   item[field]=question(old)
  }
  if(qtype==='简答题'&&q.original_answer!==undefined){
   need(str(q.original_answer).trim(),at+'原参考答案不能为空。');
   item.original_answer=q.original_answer;
   if(q.original_content!==undefined){
    need(str(q.original_content).trim(),at+'原题干不能为空。');
    item.original_content=q.original_content
   }
  }
  if(figures.length>1)item.figures=figures;
  if(option_figures.some(items=>items.length))item.option_figures=option_figures;
  if(explanation_figures.length)item.explanation_figures=explanation_figures;
  // Formatted answers refer to offsets in the original text, never to HTML.
  if(qtype==='简答题'&&q.answer_layout!==undefined){
   let offset=0,images=0;
   const msg=at+'答案排版与文字或配图不一致。';
   item.answer_layout=list(q.answer_layout,2048).map(entry=>{
    need(Array.isArray(entry)&&entry.length===2,msg);
    const [end,style]=entry;
    if(style==='right'||style==='below'){
     need(end===offset,msg);images++
    }else{
     need(['text','bold','italic','sub','sup'].includes(style)&&Number.isSafeInteger(end)&&end>offset&&end<=correct_answer.length,msg);
     offset=end
    }
    return [end,style]
   });
   need(offset===correct_answer.length&&images===explanation_figures.length,msg)
  }
  if(q.points!==undefined)item.points=list(q.points,80).map(v=>{
   need(str(v).trim(),at+'每个得分点都应为非空文字。');
   return v
  });
  if(q.lesson!==undefined)item.lesson=lesson(q.lesson);
  if(q.chapter!==undefined){
   const c=q.chapter;
   need(Number.isSafeInteger(c?.number)&&c.number>0&&typeof c.title==='string'&&c.title.trim()&&c.title.length<=256,
    at+'教材章节应包含正整数章号和章名。');
   item.chapter={number:c.number,title:c.title.trim()}
  }
  if(q.practice_group!==undefined){
   need(typeof q.practice_group==='string'&&q.practice_group.trim()&&q.practice_group.length<=128,at+'练习分组应为非空短文本。');
   item.practice_group=q.practice_group.trim()
  }
  if(q.option_explanations!==undefined)item.option_explanations=optionReasons(item,q.option_explanations);
  return item
 }
 // Imported fields remain the identity for updates, duplicates and progress transfers.
 // Only the views and the grader read these local corrections.
 function effective(q){
  if(!q?.localEdits)return q;
  const item={...q,...q.localEdits};
  if(q.localEdits.correct_answer!==undefined)delete item.answer_layout;
  if(q.localEdits.lesson)item.lesson={...q.lesson,...q.localEdits.lesson};
  return item
 }
 const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 function setEdits(base,changes){
  need(changes&&typeof changes==='object'&&!Array.isArray(changes),'没有收到有效的修改。');
  const patch={};
  for(const [field,value] of Object.entries(changes)){
   need(['content','options','correct_answer','explanation','option_explanations','points','lesson'].includes(field),'不能修改题号、题型、配图或资料索引。');
   if(equal(value,base[field]))continue;
   if(field==='options'){
    need(Array.isArray(value)&&value.length===base.options.length,'请保留原选项的数量和顺序。');
    patch.options=value.map((s,i)=>{
     need(typeof s==='string'&&s.length<=80000&&
      (!!s.trim()===!!base.options[i].trim()||base.option_figures?.[i]?.length),'请检查选项 '+String.fromCharCode(65+i)+' 的文字。');
     return s
    })
   }else if(field==='option_explanations'){
    patch.option_explanations=optionReasons(base,value)
   }else if(field==='points'){
    need(base.points?.length&&Array.isArray(value)&&value.length===base.points.length,'请保留原有得分点数量。');
    patch.points=value.map(v=>{need(str(v).trim(),'得分点不能为空。');return v})
   }else if(field==='lesson'){
    need(base.lesson&&value?.sections?.length===base.lesson.sections.length,'请保留知识点讲解的段落。');
    const updated=lesson({title:value.title,sections:value.sections});
    if(!equal(updated,{title:base.lesson.title,sections:base.lesson.sections}))patch.lesson=updated
   }else{
    need(typeof value==='string'&&value.length<=80000,'每项最多可输入 80000 个字符。');
    need(field==='explanation'||value.trim(),field==='content'?'请填写题干。':'请填写参考答案。');
    patch[field]=value
   }
  }
  const q={...base,...patch};
  if(q.blank_count){
   const parts=splitAnswers(q.correct_answer);
   need(parts.length===base.blank_count&&parts.every(s=>synonyms(s).some(t=>canonical(t))),'请为原题的每一空填写有效答案。');
   const count=slotCount(q.content);
   need(count===base.blank_count||!count&&!slotCount(base.content),'题干应保留 '+base.blank_count+' 个空，请用 ____ 标出。')
  }else if(!isSubjective(q)&&!isSelfGradedChoice(base)&&(patch.options||patch.correct_answer!==undefined)){
   const key=choiceKey(patch.correct_answer??base.correct_answer,patch.correct_answer!==undefined?q.options:base.options,q.qtype);
   need(validChoiceLetters(q,key),'请选择有效的正确选项。');
   // Some files use the complete option text as their key, which may itself be corrected.
   if(choiceKey(base.correct_answer,q.options,q.qtype)===key)delete patch.correct_answer;
   else patch.correct_answer=key
  }
  if(Object.keys(patch).length)base.localEdits=patch;
  else delete base.localEdits;
  return effective(base)
 }
 function samePrompt(q,snap){
  return q&&q.content===snap?.content&&q.correct_answer===snap.correct_answer&&equal(q.options,snap.options)&&
   isSelfGradedChoice(q)===isSelfGradedChoice(snap)
 }
 // These group numbers live only for one overview. Never use them to match
 // backups or update a bank. Images are interned by exact content, not size.
 function practiceGroups(){
  const keys=new Map(),images=new Map(),aliases=new Map(),parents=new Map();
  const intern=(map,key)=>{if(!map.has(key))map.set(key,map.size+1);return map.get(key)};
  const imageIds=items=>(items||[]).map(data=>intern(images,data));
  // Fold layout, preserving signs, exponents, case and separate numbers.
  const text=s=>s.normalize('NFC').trim().replace(/[！-～]/g,c=>String.fromCharCode(c.charCodeAt(0)-65248))
   .replace(/\s+/g,' ').replace(/∶/g,':').replace(/△(?=[A-Za-z])/g,'Δ')
   .replace(/([A-Za-z])([₀-₉]+)/g,(_,c,n)=>c+n.normalize('NFKC'))
   .replace(/ *([\u3400-\u9fff,、?:;()。]) */g,'$1')
   .replace(/(\d) +(?=[A-Za-zμΩ℃%])/g,'$1').replace(/G-M(?=计数管)/g,'GM');
  // Ignore punctuation between Chinese words in prompts only.
  const prompt=s=>text(s).replace(/([\u3400-\u9fff])[,、](?=[\u3400-\u9fff])/g,'$1');
  function resolve(id){
   let root=id;
   while(parents.has(root))root=parents.get(root);
   if(id!==root)parents.set(id,root);
   return root
  }
  function group(q){
   let stem=prompt(q.content).replace(/[。?]$/,'').trim(),key=text(q.correct_answer),options=[],rule='';
   if(q.qtype==='填空题'){
    rule=blankRuleKey(q)||'';
    stem=stem.replace(/_{2,}|\(_*\)/g,'____').replace(/ *____ */g,'____').replace(/:(?=____)/g,'');
    key=splitAnswers(q.correct_answer).map(a=>synonyms(a).map(text).sort());
    if(rule==='顺序不限'){
     key.sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
     for(const labels of [key.map((_,i)=>i+1),key.map((_,i)=>String.fromCharCode(65+i))])
      if(labels.every(v=>stem.includes('('+v+')____')))for(const v of labels)stem=stem.replace('('+v+')____','____');
     stem=stem.replace(/____(?:和|及|、|,)(?=____)/g,'____、')
    }
   }else if(q.options.length){
    stem=stem.replace(/(?:[。?,:_]|\(_*\))+$/,'').trim();
    const self=isSelfGradedChoice(q),letters=self?'':choiceKey(q.correct_answer,q.options,q.qtype);
    if(self)rule='self_grade';
    const valid=/^[A-O]+$/.test(letters)&&[...letters].every(c=>c.charCodeAt(0)-65<q.options.length);
    const bodies=q.options.map((v,i)=>{
     const label=String.fromCharCode(65+i);
     const raw=text(v);
     return raw[0]===label?raw.replace(/^[A-O][.、]\s*/,''):raw
    });
    options=bodies.map((body,i)=>JSON.stringify([body,imageIds(q.option_figures?.[i]),valid&&letters.includes(String.fromCharCode(65+i))]));
    if(valid){
     key='';
     // A chemical formula can resemble a reference to other options. Mask
     // known notations only for this check, never for comparison or grading.
     const mask=s=>s.replace(/NaI\(Tl\)|HPGe|GM(?=计数管)|CH4/g,'#');
     if(canShuffleChoices(q)||canShuffleChoices({...q,content:mask(stem),options:bodies.map(mask),correct_answer:letters}))options.sort()
    }
   }else if(q.qtype==='简答题')stem=stem.replace(/^何谓/,'什么是');
   const figures=imageIds(q.figures||(q.figure?[q.figure]:[]));
   const id=intern(keys,JSON.stringify([q.qtype,stem,figures,options,key,rule]));
   // Explicit equivalences belong to one imported bank. Local changes to
   // the exercise invalidate its label. Always retain the exact-match links.
   if(q.practice_group&&!['content','options','correct_answer','points'].some(k=>q.localEdits?.[k]!==undefined)){
    const alias=JSON.stringify([q.subject_id,q.practice_group,q.qtype,rule,q.blank_count,options.length,figures,
     (q.option_figures||[]).map(imageIds).map(ids=>JSON.stringify(ids)).sort()]);
    if(!aliases.has(alias))aliases.set(alias,id);
    else{
     const a=resolve(aliases.get(alias)),b=resolve(id);
     if(a!==b)parents.set(Math.max(a,b),Math.min(a,b))
    }
   }
   return id
  }
  group.resolve=resolve;
  return group
 }
 // Compare the material that affects grading. A sequence number alone is never identity.
 function matchKey(q){
  if(q.previous_version)return matchKey(q.previous_version);
  const rule=isSelfGradedChoice(q)?'self_grade':blankRuleKey(q);
  // A revised short answer can explicitly retain the first edition's identity.
  // Bank updates, backups and progress codes must use the same identity.
  const revised=q.qtype==='简答题'&&q.original_answer!==undefined;
  const content=revised?(q.original_content??q.content):q.content;
  const answer=revised?q.original_answer:q.correct_answer;
  return JSON.stringify([q.original_scope??q.scope,q.qtype,content.trim(),q.options,answer.trim(),rule,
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
 // Some packs also print the exact page list in the last lesson section.
 // Compare the prose separately only when that line can be recreated from refs.
 function lessonWithoutPages(lesson){
  if(!lesson?.refs)return lesson;
  const {refs,sections,...rest}=lesson;
  const pages=refs.map(r=>r.label+' '+r.pages.join('、')).join('　');
  return {...rest,sections:sections.map(([title,text])=>[title,text===pages?'':text])}
 }
 function matchBanks(from,to,updating){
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
  // Chapter labels, practice groups, choice notes and references can be added to a
  // bank with repeated stems. Still require all other fields and order to match.
  if(updating&&ambiguous&&from.items.length===to.items.length){
   const basis=({id,subject_id,localEdits,chapter,practice_group,option_explanations,...q})=>{
    if(q.lesson)q.lesson=lessonWithoutPages(q.lesson);
    return q
   };
   if(from.items.every((q,i)=>equal(basis(q),basis(to.items[i])))){
    from.items.forEach((q,i)=>pairs.set(q.id,to.items[i].id));
    ambiguous=0
   }
  }
  if(!pairs.size)return;
  let done=0,both=0;
  for(const [id,qid] of pairs)if(from.done.has(id)){done++;if(to.done.has(qid))both++}
  return {from,to,pairs,ambiguous,done,both}
 }
 function candidates(sources,targets,updating=false){
  const rows=[];
  for(const a of sources)for(const b of targets){
   const row=matchBanks(a,b,updating);
   if(row)rows.push(row)
  }
  return rows.sort((a,b)=>b.pairs.size-a.pairs.size||
   Number(b.from.bank.name===b.to.bank.name)-Number(a.from.bank.name===a.to.bank.name)||b.done-a.done)
 }
 function unchanged(s,prior){
  need(JSON.stringify(s)===JSON.stringify(prior),'预览后本机记录已变化，请重新选择文件。')
 }
 const identity=state=>Object.fromEntries(state.questions.map(q=>[q.id,q.id]));
 function remapLegacyProfile(oldState,state){
  // A pre-profile backup can reuse a local numeric id for an entirely different item.
  const matches=new Map();
  for(const {from,to,pairs} of candidates(banksByContent(oldState),banksByContent(state))){
   const sameName=from.bank.name===to.bank.name;
   for(const [id,qid] of pairs){
    const prev=matches.get(id);
    if(!prev||sameName&&!prev.sameName)matches.set(id,{qid,sameName});
    else if(prev.sameName===sameName)prev.qid=null
   }
  }
  return Object.fromEntries([...matches].filter(([,v])=>v.qid).map(([id,v])=>[id,v.qid]))
 }
 const undoKey='undo:v1',infoKey='undo-info:v1';
 async function undoInfo(){
  const db=await connect();
  return new Promise((resolve,reject)=>{
   const req=db.transaction('library').objectStore('library').get(infoKey);
   req.onsuccess=()=>resolve(req.result||null);
   req.onerror=()=>reject(Error('无法读取撤销记录。'))
  })
 }
 // IndexedDB snapshots the value at put(), before change() mutates it. Keep the
 // snapshot, any replaced course pages and the new state in the same transaction.
 async function protectedChange(action,change,keys=[]){
  let rollback;
  try{
   return await transact(true,(s,store,previous)=>{
    const profile=window.tkProfile?.export();
    const bank=localStorage.getItem('tk.bank');
    if(action){
     const info={action,at:Date.now(),bank};
     store.put({info,state:s,profile,media:keys.map((key,i)=>[key,previous[i]])},undoKey);
     store.put(info,infoKey)
    }
    const oldIds=identity(s);
    function loadProfile(data,mode,idMap){
     if(data===undefined)return;
     need(window.tkProfile?.import,'个人资料模块未加载，请刷新页面重试。');
     // Profile storage is synchronous and outside IndexedDB. Compensate on any
     // validation, profile write or IDB commit failure, including quota errors.
     rollback=()=>window.tkProfile.import(profile,'replace',oldIds);
     window.tkProfile.import(data,mode,idMap)
    }
    return change(s,store,loadProfile,profile,previous)
   },keys)
  }catch(error){
   if(rollback)rollback();
   throw error
  }
 }
 async function undo(at){
  const info=await protectedChange(null,(s,store,loadProfile,profile,[snapshot])=>{
   need(snapshot&&(!at||at===snapshot.info.at),'撤销记录已变化，请重新打开设置。');
   loadProfile(snapshot.profile,'replace',identity(snapshot.state));
   Object.assign(s,snapshot.state);
   for(const [key,value] of snapshot.media)value===undefined?store.delete(key):store.put(value,key);
   store.delete(undoKey);store.delete(infoKey);
   return snapshot.info
  },[undoKey]);
  if(info.bank===null)localStorage.removeItem('tk.bank');
  else localStorage.setItem('tk.bank',info.bank);
  return info
 }
 async function restore(clean){
  const {profile,...state}=clean;
  await checkPictures(state.questions);
  return protectedChange('恢复备份',(s,store,loadProfile,local)=>{
   if(profile!==undefined)loadProfile(profile,'replace',identity(state));
   else if(local!==undefined)loadProfile(local,'replace',remapLegacyProfile(s,state));
   Object.assign(s,state)
  })
 }
 function sameBank(s,qs){
  const material=JSON.stringify(qs);
  for(const bank of s.banks){
   const old=s.questions.filter(q=>q.subject_id===bank.id).map(({id,subject_id,localEdits,chapter,practice_group,option_explanations,...rest})=>
    ({...rest,chapter,practice_group,option_explanations}));
   if(old.length!==qs.length)continue;
   // Compare older editions without stripping the richer data from storage.
   old.forEach((q,i)=>{
    const incoming=qs[i];
    if(!incoming.chapter)delete q.chapter;
    if(!incoming.practice_group)delete q.practice_group;
    if(q.option_explanations&&!incoming.option_explanations||q.lesson?.refs?.some(r=>r.pagination)&&!incoming.lesson?.refs?.some(r=>r.pagination)){
     if(!incoming.option_explanations)delete q.option_explanations;
     const refs=incoming.lesson?.refs;
     if(refs?.every(r=>q.lesson?.refs?.some(t=>t.volume===r.volume&&t.label===r.label&&(!r.pagination||equal(t.pagination,r.pagination))&&r.pages.every(p=>t.pages.includes(p))))&&
        equal(lessonWithoutPages(q.lesson),lessonWithoutPages(incoming.lesson)))q.lesson=incoming.lesson
    }
   });
   if(JSON.stringify(old)===material)return {id:bank.id,name:bank.name,count:qs.length,duplicate:true}
  }
 }
 function updateBank(s,plan){
  const {from,to,pairs}=plan,id=from.bank.id;
  const known=new Map([...pairs].map(([old,num])=>[num,old]));
  const used=new Set(to.items.map(q=>q.number));
  const next=to.items.map(({id:num,subject_id,...q})=>({id:known.get(num)||s.next++,subject_id:id,...q}));
  // Preserve answers and draft layouts in old sessions if the input type
  // changed. The active id still owns the learner's stats, notes and stars.
  const oldById=new Map(from.items.map(q=>[q.id,q])),archived=new Map();
  const hasGrouping=next.some(q=>q.practice_group);
  for(const q of next){
   const old=oldById.get(q.id);
   if(!q.chapter&&old?.chapter&&old.lesson?.course===q.lesson?.course)q.chapter=old.chapter;
   const sameChoices=old&&q.qtype===old.qtype&&samePrompt(q,old)&&equal(q.option_figures,old.option_figures);
   if(!hasGrouping&&sameChoices&&old.practice_group)q.practice_group=old.practice_group;
   if(!q.option_explanations&&sameChoices&&old.option_explanations)q.option_explanations=old.option_explanations;
   if(old?.localEdits){
    need(sameChoices||!old.localEdits.option_explanations,'第 '+old.number+' 题的题干、答案或选项已有变化，无法直接沿用本机的逐项解析。请将新版另存为新题库，或先备份并恢复该题原文。');
    try{setEdits(q,old.localEdits)}
    catch{throw Error('第 '+old.number+' 题的本机修改和新版本不兼容。请先导出备份，再恢复该题原文，或将新版另存为新题库。')}
   }
   if(old&&(q.qtype!==old.qtype||q.blank_count!==old.blank_count||q.content!==old.content||
    JSON.stringify(q.options)!==JSON.stringify(old.options)))archived.set(q.id,old)
  }
  const snapshots=new Map(),newById=new Map(next.map(q=>[q.id,q]));
  if(archived.size)for(const session of s.sessions)for(const row of session.data){
   if(!archived.has(row.qid))continue;
   if(!row.done&&!row.awaitingReview&&!row.userAns&&!row.draft.some(Boolean)&&!row.checks?.some(Boolean)){
    const updated=newById.get(row.qid);
    row.draft=['填空题','简答题','分析题'].includes(updated.qtype)?Array(updated.blank_count||1).fill(''):[];
    delete row.order;delete row.checks;delete row.revealedCount;
    continue
   }
   if(!snapshots.has(row.qid)){
    const original=archived.get(row.qid),copy={...original,id:s.next++,subject_id:0};
    if(original.qtype==='分析题'&&isSelfGradedChoice(newById.get(row.qid)))copy.archiveFor=row.qid;
    snapshots.set(row.qid,copy)
   }
   row.qid=snapshots.get(row.qid).id
  }
  s.questions.push(...snapshots.values());
  // Never discard old-only questions or change the ids referenced by practice sessions.
  let spare=1;
  for(const q of from.items)if(!pairs.has(q.id)){
   let number=q.number;
   if(used.has(number)){while(used.has(spare))spare++;number=spare++}
   used.add(number);next.push({...q,number})
  }
  need(next.length<=10000,'合并后超过单个题库 10000 题的上限，请分开导入。');
  const bank=s.banks.find(b=>b.id===id);
  const title=bank.name.replace(/([（(])(\d+)(\s*题[）)]\s*)$/,(old,l,n,r)=>+n===from.items.length?l+next.length+r:old);
  if(title.length<=256&&!s.banks.some(b=>b.id!==id&&b.name===title))bank.name=title;
  const at=s.questions.findIndex(q=>q.subject_id===id);
  s.questions=[...s.questions.slice(0,at),...next,...s.questions.slice(at).filter(q=>q.subject_id!==id)];
  validateBackup({format:'tk.backup',version:1,state:s});
  return {id,count:next.length,updated:true,added:to.items.length-pairs.size,retained:plan.done}
 }
 async function install(data,pick,media=null){
  const commit=(fn,updating=false)=>{
   const id=media&&courseId(media.index.id);
   const write=(s,store)=>{
    const value=fn(s);
    if(media)storeCourse(s,store,media);
    return value
   };
   return updating?protectedChange('更新题库',write,media?['index:'+id,'media:'+id]:[]):transact(true,write)
  };
  need(data?.format==='tk.bank'&&data.version===1,'请选择 .json 手机题库或备份文件。');
  const name=label(data.name),qs=list(data.questions,10000).map(question);
  need(qs.length&&new Set(qs.map(q=>q.number)).size===qs.length,'题库为空或存在重复题号。');
  await checkPictures(qs);
  if(pick){
   const prior=await transact(false,s=>s);
   const dup=sameBank(prior,qs);
   if(dup)return media?commit(s=>{unchanged(s,prior);return dup}):dup;
   const file=banksByContent({banks:[{id:1,name}],questions:qs.map(q=>({id:q.number,...q,subject_id:1})),results:[]});
   const rows=candidates(banksByContent(prior),file,true).filter(x=>!x.ambiguous);
   if(rows.length){
    const choice=await pick(rows);
    if(!choice)return;
    if(choice!=='new'){
     need(rows.includes(choice));
     return commit(s=>{unchanged(s,prior);return updateBank(s,choice)},true)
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
 // An old free-text draft belongs to the live question for transfers, but
 // must still open with the original input and checklist on the receiving side.
 function reviewArchives(state){
  const live=new Map(state.questions.filter(q=>q.subject_id&&isSelfGradedChoice(q)).map(q=>[q.id,q]));
  const aliases=new Map();
  for(const q of state.questions){
   if(q.subject_id||!q.archiveFor||q.qtype!=='分析题')continue;
   const target=live.get(q.archiveFor);
   if(target&&matchKey(target)===matchKey(q)&&target.description===q.description)aliases.set(q.id,target.id)
  }
  return aliases
 }
 // A backup's numeric ids only have meaning inside that file. Map both kinds of
 // references before appending any history, and deduplicate repeated imports.
 function attempts(state,map){
  const linked=new Map(),rows=[],aliases=reviewArchives(state);
  const records=new Map(state.results.map(r=>[r.id,r.qid]));
  for(const x of state.sessions){
   const data=[];let at=0;
   for(const [i,r] of x.data.entries()){
    const source=aliases.get(r.qid)??r.qid,qid=map.get(source);
    if(!qid)continue;
    const record=records.get(r.record)===source?r.record:0;
    // Legacy records predate stable attempt ids. Their session slot is the
    // most specific identity available, even after changing a self-assessment.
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
   const base=r.examId?JSON.stringify(['exam',r.examId,qid]):r.uid?JSON.stringify(['answer',r.uid,qid]):
    linked.get(r.id)||JSON.stringify([qid,r.at||0,r.right]);
   const n=(counts.get(base)||0)+1;counts.set(base,n);
   entries.push({key:base+'#'+n,r,qid})
  }
  return {rows,entries}
 }
 function sessionIdentity(x){
  return JSON.stringify([x.created_at,x.mode,x.data.map(r=>r.qid)])
 }
 function mergeRecords(s,backup,plan,choice){
  const {pairs,to,from}=plan;
  const preferFile=qid=>(choice.choices?.[qid]??(choice.preferFile===true?'file':'local'))==='file';
  const existing=attempts(s,new Map([...pairs.values()].map(id=>[id,id])));
  const incoming=attempts(backup,pairs);
  const seen=new Map(existing.entries.map(t=>[t.key,t.r]));
  const takeFile=new Set();
  for(const [id,qid] of pairs)if(from.done.has(id)&&(!to.done.has(qid)||preferFile(qid)))takeFile.add(qid);
  const ids=new Map(),chosen=[],historical=[],replaced=new Set();
  let added=0;
  for(const {key,r,qid} of incoming.entries){
   const local=seen.get(key),id=local?.id??s.next++;
   if(!local)added++;
   if(takeFile.has(qid)){
    if(local)replaced.add(local);
    chosen.push({...r,id,qid})
   }else if(!local){
    historical.push({...r,id,qid,historyOnly:true})
   }
   ids.set(r.id,id)
  }
  // Keep the winning sequence intact. Splicing a single latest answer onto
  // another device's mistakes would silently change the chosen mastery state.
  s.results=s.results.filter(r=>!replaced.has(r)).map(r=>takeFile.has(r.qid)?{...r,historyOnly:true}:r)
   .concat(historical,chosen);
  const sessions=new Map(),targetIds=new Set(pairs.values());
  const aliases=reviewArchives(s),archived=new Map([...aliases].map(([id,live])=>[live,id]));
  const questions=new Map(s.questions.map(q=>[q.id,q]));
  const activeId=r=>aliases.get(r.qid)??r.qid;
  function restoreLayout(r){
   const q=questions.get(r.qid);
   if(!q?.subject_id)return r;
   need(!(q.qtype==='分析题'&&r.order?.length),'本机第 '+q.number+' 题仍为分析题，请先更新题库再合并进度。');
   const old=isSelfGradedChoice(q)&&(q.review_previous||q.previous_version);
   if(old?.qtype!=='分析题'||r.order||r.awaitingReview)return r;
   // Legacy analysis rows have no choice order. An untouched text field
   // must not leave an empty string inside a multiple-choice selection.
   if(!r.done&&!r.userAns&&!r.draft.some(Boolean)&&!r.checks?.some(Boolean)){
    const {checks,revealedCount,...blank}=r;
    return {...blank,draft:[]}
   }
   if(!archived.has(q.id)){
    const copy={...old,id:s.next++,subject_id:0,archiveFor:q.id};
    if(q.review_previous)copy.previous_version=q.previous_version;
    s.questions.push(copy);archived.set(q.id,copy.id);aliases.set(copy.id,q.id)
   }
   return {...r,qid:archived.get(q.id)}
  }
  for(const x of s.sessions){
   const data=x.data.filter(r=>targetIds.has(activeId(r))).map(r=>({qid:activeId(r)}));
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
     if(!targetIds.has(activeId(local)))return local;
     const file=data[slot++];
     const choose=file.done&&!local.done || file.done===local.done&&
      (preferFile(file.qid)||!local.done&&!local.draft.some(Boolean)&&file.draft.some(Boolean));
     const row={...(choose?restoreLayout(file):local),marked:file.marked||local.marked,seconds:mixed&&i?local.seconds:Math.max(file.seconds,local.seconds)};
     if(JSON.stringify(row)!==JSON.stringify(local))changed=true;
     return row
    });
    const fileCursor=preferFile(x.data[x.current_index].qid);
    if(changed||fileCursor||x.is_complete&&!prior.is_complete){
     const advance=!mixed&&(fileCursor||x.data.filter(r=>r.done).length>prior.data.filter(r=>r.done).length);
     const current_index=advance?x.current_index:prior.current_index;
     const copy=packSession({...prior,data:full,current_index,is_complete:prior.is_complete||(!mixed&&x.is_complete)},prior.id,prior.created_at);
     if(JSON.stringify(prior)!==JSON.stringify(copy)){Object.assign(prior,copy);extended++}
    }
    continue
   }
   let name=x.name;
   if(name.startsWith(from.bank.name+' · '))name=(to.bank.name+name.slice(from.bank.name.length)).slice(0,4000);
   const item=packSession({...x,name,data:data.map(restoreLayout)},s.next++,x.created_at);
   s.sessions.push(item);sessions.set(key,item);imported++
  }
  if(imported)s.sessions.sort((a,b)=>Date.parse(b.created_at+'Z')-Date.parse(a.created_at+'Z'));
  validateBackup({format:'tk.backup',version:1,state:s});
  return {id:to.bank.id,added,imported,extended,matched:pairs.size}
 }
 async function applyMerge(prior,backup,plans,pick,allowRestore){
  const local=learningState(prior.results),file=learningState(backup.results);
  const items=new Map(prior.questions.map(q=>[q.id,q]));
  for(const plan of plans){
   plan.hasProfile=backup.profile!==undefined;
   plan.conflicts=()=>{
    const rows=[];
    for(const [id,qid] of plan.pairs){
     const a=local.get(qid),b=file.get(id);
     if(!a||!b)continue;
     const {number,content,scope,qtype}=items.get(qid);
     const differs=a.status!==b.status||a.correct!==b.correct||a.streak!==b.streak;
     rows.push({qid,number,content,scope,qtype,local:a,file:b,differs})
    }
    return rows.sort((a,b)=>Number(b.differs)-Number(a.differs)||a.number-b.number)
   }
  }
  const choice=await pick(plans);
  if(!choice)return;
  if(choice==='restore')return allowRestore?'restore':undefined;
  need(plans.includes(choice.plan));
  return protectedChange(allowRestore?'合并备份':'合并进度',(s,store,loadProfile)=>{
   unchanged(s,prior);
   const result=mergeRecords(s,backup,choice.plan,choice);
   loadProfile(backup.profile,'merge',Object.fromEntries(choice.plan.pairs));
   return result
  })
 }
 async function mergeBackup(backup,pick){
  const prior=await transact(false,s=>s);
  const plans=candidates(banksByContent(backup),banksByContent(prior));
  return applyMerge(prior,backup,plans,pick,true)
 }
 // A progress transfer carries no question material. Use the file merge's exact
 // identity rules, including the source label needed to disambiguate repeats.
 async function progressDigest(text){
  need(globalThis.crypto?.subtle,'当前浏览器不支持生成题目标识，请用 HTTPS 地址打开题库。');
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
  return btoa(String.fromCharCode(...new Uint8Array(bytes,0,16))).slice(0,22)
 }
 async function progressKeys(questions){
  const rows=[];
  // Limit outstanding work to one question. A single image can be several MB.
  for(const q of questions){
   const key=await progressDigest(matchKey(q));
   const description=q.description?await progressDigest(JSON.stringify(q.description)):'';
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
   // Optional metadata leaves the original v1 tuples readable by older clients.
   resultMeta:Object.fromEntries(entries.map(({r})=>[r.id,resultExtras(r)])),
   // Progress codes contain no text from other banks.
   rowMeta:Object.fromEntries(rows.map(x=>[x.id,x.data.map(({sources,...row})=>rowExtras(row))])),
   sessions:rows.map(x=>[x.id,x.name,x.mode,x.created_at,x.current_index,x.is_complete?1:0,
    x.data.map(r=>[r.qid,(r.done?1:0)|(r.marked?2:0)|(r.isCorrect?4:0)|(r.manual?8:0),
     r.draft,r.userAns,r.record,r.seconds])])
  }
 }
 // Short codes identify the entire ordered question list once. Compatibility
 // codes keep the full v1 list for matching across revisions and reordering.
 const catalogKey=questions=>progressDigest(JSON.stringify(questions.map(([,key,desc])=>[key,desc])));
 async function compactProgress({questions,...data}){
  const ids=questions.map(q=>q[0]);
  const catalog={count:ids.length,key:await catalogKey(questions),
   ids:ids.every((id,i)=>id===ids[0]+i)?ids[0]:ids};
  return {...data,version:2,catalog}
 }
 async function expandProgress(bundle,targets){
  const {catalog}=bundle;
  need(catalog&&Number.isSafeInteger(catalog.count)&&catalog.count>0&&catalog.count<=10000&&
   (Number.isSafeInteger(catalog.ids)||Array.isArray(catalog.ids)&&catalog.ids.length===catalog.count),
   '短码里的题库信息有误，请在原浏览器重新复制。');
  const matches=[];
  let questions;
  for(const target of targets){
   if(target.items.length!==catalog.count)continue;
   const rows=target.items.map(({key,description},i)=>[
    Array.isArray(catalog.ids)?catalog.ids[i]:catalog.ids+i,key,description
   ]);
   if(await catalogKey(rows)!==catalog.key)continue;
   matches.push(target);questions=rows
  }
  need(matches.length,'短码需要两边使用同一版题库。请先导入对应题库，或在原浏览器勾选「使用兼容码」后重新复制。');
  return {data:{...bundle,version:1,questions},targets:matches}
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
   return {id,qid,right:!!(bits&1),removed:!!(bits&2),...resultExtras(bundle.resultMeta?.[id]||{})}
  });
  let slots=0;
  const sessions=list(bundle.sessions).map(v=>{
   const [id,name,mode,created_at,current_index,complete,rows]=tuple(v,7);
   str(created_at,64);flags(complete,1);list(rows,10000);
   slots+=rows.length;need(slots<=1000000);
   const data=rows.map((row,i)=>{
    const [qid,bits,draft,userAns,record,seconds]=tuple(row,6);
    flags(bits,15);need(qids.has(qid));
    need(record===0||((bits&1)&&records.get(record)===qid));
    return {qid,done:bits&1,marked:bits&2,isCorrect:bits&4,manual:bits&8,
     draft,userAns,record,seconds:num(seconds,0),...rowExtras(bundle.rowMeta?.[id]?.[i]||{})}
   });
   return packSession({name,mode,current_index,is_complete:complete,data},unique(id),created_at)
  });
  need(questions.length&&(results.length||sessions.length));
  return {banks:[bank],questions,results,sessions}
 }
 async function mergeProgress(bundle,pick){
  need(bundle?.format==='tk.progress'&&[1,2].includes(bundle.version),'请粘贴本网站生成的进度码。');
  const prior=await transact(false,s=>s);
  const questions=await progressKeys(prior.questions.filter(q=>q.subject_id));
  const byDigest=state=>banksByContent(state,q=>q.key);
  let backup,targets=byDigest({...prior,questions});
  if(bundle.version===2)({data:bundle,targets}=await expandProgress(bundle,targets));
  try{backup=readProgress(bundle)}catch{throw Error('进度中的记录格式异常，本机未改动。请在原浏览器重新复制进度。')}
  const plans=candidates(byDigest(backup),targets);
  for(const row of plans)row.unmatchedDone=row.from.done.size-row.done;
  return applyMerge(prior,backup,plans,pick,false)
 }
 function packSession(data,id,created_at){
  const rows=list(data.data,10000).map(r=>({
   qid:num(r.qid??r.question?.id),done:!!r.done,marked:!!r.marked,isCorrect:!!r.isCorrect,manual:!!r.manual,
   draft:list(r.draft,80).map(x=>str(x)),userAns:str(r.userAns,200000),record:r.record?num(r.record):0,
   seconds:num(r.seconds??0,0),...rowExtras(r)
  }));
  need(rows.length&&num(data.current_index,0)<rows.length);
  need(typeof created_at==='string'&&Number.isFinite(Date.parse(created_at+'Z')));
  return {id,name:str(data.name,4000),mode:label(data.mode),data:rows,created_at,current_index:data.current_index,
   is_complete:!!data.is_complete,correct_count:rows.filter(r=>r.done&&r.isCorrect).length,total_count:rows.length}
 }
 // Only offer repairs with a recorded answer and an unambiguous attempt. The
 // draft alone isn't proof of submission. Never regrade a local edit or self-rating.
 function scoreReviews(s){
  const questions=new Map(s.questions.map(q=>[q.id,q]));
  const attempts=new Map(),linked=new Set(),reviews=new Map();
  for(const r of s.results){
   if(!r.examId&&!r.historyOnly&&!r.removed)attempts.set(r.id,r)
  }
  if(!attempts.size)return reviews;
  for(const x of s.sessions)for(const row of x.data){
   if(!attempts.has(row.record))continue;
   if(linked.has(row.record))attempts.delete(row.record);
   else linked.add(row.record)
  }
  for(const x of s.sessions){
   const scoreReview=[],choiceReview=[];
   x.data.forEach((row,i)=>{
    const record=attempts.get(row.record);
    if(!record||record.qid!==row.qid||!row.done||row.isCorrect!==!!record.right||row.manual||!row.userAns)return;
    const q=questions.get(row.qid);
    if(!q?.subject_id||q.localEdits||!['单选题','多选题','判断题'].includes(q.qtype))return;
    const picked=row.userAns.toUpperCase();
    if(!validChoiceLetters(q,picked))return;
    if(row.order&&orderedChoices(q,row.order)!==row.order)return;
    if(isSelfGradedChoice(q)){
     // A legacy auto-grade can be wrong in either direction. Only the
     // learner can replace it. Keep this separate from exact-key repairs.
     choiceReview.push({index:i,record:row.record,qid:q.id,answer:row.userAns,order:row.order,right:row.isCorrect});
     return
    }
    if(row.isCorrect||q.previous_version)return;
    const grade=gradeSubmission(q,picked);
    if(!grade.is_correct)return;
    const shown=displayChoice(q,picked,row.order);
    const reference=displayChoice(q,grade.correct_answer,row.order);
    if(shown!==reference)return;
    scoreReview.push({index:i,record:row.record,qid:q.id,answer:row.userAns,shown,reference})
   });
   if(scoreReview.length||choiceReview.length)reviews.set(x.id,{
    ...(scoreReview.length?{scoreReview}:{}),...(choiceReview.length?{choiceReview}:{})
   })
  }
  return reviews
 }
 function repairScores(id,preview){
  return protectedChange('修正练习判分',s=>{
   const rows=scoreReviews(s).get(id)?.scoreReview;
   need(rows?.length&&equal(rows,preview),'答卷已变化，请重新打开练习记录核对。');
   const x=s.sessions.find(x=>x.id===id),ids=new Set(rows.map(r=>r.record));
   for(const r of rows)x.data[r.index].isCorrect=true;
   for(const r of s.results)if(ids.has(r.id))r.right=true;
   x.correct_count=x.data.filter(r=>r.done&&r.isCorrect).length;
   return rows.length
  })
 }
 function rateLegacyChoice(id,preview,snapshot,right){
  return protectedChange('重新自评练习题',s=>{
   const match=scoreReviews(s).get(id)?.choiceReview?.find(r=>r.record===preview.record);
   const q=s.questions.find(q=>q.id===preview.qid);
   need(match&&equal(match,preview)&&equal(q,snapshot)&&typeof right==='boolean','题目或答卷已变化，请重新打开练习记录核对。');
   const x=s.sessions.find(x=>x.id===id),row=x.data[match.index];
   row.manual=true;row.isCorrect=right;
   s.results.find(r=>r.id===match.record).right=right;
   x.correct_count=x.data.filter(r=>r.done&&r.isCorrect).length
  })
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
   const item={id:unique(q.id),subject_id:q.subject_id,...question(q)};
   if(!q.subject_id&&q.archiveFor!==undefined)item.archiveFor=num(q.archiveFor);
   if(q.localEdits!==undefined)setEdits(item,q.localEdits);
   return item
  });
  const qs=new Map(s.questions.map(q=>[q.id,q]));
  s.results=list(raw.results,1000000).map(r=>{
   // A missing verdict was counted as wrong by older clients and omitted in JSON.
   need(qs.get(r.qid)?.subject_id&&(typeof r.right==='boolean'||r.right===undefined&&r.uid&&!r.examId));
   return {id:unique(r.id),qid:r.qid,right:r.right===true,removed:!!r.removed,...resultExtras(r)}
  });
  s.sessions=list(raw.sessions).map(x=>{
   const out=packSession(x,unique(x.id),x.created_at);
   for(const r of out.data)need(qs.has(r.qid));
   return out
  });
  s.next=num(raw.next);
  for(const id of used)need(id<s.next);
  if(bundle.profile!==undefined){
   need(bundle.profile&&typeof bundle.profile==='object'&&!Array.isArray(bundle.profile),'备份中的个人资料格式有误。');
   s.profile=bundle.profile
  }
  return s
 }
 function prune(s){
  const retained=new Set(s.sessions.flatMap(x=>x.data.map(r=>r.qid)));
  s.questions=s.questions.filter(q=>q.subject_id||retained.has(q.id))
 }
 function route(s,path,method,data,indexes=[]){
  const [url,search]=path.split('?'),[kind,key,act]=url.split('/'),id=+key;
  const find=(items,k=id)=>{const x=items.find(r=>r.id===k);need(x,'内容已变更，请返回首页重试。');return x};
  if(method==='GET'&&kind==='learning'){
   return {
    results:s.results.map(r=>({at:0,seconds:0,removed:false,...r})),
    sessions:s.sessions.map(({data,...info})=>({...info,seconds:data[0]?.seconds||0}))
   }
  }
  if(method==='GET'&&kind==='sessions'&&!key){
   const subjects=new Map(s.questions.map(q=>[q.id,q.subject_id]));
   // Include a session with old answer layouts in the current bank's resume list.
   const revised=new Map();
   for(const q of s.questions)if(q.subject_id&&q.previous_version){
    const k=matchKey(q);
    revised.set(k,revised.has(k)&&revised.get(k)!==q.subject_id?0:q.subject_id)
   }
   if(revised.size)for(const q of s.questions)if(!q.subject_id)subjects.set(q.id,revised.get(matchKey(q))||0);
   const reviews=scoreReviews(s);
   return s.sessions.map(({data,...info})=>({...info,...reviews.get(info.id),
    bankIds:[...new Set(data.map(row=>subjects.get(row.qid)))]}))
  }
  const questions=new Map(s.questions.map(q=>[q.id,q]));
  const active=s.questions.filter(q=>q.subject_id);
  const history=['overview','wrongbook'].includes(kind)?learningState(s.results):null;
  const stats=q=>history.get(q.id)||{status:'new',correct:false,streak:0,wrong_count:0,attempts:0,at:0,last:0};
  if(method==='GET'){
   switch(kind){
    case 'groups':{
     const books=indexes.map(index=>courseInfo(index,active));
     return s.groups.map(g=>({...g,subjects:s.banks.filter(b=>b.group_id===g.id).map(b=>{
      const items=active.filter(q=>q.subject_id===b.id);
      return {...b,question_count:items.length,courses:bankCourses(items,books)}
     })}));
    }
    case 'overview':{
     const group=practiceGroups(),books=new Map(indexes.map(index=>[index.id,chapterIndex(index)]));
     const rows=active.map(effective).map(q=>({id:q.id,edited:!!q.localEdits,practiceGroup:group(q),bank:q.subject_id,number:q.number,type:q.qtype,scope:q.scope,tags:q.tags,
     score:q.score,blank_count:q.blank_count,paper:q.paper,description:q.description,topic:q.lesson?.title||'',...chapterInfo(q,books),...stats(q)}))
     for(const row of rows)row.practiceGroup=group.resolve(row.practiceGroup);
     return rows
    }
    case 'sessions':{
     const x=find(s.sessions);
     const legacy=new Set(scoreReviews(s).get(id)?.choiceReview?.map(row=>row.record));
     return {...x,data:x.data.map(r=>{
      const question=effective(questions.get(r.qid)),grade=r.done?gradeSubmission(question,r.userAns):{};
      return {...r,question,legacyReview:legacy.has(r.record),archived:!question.subject_id,correctAns:grade.correct_answer,parts:grade.display_parts,flags:grade.blank_results}
     })}
    }
    case 'questions':if(key){
     const q=find(s.questions);
     if(act==='edit'){
      need(q.subject_id,'历史存档题目不能修改。');
      const {localEdits,...original}=q;
      return {original,item:effective(q)}
     }
     return effective(q)
    }
     return {items:new URLSearchParams(search).get('ids').split(',').map(k=>effective(questions.get(+k))).filter(Boolean)};
    case 'wrongbook':return active.filter(q=>stats(q).status==='wrong').map(q=>({...effective(q),...stats(q),subject_name:find(s.banks,q.subject_id).name}))
     .sort((a,b)=>b.at-a.at||b.last-a.last);
   }
  }
  if(kind==='questions'&&method==='PUT'){
   const base=find(s.questions),snap=data.snapshot,now=effective(base);
   need(base.subject_id&&snap?.id===id&&snap.subject_id===base.subject_id&&samePrompt(now,snap)&&
    ['number','qtype','scope','description','explanation','option_explanations','points','lesson','localEdits','figure','figures','option_figures','explanation_figures'].every(k=>equal(now[k],snap[k])),
    '这道题已经发生变化。请重新打开编辑器后再修改。');
   return setEdits(base,data.changes)
  }
  if(kind==='submit-exam'&&method==='POST'){
   const examId=label(data.id);
   if(s.results.some(r=>r.examId===examId))return {duplicate:true};
   const rows=list(data.rows,10000),at=num(data.submittedAt??Date.now(),0);
   need(rows.length,'试卷没有题目。');
   for(const row of rows){
    const q=effective(questions.get(row.question_id));
    const old=isSelfGradedChoice(q)&&(q.review_previous||q.previous_version);
    const previousPaper=old?.qtype==='分析题'&&row.snapshot?.qtype==='分析题'&&samePrompt(old,row.snapshot);
    need(q?.subject_id&&(samePrompt(q,row.snapshot)||previousPaper),
     '题库已变更，本次考试尚未写入。');
    need(typeof row.is_correct==='boolean','请先完成自评。');
    newResult(s,q.id,row.is_correct,row,{examId,at})
   }
   return {duplicate:false}
  }
  if(kind==='submit'){
   const q=effective(questions.get(data.question_id)),snap=data.snapshot;
   need(samePrompt(q,snap),'题库已变更，请刷新页面。');
   const result=gradeSubmission(q,data.user_answer);
   if(isSelfGradedChoice(q)){
    need(typeof data.selfVerdict==='boolean','请先对照解析，自评对错。');
    result.is_correct=data.selfVerdict
   }
   // The visible letters and the stored source letters must agree before any write.
   if(data.choiceCheck){
    const {shown,order}=data.choiceCheck;
    const picked=displayChoice(q,data.user_answer,order);
    need(shown===picked&&(isSelfGradedChoice(q)||
     result.is_correct===(!!shown&&shown===displayChoice(q,result.correct_answer,order))),
     '所选答案与判分不一致，已保留选择，未计入成绩。请刷新后重试。')
   }
   if(!q.subject_id)return {...result,archived:true};
   const record=newResult(s,q.id,result.is_correct,data);
   return {...result,record_id:record.id}
  }
  if(kind==='review'){
   const r=find(s.results,data.record_id);
   need(r.qid===data.question_id);
   if(data.is_correct!==undefined){
    need(typeof data.is_correct==='boolean');
    r.right=data.is_correct;r.removed=false
   }
   if(data.checks!==undefined)r.checks=checksOf(data.checks);
   return true
  }
  if(kind==='wrongbook'&&method==='DELETE'){
   const r=s.results.find(r=>r.id===history.get(id)?.last);
   if(r)r.removed=true;
   return true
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
  readCourse,removeCourse,exportProgress,compactProgress,mergeProgress,mastery,undo,undoInfo,installCourse,repairScores,rateLegacyChoice,
  api:(path,method='GET',data)=>{
   if(method==='DELETE'&&/^subjects\/(?:batch|\d+)$/.test(path)){
    const ids=path==='subjects/batch'?list(data.ids):[+path.split('/')[1]];
    const courses=[...new Set(list(data?.courses??[]).map(courseId))];
    const keys=courses.flatMap(courseKeys);
    return protectedChange(courses.length?'删除题库和教材':'删除题库',(s,store,loadProfile,local)=>{
     // Check again at commit time in case another tab has linked another bank.
     for(const course of courses){
      const links=s.questions.filter(q=>q.subject_id&&q.lesson?.course===course);
      need(links.length&&links.every(q=>ids.includes(q.subject_id)),'关联题库已变化，请刷新后重新确认。')
     }
     for(const id of ids)route(s,'subjects/'+num(id),'DELETE');
     keys.forEach(key=>store.delete(key));
     const remaining=Object.fromEntries(s.questions.filter(q=>q.subject_id).map(q=>[q.id,q.id]));
     loadProfile(local,'replace',remaining);
     return true
    },keys)
   }
   return transact(method!=='GET',(s,store,extra,indexes)=>route(s,path,method,data,indexes),[],path==='groups'||path==='overview')
  },
  summary:()=>transact(false,(s,store,extra,indexes)=>[
   ...['groups','overview','sessions','learning'].map(path=>route(s,path,'GET',undefined,indexes)),indexes.map(index=>courseInfo(index,s.questions))
  ],[],true),
  backup:()=>transact(false,state=>({format:'tk.backup',version:1,created:new Date().toISOString(),state,profile:window.tkProfile?.export()})),
  restore,validateBackup,install,mergeBackup
 }
})();
const api=libraryStore.api;

