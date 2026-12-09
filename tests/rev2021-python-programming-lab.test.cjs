const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {test} = require('node:test');
const vm = require('node:vm');
const read = path => readFileSync(join(__dirname, '..', path), 'utf8');
const old = '/lessons/lessons-4049.html';
const modern = '/revision-2026-content/lessons/lessons-4049.html';
test('4049 revision routes remain distinct', () => {
  const lesson = read(old.slice(1));
  assert.match(lesson, /name="curriculum" content="REV2021"/);
  assert.match(lesson, /<h1>Python Programming Lab<\/h1>/);
  assert(lesson.includes('href="https://polypmna.dpdns.org' + old + '"'));
  assert(lesson.includes('href="' + modern + '"'));
  for (const path of [old, modern]) assert(read('sitemap.xml').includes('https://polypmna.dpdns.org' + path));
});
for (const department of ['electronics-engineering', 'electronics-and-communication', 'electronics-and-computer-engineering']) {
  test('Revision 2021 card is corrected in ' + department, () => {
    const cards = read('revision-2021/' + department + '.html').match(/<article\b[^>]*>[\s\S]*?<\/article>/g);
    const matches = cards.filter(card => card.includes('data-subject-code="4049"'));
    assert.equal(matches.length, 1);
    const [card] = matches;
    assert(card.includes('<h3>Python Programming Lab</h3>'));
    assert(card.includes('data-lesson-available="true"'));
    assert(card.includes('href="' + old + '"'));
    assert(card.includes('href="' + old + '?autoPrintNotes=1"'));
    assert(!card.includes(modern));
  });
}
test('Ask POLY keeps results scoped to the requested 4049 revision', async () => {
  const data = JSON.parse(read('assets/data/ask-poly-knowledge.json'));
  const ctx = vm.createContext({URL, location: {pathname: '/ask-poly.html'},
    document: {getElementById: () => null}, fetch: async () => ({ok: true, json: async () => data})});
  vm.runInContext(read('assets/js/ask-poly-knowledge-loader.js'), ctx);
  for (const [year, wanted, excluded] of [['2021', old, modern], ['2026', modern, old]]) {
    const result = await ctx.AskPolyKnowledge.searchKnowledge('REV' + year + ' 4049 lesson');
    assert(result.matches.subjects.length > 0, year);
    assert(result.matches.subjects.every(hit => hit.item.code === '4049' && hit.item.revision === year), year);
    assert(result.matches.subjects.some(hit => hit.item.lessonUrl === wanted), year);
    assert(!result.context.includes('(' + excluded + ')'), year);
  }
});
