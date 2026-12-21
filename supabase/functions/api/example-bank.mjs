import middle from './examples-middle.mjs';
import high from './examples-high.mjs';
import csat from './examples-csat.mjs';
import {blank} from '../_shared/quiz.mjs';

const key = (day,word) => Number(day)+'|'+String(word).trim();
const books = new Map([['중등',middle],['고등',high],['수능',csat]].map(([name,list]) =>
  [name,new Map(list.map(row=>[key(row[0],row[1]),row]))]));

// The lesson and both graders use the same immutable, book-specific entry.
// Teacher input without a matching database word stays separate.
export function exampleFields(row,book=row.word_sets?.name) {
  const name=String(book||'').replace(/단어(?:DB)?$/,'');
  const record=row.source==='manual' ? null : books.get(name)?.get(key(row.day,row.word));
  const example=record?.[6] || row.example || '';
  const translation=record?.[7] || row.translation || '';
  const exampleAnswer=record?.[2] || row.example_answer || row.word;
  if(record && blank(example,exampleAnswer)) {
    return {example,translation,exampleAnswer,exampleHighlight:record[3],examplePos:record[4],exampleOptions:record[5],exampleVersion:1};
  }
  return {example:row.example||'',translation:row.translation||'',exampleAnswer:row.example_answer||row.word};
}
