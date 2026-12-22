'use strict';
// A chapter belongs to a textbook. Keep unrelated banks' chapter numbers separate.
const chapterPractice=(()=>{
 const key=q=>q.chapter?(q.course?'c.'+q.course:'b.'+q.bank)+'.'+q.chapter.number:'other';
 const chapterName=c=>c?'第 '+c.number+' 章':'未归章';
 const fullName=c=>chapterName(c)+(c?.title?'　'+c.title:'');
 let entries=[],sequence=[],selected=null,rank=new Map(),storageKey;
 const available=()=>entries.length>0;
 const includes=q=>!selected||selected.has(key(q));
 function arrange(rows){
  sequence=rows;
  rank=new Map(rows.map((row,i)=>[row.key,i]))
 }
 function reset(){
  selected=null;
  const all=bankItems(),map=new Map();
  storageKey='tk.chapterOrder.'+selection.slice().sort((a,b)=>a-b).join('.');
  if(all.some(q=>q.chapter)){
   for(const q of all){
    const k=key(q);
    if(!map.has(k))map.set(k,{key:k,chapter:q.chapter,banks:new Set()});
    map.get(k).banks.add(q.bank)
   }
  }
  entries=[...map.values()].sort((a,b)=>(a.chapter?.number??Infinity)-(b.chapter?.number??Infinity));
  let saved=[];
  try{saved=JSON.parse(localStorage.getItem(storageKey)||'[]')}catch{}
  const order=Array.isArray(saved)?new Map(saved.map((k,i)=>[k,i])):new Map();
  arrange(entries.slice().sort((a,b)=>(order.get(a.key)??Infinity)-(order.get(b.key)??Infinity)));
  return available()
 }
 function sort(pool){
  if(!available())return pool;
  const banks=new Map(selection.map((id,i)=>[id,i]));
  return pool.slice().sort((a,b)=>rank.get(key(a))-rank.get(key(b))||banks.get(a.bank)-banks.get(b.bank)||a.number-b.number)
 }
 function summary(pool){
  const chapters=new Map();
  for(const q of pool)chapters.set(key(q),q.chapter);
  const list=[...chapters.values()];
  if(list.length===1)return chapterName(list[0]);
  if(list.length<=3)return list.map(chapterName).join(' → ');
  const labels=list.map(c=>c?.number??'未归章');
  return '按章 '+(labels.length>5?[...labels.slice(0,4),'…',labels.at(-1)]:labels).join(' → ')
 }
 function caption(q){
  const c=q.chapter||total.find(x=>x.id===q.id)?.chapter;
  return c?'<div class="quizChapter">'+ic('BookOpen',16)+'<span>'+esc(fullName(c))+'</span></div>':''
 }
 function preview(pool){
  if(!available()||!pool.length)return '';
  if(mode==='随机')return '<div class="chapterPreview">'+ic('Shuffle',16)+'随机抽题，切换到顺序可按章练习</div>';
  return '<div class="chapterPreview">'+ic('ListOrdered',17)+'<span>本次练习　'+esc(summary(pool))+'</span></div>'
 }
 function control(){
  if(!available()){
   if(!bankItems().some(q=>q.hasBookRefs))return '';
   return '<div class="option"><label>章节</label>'+button('chapterHelp','导入章节版题库或配套教材'+ic('ChevronRight',16),null,'drop')+'</div>'
  }
  const rows=sequence.filter(x=>!selected||selected.has(x.key));
  const custom=sequence.some((x,i)=>x!==entries[i]);
  const title=rows.length===1?fullName(rows[0].chapter):(selected?'已选 '+rows.length+' 项':'全部章节')+' · '+(custom?'自定义顺序':'教材顺序');
  const line=rows.length<2?'':'<small>'+esc(rows.map(r=>r.chapter?.number??'未归章').slice(0,12).join(' → '))+(rows.length>12?' …':'')+'</small>';
  return '<div class="option"><label>章节</label>'+button('chapters','<span>'+esc(title)+'</span><b>选章与排序'+ic('ChevronsUpDown',16)+'</b>'+line,null,'drop chapterControl','aria-haspopup="dialog"')+'</div>'
 }
 function open(){
  if(!available())return;
  const counts=new Map();
  for(const q of pickList(true))counts.set(key(q),(counts.get(key(q))||0)+1);
  const auto=bankItems().some(q=>q.chapterFromPage);
  const tip=auto?'旧题按首个可定位的教材引用页暂分章。跨章题建议导入带章节的新版题库。':'';
  const grip='<svg aria-hidden="true" width="16" height="22" viewBox="0 0 16 22" fill="currentColor">'+[4,11,18].map(y=>'<circle cx="5" cy="'+y+'" r="1.6"/><circle cx="11" cy="'+y+'" r="1.6"/>').join('')+'</svg>';
  const arrow=(up,label)=>'<button type="button" class="chapterStep chapter'+(up?'Up':'Down')+'" aria-label="'+(up?'上移':'下移')+esc(label)+'" title="'+(up?'上移':'下移')+'">'+ic(up?'ChevronUp':'ChevronDown',18)+'</button>';
  const html=sequence.map((item,i)=>{
   const c=item.chapter,label=chapterName(c),count=counts.get(item.key)||0;
   const source=selection.length>1?'<small>'+esc(Array.from(item.banks,titleOf).join('、'))+'</small>':'';
   return `<li class="chapterRow" data-idx="${i}">
    <button type="button" class="chapterGrip" title="上下拖动，或按 ↑ ↓ 键排序" aria-label="移动${esc(fullName(c))}" aria-keyshortcuts="ArrowUp ArrowDown">${grip}</button>
    <label><input type="checkbox" ${!selected||selected.has(item.key)?'checked':''}>
     <span class="chapterTitle"><b>${esc(label)}</b> ${esc(c?.title)}${source}</span>
     <small class="chapterCount">${count} 题</small>
    </label>${arrow(true,label)}${arrow(false,label)}</li>`
  }).join('');
  modal('教材章节与顺序',`<div class="chapterActions">
    ${button('chapterAll','清空',null,'link small')}
    ${button('chapterReset','恢复教材顺序','RotateCcw','link muted small')}</div>
   <p class="chapterHint">拖动左侧手柄或点箭头排序，本机会记住顺序。题数按当前筛选统计，未去重。</p>
   ${tip?'<small class="chapterTip">'+tip+'</small>':''}
   <ol class="chapterList">${html}</ol>
   <div class="foot"><span class="chapterStatus" role="status"></span><span class="grow"></span>${button('close','取消',null,'link muted')}${button('chapterApply','应用顺序',null,'primary')}</div>`,'chapterPicker');
  const list=$('.chapterList',pop),rows=()=>[...list.children],itemOf=row=>sequence[+row.dataset.idx];
  const all=$('[data-do="chapterAll"]',pop),apply=$('[data-do="chapterApply"]',pop);
  function update(message=''){
   const current=rows(),chosen=current.filter(r=>$('input',r).checked);
   all.textContent=chosen.length===current.length?'清空':'全选';
   apply.disabled=!chosen.length;
   const n=chosen.reduce((sum,row)=>sum+(counts.get(itemOf(row).key)||0),0);
   $('.chapterStatus',pop).textContent=message||(chosen.length?'已选 '+chosen.length+' 项 · '+n+' 题':'请至少选一项');
   current.forEach((row,i)=>{
    $('.chapterUp',row).disabled=!i;
    $('.chapterDown',row).disabled=i===current.length-1
   })
  }
  function step(row,up,trigger){
   const adjacent=up?row.previousElementSibling:row.nextElementSibling;
   if(!adjacent)return;
   list.insertBefore(row,up?adjacent:adjacent.nextElementSibling);
   update(chapterName(itemOf(row).chapter)+' 已移至第 '+(rows().indexOf(row)+1)+' 位');
   (trigger.disabled?$('.chapterGrip',row):trigger).focus({preventScroll:true});
   row.scrollIntoView({block:'nearest'})
  }
  list.onchange=()=>update();
  list.onclick=e=>{
   const arrow=e.target.closest('.chapterStep');
   if(arrow)step(arrow.closest('li'),arrow.classList.contains('chapterUp'),arrow)
  };
  list.onkeydown=e=>{
   if(e.target.matches('.chapterGrip')&&['ArrowDown','ArrowUp'].includes(e.key)){
    e.preventDefault();step(e.target.closest('li'),e.key==='ArrowUp',e.target)
   }
  };
  bindDrag(list,update);
  all.onclick=()=>{
   const checks=$$('input',list),on=checks.some(c=>!c.checked);
   checks.forEach(c=>c.checked=on);update()
  };
  $('[data-do="chapterReset"]',pop).onclick=()=>{
   const byKey=new Map(rows().map(row=>[itemOf(row).key,row]));
   list.append(...entries.map(item=>byKey.get(item.key)));
   list.scrollTop=0;update()
  };
  apply.onclick=()=>{
   const current=rows(),chosen=current.filter(r=>$('input',r).checked);
   if(!chosen.length)return;
   selected=chosen.length===current.length?null:new Set(chosen.map(row=>itemOf(row).key));
   arrange(current.map(itemOf));
   try{
    if(sequence.every((item,i)=>item===entries[i]))localStorage.removeItem(storageKey);
    else localStorage.setItem(storageKey,JSON.stringify(sequence.map(item=>item.key)))
   }catch{tell('顺序仅本次有效，本机未能保存设置')}
   if(mode!=='背题')mode='顺序';
   pop.close();renderConfig();
   $('#builder').scrollIntoView({block:'nearest'});
   $('#builder .chapterControl').focus({preventScroll:true})
  };
  update()
 }
 // Capture on the list, so moving a row never detaches the pointer target.
 function bindDrag(list,update){
  let drag,frame;
  const rect=el=>el.getBoundingClientRect();
  function place(){
   const {row,y,offset}=drag;
   const distance=()=>y-offset-rect(row).top;
   let diff=distance();
   while(row.nextElementSibling&&diff>rect(row.nextElementSibling).height/2){
    list.insertBefore(row,row.nextElementSibling.nextElementSibling);
    diff=distance()
   }
   while(row.previousElementSibling&&diff<-rect(row.previousElementSibling).height/2){
    list.insertBefore(row,row.previousElementSibling);
    diff=distance()
   }
   const floor=-row.offsetTop,ceiling=list.scrollHeight-row.offsetTop-row.offsetHeight;
   row.style.transform='translateY('+Math.max(floor,Math.min(ceiling,diff))+'px)'
  }
  function tick(){
   if(!drag||!list.isConnected||!pop.open)return;
   const box=rect(list),edge=Math.min(44,box.height/4);
   const delta=Math.max(-16,Math.min(16,(drag.y-Math.max(box.top+edge,Math.min(box.bottom-edge,drag.y)))*.36));
   if(delta)list.scrollTop+=delta;
   drag.row.style.transform='';place();
   frame=requestAnimationFrame(tick)
  }
  function finish(cancel){
   if(!drag)return;
   cancelAnimationFrame(frame);
   const {row,before,id}=drag;
   drag=null;
   if(list.hasPointerCapture(id))list.releasePointerCapture(id);
   if(cancel)list.insertBefore(row,before);
   row.classList.remove('moving');row.style.transform='';
   list.classList.remove('sorting');
   if(list.isConnected&&pop.open)update()
  }
  list.onpointerdown=e=>{
   if(drag||!e.isPrimary||e.button!==0||!e.target.closest('.chapterGrip'))return;
   e.preventDefault();
   const row=e.target.closest('li');
   drag={row,before:row.nextElementSibling,id:e.pointerId,y:e.clientY,offset:e.clientY-rect(row).top};
   list.setPointerCapture(e.pointerId)
  };
  list.onpointermove=e=>{
   if(e.pointerId!==drag?.id)return;
   if(!drag.moving){
    if(Math.abs(e.clientY-drag.y)<4)return;
    drag.moving=true;list.classList.add('sorting');drag.row.classList.add('moving')
   }
   drag.y=e.clientY;
   cancelAnimationFrame(frame);tick()
  };
  list.onpointerup=e=>{if(e.pointerId===drag?.id)finish(false)};
  list.onpointercancel=list.onlostpointercapture=e=>{if(e.pointerId===drag?.id)finish(true)};
  pop.addEventListener('close',()=>finish(true),{once:true})
 }
 eventMap.chapters=open;
 eventMap.chapterHelp=()=>modal('启用教材章节','<p>导入带教材章节的题库，选择「保留进度更新」，即可按章练习。</p><p class="muted">也可仅导入配套学习包中的教材。若目录包含章号，旧题将按首个有效的教材引用页暂分章。</p><div class="foot">'+button('chapterBook','仅导入教材',null,'outline')+button('upload','导入题库',null,'primary')+'</div>');
 eventMap.chapterBook=()=>{pop.close();return chooseFile('book')};
 return {available,includes,reset,sort,control,preview,summary,caption}
})();
