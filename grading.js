'use strict';
// Keep mathematical signs and letter case significant.
const splitAnswers=s=>s.split(/[|；;\r\n]+/).map(t=>t.trim()).filter(Boolean);
const synonyms=s=>s.split(/~|\/\//).map(t=>t.trim()).filter(Boolean);
function canonical(s){
 // Preserve negative powers through NFKC, and accept the keyboard equivalents.
 s=s.replace(/10⁻([⁰¹²³⁴⁵⁶⁷⁸⁹]+)/g,(_,n)=>'10^-'+n.normalize('NFKC'))
    .replace(/10\s*\^\s*[(（]\s*[-−]\s*(\d+)\s*[)）]/g,'10^-$1');
 const fold={'−':'-','–':'-','—':'-','∗':'*','×':'*','∙':'*','·':'*','⁄':'/','ᴅ':'D','ₐ':'a','ₛ':'s','﹣':'-','∆':'Δ'};
 const temporal=/[fh]\s*[(（]\s*t\s*[)）]/.test(s);
 let t=s.replace(/[−–—∗×∙·⁄ᴅₐₛ﹣∆]/g,c=>temporal&&'×∙·'.includes(c)?c:fold[c]).normalize('NFKC')
 .replace(/([a-zA-Z])_(?=[a-zA-Z0-9])/g,'$1').replace(/\^(\d+)/g,'$1').replace(/\s+/g,'')
 .replace(/^[。，、,;]+|[。，、,;]+$/g,'').replace(/\)\*(?=C[fF]\b)/g,')');
 const eq=t.split('=');
 return eq.length===2?eq.map(part=>/^[A-Za-z0-9]+\+[A-Za-z0-9]+$/.test(part)?part.split('+').sort().join('+'):part).sort().join('='):t
}
function choiceKey(text,options,type){
 const s=text.trim().normalize('NFKC').toUpperCase();
 if(type.includes('判断')){
  if(['TRUE','正确','对','√','A'].includes(s))return 'A';
  if(['FALSE','错误','错','×','B'].includes(s))return 'B';
 }
 const letters=s.replace(/[\s.,、;|，；]+/g,'');
 if(/^[A-O]+$/.test(letters)&&[...letters].every(c=>c.charCodeAt(0)-65<options.length)&&
    (type.includes('多选')||letters.length===1)&&new Set(letters).size===letters.length)return [...letters].sort().join('');
 // A leading letter in a sentence is not an answer. Accept a full option
 // only if its text identifies one option unambiguously.
 let match='';
 for(const [i,v] of options.entries()){
  const letter=String.fromCharCode(65+i),raw=v.trim().normalize('NFKC').toUpperCase();
  const body=raw[0]===letter?raw.replace(/^[A-O][.、]\s*/,''):raw;
  if(!s||s!==raw&&s!==body&&!(s[0]===letter&&s.replace(/^[A-O][.、]\s*/,'')===body))continue;
  if(match)return '';
  match=letter
 }
 return match
}
function isSubjective(q){return /简答|分析/.test(q.qtype)}
function validChoiceLetters(q,key){
 return /^[A-O]{1,15}$/.test(key)&&new Set(key).size===key.length&&
  (q.qtype==='多选题'||key.length===1)&&[...key].every(c=>{
   const i=c.charCodeAt(0)-65;
   return q.options?.[i]?.trim()||q.option_figures?.[i]?.length
  })
}
// Older importers discarded self_grade but retained the label and reference.
// Never compare a submitted letter with prose, even in an unlabelled bank.
function labeledSelfGrade(q){
 return /^(单选|多选|判断)题$/.test(q?.qtype)&&/(?:^|·)\s*自评\s*(?:·|$)/.test(q.description||'')
}
function isSelfGradedChoice(q){
 if(q?.self_grade===true||labeledSelfGrade(q))return true;
 if(!/^(单选|多选|判断)题$/.test(q?.qtype))return false;
 return !validChoiceLetters(q,choiceKey(q.correct_answer||'',q.options||[],q.qtype))
}
function answerPoints(q){
 if(!isSubjective(q))return [];
 const given=Array.isArray(q.points)?q.points.filter(p=>typeof p==='string'&&p.trim()):[];
 if(given.length)return given;
 // Keep LaTeX expressions intact, including matrix rows and punctuation inside math.
 const answer=String(q.correct_answer||'').trim();
 if(answer.includes('\0'))return [answer];
 const numbered=/^(?:[（(]1[)）]|1、|①)/.test(answer);
 const parts=answer.split(/(\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|\$\$[\s\S]*?\$\$|\$[^\n$]+\$)/g)
  .map((s,i)=>{
   if(i%2)return s;
   const text=s.replace(/[；;\r\n]+/g,'\0').replace(/。/g,'。\0');
   return numbered?text.replace(/([①-⑳]|[（(]\d{1,2}[)）]|\d{1,2}、)/g,'\0$1'):text
  }).join('').split('\0').map(s=>s.trim()).filter(Boolean);
 return parts.length>1&&parts.length<=80?parts:[answer]
}
function pointScore(q,checks,max=q.score||100){
 const points=answerPoints(q);
 const right=points.filter((_,i)=>checks?.[i]===true).length;
 return points.length?Math.round(100*max*right/points.length)/100:0
}

