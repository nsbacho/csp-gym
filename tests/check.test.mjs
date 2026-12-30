import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { checkPack } from "../tools/check.mjs";

const pack = JSON.parse(await readFile(new URL("../content/pseudocode/algorithms.json", import.meta.url), "utf8"));
const second = JSON.parse(await readFile(new URL("../content/pseudocode/algorithms-2.json", import.meta.url), "utf8"));
/** Changes a copy of one exercise and returns the problems that the checker finds. */
function problems(id, change) {
  const copy = structuredClone(pack.snippets.some((s) => s.id === id) ? pack : second);
  change(copy.snippets.find((s) => s.id === id));
  return checkPack(copy).problems;
}
const finds = (id, change, ...patterns) => {
  const found = problems(id, change).join("\n");
  for (const pattern of patterns) assert.match(found, pattern);
};

test("the exercises as they are have no problems", () => assert.deepEqual([pack, second].flatMap((p) => checkPack(p).problems), []));

test("wrong answer keys are caught, whatever kind they are", () => {
  finds("three-ifs", (s) => { s.questions[0].answer.expected = "pass"; }, /says "pass", but the code gives "pass merit"/);
  finds("remove-in-loop", (s) => { s.questions[0].deeper.answer.rows[2][1] = "[7]"; }, /deeper: the answer key says/);
  finds("remove-in-loop", (s) => { s.followUp.question.answer.expected = "[1]"; }, /follow-up: the answer key says/);
  finds("mystery-position", (s) => { s.questions[0].deeper.answer.expected = "4"; }, /says "4", but the code gives "2"/);
});

test("the wrong option marked correct is caught, for output, code, calls and descriptions", () => {
  const move = (from, to) => (s) => { const o = s.questions[0].answer.options; delete o[from].correct; o[to].correct = true; };
  finds("two-assignments", move(2, 1), /option B: is marked correct/, /option C: is marked wrong/);
  finds("not-or", move(0, 1), /option A: is marked wrong/, /option B: is marked correct/);
  finds("robot-stairs", move(1, 0), /option A: is marked correct/, /option B: is marked wrong/);
  finds("all-positive", move(0, 1), /option A: is marked wrong/, /option B: is marked correct/);
  finds("mystery-position", move(2, 1), /option B: is marked correct/, /option C: is marked wrong/);
});

test("a call is checked against what it should return", () => {
  finds("all-positive", (s) => { s.questions[0].answer.options[1].should = "true"; }, /option B: is marked wrong/);
});

test("two answers that are the same, too few options and unnamed pairs are caught", () => {
  finds("two-assignments", (s) => { s.questions[0].answer.options[0].text = "`8 5`"; }, /two answers are the same/);
  finds("two-assignments", (s) => { s.questions[0].answer.options.pop(); }, /needs four options/);
  finds("not-or", (s) => { s.questions[0].prompt = "Which statements are the same?"; }, /should say that there are two/);
});

test("mistakes in the form are caught", () => {
  finds("two-assignments", (s) => { s.level = 2; delete s.trap; s.topics = ["9.1"]; s.difficulty = "tough"; }, /unknown field "level"/, /missing "trap"/);
  finds("two-assignments", (s) => { s.topics = ["9.1"]; s.difficulty = "tough"; }, /"9.1" is not an AP CSP topic/, /easy, medium or hard/);
  finds("count-until", (s) => { s.questions[0].deeper.tests[0].replace[0][0] = "count"; }, /appears \d times, not once/);
  finds("robot-stairs", (s) => { s.grid.rows[0] = "####"; }, /exactly one G/);
});

test("code outside AP CSP is caught", () => {
  finds("two-assignments", (s) => { s.code[0] = "a = 5;"; }, /two-assignments/);
  finds("two-assignments", (s) => { s.code[5] = `DISPLAY(b + ${"0 + ".repeat(12)}0)`; }, /more than 44/);
  finds("two-assignments", (s) => {
    s.code = ["a ← [1, 2]", "b ← [1, 2]", "i ← 1", "REPEAT 2 TIMES", "{", "  a[i] ← b[i]", "  i ← i + 1", "}", "DISPLAY(a[1])", "DISPLAY(a[2])"];
  }, /two lists with the same index/);
});

test("wrong chances, undescribed procedures, uneven tables and predictions with nothing to run are caught", () => {
  finds("random-inside-else", (s) => { s.questions[0].answer.options[2].predicts = ["61"]; }, /option C: is marked correct/);
  finds("substring-length", (s) => { delete s.intro; }, /has to describe substring/);
  finds("reasonable-time", (s) => { s.table[1].pop(); }, /"table" is not a valid table/);
  finds("binary-steps", (s) => { s.questions[0].answer.options[0].predicts = ["9"]; }, /no code to run/);
});

test("the programs for written responses are checked, and so is what the model answers say", async () => {
  const written = JSON.parse(await readFile(new URL("../content/pseudocode/written.json", import.meta.url), "utf8"));
  const after = (change) => { const copy = structuredClone(written); change(copy); return checkPack(copy).problems.join("\n"); };
  assert.equal(after(() => {}), "");
  assert.match(after((p) => { p.snippets.find((s) => s.id === "votes-1").questions[0].tests[0].expected = "1 3 1"; }), /votes-1 .*says "1 3 1", but the program gives "0 3 1"/);
  assert.match(after((p) => { p.snippets.splice(2, 1); }), /needs the four written responses/);
  assert.match(after((p) => { p.programs.study.reference.call = [3, 99]; }), /no valid lines for "call"/);
  assert.match(after((p) => { delete p.snippets[0].program; }), /missing "followUp"/);
});

test("passages need five questions each, and flowcharts that can be followed", async () => {
  const passages = JSON.parse(await readFile(new URL("../content/pseudocode/passages.json", import.meta.url), "utf8"));
  const after = (change) => { const copy = structuredClone(passages); change(copy); return checkPack(copy).problems.join("\n"); };
  assert.equal(after(() => {}), "");
  assert.match(after((p) => { p.snippets[0].passage = "none"; }), /passage "none" doesn't exist/);
  assert.match(after((p) => { p.snippets.pop(); }), /needs five questions/);
  assert.match(after((p) => { p.passages.bikes.charts[0].arrows.pop(); }), /block "any" has the wrong ways out/);
  assert.match(after((p) => { p.passages.bikes.charts[0].blocks.no[2] = 1; }), /on top of another/);
});
