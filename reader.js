'use strict';
// The course writer stores JSON and WebP entries without compression. A fixed
// ZIP comment points at the index. Never extract filenames or run file content.
const courseCrc=(()=>{
 const table=Uint32Array.from({length:256},(_,n)=>{
  for(let b=8;b;b--)n=(n>>>1)^((n&1)?0xedb88320:0);
  return n
 });
 return bytes=>{
  let sum=-1;
  for(let i=0;i<bytes.length;i++)sum=(sum>>>8)^table[(sum^bytes[i])&255];
  return (sum^-1)>>>0
 }
})();
async function unpackCourse(file,booksOnly=false){
 const MB=1024*1024;
 const check=(ok,msg='学习包不完整或格式不符。请重新选择配套学习包 ZIP，无需解压。')=>{if(!ok)throw Error(msg)};
 const key=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(s);
 const title=s=>typeof s==='string'&&s.trim()&&s.length<=256;
 const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
 check(file.size<=300*MB,'学习包不能超过 300 MB。');
 const status=document.createElement('dialog');
 status.id='courseBusy';status.setAttribute('aria-label','导入学习包');
 status.innerHTML='<strong>正在检查学习包</strong><progress max="100" value="0"></progress><span role="status">读取目录</span><button type="button" class="btn link">取消</button>';
 document.body.append(status);status.showModal();
 $('button',status).onclick=()=>status.close();
 const active=()=>check(status.open,'已取消导入。原有题库和进度未改动。');
 const read=async(from,size)=>new Uint8Array(await file.slice(from,from+size).arrayBuffer());
 async function json(pos,max,end){
  const [a,n,c]=pos;
  check(integer(a,30,end)&&integer(n,1,max)&&a+n<=end);
  const bytes=await read(a,n);
  check(courseCrc(bytes)===c);
  try{return JSON.parse(new TextDecoder().decode(bytes))}catch{throw Error('无法读取学习包的目录或题库。')}
 }
 try{
  const footer=/^TKCOURSE1 (\d{10}) (\d{10}) (\d{10})$/.exec(await file.slice(-42).text());
  check(footer&&(await file.slice(0,2).text())==='PK');
  const pos=footer.slice(1).map(Number),manifest=await json(pos,3*MB,file.size-42);
  check(manifest?.format==='tk.course'&&manifest.version===1&&Array.isArray(manifest.bank));
  const [bankStart,bankSize]=manifest.bank;
  check(integer(bankStart,30,pos[0])&&integer(bankSize,1,64*MB)&&bankStart+bankSize<=pos[0]);
  const data=booksOnly?null:await json(manifest.bank,64*MB,pos[0]),index=manifest.library;
  check((booksOnly||data?.format==='tk.bank'&&Array.isArray(data.questions))&&key(index?.id)&&Array.isArray(index.volumes)&&integer(index.volumes.length,1,50));
  const map=new Map(),parts=[],entries=[];
  let end=manifest.bank[0]+manifest.bank[1];
  for(const v of index.volumes){
   check(key(v?.id)&&!map.has(v.id)&&title(v.title)&&Array.isArray(v.pages)&&integer(v.pages.length,1,5000)&&integer(v.offset,0,v.pages.length-1));
   if(v.pagination!==undefined)check(v.id==='book'&&!v.offset&&validPagination(v.pagination,v.pages.length),'教材的印刷页范围不正确。');
   check(Array.isArray(v.toc)&&v.toc.length<=2000&&v.toc.every(x=>Array.isArray(x)&&integer(x[0],1,v.pages.length)&&title(x[1])));
   map.set(v.id,v);
   for(const entry of v.pages){
    check(Array.isArray(entry)&&entry.length===3);
    const [a,n]=entry;
    check(integer(a,end,pos[0])&&integer(n,24,10*MB)&&a+n<=pos[0]&&entries.length<12000);
    end=a+n;entries.push(entry)
   }
  }
  for(const q of data?.questions||[]){
   if(q?.lesson?.refs){
    check(q.lesson.course===index.id&&Array.isArray(q.lesson.refs));
    for(const r of q.lesson.refs){
     const v=map.get(r.volume);
     check(v&&Array.isArray(r.pages)&&r.pages.every(p=>integer(p,1,v.pages.length-v.offset)))
    }
   }
  }
  // Decouple the stored bytes from a temporary file on the phone. Read bounded
  // chunks and verify every page before any change to the user's database.
  // Skip the ZIP's embedded question data, even when keeping pages from an older package.
  const base=entries[0][0];
  let start=base;
  for(let i=0;i<entries.length;){
   active();
   let j=i,stop=entries[i][0]+entries[i][1];
   while(j+1<entries.length&&entries[j+1][0]+entries[j+1][1]-start<=5*MB){
    j++;stop=entries[j][0]+entries[j][1]
   }
   const bytes=await read(start,stop-start);
   for(;i<=j;i++){
    const [a,n,c]=entries[i],b=bytes.subarray(a-start,a-start+n);
    check(b.length===n&&String.fromCharCode(...b.subarray(0,4))==='RIFF'&&String.fromCharCode(...b.subarray(8,12))==='WEBP'&&courseCrc(b)===c,'学习包内有原页损坏，请重新获取完整的 ZIP 文件。')
   }
   parts.push(new Blob([bytes]));start=stop;
   $('progress',status).value=100*i/entries.length;
   $('span',status).textContent='已校验 '+i+' / '+entries.length+' 页'
  }
  active();
  for(const entry of entries)entry[0]-=base;
  return {data,media:{index,blob:new Blob(parts)}}
 }finally{status.remove()}
}
function printRange(course,volume,fallback){
 if(volume!=='book')return;
 return courseBooks.find(c=>c.id===course)?.pagination||fallback
}
function bookPage(range,n){
 if(n<range.first){
  if(range.contents&&n>=range.contents)return {label:'目录',value:n-range.contents+1,prefix:'目'};
  return {label:'前置',value:n,prefix:'前'}
 }
 if(n>range.last)return {label:'附加',value:n-range.last,prefix:'附'};
 return {label:'印刷',value:n-range.first+1,prefix:''}
}
function printLabel(range,n){
 const {label,value}=bookPage(range,n);
 return label+'页 '+value
}
function printList(range,pages){
 const groups=new Map();
 for(const n of pages){
  const {label,value}=bookPage(range,n);
  if(!groups.has(label))groups.set(label,[]);
  groups.get(label).push(value)
 }
 return [...groups].map(([label,values])=>label+'页 '+values.join('、')).join('　')
}
function refButton(range,p,pdfOnly){
 if(!range)return (pdfOnly?'PDF ':'')+'第 '+p+' 页';
 const {label,value}=bookPage(range,p);
 return '<span>'+(label==='印刷'?'':label)+'第 '+value+' 页</span><small>PDF '+p+'</small>'
}
function sourceLine(refs,mapped){
 if(!mapped.some(Boolean))return '<h5>查阅 PDF 原页</h5><p>'+esc(refs.map(r=>r.label+' '+r.pages.join('、')).join('　'))+'</p>';
 const list=refs.map((r,i)=>esc(r.label)+' '+(mapped[i]?printList(mapped[i],r.pages)+'（PDF '+r.pages.join('、')+'）':'PDF '+r.pages.join('、')));
 return '<h5>查阅原页</h5><p>'+list.join('<br>')+'</p>'
}
function sourceSummary(r,range,pdfOnly){
 const sorted=[...r.pages].sort((a,b)=>a-b);
 return range?printList(range,sorted):(pdfOnly?'PDF ':'')+'第 '+sorted.join('、')+' 页'
}
function lessonHTML(q){
 const l=q.lesson;
 if(!l)return '';
 const refs=l.refs||[],mapped=refs.map(r=>printRange(l.course,r.volume,r.pagination));
 const pageLine=refs.map(r=>r.label+' '+r.pages.join('、')).join('　');
 const citePDF=l.sections.some(([h,t])=>h==='查阅 PDF 原页'&&t===pageLine);
 const text=l.sections.map(([h,t])=>{
  if(refs.length&&h==='查阅 PDF 原页'&&t===pageLine){
   return '<section class="sourceCitation">'+sourceLine(refs,mapped)+'</section>'
  }
  return '<section><h5>'+esc(h)+'</h5><p>'+richText(t)+'</p></section>'
 }).join('');
 const sources=refs.map((r,i)=>{
  const range=mapped[i],pdfOnly=citePDF&&r.volume==='book',numbers=sourceSummary(r,range,pdfOnly);
  const jumps=r.pages.map(p=>'<button type="button" class="btn pageJump" data-preview-page="'+p+'" aria-pressed="'+(p===r.pages[0])+'">'+refButton(range,p,pdfOnly)+'</button>').join('');
  return '<details class="original" data-course="'+esc(l.course)+'" data-volume="'+esc(r.volume)+'" data-page="'+r.pages[0]+'"><summary>'+ic('BookOpen',16)+'<span>'+esc(r.label)+'原文</span><small>'+numbers+'</small>'+ic('ChevronDown',16)+'</summary><div class="jumpLinks">'+jumps+'</div><div class="sourcePreview" aria-live="polite"></div></details>'
 }).join('');
 return '<section class="lesson"><div class="lessonEyebrow">知识点讲解<span>复习整理</span></div><h4>'+esc(l.title)+'</h4>'+text+(sources?'<div class="sourceList" data-refs="'+esc(JSON.stringify(refs))+'">'+sources+'</div>':'')+'</section>'
}
const courseReader=(()=>{
 const get=id=>libraryStore.readCourse(id);
 const volume=(index,id)=>index?.volumes.find(v=>v.id===id);
 const clamp=(n,max)=>Math.max(1,Math.min(n,max));
 const keys=(id,v)=>'tk.read.'+id+'.'+v;
 const rangeFor=(course,v)=>!v.offset&&printRange(course,v.id,v.pagination);
 const pageName=(v,n,range)=>range?printLabel(range,n)+' · PDF '+n:n<=v.offset?'前置页 '+n:'第 '+(n-v.offset)+' 页';
 const pageUrl=(blob,v,n)=>{
  const [start,len]=v.pages[n-1];
  return URL.createObjectURL(blob.slice(start,start+len,'image/webp'))
 };
 const revoke=el=>{
  if(el?.dataset.url){URL.revokeObjectURL(el.dataset.url);delete el.dataset.url}
 };
 const missing='本机还没有配套原页。在「教材管理」点「仅导入教材」，选择配套学习包 ZIP 即可。题库和进度会保留。';
 // Only the footer opens the reader. Each source keeps its own page selection.
 document.addEventListener('click',e=>{
  const btn=e.target.closest('.pageJump[data-preview-page]');
  const d=btn?.closest('details.original');
  if(!d?.open)return;
  if(d.dataset.page===btn.dataset.previewPage&&$('.sourcePreview img',d))return;
  d.dataset.page=btn.dataset.previewPage;
  for(const item of $$('.pageJump',d))item.setAttribute('aria-pressed',String(item===btn));
  preview(d)
 });
 document.addEventListener('toggle',e=>{
  if(e.target.matches?.('details.original'))preview(e.target)
 },true);
 let previewCounter=0;
 async function preview(d){
  const target=$('.sourcePreview',d);
  const token=String(++previewCounter);
  target.dataset.pending=token;
  const active=()=>d.isConnected&&d.open&&target.dataset.pending===token;
  if(!d.open){
   revoke(target);target.replaceChildren();target.removeAttribute('aria-busy');return
  }
  const {course,volume:id,page}=d.dataset;
  target.setAttribute('aria-busy','true');
  // Keep the old sheet's height until the next image is ready, to avoid scroll jumps.
  const link=$('.previewLink',target);
  if(link){link.disabled=true;link.textContent='正在读取原页…'}
  else target.textContent='正在读取原页…';
  let url;
  try{
   const v=volume(await get(course),id);
   if(!active())return;
   const n=Number(page)+(v?.offset||0);
   if(!v?.pages[n-1])throw Error(missing);
   const blob=await libraryStore.readCourse(course,true);
   if(!active())return;
   if(!blob)throw Error(missing);
   const img=new Image();
   const range=rangeFor(course,v),name=pageName(v,n,range);
   img.alt=volumeTitle(v,range)+' · '+name;
   url=pageUrl(blob,v,n);
   await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;img.src=url});
   if(!active())return;
   const sheet=document.createElement('div');
   sheet.className='previewSheet';
   sheet.innerHTML=button('read:'+course+':'+id+':'+page,'打开阅读器 · '+name,null,'previewLink');
   sheet.prepend(img);
   revoke(target);target.replaceChildren(sheet);
   target.dataset.url=url;url=null
  }catch(err){
   if(active()){
    revoke(target);target.textContent=err?.message===missing?missing:'原页读取失败，请重试或重新导入学习包。';
    target.insertAdjacentHTML('beforeend',button('uploadBook','仅导入教材','BookOpen','link small'))
   }
  }finally{
   if(url)URL.revokeObjectURL(url);
   if(active())target.removeAttribute('aria-busy')
  }
 }
 new MutationObserver(records=>{
  for(const record of records)for(const el of record.removedNodes){
   if(el.nodeType!==1)continue;
   if(el.matches('.sourcePreview'))revoke(el);
   el.querySelectorAll('.sourcePreview[data-url]').forEach(revoke)
  }
 }).observe(document.body,{childList:true,subtree:true});
 const dialog=document.createElement('dialog');
 dialog.id='reader';dialog.setAttribute('aria-label','教材与课件');
 document.body.append(dialog);
 let current,blob,v,n,range,usePdf=false,zoom=1;
 dialog.addEventListener('close',()=>{
  if(dialog.open)return;
  revoke(dialog);dialog.replaceChildren();current=blob=v=null;
  document.documentElement.classList.remove('reading')
 });
 const open=()=>{
  if(!dialog.open){dialog.showModal();document.documentElement.classList.add('reading')}
 };
 const inline=(text,fn,cls='outline')=>{
  const el=document.createElement('button');el.type='button';el.className='btn '+cls;el.textContent=text;el.onclick=fn;return el
 };
 async function shelf(id,vid,page){
  if(!id){
   const selected=banks.filter(b=>selection.includes(b.id));
   const ids=uniq(selected.flatMap(b=>b.courses.map(c=>c.id)));
   if(ids.length!==1)return bookManager(ids);
   id=ids[0]
  }
  const index=await get(id);
  if(!index)return bookManager([id]);
  const source=await libraryStore.readCourse(id,true);
  if(!source)throw Error(missing);
  const selected=volume(index,vid||localStorage.getItem('tk.lastVolume.'+id))||index.volumes[0];
  if(vid&&(vid!==selected.id||!selected.pages[Number(page)+selected.offset-1]))throw Error('找不到对应原页，请检查学习包版本。');
  current=index;blob=source;
  dialog.innerHTML='<div class="readHead"><button type="button" class="btn backRead">'+ic('ArrowLeft',18)+'返回</button><select aria-label="切换教材与课件" id="readVolume"></select><button type="button" class="btn readMore" aria-label="教材管理">'+ic('Settings',17)+'</button></div>'+
   '<div class="readNav"><select id="readToc" aria-label="目录"></select><div class="zoomTools"><button type="button" aria-label="缩小">−</button><button type="button" aria-label="恢复适合宽度">100%</button><button type="button" aria-label="放大">＋</button></div></div>'+
   '<div class="readFrame" tabindex="0" aria-label="阅读原页"><div class="bookLeaf"><img draggable="false" alt=""><div class="markLayer"></div></div><p role="alert" hidden>本页读取失败，请重新导入学习包。</p></div>'+
   '<div class="readFoot"><button type="button" class="btn prevRead">'+ic('ChevronLeft',16)+'上一页</button><form id="pageForm"><input id="readNumber" aria-label="跳至页码" type="text" inputmode="numeric" maxlength="6" autocomplete="off"><span id="readTotal"></span><button type="submit" class="btn">跳转</button></form><button type="button" class="btn nextRead">下一页'+ic('ChevronRight',16)+'</button></div>';
  const bar=document.createElement('div');
  bar.className='annotationBar';
  const star=inline('书签',bookmark,'readStar'),mark=inline('划重点',toggleDraw,'markMode'),undo=inline('撤销划线',undoMark,'undoMark');
  bar.append(star,mark,undo,inline('页笔记',pageEditor,'pageEditor'),inline('标注目录',listNotes,'listNotes'));
  $('.readFrame',dialog).before(bar);
  drawEvents($('.bookLeaf',dialog));
  const select=$('#readVolume');
  for(const item of current.volumes)select.add(new Option(volumeTitle(item,rangeFor(id,item)),item.id));
  $('.backRead',dialog).onclick=()=>dialog.close();
  $('.readMore',dialog).onclick=()=>{dialog.close();bookManager()};
  select.onchange=()=>switchTo(volume(current,select.value));
  $('#readToc').onchange=e=>show(Number(e.target.value));
  $('.prevRead',dialog).onclick=()=>show(n-1);
  $('.nextRead',dialog).onclick=()=>show(n+1);
  const input=$('#readNumber');
  const modes=document.createElement('div');
  modes.id='pageModes';modes.setAttribute('role','group');modes.setAttribute('aria-label','选择跳转页码');
  modes.append(inline('印刷页',()=>{usePdf=false;numbering()},'usePrint'),inline('PDF 页',()=>{usePdf=true;numbering()},'usePdf'));
  $('.readFoot',dialog).before(modes);
  input.onfocus=()=>input.select();
  input.oninput=()=>input.setCustomValidity('');
  $('#pageForm').onsubmit=e=>{
   e.preventDefault();
   const value=input.value.trim(),prefix=/^[前目附]/.exec(value)?.[0]||'';
   const p=Number(value.slice(prefix.length));
   const start=range&&!usePdf?range.first-1:v.offset;
   let target=start+p,limit=range&&!usePdf?range.last-start:v.pages.length-start;
   if(prefix==='前'){target=p;limit=range?(range.contents||range.first)-1:v.offset}
   if(prefix==='目'){target=(range?.contents||1)-1+p;limit=range?.contents?range.first-range.contents:0}
   if(prefix==='附'){target=(range?.last||0)+p;limit=range?v.pages.length-range.last:0}
   if(!Number.isInteger(p)||p<1||p>limit){
    input.setCustomValidity(limit?'请输入 1 至 '+limit+' 的页码。':'当前资料不含这类页码。');input.reportValidity();return
   }
   input.blur();show(target)
  };
  $$('.zoomTools button',dialog).forEach((btn,i)=>btn.onclick=()=>scale(i===1?1:zoom+(i-1)*.25));
  const img=$('.readFrame img',dialog);
  img.onerror=()=>{$('.readFrame p',dialog).hidden=false};
  img.ondblclick=()=>{if(!drawing)scale(zoom===1?2:1)};
  open();switchTo(selected,page);$('.backRead',dialog).focus()
 }
 function switchTo(item,page){
  v=item;range=rangeFor(current.id,v);usePdf=false;
  localStorage.setItem('tk.lastCourse',current.id);localStorage.setItem('tk.lastVolume.'+current.id,v.id);
  $('#readVolume').value=v.id;
  const toc=$('#readToc');
  toc.replaceChildren(new Option('目录',''));
  toc.options[0].disabled=true;
  for(const [pos,title] of v.toc)toc.add(new Option(title+' · '+(range?'起于':'')+pageName(v,pos,range),String(pos)));
  zoom=1;
  const saved=Number(localStorage.getItem(keys(current.id,v.id)));
  show(page?Number(page)+v.offset:Number.isInteger(saved)&&saved>0?saved:1)
 }
 function numbering(){
  const input=$('#readNumber'),modes=$('#pageModes');
  modes.hidden=!range;
  let value=n<=v.offset?'前'+n:String(n-v.offset),total=v.pages.length-v.offset;
  if(range){
   const printed=bookPage(range,n);
   const printButton=$('.usePrint',modes),pdfButton=$('.usePdf',modes);
   printButton.textContent=printed.label+'页 '+printed.value;
   pdfButton.textContent='PDF 页 '+n;
   printButton.setAttribute('aria-pressed',String(!usePdf));
   pdfButton.setAttribute('aria-pressed',String(usePdf));
   if(!usePdf){
    value=printed.prefix+printed.value;
    total=printed.prefix==='目'?range.first-range.contents:printed.prefix==='前'?(range.contents||range.first)-1:
     printed.prefix==='附'?v.pages.length-range.last:range.last-range.first+1
   }
  }
  input.value=value;input.setCustomValidity('');
  input.setAttribute('aria-label',range?(usePdf?'跳至 PDF 页':'跳至印刷页'):'跳至页码');
  $('#readTotal').textContent='/ '+total
 }
 function show(p){
  n=clamp(p,v.pages.length);
  localStorage.setItem(keys(current.id,v.id),n);
  const toc=$('#readToc');
  toc.selectedIndex=v.toc.reduce((idx,x,i)=>x[0]<=n?i+1:idx,0);
  const frame=$('.readFrame',dialog),img=$('img',frame);
  $('p',frame).hidden=true;revoke(dialog);
  img.alt=volumeTitle(v,range)+' · '+pageName(v,n,range);
  dialog.dataset.url=pageUrl(blob,v,n);img.src=dialog.dataset.url;
  numbering();
  $('.prevRead',dialog).disabled=n===1;$('.nextRead',dialog).disabled=n===v.pages.length;
  drawing=false;paint();scale(zoom);frame.scrollTo(0,0)
 }
 function scale(z){
  zoom=Math.min(4,Math.max(.75,z));
  const img=$('.bookLeaf',dialog);
  img.style.width=(zoom*100)+'%';img.style.maxWidth=(920*zoom)+'px';
  const buttons=$$('.zoomTools button',dialog);
  buttons[0].disabled=zoom<=.75;buttons[1].textContent=Math.round(zoom*100)+'%';buttons[2].disabled=zoom>=4
 }
 dialog.addEventListener('keydown',e=>{
  if(dialog.querySelector('.noBook')||e.target.matches('input,select,textarea')||!v||!$('#readNumber'))return;
  if(['ArrowLeft','ArrowRight'].includes(e.key)&&!e.altKey&&!e.ctrlKey){
   e.preventDefault();show(n+(e.key==='ArrowLeft'?-1:1))
  }
 });
 let drawing=false;
 const noteKey=()=>[current.id,v.id,n].join('.');
 const here=()=>studyHub.pageNote(noteKey());
 function mutate(value){
  try{studyHub.savePage(noteKey(),value);paint();return true}
  catch(err){$('.annotationBar',dialog).setAttribute('data-error',err.message);return false}
 }
 function rectangle(coords){
  const shape=document.createElement('i');
  const [x,y,w,h]=coords;
  Object.assign(shape.style,{left:x+'%',top:y+'%',width:w+'%',height:h+'%'});
  return shape
 }
 function paint(){
  const a=here(),bar=$('.annotationBar',dialog),star=$('.readStar',bar),tool=$('.markMode',bar);
  delete bar.dataset.error;
  star.innerHTML=ic('Bookmark',15)+(a.star?'已收藏':'书签');
  star.setAttribute('aria-pressed',String(a.star));
  tool.textContent=drawing?'完成划线':'划重点';
  tool.setAttribute('aria-pressed',String(drawing));
  $('.undoMark',bar).disabled=!a.marks.length;
  $('.pageEditor',bar).textContent=a.note?'看笔记':'页笔记';
  $('.bookLeaf',dialog).classList.toggle('drawing',drawing);
  $('.markLayer',dialog).replaceChildren(...a.marks.map(rectangle));
  bar.classList.toggle('drawing',drawing)
 }
 function bookmark(){mutate({star:!here().star})}
 function toggleDraw(){drawing=!drawing;paint()}
 function undoMark(){mutate({marks:here().marks.slice(0,-1)})}
 function drawEvents(leaf){
  let drag=null;
  const pos=e=>{
   const r=leaf.getBoundingClientRect();
   return [(e.clientX-r.left)*100/r.width,(e.clientY-r.top)*100/r.height].map(x=>Math.max(0,Math.min(100,x)))
  };
  function coords(e){
   const [x,y]=pos(e),[l,t]=drag.from;
   const height=Math.max(.85,Math.abs(y-t));
   return [Math.min(x,l),Math.min(100-height,y,t),Math.abs(x-l),height].map(x=>+x.toFixed(3))
  }
  leaf.onpointerdown=e=>{
   if(!drawing||!e.isPrimary||e.button!==0||!$('img',leaf).naturalWidth)return;
   e.preventDefault();leaf.setPointerCapture(e.pointerId);
   drag={key:noteKey(),from:pos(e),id:e.pointerId,shape:rectangle([0,0,0,0])};
   $('.markLayer',leaf).append(drag.shape)
  };
  leaf.onpointermove=e=>{
   if(drag?.id!==e.pointerId||!drawing)return;
   drag.shape.style.cssText=rectangle(coords(e)).style.cssText
  };
  leaf.onpointerup=e=>{
   if(drag?.id!==e.pointerId)return;
   const r=coords(e),valid=drag.key===noteKey()&&drawing&&r[2]>.4;
   drag.shape.remove();drag=null;if(!valid)return;
   if(here().marks.length>=100){$('.annotationBar',dialog).dataset.error='本页已达 100 处标记。';return}
   mutate({marks:[...here().marks,r]})
  };
  leaf.onpointercancel=leaf.onlostpointercapture=()=>{drag?.shape.remove();drag=null}
 }
 function panel(title){
  const host=document.createElement('div');host.className='noBook annotationPanel';
  const h=document.createElement('h2');h.textContent=title;
  const back=inline('返回阅读',()=>host.remove());
  host.append(back,h);dialog.append(host);back.focus();return host
 }
 function pageEditor(){
  const host=panel(volumeTitle(v,range)+' · '+pageName(v,n,range));
  const input=document.createElement('textarea');input.value=here().note;input.maxLength=16000;
  input.placeholder='写下本页的重点或疑问…';input.setAttribute('aria-label','本页笔记');
  const msg=document.createElement('p');
  host.append(input,inline('保存笔记',()=>{
   if(mutate({note:input.value.trim()}))host.remove();
   else msg.textContent='保存失败，请先检查浏览器可用空间。'
  },'primary'),msg);input.focus()
 }
 function listNotes(){
  const host=panel('书签与标注');
  const entries=studyHub.pages(current.id);
  if(!entries.length)host.append('还没有标注。试试为书页加书签，或点击「划重点」后在原页上拖动。');
  for(const [key,a] of entries){
   const [,vid,no]=key.split('.'),book=volume(current,vid);
   if(!book?.pages[+no-1])continue;
   const pageRange=rangeFor(current.id,book);
   const label=[a.star?'书签':'',volumeTitle(book,pageRange),pageName(book,+no,pageRange),a.marks.length?a.marks.length+' 处划线':'',a.note.slice(0,80)].filter(Boolean).join(' · ');
   host.append(inline(label,()=>{host.remove();switchTo(book);show(+no)},'pageAnnotation'))
  }
 }
 function refreshPreviews(id){
  // An older question can still be on screen when its textbook is added.
  for(const list of $$('.sourceList[data-refs]')){
   const details=$$('details.original',list);
   if(details[0]?.dataset.course!==id)continue;
   const refs=JSON.parse(list.dataset.refs),mapped=refs.map(r=>printRange(id,r.volume,r.pagination));
   const line=$('.sourceCitation',list.closest('.lesson'));
   if(line)line.innerHTML=sourceLine(refs,mapped);
   details.forEach((el,i)=>{
    const pdfOnly=line&&refs[i].volume==='book';
    $('summary small',el).textContent=sourceSummary(refs[i],mapped[i],pdfOnly);
    for(const btn of $$('.pageJump',el))btn.innerHTML=refButton(mapped[i],Number(btn.dataset.previewPage),pdfOnly);
    if(el.open)preview(el)
   })
  }
 }
 return {shelf,refreshPreviews}
})();
Object.assign(eventMap,{shelf:()=>courseReader.shelf(),read:courseReader.shelf});
