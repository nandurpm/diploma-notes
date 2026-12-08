const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {test} = require('node:test');
const vm = require('node:vm');
const read = path => readFileSync(join(__dirname, '..', path), 'utf8');
const old = '/lessons/lessons-5048.html';
const modern = '/revision-2026-content/lessons/lessons-5048.html';

test('5048 uses distinct revision routes and names', () => {
  const lesson = read(old.slice(1));
  assert(lesson.includes('name="curriculum" content="REV2021"'));
  assert(lesson.includes('<h1>Industrial Automation Lab</h1>'));
  assert(lesson.includes('href="https://polypmna.dpdns.org' + old + '"'));
  assert(lesson.includes('href="' + modern + '"'));
  assert.match(read(modern.slice(1)), /Computer Hardware &amp; Networking Lab/);
  const sitemap = read('sitemap.xml');
  for (const path of [old, modern]) assert(sitemap.includes('https://polypmna.dpdns.org' + path));
});
test('both Revision 2021 department cards open this lesson and notes', () => {
  for (const department of ['electronics-engineering', 'electronics-and-communication']) {
    const cards = read('revision-2021/' + department + '.html').match(/<article\b[^>]*>[\s\S]*?<\/article>/g);
    const card = cards.find(text => text.includes('data-subject-code="5048"'));
    assert(card, department);
    assert(card.includes('<h3>Industrial Automation Lab</h3>'));
    assert(card.includes('data-revision="2021"'));
    assert(card.includes('data-lesson-available="true"'));
    assert(card.includes('href="' + old + '"'));
    assert(card.includes('href="' + old + '?autoPrintNotes=1"'));
    assert(!card.includes(modern));
  }
});
test('Ask POLY scopes 5048 results by revision', async () => {
  const data = JSON.parse(read('assets/data/ask-poly-knowledge.json'));
  const ctx = vm.createContext({URL, location: {pathname: '/ask-poly.html'},
    document: {getElementById: () => null}, fetch: async () => ({ok: true, json: async () => data})});
  vm.runInContext(read('assets/js/ask-poly-knowledge-loader.js'), ctx);
  for (const [year, wanted, excluded] of [['2021', old, modern], ['2026', modern, old]]) {
    const result = await ctx.AskPolyKnowledge.searchKnowledge('REV' + year + ' 5048 lesson');
    assert(result.matches.subjects.length > 0, year);
    assert(result.matches.subjects.every(hit => hit.item.code === '5048' && hit.item.revision === year), year);
    assert(result.matches.subjects.some(hit => hit.item.lessonUrl === wanted), year);
    if (year === '2021') {
      assert.equal(result.matches.subjects.length, 2);
      assert(result.matches.subjects.every(hit => hit.item.name === 'Industrial Automation Lab'));
      assert(!result.context.includes('Embedded Systems Lab'));
    }
    assert(result.context.includes('(' + wanted + ')'), year);
    assert(!result.context.includes('(' + excluded + ')'), year);
  }
});
