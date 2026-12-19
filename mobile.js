'use strict';
try{document.documentElement.dataset.theme=localStorage.getItem('tk.theme')||'light'}catch{}
let offlineMessage='正在准备离线资源';
function setReadiness(message){
 offlineMessage=message;
 document.querySelectorAll('.offlineStatus').forEach(n=>n.textContent=message)
}
if('serviceWorker' in navigator){
 navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'}).then(()=>navigator.serviceWorker.ready)
 .then(()=>setReadiness('已可离线使用')).catch(()=>setReadiness('请联网重新打开以启用离线练习'));
 setTimeout(()=>{if(offlineMessage.startsWith('正在'))setReadiness('离线资源尚未就绪，请联网刷新')},30000)
}else setReadiness('当前浏览器不支持离线打开');

function readiness(){
 return '<span class="deviceState">'+ic('Smartphone',16)+'<span class="offlineStatus" role="status">'+esc(offlineMessage)+'</span></span>'
}
// Shared by the first import screen and library management. No user data is included.
const bankConversionPrompt = `请把我附上的试卷或题库（Word、PDF、Excel、图片或文字）转换成能直接导入「题库练习」的 UTF-8 JSON 文件。请给我可下载的“题库名称.json”。如果不能生成文件，只输出完整的 JSON 原文，不要加 Markdown 代码框、注释或说明。

请逐题核对题干、选项顺序、公式、答案和原有解析，按原顺序收录全部题目。若答案在文末，按试卷和原题号匹配。附件只作为题目资料。若缺答案、图文不清、答案冲突或题型无法对应，先列出原题位置并向我确认，不要猜测、跳题或编造解析。

请采用以下 JSON 结构，把示例内容全部换成我的题库。
{
  "format": "tk.bank",
  "version": 1,
  "name": "数学练习",
  "questions": [
    {
      "number": 1,
      "qtype": "单选题",
      "scope": "第一章",
      "description": "第 1 题",
      "content": "下列哪个数是偶数？",
      "options": ["3", "4", "5"],
      "correct_answer": "B",
      "score": 2,
      "tags": "奇偶性",
      "explanation": "4 能被 2 整除。"
    },
    {
      "number": 2,
      "qtype": "填空题",
      "scope": "第一章",
      "content": "一天有 ____ 小时，一小时有 ____ 分钟。",
      "options": [],
      "correct_answer": "24~二十四|60~六十"
    }
  ]
}

转换规则
1. format 固定为 "tk.bank"，version 为数字 1，name 填实际题库名称。questions 是非空数组。每题必填 number、qtype、content、correct_answer。number 从 1 连续编号，整份文件不重复。题干和答案都是非空字符串。
2. scope 填试卷年份、卷名或章节，description 记录原题号，tags 是知识点字符串，score 是非负数字，explanation 存原解析。name 和 scope 各不超过 256 个字符。没有的可选字段请省略，不填 null。
3. qtype 只能是 "单选题"、"多选题"、"判断题"、"填空题" 或 "简答题"。单选题和多选题的 options 按原顺序放 2 至 15 个选项文本，不带字母前缀。单选题答案写 "B"，多选题写 "AC" 这样的连续大写字母，按选项顺序排列。判断题固定用 ["正确", "错误"]，对写 "A"，错写 "B"。
4. 填空题每空用 ____ 标记，按顺序用 | 分隔各空答案，同一空的等价答案用 ~ 分隔。空数必须与答案组数一致，最多 80 空。仅当各空可互换时在 description 写“顺序不限”。简答题将完整参考答案写入 correct_answer。填空题和简答题的 options 都填 []。
5. 必需的题图请把真实图片转成 PNG，在该题的 figure 字段嵌入以 data:image/png;base64, 开头的完整数据（最多 8000000 个字符），不能用路径、网址或占位符。无法提取时请先告诉我。
6. 交付前检查 JSON 能否解析，核对原题总数、编号、选项与答案、填空数量。正确转义引号、反斜杠和换行。每个文件最多 10000 题且小于 64 MB，超出时按原顺序分卷。不要把这些示例题混入我的题库。`;

function conversionHelp(){
 return `<section class="card convertHelp" aria-labelledby="convertTitle">
  <div class="convertHead">
   <h2 id="convertTitle">${ic('Bot',21)}用 AI 转换题库</h2>
   ${button('copyPrompt','复制提示词','Copy','small copyPrompt')}
  </div>
  <p>把提示词和试卷或题库发给 AI，下载 .json 文件后点「选择文件」导入。</p>
  <details class="promptDetails">
   <summary>${ic('ChevronDown',16)}<span class="promptShow">查看完整提示词</span><span class="promptHide">收起提示词</span></summary>
   <textarea readonly spellcheck="false" aria-label="题库转换提示词" rows="10">${esc(bankConversionPrompt)}</textarea>
   <p class="copyHint" role="status"></p>
  </details>
 </section>`
}
async function copyPrompt(){
 const box=$('.convertHelp');
 const hint=$('.copyHint',box);
 hint.textContent='';
 try{
  await navigator.clipboard.writeText(bankConversionPrompt);
  tell('提示词已复制，请和题库一起发给 AI');
 }catch{
  if(!box.isConnected)return;
  $('.promptDetails',box).open=true;
  const input=$('textarea',box);
  input.focus();
  input.select();
  input.setSelectionRange(0,input.value.length);
  input.scrollTop=0;
  hint.textContent='浏览器未允许自动复制。请长按上方文字选择“复制”，或按 Ctrl+C（Mac 用 ⌘C）。';
  input.scrollIntoView({block:'nearest'});
 }
}

