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
export function exampleGradingKey(row,version) {
  if(version!==1 && version!==2) return row.example_answer || row.word;
  if(version===1){
    const book=String(row.word_sets?.name||'').replace(/단어(?:DB)?$/,'');
    const previous=previousAnswers.get(book+'|'+key(row.day,row.word));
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
    return {...(word!==row.word ? {word} : {}),example,translation,exampleAnswer,exampleHighlight:record[3],examplePos:record[4],exampleOptions:record[5],exampleVersion:2};
  }
  return {example:row.example||'',translation:row.translation||'',exampleAnswer:row.example_answer||row.word};
}
