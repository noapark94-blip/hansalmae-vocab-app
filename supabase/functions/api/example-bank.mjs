import middle from './examples-middle.mjs';
import high from './examples-high.mjs';
import csat from './examples-csat.mjs';
import {blank} from '../_shared/quiz.mjs';

const key = (day,word) => Number(day)+'|'+String(word).trim();
const books = new Map([['중등',middle],['고등',high],['수능',csat]].map(([name,list]) =>
  [name,new Map(list.map(row=>[key(row[0],row[1]),row]))]));

// Day 67 was imported as Artic. Keep the stored key for saved records and
// normalize just this catalog entry, including copies in old review lists.
export function catalogSpelling(word,day,book) {
  return word==='Artic' && Number(day)===67 && /^중등(?:단어(?:DB)?)?$/.test(book) ? 'Arctic' : word;
}

// Preserve grading for attempts started before these sentences changed.
const previousAnswers = new Map(Object.entries({
  "고등|10|satisfy": "satisfied",
  "고등|11|option": "options",
  "고등|26|summarize": "summarize",
  "고등|28|dynasty": "Dynasty",
  "고등|38|annoy": "annoyed",
  "수능|9|preference": "preferences",
  "수능|11|lay aside": "lay aside",
  "수능|14|predetermine": "predetermined",
  "수능|15|empower": "empowers",
  "수능|15|put out": "put out",
  "수능|19|invert": "inverted",
  "수능|21|stand for": "stands for",
  "수능|22|credulous": "credulous",
  "중등|2|keep": "Keep",
  "중등|4|take it easy": "Take it easy",
  "중등|13|safety": "Safety",
  "중등|13|several": "Several",
  "중등|26|addition": "In addition",
  "중등|33|dynasty": "Dynasty",
  "중등|40|imagine": "Imagine",
  "중등|47|honesty": "Honesty",
  "중등|51|empire": "Empire",
  "중등|58|fashion": "Fashion",
  "중등|61|pole": "Pole",
  "중등|62|global": "Global",
  "중등|63|empire": "Empire",
  "중등|69|electronic": "Electronic",
  "중등|70|section": "Section",
}));
const versionTwoAnswers = new Map(Object.entries({
  "고등|14|otherwise": "otherwise",
  "고등|14|nonetheless": "nonetheless",
  "고등|33|society": "Society",
  "고등|34|communism": "Communism",
  "고등|35|vast": "vast",
  "수능|19|maintain": "maintains",
  "중등|3|space": "Space",
  "중등|22|social": "Social",
  "중등|27|attendance": "Attendance",
  "중등|28|finally": "Finally",
  "중등|34|northern": "Northern",
  "중등|36|southern": "Southern",
  "중등|37|reality": "reality",
  "중등|39|construction": "construction",
  "중등|43|eastern": "Eastern",
  "중등|48|otherwise": "otherwise",
  "중등|57|pure": "pure",
  "중등|62|inner": "Inner",
  "중등|63|marine": "Marine",
  "중등|65|digestion": "digestion",
  "중등|66|teamwork": "Teamwork",
  "중등|66|physics": "Physics",
  "중등|68|carbon": "Carbon",
  "중등|70|malnutrition": "Malnutrition",
  "중등|70|meantime": "Meantime"
}));
export function exampleGradingKey(row,version) {
  if (![1,2,3].includes(version)) return row.example_answer || row.word;
  if (version < 3 && row.source !== 'manual') {
    const book=String(row.word_sets?.name||'').replace(/단어(?:DB)?$/,'');
    const id=book+'|'+key(row.day,row.word);
    const previous=(version===1 && previousAnswers.get(id)) || versionTwoAnswers.get(id);
    if(previous) return previous;
  }
  return exampleFields(row).exampleAnswer;
}

// The lesson and both graders use the same immutable, book-specific entry.
// Teacher input without a matching database word stays separate.
export function exampleFields(row,book=row.word_sets?.name) {
  const name=String(book||'').replace(/단어(?:DB)?$/,'');
  const word=row.source==='manual' ? row.word : catalogSpelling(row.word,row.day,name);
  const record=row.source==='manual' ? null : books.get(name)?.get(key(row.day,word));
  const example=record?.[6] || row.example || '';
  const translation=record?.[7] || row.translation || '';
  const exampleAnswer=record?.[2] || row.example_answer || row.word;
  if(record && blank(example,exampleAnswer)) {
    return {...(word!==row.word ? {word} : {}),example,translation,exampleAnswer,exampleHighlight:record[3],examplePos:record[4],exampleOptions:record[5],exampleVersion:3};
  }
  return {example:row.example||'',translation:row.translation||'',exampleAnswer:row.example_answer||row.word};
}
