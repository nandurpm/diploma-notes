const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { join } = require('node:path');
const vm = require('node:vm');
const root = join(__dirname, '..');
const read = file => readFileSync(join(root, file), 'utf8');
const index = JSON.parse(read('assets/data/ask-poly-knowledge.json'));
const legacyLesson = code => '/lessons/lessons-' + code + '.html';
const latestLesson = code => '/revision-2026-content/lessons/lessons-' + code + '.html';
const courses = {'5043D':'Digital Communication','5043E':'Telecommunication Networks'};

function lookup(data = index) {
  const ctx = vm.createContext({URL,location:{pathname:'/ask-poly.html'},document:{getElementById:()=>null},
    fetch:async()=>({ok:true,json:async()=>data})});
  vm.runInContext(read('assets/js/ask-poly-knowledge-loader.js'), ctx);
  return query => ctx.AskPolyKnowledge.searchKnowledge(query);
}

test('four Revision 2021 department cards and both course pages use revision-specific lesson and print URLs', () => {
  for (const [code, title] of Object.entries(courses)) {
    const path = legacyLesson(code);
    const html = read(path.slice(1));
    assert(html.includes('name="course-code" content="' + code + '"'));
    assert(html.includes('name="curriculum" content="REV2021"'));
    assert(html.includes('href="https://polypmna.dpdns.org' + path + '"'));
    assert(html.includes('<h1>' + title + '</h1>'));
    assert(html.includes('href="?autoPrintNotes=1"'));
    assert(html.includes('src="/assets/js/print-notes.js"'));
    assert(!html.includes('/assets/js/lesson-navigation-fix.js'));
    for (const dep of ['electronics-engineering','electronics-and-communication']) {
      const cards = read('revision-2021/' + dep + '.html').match(/<article\b[^>]*>[\s\S]*?<\/article>/g);
      const card = cards.find(c => c.includes('data-subject-code="' + code + '"'));
      assert(card.includes('data-revision="2021"'));
      assert(card.includes('data-lesson-available="true"'));
      assert(card.includes('href="' + path + '"'));
      assert(card.includes('href="' + path + '?autoPrintNotes=1"'));
      assert(!card.includes('/revision-2026-content/'));
    }
  }
  const current = read(latestLesson('5043D').slice(1));
  assert(current.includes('href="https://polypmna.dpdns.org' + latestLesson('5043D') + '"'));
  assert.match(current,/Advanced Microprocessors/i);
});

test('actual generated index contains both courses and scoped queries do not mix 5043D revisions', async () => {
  const search = lookup();
  for (const [label,revision,path,title,other] of [
    ['REV2021','2021',legacyLesson('5043D'),'Digital Communication',latestLesson('5043D')],
    ['REV2026','2026',latestLesson('5043D'),'Advanced Microprocessors',legacyLesson('5043D')],
    ['Revision 2021','2021',legacyLesson('5043D'),'Digital Communication',latestLesson('5043D')],
    ['Revision 2026','2026',latestLesson('5043D'),'Advanced Microprocessors',legacyLesson('5043D')],
    ['REV-2021','2021',legacyLesson('5043D'),'Digital Communication',latestLesson('5043D')],
    ['2026','2026',latestLesson('5043D'),'Advanced Microprocessors',legacyLesson('5043D')],
  ]) {
    const res = await search(label + ' 5043D lesson');
    const subjects = res.matches.subjects.map(hit => hit.item);
    assert(subjects.length > 0 && subjects.every(r => String(r.revision) === revision && r.code === '5043D'),label);
    assert(subjects.some(r => r.name === title && r.lessonUrl === path),label);
    assert(res.context.includes('(' + path + ')'),label);
    assert(!res.context.includes('(' + other + ')'),label);
  }
  const second = await search('REV2021 5043E lesson');
  assert(second.context.includes(legacyLesson('5043E')));
  assert(second.context.includes('Telecommunication Networks'));
  const unscoped = await search('5043D lesson');
  assert(unscoped.matches.subjects.some(r => r.item.lessonUrl === legacyLesson('5043D')));
  assert(unscoped.matches.subjects.some(r => r.item.lessonUrl === latestLesson('5043D')));
});

test('compact 2015 parsing is retained and 2026 held routes stay unavailable against stale data', async () => {
  const data = structuredClone(index);
  const code = '3133';
  const forbidden = latestLesson(code);
  for (const row of data.subjects.filter(s=>s.code===code&&s.revision==='2026')) {
    Object.assign(row,{lessonAvailable:true,lessonUrl:forbidden,notesAvailable:true,notesUrl:forbidden+'?autoPrintNotes=1'});
  }
  data.pages.push({category:'revision-2026-lesson',lessonCode:code,title:'Incorrect source',url:forbidden,content:'Never expose held source'});
  data.subjects.push({revision:'2015',code:'5043D',name:'Archive example',semester:'Semester 5',department:'Electronics Engineering',lessonAvailable:true,lessonUrl:'/materials-2015/example.html'});
  const search = lookup(data);
  const held = await search('REV2026 3133 lesson');
  assert(!held.context.includes(forbidden));
  assert(!held.context.includes('Never expose held source'));
  assert.match(held.context,/Lesson \(unavailable\)/);
  const current = await search('REV2026 3132 lesson');
  assert(current.context.includes(latestLesson('3132')));
  const older = await search('REV2015 5043D Archive example');
  assert(older.matches.subjects.some(r => r.item.revision === '2015'));
  assert(older.matches.subjects.every(r => r.item.revision === '2015'));
});
