const assert = require("node:assert/strict");
const { test } = require("node:test");
const { readFileSync, readdirSync } = require("node:fs");
const { join } = require("node:path");
const vm = require("node:vm");
const root = join(__dirname, "..");
const read = path => readFileSync(join(root, path), "utf8");
const index = JSON.parse(read("assets/data/ask-poly-knowledge.json"));
const held = ["3131", "3133", "3134"];
const href = code => "/revision-2026-content/lessons/lessons-" + code + ".html";

test("all 14 affected programme cards suppress lesson and print links before JavaScript runs", () => {
  const occurrences = {3131:0,3133:0,3134:0};
  for (const file of readdirSync(join(root, "revision-2026")).filter(p => p.endsWith(".html"))) {
    const html = read("revision-2026/" + file);
    for (const code of held) {
      const cards = [...html.matchAll(new RegExp('<article [^>]+data-subject-code="' + code + '"[^>]*>[\\s\\S]*?</article>', "g"))];
      for (const [card] of cards) {
        occurrences[code]++;
        assert.match(card, /data-lesson-available="false"/);
        assert.match(card, /Lesson under review/);
        assert.match(card, /Notes under review/);
        assert.match(card, /syllabus&amp;scheme=REV2026/);
        assert(!card.includes(href(code)));
        assert(!card.includes("autoPrintNotes"));
      }
    }
  }
  assert.deepEqual(occurrences, {3131:6,3133:4,3134:4});
  const control = read("revision-2026/computer-engineering.html");
  assert(control.includes('href="' + href("3132") + '"'));
  assert(control.includes('href="' + href("3132") + '?autoPrintNotes=1"'));
  assert.match(read("revision-2026-content/lessons/lessons-3132.html"), /object oriented programming/i);
});

for (const stale of [true]) {
  test("actual Ask POLY loader guards Revision 2026 and retains controls, stale="+stale, async () => {
    const data = structuredClone(index);
    for (const code of held) {
      const rows = data.subjects.filter(s => s.revision === "2026" && s.code === code);
      assert(rows.length);

      if (stale) {
        rows.forEach(r => Object.assign(r, {lessonUrl:href(code), lessonAvailable:true}));
        data.pages.push({category:"revision-2026-lesson",url:href(code),title:"Wrong subject",lessonCode:code,content:"MISMATCHED CONTENT"});
      }
    }
    const ctx = vm.createContext({URL,location:{pathname:"/ask-poly.html"},document:{getElementById:()=>null},fetch:async()=>({ok:true,json:async()=>data})});
    vm.runInContext(read("assets/js/ask-poly-knowledge-loader.js"),ctx);
    for (const code of held) {
      for (const query of ["Find the lesson for", "Explain module 1 of"]) {
        const result = await ctx.AskPolyKnowledge.searchKnowledge(query+" Revision 2026 Computer Engineering course "+code);
        assert(result.matches.subjects.some(({item}) => item.code === code));
        assert(!result.context.includes(href(code)));
        assert(!result.context.includes("MISMATCHED CONTENT"));
        assert.match(result.context,/Lesson \(unavailable\)/);
      }
    }
    const recent = await ctx.AskPolyKnowledge.searchKnowledge("Revision 2026 Computer Engineering 3132 Object Oriented Programming lesson");
    assert(recent.context.includes(href("3132")));
    const legacy = await ctx.AskPolyKnowledge.searchKnowledge("Revision 2021 Computer Engineering 3133 Database Management Systems lesson");
    assert.match(legacy.context,/Database Management Systems/);
    assert(legacy.matches.subjects.some(({item}) => String(item.revision) === "2021" && item.code === "3133"));
    assert(!legacy.context.includes(href("3133")));
  });
}

test("old bookmarks and print URLs for wrong source files show a review notice", () => {
  for (const [code, title] of [["3131", "Database Management Systems"], ["3133", "Digital Logic and Computer Organization"], ["3134", "Web Technology"]]) {
    const source = read(href(code).slice(1));
    assert(source.includes("<h1>"+title+"</h1>"));
    assert.match(source,/under review/);
    assert.match(source, /data-lesson-under-review/);
    assert.doesNotMatch(source, /window\.print|Computer Organisation|Digital Computer Fundamentals/);
    const context = vm.createContext({
      document: {documentElement:{hasAttribute:name => name === "data-lesson-under-review"}},
      location: {pathname:href(code),search:"?autoPrintNotes=1"},
    });
    assert.doesNotThrow(() => vm.runInContext(read("assets/js/lesson-navigation-fix.js"),context));
  }
});
