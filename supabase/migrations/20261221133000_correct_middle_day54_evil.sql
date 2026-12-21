-- Only the imported Day 54 typo. Leave teacher material and edited entries alone.
update public.words as w
set meaning = '악한/ 악'
from public.word_sets as s
where w.word_set_id = s.id
  and s.name in ('중등단어DB', '중등단어', '중등')
  and w.day = 54 and w.word = 'evil' and w.meaning = '약한/ 악';