// All graded and stored letters refer to the source options. Only the presentation changes.
function orderedChoices(q,order){
 const size=q.options?.length||0;
 if(Array.isArray(order)&&order.length===size&&new Set(order).size===size&&
    order.every(n=>Number.isInteger(n)&&n>=0&&n<size))return order;
 return Array.from({length:size},(_,i)=>i)
}
function canShuffleChoices(q){
 if(isSelfGradedChoice(q))return false;
 if(!/单选|多选|选择/.test(q.qtype)||q.options?.length<2)return false;
 const relative=/上述|以上|前述|上列|前[面一二三四五六七八九两\d]|后[面一二三四五六七八九两\d]项|全部[都均正确错误]|所有选项|(?:all|none|both)\s+of\s+the\s+above/i;
 const combined=/(?:^|[^a-z])(?:[a-o]{2,15}|[a-o](?:\s*(?:[、，,。.;；\/+&和与及或至到~-]|and|or)\s*|\s+)[a-o])(?![a-z])|[a-o]\s*(?:选?项|均|都|正确|错误)|选项\s*[a-o]/i;
 const depends=s=>combined.test(s.normalize('NFKC'));
 return !depends(q.content||'')&&!q.options.some((s,i)=>{
  const text=s.replace(/^[A-O][.、．]\s*/,'').trim();
  return !text&&!q.option_figures?.[i]?.length||relative.test(text)||depends(text)||depends(s)
 })
}
function choiceOrder(q,shuffle=localStorage.getItem('tk.shuffle')==='1'){
 const order=orderedChoices(q);
 if(!shuffle||order.length<2||!canShuffleChoices(q))return order;
 for(let i=order.length-1;i>0;i--){
  const j=Math.floor(Math.random()*(i+1));
  [order[i],order[j]]=[order[j],order[i]]
 }
 if(order.every((v,i)=>v===i))order.push(order.shift());
 return order
}
function originalLetter(letter,order){
 const i=letter.charCodeAt(0)-65;
 return String.fromCharCode(65+(order?.[i]??i))
}
function displayChoice(q,key,order){
 const letters=choiceKey(String(key||''),q.options||[],q.qtype);
 if(!/^[A-O]+$/.test(letters))return letters;
 const indices=orderedChoices(q,order);
 return [...letters].map(c=>{
  const pos=indices.indexOf(c.charCodeAt(0)-65);
  return pos<0?c:String.fromCharCode(65+pos)
 }).sort().join('')
}
// File indices are one-based. Disjoint sets let the same exercise have
// interchangeable terms and fixed results without leaking across groups.
function blankGroups(q,n){
 if(q.blank_groups!==undefined){
  const seen=new Set(),valid=Array.isArray(q.blank_groups)&&q.blank_groups.length<=n&&
   q.blank_groups.every(g=>Array.isArray(g)&&g.length>=2&&g.length<=n&&g.every(i=>
    Number.isInteger(i)&&i>=1&&i<=n&&!seen.has(i)&&seen.add(i)));
  if(!valid)throw Error('第 '+q.number+' 题的换序组有误。每组至少两个空，空号从 1 开始，不可重复或超出空数。');
  return q.blank_groups.map(g=>g.slice().sort((a,b)=>a-b)).sort((a,b)=>a[0]-b[0])
 }
 const d=q.description||'',ids=Array.from({length:n},(_,i)=>i+1);
 const subset=d.match(/([前后])([一二两三四五六七八九十]|\d+)空顺序不限/);
 if(subset){
  const m=Number(subset[2])||(' 一二三四五六七八九十'.indexOf(subset[2].replace('两','二')));
  return m>=2&&m<=n?[subset[1]==='前'?ids.slice(0,m):ids.slice(-m)]:[]
 }
 if(d.includes('分组不限序'))return ids.filter(i=>i%2&&i<n).map(i=>[i,i+1]);
 return d.includes('顺序不限')&&n>1?[ids]:[]
}
function blankRuleKey(q){
 if(q.qtype!=='填空题')return '';
 // Keep the original keys for older backups and progress codes.
 const d=q.description||'';
 if(q.blank_groups===undefined&&!/[前后][一二两三四五六七八九十\d]+空顺序不限/.test(d))
  return ['分组不限序','顺序不限'].find(t=>d.includes(t));
 const n=q.blank_count||splitAnswers(q.correct_answer).length,sets=blankGroups(q,n);
 if(q.blank_groups===undefined&&d.includes('前两空顺序不限'))return '前两空顺序不限';
 if(!sets.length)return undefined;
 if(sets[0].length===n)return '顺序不限';
 return JSON.stringify(sets)
}
function blankOrderHint(q){
 const n=q.blank_count||splitAnswers(q.correct_answer).length,sets=blankGroups(q,n);
 if(!sets.length)return n>1?'按题干顺序填写':'';
 if(sets[0].length===n)return '各空顺序不限';
 if(q.blank_groups===undefined&&q.description?.includes('分组不限序'))return '每两空一组，组内顺序不限';
 const ranges=sets.map(g=>'第 '+g.join('、')+' 空').join(' 和 ');
 return ranges+(sets.length>1?'各组内':'')+'顺序不限'+(sets.flat().length<n?'，其余空固定':'')
}
// Lexical binding: a host WebView can install its own window.evaluate.
const gradeSubmission=(q,user)=>{
 const type=q.qtype;
 let key=q.correct_answer.trim(),hits=[],display=[],ok=false;
 if(isSelfGradedChoice(q))ok=null;
 else if(type.includes('填空')){
  const parts=splitAnswers(key),picked=user.split('|||').map(canonical);
  const valid=parts.map(v=>new Set(synonyms(v).map(canonical).filter(Boolean)));
  const targets=parts.map(s=>synonyms(s)[0]||s),ids=parts.map((_,i)=>i);
  const sets=blankGroups(q,ids.length).map(g=>g.map(i=>i-1)),grouped=new Set(sets.flat());
  for(const i of ids)if(!grouped.has(i))sets.push([i]);
  hits=picked.map(()=>false);
  display=targets.slice();
  for(const set of sets){
   // Assign each expected part at most once, even when aliases overlap.
   const used=new Map();
   function match(i,seen){
    for(const j of set){
     if(seen.has(j)||!valid[j].has(picked[i]))continue;
     seen.add(j);
     if(!used.has(j)||match(used.get(j),seen)){used.set(j,i);return true}
    }
    return false
   }
   for(const i of set)if(i<hits.length)hits[i]=match(i,new Set());
   for(const [j,i] of used)display[i]=targets[j];
   const missed=set.filter(j=>!used.has(j));
   for(const i of set)if(!hits[i])display[i]=targets[missed.shift()];
  }
  ok=!!parts.length&&parts.length===picked.length&&hits.every(Boolean)
 }else if(isSubjective(q))ok=!!user.trim()&&synonyms(key).some(t=>canonical(t)===canonical(user));
 else{
  key=choiceKey(key,q.options||[],type);
  const picked=choiceKey(user,q.options||[],type);
  ok=!!picked&&picked===key
 }
 return {is_correct:ok,correct_answer:key,blank_results:hits,display_parts:display,explanation:q.explanation||''}
};

