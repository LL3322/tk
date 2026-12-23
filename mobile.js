'use strict';
const skins={jade:'远山青黛',orbit:'星轨观测站',desk:'晚霞书房',coast:'晴海列车',classic:'经典'};
function applyTheme(){
 const root=document.documentElement,skin=localStorage.getItem('tk.skin');
 root.dataset.skin=Object.hasOwn(skins,skin)?skin:'classic';
 root.dataset.theme=localStorage.getItem('tk.theme')==='dark'?'dark':'light'
}
try{applyTheme()}catch{}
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
const bankConversionPrompt = String.raw`请把我附上的试卷或题库（Word、PDF、Excel、图片或文字）转换成能直接导入「题库练习」的 UTF-8 JSON 文件。请给我可下载的“题库名称.json”。如有图，请用能处理文件的工具提取原图并写入 JSON。若无法提取或生成带图文件，先告知受影响的题号和原因，不能交付缺图题库。仅在纯文字题库且不能生成文件时，只输出完整的 JSON 原文，不要加 Markdown 代码框、注释或说明。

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
      "content": "若 $x=8$，则 $\\frac{x}{2}$ 等于多少？",
      "figures": [],
      "options": ["$3$", "$4$", "$5$"],
      "option_figures": [[], [], []],
      "correct_answer": "B",
      "score": 2,
      "tags": "代入求值",
      "explanation": "代入可得 $\\frac{8}{2}=4$。",
      "explanation_figures": []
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
如能核实配套教材目录和题目归属，可在每题附加 "chapter":{"number":2,"title":"一元二次方程"}。number 用教材的正整数章号，title 填不带章号的章名（最多 256 字）。保留 scope 中的试卷出处。跨章题按主要考点只归入一章，不要用课件章号代替教材章号，无法核实就省略。
试卷题如能核实原卷信息，可附 "paper":{"number":2,"total":40,"status":"verified"}。同一套原卷用相同的 scope。paper.number 是从 1 起的原卷题号，paper.total 是整套卷子的题号上限，缺号也计在内。同卷同一编号只收一次，保留该题的各小问。无法确认原卷编号或总数时省略 paper。status 取 verified（原题已核实）、partial（有裁切或待核内容）或 substitute（代练）。不要把代练标作已核实的原题。
3. qtype 只能是 "单选题"、"多选题"、"判断题"、"填空题"、"简答题" 或 "分析题"。单选题和多选题的 options 按原顺序放 2 至 15 个选项文本，不带字母前缀。纯图片选项写空字符串 ""，保留它在数组中的位置。单选题答案写 "B"，多选题写 "AC" 这样的连续大写字母，按选项顺序排列。判断题固定用 ["正确", "错误"]，对写 "A"，错写 "B"。
4. 填空题每空用 ____ 标记，按顺序用 | 分隔各空答案，同一空的等价答案用 ~ 分隔。空数必须与答案组数一致，最多 80 空。允许调换次序时可用 "blank_groups":[[1,2,3],[4,6]]，表示前 3 空组内可换序，第 4 和第 6 空也可互换。空号从 1 起，同一空号不能重复出现，未列出的空位置固定。只有全部空都能互换时才可在 description 写“顺序不限”。填空题、简答题和分析题的 options 都填 []。
简答题和分析题将完整参考答案写入 correct_answer。可按原答案分出便于逐条自评的要点，写入可选字段 points，最多 80 个非空字符串。例如 "points":["明确假设条件","推导关系式","说明结论及适用范围"]。请用具体答案替换示例，不另造评分标准。不能可靠拆分时省略 points。

数学公式的处理
题干、选项、解析、参考答案和要点中的公式，请用 KaTeX 支持的 LaTeX 写法。行内公式用 $...$，独占一行用 $$...$$。准确保留分子、分母、上下标、根号、括号与单位。公式能清楚辨认时转写为数学式，电路图、波形图等仍保留原图。图中标注不要删掉。
JSON 文件中公式命令的每一个反斜杠必须写成两个。例如 "content": "已知 $v_{0}=2$，求 $\\frac{v_{0}^{2}}{2}$。"。请用 JSON 序列化工具生成文件，重新读取后检查公式命令只剩一个反斜杠。不要用 HTML、外部链接或自定义宏。
选择题和判断题的 correct_answer 只写字母。填空题的 ____ 放在公式外，correct_answer 用便于键盘输入的普通文字或数字，保留 | 和 ~ 的分隔规则，完整公式可写在 explanation 中。
选择题和判断题支持 option_explanations，按 options 原始顺序为每项写一条理由，组成等长的字符串数组，每项最多 6000 字。在资料足够时，请分别说明各项为什么应选或不选。注意题目是选正确还是选错误的说法，不要只重复结论或写死选项字母。依据不足时省略这个字段，不编造理由。
若分析题把候选项直接列在题干里，也可用 option_explanations 按顺序提供 2 至 15 条解析。这种题请在每条开头写明原标号和判断条件，网站按原文展示，不自动判定选项。

带图题的处理
5. 按原顺序提取每张图。扫描件可从清晰页面逐图裁切，保留电路连接、坐标轴、单位、图号和标注。不要把不同选项合成一张图，不要把答案或解析裁进题干。纯图片题干可在 content 写“请看图作答。”，原题中的问题和填空位置仍须保留。
6. 每张图都是一个完整字符串，用程序将实际图片字节做 Base64 编码，再加上匹配的前缀 data:image/png;base64, 或 data:image/jpeg;base64, 。线条图优先使用 PNG。每张图含前缀最多 8000000 个字符，无换行。禁止使用路径、网址、手编数据、占位文字、图片对象或省略号。
7. 每题有三个可选的图片字段，无图的字段可以省略。
   figures 是题干图片的一维数组，按原顺序放一张或多张图。新文件不再填写旧字段 figure。
   option_figures 是二维数组，外层长度必须和 options 相同。第一个子数组放 A 的图，第二个放 B 的图，依此类推。无图的选项必须保留 []，有图有文字时两者都要保留。任何选项都不能同时缺文字和图片。
   explanation_figures 是解析图片的一维数组，按原顺序放参考答案、解题步骤或解析中的图片，只在查看答案时显示。若简答题或分析题的原答案全是图片，可将 correct_answer 写成“见解析图”并附上原答案图。
8. 例如某题题干两张图，A 只有一张图，B 只有文字，C 有文字和两张图，解析一张图。构建时应使用下面的对应关系。图名均为程序变量，输出 JSON 时必须替换成实际图片字符串。
   figures = [题图1, 题图2]
   options = ["", "B的原文", "C的原文"]
   option_figures = [[A图], [], [C图1, C图2]]
   explanation_figures = [解析图1]

补充知识点
如提供了教材或课件，在每道题的 explanation 中先解释本题，再按需增加可选的 lesson 字段，例如 "lesson":{"title":"知识点名称","sections":[["基本原理","说明概念和前提"],["如何应用","用例子解释步骤"],["容易混淆","说明易错处"]]}。每项是由小标题和正文组成的数组，最多 12 项。请实际填写这些内容，公式仍用上述格式。把提炼的讲解和逐字原文分开，只有能核实来源时才标出教材印刷页或课件章节及页码。不要编造引文、页码、course 或 refs。原页阅读功能由配套学习包提供，普通 JSON 无需这些字段。

交付检查
9. 重新读取生成的 JSON，核对题数、编号、选项与答案、填空数量和每题各位置的图数。逐图解码并确认可以打开，检查图文对应和清晰度。正确转义引号、反斜杠和换行。每个文件最多 10000 题且小于 64 MB，超出时按原顺序分卷，每卷是独立完整的题库。不要把示例题混入我的题库。`;

