'use strict';
// Keep mathematical signs and letter case significant.
const splitAnswers=s=>s.split(/[|；;\r\n]+/).map(t=>t.trim()).filter(Boolean);
const synonyms=s=>s.split(/~|\/\//).map(t=>t.trim()).filter(Boolean);
function canonical(s){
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
 if(/^[A-O]+$/.test(letters)&&[...letters].every(c=>c.charCodeAt(0)-65<(options.length||15)))return [...letters].sort().join('');
 const i=options.findIndex(v=>s&&[v.trim(),v.trim().replace(/^[A-O][.、]\s*/,'')].some(x=>x.toUpperCase()===s));
 if(i>=0)return String.fromCharCode(65+i);
 return /^([A-O])(?:[.、\s]|$)/.exec(s)?.[1]||s
}
function evaluate(q,user){
 const type=q.qtype,description=q.description||'';
 let key=q.correct_answer.trim(),hits=[],display=[],ok=false;
 if(type.includes('填空')){
  const parts=splitAnswers(key),picked=user.split('|||').map(canonical);
  const valid=parts.map(v=>new Set(synonyms(v).map(canonical).filter(Boolean)));
  const targets=parts.map(s=>synonyms(s)[0]||s),ids=parts.map((_,i)=>i);
  let sets=ids.map(i=>[i]);
  if(description.includes('前两空顺序不限'))sets=[ids.slice(0,2),...sets.slice(2)];
  else if(description.includes('分组不限序'))sets=ids.filter(x=>x%2===0).map(x=>ids.slice(x,x+2));
  else if(description.includes('顺序不限'))sets=[ids];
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
 }else if(type.includes('简答'))ok=!!user.trim()&&synonyms(key).some(t=>canonical(t)===canonical(user));
 else{
  key=choiceKey(key,q.options||[],type);
  ok=!!key&&key===choiceKey(user,q.options||[],type)
 }
 return {is_correct:ok,correct_answer:key,blank_results:hits,display_parts:display,explanation:q.explanation||''}
}

