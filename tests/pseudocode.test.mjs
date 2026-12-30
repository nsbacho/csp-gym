// Each rule of the exam reference sheet that the exercises rely on.
import assert from "node:assert/strict";
import { test } from "node:test";
import { run, runAll, seen, Unclear } from "../tools/pseudocode.mjs";

const gives = (code, expected, options) => assert.equal(seen(run(code, options)), expected);
const refuses = (code, options) => assert.throws(() => run(code, options), Unclear);

test("DISPLAY puts a space between values, without a new line", () => gives('DISPLAY("a")\nDISPLAY(1 = 1)\nDISPLAY(3)', "a true 3"));
test("division keeps the decimals, and MOD gives the remainder", () => {
  gives("DISPLAY(17 / 5)\nDISPLAY(17 MOD 5)\nDISPLAY(10 / 5)", "3.4 2 2");
  gives("DISPLAY(10 - 7 MOD 4 * 2)", "4");
  gives("DISPLAY(2 + 3 * 4)\nDISPLAY((2 + 3) * 4)\nDISPLAY(9 - 3 - 2)", "14 20 4");
});
test("NOT comes before AND, and AND before OR", () => {
  gives("DISPLAY(NOT false AND false)", "false");
  gives("DISPLAY(true OR true AND false)", "true");
  gives("DISPLAY(NOT 3 > 4)", "true");
});
test("REPEAT UNTIL checks first, and stops when the condition is true", () => {
  gives("n ← 1\nREPEAT UNTIL(n > 3)\n{\nDISPLAY(n)\nn ← n + 1\n}", "1 2 3");
  gives("n ← 9\nREPEAT UNTIL(n > 3)\n{\nDISPLAY(n)\n}\nDISPLAY(0)", "0");
  gives("n ← 1\nREPEAT UNTIL(n = 0)\n{\nn ← n + 1\n}", "never ends");
});
test("REPEAT TIMES and FOR EACH", () => {
  gives("n ← 2\nREPEAT n TIMES\n{\nn ← n * 2\n}\nDISPLAY(n)", "8");
  gives("a ← [3, 4]\nFOR EACH x IN a\n{\nx ← x * 2\nDISPLAY(x)\n}\nDISPLAY(a[1])", "6 8 3");
});
test("lists start at 1, and are copied when assigned", () => {
  gives("a ← [5, 6]\nb ← a\nAPPEND(b, 7)\nb[1] ← 0", "[5, 6]", { value: "a" });
  gives('a ← ["x", "y"]\nINSERT(a, 2, "z")\nREMOVE(a, 1)', '["z", "y"]', { value: "a" });
  gives("a ← []\nAPPEND(a, 1)\nDISPLAY(LENGTH(a))", "1");
});
test("an index outside the list ends the program", () => {
  for (const line of ["DISPLAY(a[0])", "DISPLAY(a[3])", "a[3] ← 1", "REMOVE(a, 3)", "INSERT(a, 3, 1)"]) gives(`a ← [5, 6]\n${line}`, "error");
});
test("RETURN leaves the procedure at once", () => {
  gives('PROCEDURE f(n)\n{\nIF(n > 1)\n{\nRETURN("big")\n}\nDISPLAY("small")\nRETURN("end")\n}\nDISPLAY(f(2))\nDISPLAY(f(1))', "big small end");
  gives("PROCEDURE f(a)\n{\nFOR EACH n IN a\n{\nIF(n > 1)\n{\nRETURN(n)\n}\n}\nRETURN(0)\n}\na ← [1, 5]\nDISPLAY(f(a))\nAPPEND(a, 2)\nDISPLAY(f([1]))", "5 0");
});
test("the robot turns where it stands, and stops the program at a wall", () => {
  const grid = { rows: [".G", ".#"], start: [2, 1], facing: "up" };
  gives("MOVE_FORWARD()\nROTATE_RIGHT()\nMOVE_FORWARD()", "goal", { grid });
  gives("ROTATE_RIGHT()\nMOVE_FORWARD()", "error", { grid });
  gives("ROTATE_LEFT()\nMOVE_FORWARD()", "error", { grid });
  gives("IF(CAN_MOVE(right))\n{\nMOVE_FORWARD()\n}", "not the goal", { grid });
  assert.deepEqual(run("IF(CAN_MOVE(right))\n{\nMOVE_FORWARD()\n}", { grid }).robot, { row: 2, col: 1, facing: "up" });
});
test("RANDOM includes both ends, and every result is tried", () => {
  const results = runAll("a ← RANDOM(1, 3)\nb ← RANDOM(a, 3)\nDISPLAY(a)\nDISPLAY(b)").map(seen);
  assert.deepEqual(results, ["1 1", "1 2", "1 3", "2 2", "2 3", "3 3"]);
  refuses("DISPLAY(RANDOM(1, 2))");
});
test("a trace notes the values each time a line has run", () => {
  const { rows } = run("s ← 0\nFOR EACH n IN [1]\n{\n}".replace("[1]", "a").replace("s ← 0", "s ← 0\na ← [2, 5]").replace("{\n}", "{\n  s ← s + n\n}"), { record: { after: "s ← s + n", columns: ["n", "s", "a"] } });
  assert.deepEqual(rows, [["2", "2", "[2, 5]"], ["5", "7", "[2, 5]"]]);
});
test("whatever the sheet leaves open is refused", () => {
  for (const code of [
    "DISPLAY(1 / 0)", 'DISPLAY("a" + "b")', 'DISPLAY(1 = "1")', "DISPLAY(x)", "a ← [1]\nDISPLAY(a)", "a ← [1]\nFOR EACH n IN a\n{\nAPPEND(a, 1)\n}",
    "PROCEDURE f(a)\n{\nAPPEND(a, 1)\n}\nb ← [1]\nf(b)", "x ← 1\nPROCEDURE f()\n{\nRETURN(x)\n}\nDISPLAY(f())", "IF(1 > 0)\n{\n}\nELSE IF(2 > 1)\n{\n}",
    "x = 3 4", "DISPLAY(1 < 2 < 3)", "RETURN(1)", "SQRT(4)", "a ← 5 % 2",
  ]) refuses(code);
});

test("chances add up over nested random numbers, and described string procedures work", () => {
  const code = 'IF(RANDOM(1, 5) = 1)\n{\nDISPLAY("win")\n}\nELSE\n{\nIF(RANDOM(1, 2) = 1)\n{\nDISPLAY("win")\n}\n}';
  const win = runAll(code).filter((r) => r.output === "win").reduce((sum, r) => sum + r.chance, 0);
  assert.ok(Math.abs(win - 0.6) < 1e-9);
  assert.equal(run('DISPLAY(concat(substring("notebook", 4, 3), "x"))').output, "ebox");
  assert.throws(() => run('DISPLAY(substring("abc", 3, 2))'), /outside the text/);
});