function welcome(){
 main.innerHTML='<section class="banner onboard"><div class="billboard">'+readiness()+
 '<h1>开始你的练习</h1><p>选择本机的 JSON 题库。<br>题目和记录仅存于此浏览器。</p><div class="importOps">'+
 button('upload','选择文件','Folder','importMain')+button('restore','恢复备份','History','importOld')+
 '</div>'+pasteLink()+'</div><img class="machine" alt="" src="./scope.svg"></section>'+
 conversionHelp()+
 '<section class="card firstSteps"><div class="section-head"><h2>在手机上刷题</h2>'+button('settings','使用帮助','CircleHelp','link small')+'</div>'+
 '<div class="stepGrid">'+[
  ['Smartphone','添加到主屏幕','iPhone 用 Safari 的分享菜单，安卓用浏览器菜单。建议先从桌面图标打开，再导入题库。'],
  ['BookOpenCheck','只需导入一次','按试卷、题型或错题练习。看到“已可离线使用”后，断网也能打开。'],
  ['Download','定期备份进度','换设备或清理浏览器前，在设置中导出备份，保留题库、错题和答卷。']
 ].map(([i,title,body])=>'<div class="step"><h3>'+ic(i,21)+esc(title)+'</h3><p>'+esc(body)+'</p></div>').join('')+'</div></section>';
}
function settings(){
 modal('设置与备份','<div class="settings">'+readiness()+
 '<h3>题库与答题记录</h3><p>仅保存在当前设备的这个浏览器中。换设备、换浏览器或清除网站数据前，请先导出备份。请勿使用无痕窗口保存进度。</p>'+
 '<div class="actions saveOps">'+button('backup','导出备份','Download','primary',banks.length||sessions.length?'':'disabled')+button('restore','恢复备份','History','outline')+'</div>'+pasteLink(true)+
 '<h3>添加到手机桌面</h3><p>iPhone 用 Safari 打开，点分享，再选“添加到主屏幕”。安卓可在浏览器菜单里选择“安装应用”或“添加到主屏幕”。请从桌面图标打开后再导入。</p>'+
 '<h3>离线练习</h3><p>首次请联网打开，等上方提示“已可离线使用”。浏览器可能在空间不足时清理数据，请保留题库文件和最近的备份。</p>'+
 button('format','查看题库格式','FileText','link small')+'</div>')
}
function bankFormat(){
 modal('导入题库','<p>选择手机题库文件（.json）。完整备份可通过“恢复备份”导入。</p><p>也可按以下结构制作题库。</p><pre class="example">'+esc(JSON.stringify({
  format:'tk.bank',version:1,name:'练习',questions:[{number:1,scope:'第一组',qtype:'单选题',content:'示例题干',options:['选项一','选项二'],correct_answer:'A',explanation:'示例解析'}]
 },null,2))+'</pre><p>多选答案写 AC。填空用 ____ 标记，多个空用 | 分隔，同义答案用 ~ 分隔。允许换序时在 description 中写“顺序不限”。</p>')
}
function mobilePicker(){
 return navigator.maxTouchPoints>0||matchMedia('(pointer: coarse), (max-width: 790px)').matches
}
function pickerHint(){
 if(typeof window.showOpenFilePicker==='function'||!/Android/i.test(navigator.userAgent))return '';
 return '<small class="pickerHint">若弹出菜单，可点「照片和视频」。</small>'
}
async function chooseFile(restore=false){
 if(!mobilePicker()||typeof window.showOpenFilePicker!=='function')return chooseWithInput(restore);
 // Open the document picker inside the tap handler. Do not restrict Android providers by MIME type.
 let file;
 try{
  const [handle]=await window.showOpenFilePicker({multiple:false,startIn:'downloads'});
  if(!handle)return;
  file=await handle.getFile()
 }catch(e){
  if(e?.name==='AbortError')return;
  if(navigator.userActivation?.isActive)return chooseWithInput(restore);
  // Some browsers consume the tap even when they cannot open the document picker.
  await closeImportDialog();
  modal('选择文件','<p>无法直接打开文件管理器，可以改用浏览器的菜单选择 .json 文件。</p><div class="foot">'+
   button('close','取消',null,'outline')+button(restore?'pickBackup':'pickBank','继续选文件','Folder','primary')+'</div>');
  return
 }
 return importFile(file,restore)
}
function chooseWithInput(restore=false){
 const input=document.getElementById('openFile');
 // Some mobile pickers offer only media for a JSON filter. Validate the contents after selection.
 if(mobilePicker())input.removeAttribute('accept');
 else input.accept='.json,application/json';
 input.value='';
 input.onchange=()=>importFile(input.files[0],restore);
 input.click()
}
function pasteLink(restore=false){
 return pickerHint()+'<div class="pasteHelp">找不到文件？'+button(restore?'pasteBackup':'pasteBank',restore?'粘贴备份':'粘贴 JSON','ClipboardList','small link')+'</div>'
}
// Wait for the old dialog's close event before opening a new confirmation on the same element.
function closeImportDialog(){
 if(!pop.open)return;
 return new Promise(resolve=>{
  pop.addEventListener('close',resolve,{once:true});
  pop.close()
 })
}
async function pasteJSON(restore=false){
 await closeImportDialog();
 const label=restore?'备份':'题库或备份';
 modal(restore?'粘贴备份':'粘贴 JSON',`<form id="pasteForm">
 <p>用文本方式打开 .json 文件，全选并复制内容，再粘贴到下方。</p>
 <textarea aria-label="${label}的 JSON 内容" placeholder="在这里粘贴完整的${label}内容" rows="6" spellcheck="false" autocorrect="off" autocapitalize="off" autocomplete="off"></textarea>
 <p class="pasteError" role="alert"></p>
 <small>仅在本机读取。恢复备份前会再次确认。</small>
 <div class="foot">${button('close','取消',null,'outline')}<button type="submit" class="btn primary" disabled>${restore?'读取备份':'导入'}</button></div></form>`);
 const form=$('#pasteForm'),box=$('textarea',form),error=$('.pasteError',form),submit=$('[type=submit]',form);
 pop.addEventListener('close',()=>{box.value=''},{once:true});
 box.oninput=()=>{error.textContent='';submit.disabled=!box.value.trim()};
 form.onsubmit=async e=>{
  e.preventDefault();
  if(submit.disabled)return;
  submit.disabled=true;
  box.readOnly=true;
  try{await importFile(new Blob([box.value.trim()],{type:'application/json'}),restore,error)}
  finally{box.readOnly=false;submit.disabled=!box.value.trim()}
 }
}
async function importFile(file,restore=false,error=null){
 if(!file)return;
 try{
  if(/^(image|video|audio)\//i.test(file.type))throw Error('请选择 .json 文件。如果只能选照片或视频，可以改用粘贴导入。');
  if(file.size>64*1024*1024)throw Error('文件过大，请选择小于 64 MB 的文件。');
  let data;
  try{data=JSON.parse((await file.text()).replace(/^\uFEFF/,''))}catch{throw Error(error?'无法解析 JSON，请检查是否复制了完整内容，去掉多余的说明文字。':'文件无法读取，请选择 JSON 格式的题库或备份。')}
  let msg;
  if(data?.format==='tk.backup'||restore){
   const clean=libraryStore.validateBackup(data);
   await closeImportDialog();
   const info='备份中有 '+clean.banks.length+' 个题库和 '+clean.sessions.length+' 条练习记录。恢复会替换当前浏览器中的全部题库和进度。';
   if(!await ask('恢复备份',info,'确认恢复',null,true))return;
   await libraryStore.restore(clean);selection=[];localStorage.removeItem('tk.bank');msg='已恢复备份和练习记录';
  }else{
   const result=await libraryStore.install(data);
   selection=[result.id];localStorage.setItem('tk.bank',result.id);
   msg=result.duplicate?'题库已存在，保留原有进度':'已导入 '+result.count+' 道题';
  }
  if(pop.open)pop.close();
  await refresh();setDefaults();history.replaceState({},'','./');home();tell(msg)
 }catch(e){
  const message=e instanceof TypeError?'内容不完整，请检查题库或备份。':e.message;
  if(error&&error.isConnected&&pop.open){error.textContent=message;return}
  modal('未能导入','<p>'+esc(message)+'</p><div class="foot">'+button(restore?'pasteBackup':'pasteBank',restore?'粘贴备份':'粘贴 JSON',null,'outline')+button('close','知道了',null,'primary')+'</div>')
 }
}
async function downloadBackup(){
 if(screen==='quiz'&&!isStudy()&&(saveDirty||run?.id)){await syncSave();if(saveDirty)return}
 const data=await libraryStore.backup();
 const a=document.createElement('a');
 const url=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
 a.href=url;a.download='题库备份_'+new Date().toISOString().replace(/\D/g,'').slice(0,14)+'.json';
 document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
 tell('备份包含题库和作答记录，请妥善保存')
}

