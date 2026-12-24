import {catalogSpelling,exampleGradingKey} from "./example-bank.mjs";
// Grade against database records, never a client-provided answer key or total.
export function gradeEvidence(evidence: any[], candidates: any[]) {
  if (!Array.isArray(evidence) || !evidence.length || evidence.length > 2000) throw new Error('답안 정보가 없습니다. 앱을 업데이트한 뒤 시험을 다시 시작해주세요.');
  let correct = 0;
  const correctWords: string[] = [];
  const wrongs: any[] = [];
  for (const answer of evidence) {
    if (!['engToKor','korToEng','example'].includes(answer.type) || typeof answer.answer !== 'string') throw new Error('시험 답안을 다시 확인해주세요.');
    const matches = candidates.filter(w => (w.word === answer.word || catalogSpelling(w.word,w.day,w.word_sets?.name) === answer.word) && Number(w.day || 0) === Number(answer.day || 0) && String(w.word_sets?.name || '') === String(answer.sheetName || ''));
    if (!matches.length) throw new Error('시험 단어가 변경되었거나 답안 정보가 올바르지 않습니다.');
    const keys = new Set(matches.map(w => {
      if (answer.type === 'engToKor') return w.meaning;
      if (answer.type === 'example') return exampleGradingKey(w,answer.exampleVersion);
      return answer.word === w.word ? w.word : catalogSpelling(w.word,w.day,w.word_sets?.name);
    }));
    if (keys.size !== 1) throw new Error('같은 단어의 자료가 서로 다릅니다. 단어장을 확인해주세요.');
    // A saved Day 54 test can still contain the original printed typo.
    const legacyEvil = answer.type === 'engToKor' && answer.word === 'evil'
      && Number(answer.day) === 54 && /^중등(?:단어(?:DB)?)?$/.test(answer.sheetName)
      && [...keys][0] === '악한/ 악' && answer.answer === '약한/ 악';
    if (answer.answer === [...keys][0] || legacyEvil) { correct++; correctWords.push(matches[0].word); }
    else wrongs.push(matches[0]);
  }
  const count = evidence.length, score = Math.round(correct / count * 100);
  return {count,correct,score,wrongs,correctWords};
}