function conversionHelp(){
 return `<section class="card convertHelp" aria-labelledby="convertTitle">
  <div class="convertHead">
   <h2 id="convertTitle">${ic('Bot',21)}用 AI 转换题库</h2>
   ${button('copyPrompt','复制提示词','Copy','small copyPrompt')}
  </div>
  <p>把提示词和试卷原文件一起发给 AI，下载 .json 文件后点「选择文件」导入。可一起提供教材和课件，让 AI 按知识点讲解。支持公式和图片。</p>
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
 '<h1>开始你的练习</h1><p>选择 JSON 题库或学习包 ZIP，无需解压。<br>题目和记录仅存于此浏览器。</p><div class="importOps">'+
 button('upload','选择文件','Folder','importMain')+button('restore','恢复备份','History','importOld')+
 '</div>'+pasteLink()+'</div><img class="machine" alt="" src="./scope.svg"></section>'+
 bookEntry()+
 conversionHelp()+
 '<section class="card firstSteps"><div class="section-head"><h2>在手机上刷题</h2>'+button('settings','使用帮助','CircleHelp','link small')+'</div>'+
 '<div class="stepGrid">'+[
  ['Smartphone','添加到主屏幕','iPhone 用 Safari 的分享菜单，安卓用浏览器菜单。建议先从桌面图标打开，再导入题库。'],
  ['BookOpenCheck','只需导入一次','按试卷、题型或错题练习。看到“已可离线使用”后，断网也能打开。'],
  ['Download','定期备份进度','换设备或清理浏览器前，在设置中导出备份，保留题库、错题和答卷。']
 ].map(([i,title,body])=>'<div class="step"><h3>'+ic(i,21)+esc(title)+'</h3><p>'+esc(body)+'</p></div>').join('')+'</div></section>';
}
const isWeChat=()=>/MicroMessenger/i.test(navigator.userAgent);
function progressEntry(){
 const note=banks.length?
  '原浏览器导出一份进度文件，在新浏览器导入即可。两边题库相同，也可复制短码。':
  '请先导入对应的题库或学习包，再到这里导入进度。';
 return '<section class="moveEntry"><h3>跨浏览器转移进度</h3><p>'+note+'</p><div class="moveOps">'+
 (banks.length?button('copyProgress','导出进度','Download','outline'):button('upload','选择题库','Folder','primary'))+
 button('pasteProgress','导入进度','Upload',banks.length?'primary':'outline',banks.length?'':'disabled')+'</div></section>'
}
function settings(){
 const goal=libraryStore.mastery();
 modal('设置与备份','<div class="settings">'+readiness()+
 studyHub.themeEntry()+
 '<div class="studySettings">'+button('preferences','学习计划与显示','SlidersHorizontal','outline small')+button('keySettings','快捷键','Settings','outline small')+'</div>'+
 '<label class="masterySetting">错题掌握标准<select id="mastery">'+[1,2,3].map(n=>'<option value="'+n+'" '+(n===goal?'selected':'')+'>连续答对 '+n+' 次</option>').join('')+'</select></label>'+
 '<p id="masteryHint" role="status">达标后自动移出错题本。手动移出会保留原来的对错记录。</p>'+
 '<div id="undoEntry" hidden></div>'+progressEntry()+
 '<h3>文件备份</h3><p>含题库、作答、笔记、收藏、阅读进度、设置和考试记录。文件包含个人信息，请妥善保管。</p>'+
 '<div class="actions saveOps">'+button('backup','导出备份','Download','outline')+button('restore','恢复备份','History','outline')+'</div>'+pasteLink(true)+
 (banks.length?'<div class="mergeEntry">'+button('merge','合并进度','History','outline small')+'<span>从旧备份补入记录，保留本机题库。</span></div>':'')+
 '<h3>教材与课件</h3><p>备份含题内配图和原页索引。换浏览器后，到「教材管理」用原学习包 ZIP 补齐原页。教材与题库无论先导入哪一个，都会按课程标识关联。</p>'+button('books','教材管理','BookOpen','link small')+
 '<h3>添加到手机桌面</h3><p>iPhone 用 Safari 打开，点分享，再选“添加到主屏幕”。安卓可在浏览器菜单里选择“安装应用”或“添加到主屏幕”。请从桌面图标打开后再导入。</p>'+
 '<h3>离线练习</h3><p>首次请联网打开，等上方提示“已可离线使用”。浏览器可能在空间不足时清理数据，请保留题库文件和最近的备份。</p>'+
 button('format','查看题库格式','FileText','link small')+'</div>')
 const select=$('#mastery'),hint=$('#masteryHint'),slot=$('#undoEntry');
 select.onchange=async()=>{
  try{
   localStorage.setItem('tk.mastery',select.value);
   await refresh();
   hint.textContent='已更新。当前范围还有 '+wrongCount()+' 道错题待巩固。';
   if(screen==='home')home();
   else if(screen==='wrong')await wrongBook();
   else header()
  }catch(e){select.value=String(libraryStore.mastery());hint.textContent='更新失败，'+e.message}
 };
 libraryStore.undoInfo().then(info=>{
  if(!info||!slot.isConnected)return;
  slot.hidden=false;
  slot.innerHTML='<div><strong>上次'+esc(info.action)+'</strong><small>'+esc(new Date(info.at).toLocaleString())+'</small></div>'+
   button('undoImport:'+info.at,'撤销','RotateCcw','outline small')
 }).catch(e=>{slot.hidden=false;slot.textContent=e.message})
}
async function undoImport(at){
 await closeImportDialog();
 const info=await libraryStore.undoInfo();
 if(!info||info.at!==Number(at))return tell('撤销记录已变化，请重新打开设置');
 await saveForTransfer();
 if(!await ask('撤销'+info.action,'将回到 '+new Date(info.at).toLocaleString()+' 操作前的状态。之后新增的练习、笔记和设置也会被替换，建议先导出当前备份。','确认撤销',null,true))return;
 await libraryStore.undo(info.at);window.examProfile?.stop?.();
 selection=[];clearInterval(timerRef);
 await refresh();setDefaults();history.replaceState({},'','./');home();tell('已撤销'+info.action)
}
function bankFormat(){
 modal('导入题库','<p>选择题库（.json）或配套学习包（.zip，无需解压）。完整备份可通过“恢复备份”导入。</p><p>也可按以下结构制作题库。</p><pre class="example">'+esc(JSON.stringify({
  format:'tk.bank',version:1,name:'练习',questions:[{number:1,scope:'第一组',qtype:'单选题',content:'示例题干',figures:[],options:['选项一','选项二'],option_figures:[[],[]],correct_answer:'A',explanation:'示例解析',explanation_figures:[]}]
 },null,2))+'</pre><p>多选答案写 AC。填空用 ____ 标记，多个空用 | 分隔，同义答案用 ~ 分隔。允许换序时在 description 中写“顺序不限”。</p>'+
 '<p>部分填空可互换时，填写 "blank_groups":[[1,2,3],[4,6]]。空号从 1 开始，全组不可重复，同组内可换序，其他空固定。</p>'+
 '<p>原卷题可加 "paper":{"number":2,"total":40,"status":"verified"}。按 scope 和原卷题号汇总，状态分别为 verified（已核实）、partial（不完整）、substitute（代练）。</p>'+
 '<p>公式用 $...$ 包围，独占一行用 $$...$$。例如在 JSON 文件中写 "$\\\\frac{x_{1}}{2}$"。填空标记放在公式外，填空答案保留普通文字或数字。</p>'+
 '<p>简答题和分析题用 correct_answer 存完整参考答案，options 填 []。可用 points 数组按顺序列出自评要点，最多 80 条非空文字。</p>'+
 '<p>选择题和判断题可用 option_explanations 逐项解释。按选项原顺序填写等长的文字数组，打乱选项后会自动对应。</p>'+
 '<p>题干图放在 figures，解析图放在 explanation_figures。选项图放在 option_figures，每个选项对应一个数组，无图用 []，纯图片选项在 options 中填空字符串。无图的字段可以省略，原来的 figure 单图仍可用。</p>'+
 '<p>每张图用完整的 PNG 或 JPEG 数据字符串，以 data:image/png;base64, 或 data:image/jpeg;base64, 开头，最多 8000000 个字符。点击图片可放大，点击选项字母或文字作答。</p>')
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
  modal('选择文件','<p>无法直接打开文件管理器，可以改用浏览器的菜单选择题库或学习包文件。</p><div class="foot">'+
   button('close','取消',null,'outline')+button(restore==='book'?'pickBook':restore==='merge'?'pickMerge':restore?'pickBackup':'pickBank','继续选文件','Folder','primary')+'</div>');
  return
 }
 return importFile(file,restore)
}
function chooseWithInput(restore=false){
 const input=document.getElementById('openFile');
 // Some mobile pickers offer only media for a JSON filter. Validate the contents after selection.
 if(mobilePicker())input.removeAttribute('accept');
 else input.accept=restore==='book'?'.zip,application/zip':restore?'.json,application/json':'.json,.zip,application/json,application/zip';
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
  if(restore==='book'){
   if(await file.slice(0,2).text()!=='PK')throw Error('仅导入教材需要配套学习包 ZIP。无需解压，普通 PDF、JSON 或自行压缩的文件不能直接导入。');
   const {media}=await unpackCourse(file,true);
   await libraryStore.installCourse(media);
   const id=media.index.id,count=linkedBanks(id).length;
   return await bookChanged(id,count?'已导入教材，自动关联 '+count+' 个题库。':'已导入教材。稍后导入配套题库即可自动关联。')
  }
  if(/^(image|video|audio)\//i.test(file.type))throw Error('请选择题库 JSON 或配套学习包 ZIP。');
  let data,media;
  if(/\.zip$/i.test(file.name)||file.type==='application/zip'||(!error&&file.slice&&await file.slice(0,2).text()==='PK')){
   if(restore)throw Error('请在「题库管理」中选择学习包。恢复备份和合并进度请使用备份 JSON。');
   ({data,media}=await unpackCourse(file))
  }else{
   if(file.size>64*1024*1024)throw Error('JSON 文件过大，请选择小于 64 MB 的文件。');
   try{data=JSON.parse((await file.text()).replace(/^\uFEFF/,''))}catch{throw Error(error?'无法解析 JSON，请检查是否复制了完整内容，去掉多余的说明文字。':'文件无法读取，请选择 JSON 格式的题库或备份。')}
  }
  let msg;
  await saveForTransfer();
  if(data?.format==='tk.progress-file'){
   if(!banks.length)throw Error('这是进度文件。请先导入对应的题库或学习包，再到「设置与备份 → 导入进度」选择此文件。');
   return await mergeTransfer(await progressWire.readFile(data))
  }
  if(data?.format==='tk.backup'||restore){
   const clean=libraryStore.validateBackup(data);
   if(restore==='merge'||banks.length){
    const merged=await libraryStore.mergeBackup(clean,rows=>mergePreview(rows,'backup',restore!=='merge'));
    if(!merged)return;
    if(merged!=='restore'){
     selection=[merged.id];localStorage.setItem('tk.bank',merged.id);
     msg='已合并进度，新增 '+merged.added+' 次作答、'+merged.imported+' 份答卷'+(merged.extended?'，更新 '+merged.extended+' 份答卷':'')+'。可在设置中撤销'
    }
   }
   if(!msg){
    await closeImportDialog();
    const info='备份中有 '+clean.banks.length+' 个题库和 '+clean.sessions.length+' 份答卷。恢复会替换本机全部题库和进度。'+
     (clean.profile?'个人笔记、收藏、设置和考试记录也会从备份恢复。':'旧备份不含个人资料，将保留本机设置和可匹配题目的资料。')+
     '系统仅保留最近一次操作前的快照，可在设置中撤销。';
    if(!await ask('恢复备份',info,'确认恢复',null,true))return;
    await libraryStore.restore(clean);selection=[];localStorage.removeItem('tk.bank');msg='已恢复备份，可在设置中撤销';
   }
  }else{
   const result=await libraryStore.install(data,rows=>mergePreview(rows,'bank'),media);
   if(!result)return;
   selection=[result.id];localStorage.setItem('tk.bank',result.id);
   msg=result.updated?'已保留进度，新增 '+result.added+' 题，共 '+result.count+' 题':result.duplicate?'题库已存在，保留原有进度':'已导入 '+result.count+' 道题';
   if(media)msg+='，教材与课件已保存';
  }
  if(pop.open)pop.close();
  clearInterval(timerRef);window.examProfile?.stop?.();
  await refresh();
  if(!media&&data?.format==='tk.bank'&&banks.find(b=>b.id===selection[0])?.courses.some(c=>c.available))msg+='，已自动关联教材';
  setDefaults();history.replaceState({},'','./');home();tell(msg)
 }catch(e){
  const message=e instanceof TypeError?'内容不完整，请检查题库或备份。':e.message;
  if(error&&error.isConnected&&pop.open){error.textContent=message;return}
  if(restore==='book')return modal('未能导入教材','<p>'+esc(message)+'</p><div class="foot">'+button('books','教材管理',null,'outline')+button('uploadBook','重选 ZIP','Folder','primary')+'</div>');
  modal('未能导入','<p>'+esc(message)+'</p><div class="foot">'+button(restore==='merge'?'mergePaste':restore?'pasteBackup':'pasteBank',restore?'粘贴备份':'粘贴 JSON',null,'outline')+button('close','知道了',null,'primary')+'</div>')
 }
}
function openMerge(){
 modal('合并进度','<div class="mergeBox"><h3>把旧备份的记录带到本机</h3>'+
 '<p>先导入新版题库，再选择之前导出的「题库备份」文件。核对匹配结果后再合并，其他题库不会被替换。</p>'+
 '<div class="mergeTip">旧进度还在这台设备上？在「题库管理」选择新版题库文件，点「保留进度更新」即可。</div>'+
 pickerHint()+'<div class="mergeActions">'+button('mergePick','选择旧备份','Folder','primary')+button('mergePaste','粘贴备份','ClipboardList','outline')+'</div></div>')
}
document.addEventListener('DOMContentLoaded',()=>{
 Object.assign(eventMap,{undoImport,merge:openMerge,mergePick:()=>chooseFile('merge'),pickMerge:()=>chooseWithInput('merge'),mergePaste:()=>pasteJSON('merge')})
});
function mountConflicts(plan,moving,selection){
 const all=plan.conflicts(),different=all.filter(row=>row.differs);
 const source=moving?'来源':'备份',size=6;
 const root=$('#mergeConflicts'),priority=$('#mergePriority');
 const chosen=selection.choices;
 priority.value=selection.priority;
 root.innerHTML='<div class="conflictHead"><strong>逐题核对</strong><span id="chosenCount" role="status"></span></div>'+
  (different.length&&different.length<all.length?'<label class="differentOnly"><input type="checkbox" checked>只看状态不同的 '+different.length+' 题</label>':'')+
  '<div id="conflictRows"></div><div id="conflictPages"></div>';
 const filter=$('.differentOnly input',root),list=$('#conflictRows'),pager=$('#conflictPages');
 const selected=row=>chosen[row.qid]||'local';
 const updateCount=()=>{
  const count=all.filter(row=>selected(row)==='file').length;
  $('#chosenCount').textContent='本机 '+(all.length-count)+' 题 · '+source+' '+count+' 题'
 };
 function side(row,where){
  const record=row[where],name=where==='local'?'本机':source;
  const status=record.status==='removed'?'已移出':record.status==='wrong'?(record.correct?'待巩固':'答错'):'答对';
  const last=record.at?new Date(record.at).toLocaleString('zh-CN',{year:'numeric',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}):'无时间记录';
  const detail=record.correct?'连对 '+record.streak+' 次':'最近答错';
  return '<label class="mergeSide"><input type="radio" name="mergeQ'+row.qid+'" data-qid="'+row.qid+'" value="'+where+'" '+(selected(row)===where?'checked':'')+'>'+
   '<span><b>'+name+' · '+status+'</b><small>'+detail+' / 共 '+record.attempts+' 次</small><small>'+esc(last)+'</small></span></label>'
 }
 let page=0;
 function render(){
  const rows=filter?.checked?different:all,total=Math.ceil(rows.length/size);
  list.innerHTML=rows.slice(page*size,(page+1)*size).map(row=>{
   const number=[row.scope,'第 '+row.number+' 题',row.qtype].filter(Boolean).join(' · ');
   const text=row.content.trim(),short=text.length>90?text.slice(0,90)+'…':text;
   const stem=text===short?'<div>'+esc(text)+'</div>':'<details><summary>'+esc(short)+'</summary>'+esc(text)+'</details>';
   return '<div class="mergeQuestion" role="radiogroup" aria-label="'+esc(number)+'"><div class="mergeQuestionName">'+esc(number)+
    (row.differs?' <em>状态不同</em>':'')+'</div>'+stem+'<div class="mergeSides">'+side(row,'local')+side(row,'file')+'</div></div>'
  }).join('');
  pager.innerHTML=total<2?'':'<button type="button" class="btn small outline" '+(!page?'disabled':'')+'>上一页</button><span>第 '+(page+1)+' / '+total+' 页</span>'+
   '<button type="button" class="btn small outline" '+(page+1===total?'disabled':'')+'>下一页</button>';
  if(total>1){
   const turn=n=>{page+=n;render();root.scrollIntoView({block:'start'})};
   pager.firstElementChild.onclick=()=>turn(-1);
   pager.lastElementChild.onclick=()=>turn(1)
  }
  updateCount()
 }
 if(filter)filter.onchange=()=>{page=0;render()};
 priority.onchange=()=>{
  const value=selection.priority=priority.value;
  for(const row of all){
   const newer=row.file.at&&row.local.at&&row.file.at>row.local.at;
   chosen[row.qid]=value==='recent'?(newer?'file':'local'):value
  }
  render()
 };
 list.onchange=e=>{
  const input=e.target;
  if(!input.matches('[data-qid]'))return;
  chosen[input.dataset.qid]=input.value;
  selection.priority=priority.value='custom';
  updateCount()
 };
 render()
}
async function mergePreview(rows,kind,allowRestore=false){
 await closeImportDialog();
 const update=kind==='bank',moving=kind==='progress';
 const pair=row=>update?row.from.bank.name+' · '+row.from.items.length+' 题':
  row.from.bank.name+'（'+row.from.items.length+' 题）→ '+row.to.bank.name+'（'+row.to.items.length+' 题）';
 const pick=rows.length>1?'<label class="mergeSelect">'+(update?'选一个本机题库更新':moving?'选择来源题库 → 本机题库':'选择备份题库 → 本机题库')+
  '<select id="mergePair">'+rows.map((row,i)=>'<option value="'+i+'">'+esc(pair(row))+'（匹配 '+row.pairs.size+' 题）</option>').join('')+'</select></label>':'';
 const alt=update?'<button class="btn outline" id="mergeAlt">另存为新题库</button>':
  allowRestore?'<button class="btn link muted" id="mergeAlt">改用完整恢复</button>':'';
 const actions=rows.length?'<button class="btn primary" id="mergeOK">'+(update?'保留进度更新':'确认合并')+'</button>':'';
 const choices=new Map(rows.map(plan=>[plan,{priority:'local',choices:{}}]));
 modal(update?'发现已有题目':'合并进度','<div class="mergeBox">'+pick+'<div id="mergeInfo"></div>'+
  '<div class="mergeActions">'+actions+alt+button('close',rows.length?'取消':'关闭',null,'link muted')+'</div></div>',rows.some(r=>r.both)?'wide mergeReview':'');
 const selector=$('#mergePair'),info=$('#mergeInfo');
 const current=()=>rows[Number(selector?.value||0)];
 const metric=(n,t)=>'<div><b>'+n+'</b><span>'+t+'</span></div>';
 function show(){
  if(!rows.length){
   info.innerHTML='<p>本机没有找到能匹配的题目。请先导入对应的新版题库，或检查文件是否来自同一套题。</p><div class="mergeTip">本机内容未改动。范围、题型、题干、选项、配图和答案需要一致。</div>';
   return
  }
  const {from,to,pairs,done,both,ambiguous}=current();
  const count=pairs.size,extra=to.items.length-count,left=from.items.length-count;
  const label=(hint,obj)=>'<div class="mergeName"><span>'+hint+'</span><strong>'+esc(obj.bank.name)+'</strong><span>'+obj.items.length+' 题</span></div>';
  let body=label(update?'本机':moving?'来源':'备份',from)+label(update?'文件':'本机',to);
  if(update){
   body+='<div class="mergeStats">'+metric(count,'匹配旧题')+metric(extra,'新增题目')+metric(done,'已练保留')+'</div>'+
    '<p>更新后共 <b>'+(to.items.length+left)+'</b> 题。保留原有的作答记录、错题和标记。新增题目从未做开始。</p>';
   if(left)body+='<p class="mergeWarning">有 '+left+' 道旧题未匹配，将保留在末尾。题号冲突时为旧题分配空闲编号。</p>';
   body+='<div class="mergeTip">按内容匹配。题目修订后，文件里保留了旧版题面和答案的题目可以沿用进度。请先核对匹配数量。要分开练习，可以另存为新题库。</div>'
  }else{
   body+='<div class="mergeStats">'+metric(count,'匹配题目')+metric(done-both,'补入已练')+metric(both,'两边已练')+'</div>'+
    '<p>合并匹配题目的作答和答卷，保留本机题库。相同记录会去重。'+
     (current().hasProfile?'同时合并可匹配的个人资料，沿用本机设置。':'')+'</p>';
   if(left)body+='<p class="mergeWarning">'+(moving?'来源题库有 ':'备份中 ')+left+' 道题未匹配'+(ambiguous?'，其中 '+ambiguous+' 道重复题无法区分':'')+'。'+(moving?'已作答但未匹配 '+current().unmatchedDone+' 题。':'')+'未匹配的记录将跳过。</p>';
   if(both)body+='<label class="mergeSelect">两边都做过的题，以哪边的状态和连对次数为准？<select id="mergePriority">'+
    '<option value="local">全部以本机为准</option><option value="file">'+(moving?'全部以来源进度为准':'全部以备份为准')+'</option>'+
    '<option value="recent">按最近时间，缺失或相同时保留本机</option><option value="custom" disabled>已逐题选择</option></select></label>'+
    '<div id="mergeConflicts"></div><p>两边的不同作答均计入历史。重新批量选择会覆盖逐题选择。</p>';
  }
  body+='<div class="mergeTip">操作前自动保存快照，可在设置中撤销。仅保留最近一次快照。</div>';
  info.innerHTML=body;
  if(!update&&both)mountConflicts(current(),moving,choices.get(current()))
 }
 if(selector)selector.onchange=show;
 show();
 return new Promise(resolve=>{
  let answer=null;
  pop.addEventListener('close',()=>resolve(answer),{once:true});
  const ok=$('#mergeOK'),other=$('#mergeAlt');
  if(ok)ok.onclick=()=>{
   const plan=current(),pref=choices.get(plan);
   answer=update?plan:{plan,preferFile:pref.priority==='file',choices:pref.choices};
   pop.close()
  };
  if(other)other.onclick=()=>{answer=update?'new':'restore';pop.close()}
 })
}
async function downloadBackup(force=false){
 if(isWeChat()&&!force&&banks.length)return showProgress();
 if(screen==='quiz'&&!isStudy()&&(saveDirty||run?.id)){await syncSave();if(saveDirty)return}
 const data=await libraryStore.backup();
 const a=document.createElement('a');
 const url=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
 a.href=url;a.download='题库备份_'+new Date().toISOString().replace(/\D/g,'').slice(0,14)+'.json';
 document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
 tell('JSON 备份包含题库和记录，不含教材与课件原页。请确认文件已下载。')
}

// Progress stays in the two browsers and the file the user chooses to save.
// TK1 is the original format. TK2 has one catalog digest and optional gzip.
const progressWire=(()=>{
 const limit=32*1024*1024,regular=256*1024,small=4000;
 const invalid='进度码格式有误。请重新复制，或直接选择进度文件。';
 const bytesOf=data=>new TextEncoder().encode(JSON.stringify(data));
 async function checksum(bytes){
  if(!globalThis.crypto?.subtle)throw Error('当前环境无法校验进度，请用 HTTPS 地址打开。');
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  return [...new Uint8Array(hash,0,12)].map(n=>n.toString(16).padStart(2,'0')).join('')
 }
 async function makeFile(data){
  const digest=await checksum(bytesOf(data));
  const json=JSON.stringify({format:'tk.progress-file',version:1,digest,data});
  const name=data.bank.name.replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').slice(0,42);
  const stamp=new Date().toISOString().replace(/\D/g,'').slice(0,14);
  const fileName='练习进度_'+name+'_'+stamp+'.json',options={type:'application/json'};
  try{return new File([json],fileName,options)}
  catch{return Object.assign(new Blob([json],options),{name:fileName})}
 }
 async function readFile(bundle){
  if(bundle?.format!=='tk.progress-file'||bundle.version!==1||
   bundle.data?.format!=='tk.progress'||bundle.data.version!==1)
   throw Error('请选择「导出进度」保存的练习进度 JSON 文件。');
  if(await checksum(bytesOf(bundle.data))!==bundle.digest)
   throw Error('进度文件校验失败，本机未改动。请在原浏览器重新保存文件。');
  return bundle.data
 }
 async function unpack(bytes){
  if(!globalThis.DecompressionStream)throw Error('此浏览器无法解压短码，请改用进度文件。');
  const reader=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  let size=0;
  const chunks=[];
  try{
   for(;;){
    const {done,value}=await reader.read();
    if(done)break;
    size+=value.length;
    if(size>limit*3/4){await reader.cancel();throw Error()}
    chunks.push(value)
   }
   return new Uint8Array(await new Blob(chunks).arrayBuffer())
  }catch{throw Error('短码解压失败，请改用进度文件。')}
 }
 async function encode(data){
  let bytes=bytesOf(await libraryStore.compactProgress(data));
  if(bytes.length>limit*3/4)throw Error('记录较多，请使用上方的进度文件。');
  if(globalThis.CompressionStream&&globalThis.DecompressionStream){
   try{
    const stream=new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
    const zipped=new Uint8Array(await new Response(stream).arrayBuffer());
    if(zipped.length<bytes.length)bytes=zipped
   }catch{} // An uncompressed TK2 code is still portable.
  }
  let binary='';
  for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
  const key=await checksum(bytes),payload=btoa(binary);
  return split=>{
   const width=split?small:regular,total=Math.ceil(payload.length/width);
   return {total,canSplit:payload.length>small,part:i=>
    ['TK2',key,payload.length,width,i+1,payload.slice(i*width,(i+1)*width)].join('.')}
  }
 }
 function receiver(){
  let group='',parts=new Map();
  return async text=>{
   if(text.length>regular*2)throw Error('内容过长。请选择进度文件，或每次只粘贴一段。');
   const values=text.replace(/[\s\u200b-\u200f\u2060\ufeff]/g,'').split('.');
   const [tag,key,size,span,index,payload]=values;
   if(tag!=='TK1'&&tag!=='TK2')throw Error('请粘贴以 TK2. 或 TK1. 开头的进度码，或选择进度文件。');
   if(values.length!==6||!/^[0-9a-f]{24}$/.test(key)||![size,span,index].every(n=>/^[1-9]\d{0,7}$/.test(n)))throw Error(invalid);
   const n=Number(size),width=Number(span),i=Number(index),total=Math.ceil(n/width);
   if(n>limit||n%4||![regular,small].includes(width)||i>total)throw Error(invalid);
   const expected=Math.min(width,n-(i-1)*width);
   if(payload.length<expected)throw Error('粘贴不完整，正文应有 '+expected+' 个字符，只收到 '+payload.length+' 个。请改用上方的进度文件，或分段复制。');
   if(payload.length!==expected||!/^[a-zA-Z0-9+/]+={0,2}$/.test(payload))throw Error(invalid);
   const id=values.slice(0,4).join('.');
   if(group&&group!==id)throw Error('这些分段不属于同一次复制。请继续粘贴原来的分段，或关闭后重新开始。');
   group=id;
   parts.set(i,payload);
   if(parts.size<total){
    let next=1;while(parts.has(next))next++;
    return {received:parts.size,total,next}
   }
   const full=Array.from({length:total},(_,j)=>parts.get(j+1)).join('');
   group='';parts.clear();
   let bytes;
   try{
    const raw=atob(full);
    bytes=new Uint8Array(raw.length);
    for(let j=0;j<raw.length;j++)bytes[j]=raw.charCodeAt(j)
   }catch{throw Error(invalid)}
   if(await checksum(bytes)!==key)throw Error('校验失败，本机未改动。请重新复制，或改用进度文件。');
   if(tag==='TK2'&&bytes[0]===31&&bytes[1]===139)bytes=await unpack(bytes);
   try{
    const data=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
    if(data?.format!=='tk.progress'||data.version!==(tag==='TK1'?1:2))throw Error();
    return {data}
   }catch{throw Error(invalid)}
  }
 }
 return {encode,receiver,makeFile,readFile}
})();
async function saveForTransfer(){
 if(screen!=='quiz'||isStudy())return;
 if(locked)throw Error('请等本题提交完成后再转移。');
 if(saveDirty||run?.id){await syncSave();if(saveDirty)throw Error('当前练习未能保存，请先保存进度。')}
}
async function showProgress(){
 await closeImportDialog();
 if(!banks.length)return settings();
 const selector=banks.length===1?'<strong class="moveName">'+esc(banks[0].name)+'</strong>':
  '<label class="mergeSelect">选择要转移的题库<select id="progressBank">'+banks.map(b=>'<option value="'+b.id+'" '+(selection[0]===b.id?'selected':'')+'>'+esc(b.name)+'</option>').join('')+'</select></label>';
 modal('导出进度','<div class="movePanel">'+selector+
  '<p id="moveSummary" role="status"></p><div id="moveReady" hidden>'+
  '<div class="moveFile"><button class="btn primary moveFull" type="button" id="downloadProgress">'+ic('Download')+'保存进度文件</button>'+
  '<button class="btn outline moveFull" type="button" id="shareProgress" hidden>通过系统分享文件</button>'+
  '<p id="fileStatus" role="status"></p></div>'+
  '<div id="codeArea" hidden><div class="moveBar"><label for="progressText">或复制短码</label><button class="btn link small" type="button" id="splitCode">分段复制</button></div>'+
  '<textarea id="progressText" readonly rows="2" dir="ltr" spellcheck="false" autocomplete="off"></textarea>'+
  '<div id="movePages" class="moveBar" hidden><button class="btn outline small" type="button">上一段</button><strong></strong><button class="btn outline small" type="button">下一段</button></div>'+
  '<button class="btn outline moveFull" type="button" id="copyCode">'+ic('Copy')+'复制短码</button></div>'+
  '<p id="moveStatus" role="status"></p><small>仅含所选题库的作答记录和练习答卷，不含题目、教材或笔记。请妥善保管。</small></div>'+
  (isWeChat()?'<div class="moveAlternative">'+button('backupFile','仍尝试下载完整备份','Download','link small')+'</div>':'')+'</div>');
 const picker=$('#progressBank'),summary=$('#moveSummary'),panel=$('#moveReady'),box=$('#progressText');
 const paste=$('#copyCode'),status=$('#moveStatus'),pages=$('#movePages'),toggle=$('#splitCode');
 const download=$('#downloadProgress'),share=$('#shareProgress'),fileStatus=$('#fileStatus'),codes=$('#codeArea');
 let generation=0;
 const active=id=>id===generation&&pop.open&&box.isConnected;
 pop.addEventListener('close',()=>{
  generation++;box.value='';download.onclick=share.onclick=paste.onclick=toggle.onclick=pages.firstElementChild.onclick=pages.lastElementChild.onclick=null;
  if(picker)picker.onchange=null
 },{once:true});
 async function prepare(){
  const id=++generation;
  panel.hidden=codes.hidden=share.hidden=true;box.value='';status.textContent='';summary.textContent='正在整理本机记录…';
  try{
   await saveForTransfer();
   if(!active(id))return;
   const data=await libraryStore.exportProgress(Number(picker?.value||banks[0].id));
   const file=await progressWire.makeFile(data);
   if(!active(id))return;
   if(file.size>64*1024*1024)throw Error('进度文件超过 64 MB，请改用「文件备份」导出完整备份。');
   summary.textContent=data.results.length+' 次作答 · '+data.sessions.length+' 份答卷 · '+Math.ceil(file.size/1024)+' KB';
   fileStatus.textContent='在新浏览器打开「设置与备份 → 导入进度」，选择保存的文件。';
   download.onclick=()=>{
    const url=URL.createObjectURL(file),link=document.createElement('a');
    link.download=file.name;link.href=url;
    document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
    fileStatus.textContent='请在下载列表查看「'+file.name+'」。如下载受限，可复制下方短码。'
   };
   const files=[file];
   try{share.hidden=!(navigator.share&&navigator.canShare?.({files}))}catch{}
   share.onclick=async()=>{
    try{await navigator.share({files})}
    catch(e){if(active(id)&&e.name!=='AbortError')fileStatus.textContent='此浏览器无法分享文件，请保存文件或复制短码。'}
   };
   panel.hidden=false;status.textContent='正在生成短码…';
   let encode;
   try{encode=await progressWire.encode(data)}
   catch(e){if(active(id))status.textContent=e.message;return}
   if(!active(id))return;
   let split=false,part=0,code=encode(false);
   const show=()=>{
    box.value=code.part(part);box.scrollTop=0;
    toggle.hidden=!code.canSplit;
    toggle.textContent=split?'退出分段':'分段复制';
    pages.hidden=code.total===1;
    pages.firstElementChild.disabled=part===0;
    pages.lastElementChild.disabled=part===code.total-1;
    $('strong',pages).textContent='第 '+(part+1)+' / '+code.total+' 段';
    paste.innerHTML=ic('Copy')+(code.total===1?'复制短码':'复制第 '+(part+1)+' 段');
    status.textContent=pages.hidden?'共 '+box.value.length+' 个字符。短码适用于同一版题库。':'请逐段粘贴，保持两边的窗口打开。也可用上方文件一次转移。'
   };
   toggle.onclick=()=>{split=!split;code=encode(split);part=0;show()};
   pages.firstElementChild.onclick=()=>{if(part>0){part--;show()}};
   pages.lastElementChild.onclick=()=>{if(part+1<code.total){part++;show()}};
   paste.onclick=async()=>{
    const value=box.value;
    let copied=false;
    try{await navigator.clipboard.writeText(value);copied=true}catch{
     if(!active(id)||box.value!==value)return;
     box.focus();box.select();box.setSelectionRange(0,value.length);
     try{copied=document.execCommand('copy')}catch{}
    }
    if(!active(id)||box.value!==value)return;
    status.textContent=copied?(pages.hidden?'已复制，请到新浏览器的「导入进度」粘贴。':'第 '+(part+1)+' 段已复制，请先去新浏览器粘贴这一段。'):
     '当前浏览器未允许自动复制。请长按上方短码，选择「全选 → 复制」。'
   };
   codes.hidden=false;show()
  }catch(e){if(active(id))summary.textContent=e.message}
 }
 if(picker)picker.onchange=prepare;
 await prepare()
}
async function mergeTransfer(data,active=()=>true){
 const merged=await libraryStore.mergeProgress(data,rows=>active()?mergePreview(rows,'progress'):null);
 if(!merged)return;
 selection=[merged.id];localStorage.setItem('tk.bank',merged.id);
 clearInterval(timerRef);window.examProfile?.stop?.();await refresh();setDefaults();history.replaceState({},'','./');home();
 modal('进度已合并','<div id="progressDone" class="movePanel"><strong class="moveName">'+esc(titleOf(merged.id))+'</strong>'+
  '<p>匹配 '+merged.matched+' 题，新增 '+merged.added+' 次作答、'+merged.imported+' 份答卷，更新 '+merged.extended+' 份答卷。</p>'+
  '<p>请在「练习记录」和「错题本」核对。可在设置中撤销本次合并。</p>'+button('close','完成',null,'primary moveFull')+'</div>')
}
async function pasteProgress(){
 await closeImportDialog();
 if(!banks.length)return settings();
 modal('导入进度','<form id="progressForm" class="movePanel">'+
  '<div class="moveFile"><input type="file" id="progressFile" hidden>'+
  '<button type="button" id="chooseProgress" class="btn primary moveFull">'+ic('Folder')+'选择进度文件</button>'+
  '<p>请先导入对应题库，再选择原浏览器保存的「练习进度」JSON 文件。</p></div>'+
  '<div class="moveBar"><label for="progressInput">或粘贴进度码</label></div>'+
  '<textarea id="progressInput" placeholder="支持新短码和旧版进度码" rows="3" dir="ltr" autocapitalize="off" autocorrect="off" autocomplete="off" spellcheck="false"></textarea>'+
  '<p role="status" id="moveStatus"></p><p class="moveError" role="alert"></p>'+
  '<button class="btn outline moveFull" type="submit" disabled>预览合并</button>'+
  '<small>确认后才合并，保留本机题库，重复作答记录会自动去重。</small></form>');
 const form=$('#progressForm'),box=$('#progressInput'),status=$('#moveStatus'),error=$('.moveError',form),submit=$('[type=submit]',form);
 const input=$('#progressFile'),choose=$('#chooseProgress');
 const receive=progressWire.receiver(),active=()=>form.isConnected&&pop.open;
 if(!mobilePicker())input.accept='.json,application/json';
 pop.addEventListener('close',()=>{
  box.value=input.value='';form.onsubmit=box.oninput=box.onpaste=input.onchange=choose.onclick=null
 },{once:true});
 box.oninput=()=>{error.textContent='';submit.disabled=!box.value.trim()};
 box.onpaste=e=>{
  const text=e.clipboardData?.getData('text/plain');
  if(!box.readOnly&&text&&/^\s*TK[12]\./.test(text)){
   e.preventDefault();box.value=text;box.oninput()
  }
 };
 choose.onclick=()=>input.click();
 input.onchange=()=>{
  const file=input.files[0];input.value='';
  if(file)preview(file)
 };
 form.onsubmit=e=>{e.preventDefault();if(!submit.disabled)preview()};
 async function preview(file){
  if(choose.disabled)return;
  choose.disabled=submit.disabled=box.readOnly=true;error.textContent='';
  try{
   let result;
   if(file){
    if(file.size>64*1024*1024)throw Error('进度文件过大，请选择小于 64 MB 的 JSON 文件。');
    status.textContent='正在检查进度文件…';
    let bundle;
    try{bundle=JSON.parse(await file.text())}
    catch{throw Error('无法读取完整的进度文件，请重新选择原浏览器保存的 JSON 文件。')}
    result={data:await progressWire.readFile(bundle)}
   }else result=await receive(box.value);
   if(!active())return;
   if(result.received){
    box.value='';
    status.textContent='已收到 '+result.received+' / '+result.total+' 段。请保持此窗口打开，继续粘贴第 '+result.next+' 段。';
    submit.textContent=result.received+1===result.total?'预览合并':'接收这一段';
    return
   }
   status.textContent='正在匹配题目…';
   await saveForTransfer();
   if(active())await mergeTransfer(result.data,active)
  }catch(e){
   if(active()){
    status.textContent='';error.textContent=e.message;
    if(!file)box.select()
   }else if(!pop.open)modal('未能合并','<p>'+esc(e.message)+'</p>'+button('pasteProgress','重新导入',null,'primary'))
  }finally{choose.disabled=box.readOnly=false;submit.disabled=!box.value.trim()}
 }
}
document.addEventListener('DOMContentLoaded',()=>{
 Object.assign(eventMap,{copyProgress:showProgress,pasteProgress,backupFile:()=>downloadBackup(true)})
});

