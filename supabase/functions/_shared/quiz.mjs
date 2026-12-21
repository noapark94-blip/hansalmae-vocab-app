// Use plain Korean labels for quizzes. The stored value is always the answer key.
function label(value) {
  const raw = String(value ?? '');
  // English headwords may themselves include an alternative spelling or synonym.
  // Keep grammatical variants such as "lie (lay-lain-lying)" distinct.
  if (!/[가-힣]/.test(raw)) {
    return raw.replace(/\s*[(\[]?\s*(?:=|↔|⇔|≠)\s*[A-Za-z].*$/s,'').trim() || raw;
  }
  // Some school lists put the actual definition inside a base-form note.
  const inflection = raw.match(/^\s*([a-zA-Z'-]+)의\s*(과거형|과거분사형?|복수형)\s*\(\s*\1\s*[:：]\s*([^()]+)\)\s*$/i);
  if (inflection) return label(inflection[3])+' ('+inflection[2]+')';
  if (/^[a-zA-Z]/.test(raw) && /\((?:명사|동사|형용사|부사)\)/.test(raw)) {
    return raw.replace(/\((?:명사|동사|형용사|부사)\)/g,'').trim();
  }
  const clean = raw
    .replace(/[（(](?:[^()（）]|[(（][^()（）]*[)）])*[)）]|\[[^\]]*\]/g,
      note => /[a-zA-Z↔⇔≠=]|(?:반의어|유의어|동의어|반대말)\s*[:：]/.test(note) ? '' : note)
    .replace(/(?:↔|⇔|≠|=|(?:반의어|유의어|동의어|반대말)\s*[:：])\s*[a-zA-Z][a-zA-Z' -]*/g,' ')
    .replace(/[\[(]\s*$/,'')
    .replace(/\b[A-Za-z]+(?=\(\d+월\))/g,'')
    .replace(/[ \t]+([,;./\n])/g,'$1').replace(/[ \t]{2,}/g,' ').trim();
  return /[가-힣]/.test(clean) ? clean : raw;
}

const key = text => String(text ?? '').toLowerCase().trim().replace(/\s+/g,' ');
const pairs = new Set();
for (const pair of `increase decrease|rise fall|high low|large small|big small|hot cold|up down|good bad|early late|easy difficult|rich poor|fast slow|buy sell|win lose|accept reject|accept refuse|include exclude|allow forbid|success failure|succeed fail|advantage disadvantage|positive negative|possible impossible|present absent|happy sad|strong weak|open close|before after|start finish|begin end|import export|expand shrink|reduce increase|raise lower|more less|major minor|maximum minimum|ancient modern|public private|similar different|cause effect|supply demand|gain loss|agree disagree|safe dangerous|true false|remember forget|inside outside|right wrong|appear disappear|arrive leave|attack defend|active passive|love hate|light dark|awake asleep|young old|new old|long short|full empty|wide narrow|hard soft|near far|live die|cheap expensive|improve worsen|create destroy|internal external|abstract concrete|optimistic pessimistic|superior inferior|voluntary compulsory|domestic foreign|benefit harm|essential optional`.split('|')) {
  const [a,b] = pair.split(' ');
  pairs.add(a+'|'+b); pairs.add(b+'|'+a);
}
function entry(row) {
  const word = key(label(row.word));
  const links = new Set();
  for (const m of (row.word + " " + row.meaning).matchAll(/(?:↔|⇔|≠|=|반의어[:：]?|유의어[:：]?|동의어[:：]?)\s*([a-zA-Z][a-zA-Z ,'-]*)/g)) {
    for (const item of m[1].split(',')) links.add(key(item));
  }
  return {word, links, meaning:key(label(row.meaning))};
}
function prefixed(a,b) {
  return b.length>=3 && a.length>b.length && a.endsWith(b)
    && /^(?:un|in|im|ir|il|dis|non|mis)-?$/.test(a.slice(0,-b.length));
}
function linked(a,b) {
  return a.links.has(b.word) || b.links.has(a.word) || pairs.has(a.word+'|'+b.word)
    || prefixed(a.word,b.word) || prefixed(b.word,a.word);
}
function answer(row,mode) {
  return mode==='engToKor' ? row.meaning : mode==='example' ? row.exampleAnswer || row.word : row.word;
}
// Compare every pair, including the three distractors. In very small sets
// preserve the number of choices, preferring unrelated alternatives first.
function wrong(row,rows,mode,shuffle) {
  const picked = [entry(row)], used = new Set([key(label(answer(row,mode)))]);
  const result = [], reserve = [];
  function add(item) {
    used.add(item.id); picked.push(item.info); result.push(item.raw);
  }
  for (const candidate of shuffle(rows)) {
    const raw = answer(candidate,mode), id = key(label(raw));
    if (!id || used.has(id)) continue;
    const info = entry(candidate);
    if (mode!=='example' && (info.word===picked[0].word || info.meaning===picked[0].meaning)) continue;
    const item = {id,info,raw};
    if (picked.some(other=>linked(info,other))) reserve.push(item);
    else add(item);
    if (result.length===3) break;
  }
  for (const item of reserve) {
    if (result.length===3) break;
    if (!used.has(item.id)) add(item);
  }
  return result;
}
// Match one complete form only. A partial or repeated hit would reveal the answer.
function blank(sentence,answer) {
  if (!sentence || !answer || !String(answer).trim()) return '';
  const original=String(sentence), text=original.toLowerCase(), target=String(answer).trim().toLowerCase();
  const letter=/[\p{L}\p{N}]/u;
  let index=-1;
  for(let k=text.indexOf(target); k!==-1; k=text.indexOf(target,k+1)){
    if(letter.test(text[k-1]||'') || letter.test(text[k+target.length]||'')) continue;
    if(index!==-1) return '';
    index=k;
  }
  return index<0 ? '' : original.slice(0,index)+'________'+original.slice(index+target.length);
}

function exampleChoices(row, rows, shuffle) {
  const right=row.exampleAnswer || row.word;
  const candidates=row.exampleOptions;
  if (Array.isArray(candidates) && candidates.length>=3) {
    return shuffle([right,...shuffle(candidates).slice(0,3)]);
  }
  return shuffle([right,...wrong(row,rows,'example',shuffle)]);
}
export {label, wrong, blank, exampleChoices};
