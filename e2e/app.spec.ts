import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";

const snippets = ["algorithms", "algorithms-2", "creative", "data", "networks", "impact", "passages"].flatMap((name) => JSON.parse(readFileSync(`content/pseudocode/${name}.json`, "utf8")).snippets);
const find = (snippet: string, id: string) => snippets.find((s: any) => s.id === snippet).questions.find((q: any) => q.id === id);

/** Fills in the question on the screen from the answer key, or leaves it blank. */
async function answer(page: Page, question: any, right: boolean) {
  const item = page.locator(".questions > li");
  await expect(item).toHaveCount(1);
  const key = question.answer;
  if (right) {
    if (key.kind === "explain") await item.getByRole("textbox").fill(key.model);
    if (key.kind === "choice") for (const [i, option] of key.options.entries()) if (option.correct) await item.getByRole(key.pick === 2 ? "checkbox" : "radio").nth(i).check();
    if (key.kind === "output") await item.getByRole("textbox").fill(key.expected);
    if (key.kind === "value") {
      if (key.throws) await item.getByRole("button", { name: "Error" }).click();
      else await item.getByRole("textbox").fill(key.expected);
    }
    if (key.kind === "trace") {
      for (const [r, row] of key.rows.entries()) {
        if (r > 0) await item.getByRole("button", { name: "Add row" }).click();
        for (const [c, cell] of row.entries()) await item.getByLabel(`${key.columns[c]}, row ${r + 1}`, { exact: true }).fill(cell);
      }
    }
  }
  await page.getByRole("button", { name: "Check my answer" }).click();
  if (!right) await page.getByRole("button", { name: "Check it anyway" }).click();
  await expect(page.getByRole("heading", { name: "Takeaway" })).toBeVisible();
  if (key.kind === "explain") await page.locator(".rate").getByRole("button", { name: right ? "Correct" : "Missed it", exact: true }).click();
}
const mainPath = (snippet: any) => `/#/do/${snippet.id}.${snippet.questions[0].id}/main`;
const codeFits = async (page: Page) => {
  for (const box of await page.locator(".code, .blocks").all()) expect(await box.evaluate((b) => b.scrollWidth - b.clientWidth)).toBeLessThanOrEqual(0);
};
const algorithms = snippets.slice(0, 32);
const pickAlgorithms = (page: Page) => page.getByLabel("Section").selectOption("Algorithms and Programming");
const easier = algorithms.filter((s: any) => s.difficulty !== "hard");
const hard = algorithms.filter((s: any) => s.difficulty === "hard");
const withDeeper = snippets.find((s: any) => s.questions[0].deeper);

const noSidewaysScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

test.beforeEach(async ({ page }) => {
  page.on("pageerror", (error) => { throw error; });
});

test("a sprint gives five questions one after the other, with the results at the end", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Practice" }).click();
  await pickAlgorithms(page);
  await noSidewaysScroll(page);
  await page.getByRole("button", { name: "Start Sprint" }).click();
  for (const [i, snippet] of easier.slice(0, 5).entries()) {
    await expect(page.getByRole("heading", { level: 1, name: snippet.title })).toBeVisible();
    await expect(page.getByText(`Sprint, ${i + 1} of 5`)).toBeVisible();
    await answer(page, snippet.questions[0], i !== 2);
    await expect(page.getByText(`Sprint, ${i + 1} of 5`)).toBeVisible();
    await page.getByRole("button", { name: i === 4 ? "See your results" : "Next question" }).click();
  }
  await expect(page.getByRole("heading", { name: "4 of 5 correct" })).toBeVisible();
  await expect(page.getByText(/^It took \d+ s/)).toBeVisible();
  await noSidewaysScroll(page);
  await page.getByRole("button", { name: "Back to Practice" }).click();
  await expect(page.getByText(`5 of ${algorithms.length} questions answered`)).toBeVisible();
  await page.goto("/#/stats");
  await expect(page.locator(".bars li").first()).toHaveText(/^Sprint4 of 5/);
});

test("a strength session asks for the thinking, also without AI, and can be continued or ended", async ({ page }) => {
  await page.goto("/#/practice");
  await pickAlgorithms(page);
  await page.getByRole("button", { name: "Start Strength" }).click();
  await page.getByLabel("How did you get your answer?").fill("The index moves on after each REMOVE.");
  await answer(page, hard[0].questions[0], true);
  await expect(page.getByText("The index moves on after each REMOVE.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Big idea 3: Algorithms and Programming" })).toBeVisible();
  await noSidewaysScroll(page);
  // A "Go deeper" question leads back to the session.
  await page.getByRole("button", { name: "Go deeper with this code" }).click();
  await answer(page, hard[0].questions[0].deeper, true);
  await page.getByRole("button", { name: "Next question" }).click();
  await expect(page.getByRole("heading", { level: 1, name: hard[1].title })).toBeVisible();
  await page.goto("/#/");
  await page.reload();
  await expect(page.getByRole("link", { name: "Practice" })).toContainText("Strength, 2 of 3");
  await page.getByRole("link", { name: "Practice" }).click();
  await expect(page.getByRole("heading", { name: "Strength, 2 of 3" })).toBeVisible();
  for (const mode of ["Sprint", "Strength", "Endurance"]) await expect(page.getByRole("button", { name: `Start ${mode}` })).toBeEnabled();
  await noSidewaysScroll(page);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { level: 1, name: hard[1].title })).toBeVisible();
  // Starting another session ends this one, and keeps its answers.
  await page.goto("/#/practice");
  await page.getByRole("button", { name: "Start Sprint" }).click();
  await expect(page.getByText("Sprint, 1 of 5")).toBeVisible();
  await page.goto("/#/practice");
  await page.getByRole("button", { name: "End this sprint session" }).click();
  await expect(page.getByRole("button", { name: "Continue" })).toHaveCount(0);
  await expect(page.getByText(`1 of ${algorithms.length} questions answered`)).toBeVisible();
  await page.goto("/#/past");
  await expect(page.locator(".list li")).toHaveCount(2);
});

test("an endurance session goes on without feedback, and ends with all of it", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/#/practice");
  await expect(page.getByText("20 easy to medium questions at exam pace, about 35 minutes.")).toBeVisible();
  await page.getByRole("button", { name: "Start Endurance" }).click();
  for (let i = 1; i <= 20; i++) {
    await expect(page.getByText(`${i} of 20, 3`)).toBeVisible();
    const snippet = snippets.find((s: any) => page.url().includes(`/do/${s.id}.`));
    const { answer: key } = snippet.questions[0];
    if (i === 2) { // One question is left blank.
      await page.getByRole("button", { name: "Submit my answer" }).click();
      await page.getByRole("button", { name: "Submit it anyway" }).click();
      continue;
    }
    await expect(page.getByRole("button", { name: "Explain your thinking" })).toHaveCount(0);
    if (key.kind === "choice") for (const [n, option] of key.options.entries()) { if (option.correct) await page.getByRole(key.pick === 2 ? "checkbox" : "radio").nth(n).check(); }
    else await page.locator(".entry").getByRole("textbox").fill(key.expected);
    if (i === 5) {
      // Coming back later, the list doesn't show how it went.
      await page.goto("/#/practice");
      await expect(page.locator(".round .badge")).toHaveCount(0);
      await expect(page.getByText("Answered", { exact: true })).toHaveCount(4);
      await page.getByText("Questions in this session").click();
      await expect(page.locator(".round")).toBeVisible();
      await noSidewaysScroll(page);
      await page.getByRole("button", { name: "Continue" }).click();
    }
    await page.getByRole("button", { name: "Submit my answer" }).click();
  }
  await expect(page.getByRole("heading", { level: 1, name: "19 of 20 correct" })).toBeVisible();
  await expect(page.getByText(/^You took .+ At the exam's pace, 20 questions take 34 min 17 s\.$/)).toBeVisible();
  await expect(page.locator(".bars li").first()).toHaveText(/^First half9 of 10/);
  await noSidewaysScroll(page);
  await page.locator(".round a").nth(1).click();
  await expect(page.getByRole("heading", { name: "Takeaway" })).toBeVisible();
  await page.getByRole("link", { name: "Back to results" }).click();
  await page.getByRole("button", { name: "Back to Practice" }).click();
  await expect(page.getByText("25 easy to medium questions at exam pace")).toBeVisible();
  // Ending the next one early still gives the feedback on what was answered.
  await page.getByRole("button", { name: "Start Endurance" }).click();
  await page.getByRole("button", { name: "Submit my answer" }).click();
  await page.getByRole("button", { name: "Submit it anyway" }).click();
  await expect(page.getByText("2 of 25, ")).toBeVisible();
  await page.goto("/#/practice");
  // Another session doesn't replace it before the learner has had the chance to see the feedback.
  await page.getByRole("button", { name: "Start Sprint" }).click();
  await expect(page.getByText("This ends your open endurance session.")).toBeVisible();
  await noSidewaysScroll(page);
  await page.getByRole("button", { name: "Start Sprint" }).click();
  await expect(page.getByText("Sprint, 1 of 5")).toBeVisible();
  await page.goto("/#/practice");
  await page.getByRole("button", { name: "Start Endurance" }).click();
  await page.getByRole("button", { name: "Submit my answer" }).click();
  await page.getByRole("button", { name: "Submit it anyway" }).click();
  await expect(page.getByText(/^2 of 2\d, /)).toBeVisible();
  await page.goto("/#/practice");
  await page.getByRole("button", { name: "Start Strength" }).click();
  await page.getByRole("button", { name: "See the feedback" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "0 of 1 correct" })).toBeVisible();
});

test("a sprint on passages has the five questions about one passage", async ({ page }) => {
  await page.goto("/#/practice");
  await page.getByLabel("Section").selectOption("Reading passages");
  await expect(page.getByRole("button", { name: "Start Strength" })).toBeDisabled();
  await page.getByRole("button", { name: "Start Sprint" }).click();
  await expect(page.getByRole("img", { name: /^Flowchart: / })).toHaveCount(2);
  const wide = page.viewportSize()!.width >= 896;
  for (let i = 1; i <= 5; i++) {
    await expect(page.getByText(`Sprint, ${i} of 5`)).toBeVisible();
    // On a phone, the passage starts closed once it has been read.
    const open = page.getByRole("button", { name: "Show the passage", exact: true });
    await expect(open).toHaveCount(i > 1 && !wide ? 1 : 0);
    if (i === 2 && !wide) await open.click();
    if (i <= 2) await expect(page.getByRole("heading", { name: "Bicycles for a whole city" })).toBeVisible();
    await noSidewaysScroll(page);
    const snippet = snippets.find((s: any) => page.url().includes(`/do/${s.id}.`));
    await page.getByRole("radio").nth(snippet.questions[0].answer.options.findIndex((o: any) => o.correct)).check();
    await page.getByRole("button", { name: "Check my answer" }).click();
    await page.getByRole("button", { name: i === 5 ? "See your results" : "Next question" }).click();
  }
  await expect(page.getByRole("heading", { level: 1, name: "5 of 5 correct" })).toBeVisible();
  await page.getByRole("button", { name: "Back to Practice" }).click();
  await page.getByRole("button", { name: "Start Sprint" }).click();
  await expect(page.getByRole("heading", { name: "Water for the city's parks" })).toBeVisible();
});

test("some code is shown in the exam's block form, and fits on the screen", async ({ page }) => {
  for (const [id, count] of [["wall-follower.path", 4], ["digit-loop.follow-up", 1]] as const) {
    await page.goto(`/#/do/${id}/main`);
    const blocks = page.getByRole("img", { name: /in block form/ });
    await expect(blocks).toHaveCount(count);
    for (const block of await blocks.all()) expect(await block.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
    await noSidewaysScroll(page);
  }
});

test("written responses come one at a time in Strength, and as a set of four with the feedback at the end in Endurance", async ({ page }) => {
  await page.goto("/#/practice");
  await page.getByLabel("Section").selectOption("Written responses");
  await expect(page.getByRole("button", { name: "Start Sprint" })).toBeDisabled();
  await page.getByRole("button", { name: "Start Strength" }).click();
  await expect(page.getByRole("heading", { name: "Study days" })).toBeVisible();
  await expect(page.getByLabel("The procedure", { exact: true }).first()).toContainText("PROCEDURE goodDays(list, goal)");
  await noSidewaysScroll(page);
  await codeFits(page);
  await page.getByRole("textbox").first().fill("A student.");
  await page.getByRole("button", { name: "Check my answer" }).click();
  await expect(page.getByText("only a complete answer earns it")).toBeVisible();
  await page.locator(".rate").getByRole("button", { name: "Partly", exact: true }).click();
  await page.getByRole("button", { name: "See your results" }).click();
  await expect(page.getByText("From tomorrow, Strength starts with the kind of prompt you missed.")).toBeVisible();
  await page.getByRole("button", { name: "Back to Practice" }).click();
  await page.getByRole("button", { name: "Start Endurance" }).click();
  for (let i = 1; i <= 4; i++) {
    await expect(page.getByText(`${i} of 4, 60 min left`)).toBeVisible();
    await expect(page.getByText("What this question assesses")).toHaveCount(0);
    await codeFits(page);
    await noSidewaysScroll(page);
    await page.getByRole("textbox").first().fill(`Answer ${i}`);
    await page.getByRole("button", { name: "Submit my answer" }).click();
  }
  await expect(page.getByRole("heading", { level: 1, name: "4 answers to rate" })).toBeVisible();
  await expect(page.getByText("4 prompts take 60 min.")).toBeVisible();
  await page.locator(".round a").first().click();
  for (let i = 1; i <= 4; i++) {
    await expect(page.getByText(`Answer ${i}`, { exact: true })).toBeVisible();
    await page.locator(".rate").getByRole("button", { name: "Correct", exact: true }).click();
    await page.getByRole("button", { name: i === 4 ? "See your results" : "Next answer" }).click();
  }
  await expect(page.getByRole("heading", { level: 1, name: "4 of 4 correct" })).toBeVisible();
});

test("a mode with nothing left for today can't be started", async ({ page }) => {
  for (const snippet of hard) {
    await page.goto(mainPath(snippet));
    await answer(page, snippet.questions[0], false);
  }
  await page.goto("/#/practice");
  await expect(page.getByRole("button", { name: "Start Strength" })).toBeEnabled();
  await pickAlgorithms(page);
  await expect(page.getByRole("button", { name: "Start Strength" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Start Sprint" })).toBeEnabled();
});

// In parts, so that they can run at the same time.
const PART = 16;
for (let from = 0; from < snippets.length; from += PART) test(`every question, Go deeper question and follow-up works, from ${from + 1}`, async ({ page }) => {
  test.setTimeout(180_000);
  for (const snippet of snippets.slice(from, from + PART)) {
    await page.goto(mainPath(snippet));
    if (snippet.code.length > 0 || snippet.grid || snippet.table || snippet.network) await expect(page.locator(".code, .blocks, .robot-grid, .data, .network").first()).toBeVisible();
    await noSidewaysScroll(page);
    await codeFits(page);
    await answer(page, snippet.questions[0], true);
    await noSidewaysScroll(page);
    if (snippet.questions[0].deeper) {
      await page.getByRole("button", { name: /^Go deeper with this/ }).click();
      await answer(page, snippet.questions[0].deeper, true);
      await noSidewaysScroll(page);
    }
    await page.goto(`/#/do/${snippet.id}.follow-up/main`);
    await codeFits(page);
    await answer(page, snippet.followUp.question, true);
    await noSidewaysScroll(page);
  }
});

test("a question with two answers stops at two, and the feedback explains every option", async ({ page }) => {
  const snippet = snippets.find((s: any) => s.id === "not-or");
  await page.goto(mainPath(snippet));
  const boxes = page.getByRole("checkbox");
  await boxes.nth(0).check();
  await page.getByRole("button", { name: "Check my answer" }).click();
  await expect(page.getByText("You haven't finished answering")).toBeVisible();
  await boxes.nth(1).check();
  await expect(boxes.nth(2)).toBeDisabled();
  await page.reload();
  await expect(boxes.nth(1)).toBeChecked();
  await page.getByRole("button", { name: "Check my answer" }).click();
  await expect(page.locator(".badge")).toHaveText("Missed");
  await expect(page.getByText("Your answer, correct", { exact: true })).toHaveCount(1);
  await expect(page.getByText("Your answer, not correct")).toHaveCount(1);
  await expect(page.getByText("Correct answer", { exact: true })).toHaveCount(1);
  for (const { why } of snippet.questions[0].answer.options) await expect(page.locator(".options")).toContainText(why.replaceAll("`", ""));
});

test("a missed question comes back the next day and clears", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2027, 0, 4, 20));
  const [snippet] = snippets;
  await page.goto(`/#/do/${snippet.id}.${snippet.questions[0].id}/main`);
  await answer(page, snippet.questions[0], false);
  await expect(page.getByText(/follow-up with different code will be ready/)).toBeVisible();
  await page.goto("/#/");
  await expect(page.getByRole("link", { name: "Follow-ups" })).toContainText(/Next one .*5/);
  await page.goto("/#/follow-ups");
  await expect(page.getByRole("button", { name: "Try follow-up" })).toHaveCount(0);
  await page.clock.setFixedTime(new Date(2027, 0, 5, 7));
  await page.goto("/#/");
  await page.reload();
  await expect(page.getByRole("link", { name: "Follow-ups" })).toContainText("1 ready");
  await page.getByRole("link", { name: "Follow-ups" }).click();
  await page.getByRole("button", { name: "Try follow-up" }).click();
  await answer(page, snippet.followUp.question, true);
  await expect(page.getByText("That clears it from your follow-ups.")).toBeVisible();
});

test("follow-ups lead to the next one that is due, and then back to a page that says so, even while a session is open", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2027, 0, 4, 20));
  const caughtUp = page.getByText("You're all caught up with your scheduled follow-ups.");
  const [first, second, third] = snippets;
  for (const snippet of [first, second]) {
    await page.goto(`/#/do/${snippet.id}.${snippet.questions[0].id}/main`);
    await answer(page, snippet.questions[0], false);
  }
  await page.goto("/#/practice");
  await page.getByRole("button", { name: "Start Sprint" }).click();
  await expect(page.getByRole("button", { name: "Check my answer" })).toBeVisible();
  await page.goto("/#/follow-ups/done");
  await expect(caughtUp).toBeVisible();
  await page.clock.setFixedTime(new Date(2027, 0, 5, 7));
  await page.goto("/#/follow-ups");
  await page.reload();
  await page.getByRole("button", { name: "Try follow-up" }).first().click();
  await answer(page, first.followUp.question, true);
  await page.getByRole("button", { name: "Next follow-up" }).click();
  // Missed again, so it isn't due before tomorrow.
  await answer(page, second.followUp.question, false);
  await page.getByRole("button", { name: "Back to Follow-ups" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Follow-ups" })).toBeVisible();
  await expect(caughtUp).toBeVisible();
  await expect(page.getByText(/^Ready .*6/)).toBeVisible();
  await noSidewaysScroll(page);
  await page.goto("/#/follow-ups");
  await expect(caughtUp).toHaveCount(0);
  await page.goto(`/#/do/${third.id}.${third.questions[0].id}/main`);
  await answer(page, third.questions[0], true);
  await expect(page.getByRole("button", { name: "Next question" })).toBeVisible();
});

test("the questions without a rating are listed, and lead from one to the next", async ({ page }) => {
  const [first] = snippets;
  await page.goto("/#/stats");
  await page.getByRole("link", { name: /^Questions to rate/ }).click();
  const count = async () => Number(/^(\d+) of/.exec(await page.getByText(/have no rating yet/).innerText())![1]);
  const before = await count();
  await noSidewaysScroll(page);
  await page.locator("summary", { hasText: "Algorithms and Programming" }).click();
  await noSidewaysScroll(page);
  await page.getByRole("link", { name: first.title }).first().click();
  await expect(page.getByRole("link", { name: "Back to Questions to rate" })).toBeVisible();
  await answer(page, first.questions[0], true);
  await page.getByRole("button", { name: "Good", exact: true }).click();
  await page.getByRole("button", { name: "Next question to rate" }).click();
  await expect(page.locator(".tag")).toHaveText("Review");
  await answer(page, first.followUp.question, true);
  await page.getByRole("link", { name: "Back to Questions to rate" }).click();
  expect(await count()).toBe(before - 1);
  // It has an answer but no rating, so its link leads to the feedback.
  await expect(page.locator(".to-rate[open] li").first()).toContainText("Answered");
  await page.locator(".to-rate[open] li a").first().click();
  await expect(page.getByText("Rate this question")).toBeVisible();
});

test("something answered correctly comes back for review a week later", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2027, 0, 4, 20));
  const [first, second] = snippets;
  for (const snippet of [first, second]) {
    await page.goto(`/#/do/${snippet.id}.${snippet.questions[0].id}/main`);
    await answer(page, snippet.questions[0], true);
  }
  await page.goto("/#/");
  await expect(page.getByRole("link", { name: "Follow-ups" })).toContainText(/Next one .*11/);
  await page.goto("/#/follow-ups");
  await expect(page.getByText(/Next review .*11/)).toBeVisible();
  await page.clock.setFixedTime(new Date(2027, 0, 11, 7));
  await page.goto("/#/");
  await page.reload();
  await expect(page.getByRole("link", { name: "Follow-ups" })).toContainText("2 to review");
  await noSidewaysScroll(page);
  await page.getByRole("link", { name: "Follow-ups" }).click();
  await noSidewaysScroll(page);
  await page.getByRole("button", { name: "Try review" }).first().click();
  await expect(page.locator(".tag")).toHaveText("Review");
  await expect(page.locator(".eyebrow")).toContainText("review");
  await answer(page, first.followUp.question, true);
  await expect(page.getByText("It goes to the back of the line for review.")).toBeVisible();
  await page.getByRole("button", { name: "Next review" }).click();
  await answer(page, second.followUp.question, false);
  await expect(page.getByText(/This will come back as a follow-up .*12/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Next review" })).toHaveCount(0);
  await page.goto("/#/");
  await expect(page.getByRole("link", { name: "Follow-ups" })).toContainText(/Next one .*12/);
});

test("a review can be brought up right away, again and again", async ({ page }) => {
  await page.clock.setFixedTime(new Date(2027, 0, 4, 20));
  const snippet = withDeeper;
  await page.goto("/#/follow-ups");
  await expect(page.getByRole("button", { name: "Review one now" })).toHaveCount(0);
  await page.goto(`/#/do/${snippet.id}.${snippet.questions[0].id}/main`);
  await answer(page, snippet.questions[0], true);
  await page.goto("/#/follow-ups");
  await noSidewaysScroll(page);
  await page.getByRole("button", { name: "Review one now" }).click();
  await answer(page, snippet.followUp.question, true);
  await page.getByRole("button", { name: "Review another now" }).click();
  await expect(page.locator(".eyebrow")).toContainText("review");
  await page.clock.setFixedTime(new Date(2027, 0, 4, 20, 30)); // Reviews come back in the order they were answered.
  await answer(page, snippet.questions[0].deeper, true); // It hasn't been tried before.
  await page.getByRole("button", { name: "Review another now" }).click();
  await page.clock.setFixedTime(new Date(2027, 0, 4, 21));
  await answer(page, snippet.questions[0], true);
  await expect(page.getByRole("button", { name: "See your results" })).toHaveCount(0);
  await page.getByRole("button", { name: "Review another now" }).click();
  await answer(page, snippet.followUp.question, false);
  await expect(page.getByText(/This will come back as a follow-up .*5/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Review another now" })).toHaveCount(0);
  await page.goto("/#/");
  await expect(page.getByRole("link", { name: "Stats" })).toContainText("1 of 1 correct");
});

test("drafts and unrated answers survive closing the app", async ({ page }) => {
  const question = find("three-ifs", "shown");
  await page.goto("/#/do/three-ifs.shown/main");
  await page.getByRole("textbox").fill("pass");
  await page.reload();
  await expect(page.getByRole("textbox")).toHaveValue("pass");
  await page.getByRole("button", { name: "Check my answer" }).click();
  await expect(page.locator(".note")).toHaveText(question.answer.commonWrong[0].why.replaceAll("`", ""));
  await page.goto("/#/do/all-positive.reveals/deeper");
  await page.getByRole("textbox").fill("Take it out of the loop.");
  await page.getByRole("button", { name: "Check my answer" }).click();
  await page.goto("/#/practice");
  await page.reload();
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByText("Rate your answer to finish.")).toBeVisible();
});

test("copying for a chat, and flagging a problem", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const question = find("three-ifs", "shown");
  await page.goto("/#/do/three-ifs.shown/main");
  await answer(page, question, true);
  await page.getByRole("button", { name: "Copy for chat" }).click();
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(question.prompt);
  await expect(page.getByRole("button", { name: "Flag a problem" })).toHaveCount(0);
  await page.goto("/#/do/three-ifs.shown/main");
  await page.getByRole("button", { name: "Flag a problem" }).click();
  await expect(page.getByLabel("What's wrong or confusing?")).toHaveAttribute("autocapitalize", "none");
  await page.getByLabel("What's wrong or confusing?").fill("Unclear prompt");
  await page.getByRole("button", { name: "Save flag" }).click();
  await page.goto("/#/flags");
  await expect(page.getByText("Unclear prompt")).toBeVisible();
  await page.getByRole("button", { name: "Copy all" }).click();
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/\(three-ifs\.shown, #[0-9a-f]{8}\): Unclear prompt$/);
});

test("rating a question takes one tap, and a dropped one doesn't come back", async ({ page }) => {
  const first = withDeeper;
  await page.goto(`/#/do/${first.id}.${first.questions[0].id}/main`);
  await expect(page.getByRole("group", { name: "Rate this question" })).toHaveCount(0);
  await answer(page, first.questions[0], true);
  const rating = page.getByRole("group", { name: "Rate this question" });
  const button = (name: string) => rating.getByRole("button", { name, exact: true });
  await button("Unclear").click();
  await expect(rating.getByRole("status")).toHaveText("This question stays away until it has been reworded.");
  await expect(rating.getByLabel("Add a note (optional)")).toHaveAttribute("autocapitalize", "none");
  await rating.getByLabel("Add a note (optional)").fill("Which array?");
  await noSidewaysScroll(page);
  await page.reload();
  await expect(rating.getByLabel("Add a note (optional)")).toHaveValue("Which array?");
  await button("Drop").click();
  await expect(button("Drop")).toHaveAttribute("aria-pressed", "true");
  await expect(button("Unclear")).toHaveAttribute("aria-pressed", "false");
  const feedback = page.url();
  await page.goto("/#/past");
  await expect(page.getByText(/rated Drop$/)).toBeVisible();
  // Its follow-up and Go deeper question are rated apart from it, so they still come up.
  for (const next of [first.followUp.question, first.questions[0].deeper]) {
    await page.goto("/#/follow-ups");
    await page.getByRole("button", { name: "Review one now" }).click();
    await answer(page, next, true);
    await button("Drop").click();
  }
  await page.goto("/#/follow-ups");
  await expect(page.getByRole("button", { name: "Review one now" })).toHaveCount(0);
  await page.goto("/#/");
  await expect(page.getByRole("link", { name: "Stats" })).toContainText("1 of 1 correct");
  await page.goto(feedback);
  await button("Drop").click();
  await expect(rating.getByRole("status")).toHaveText("");
  await page.goto("/#/follow-ups");
  await expect(page.getByRole("button", { name: "Review one now" })).toBeVisible();
});

test("dropping a missed follow-up doesn't claim that it was answered correctly", async ({ page }) => {
  const [first] = snippets;
  await page.goto(`/#/do/${first.id}.${first.questions[0].id}/main`);
  await answer(page, first.questions[0], false);
  await page.goto(`/#/do/${first.id}.follow-up/main`);
  await answer(page, first.followUp.question, false);
  await expect(page.getByText(/This will come back as a follow-up/)).toBeVisible();
  await page.getByRole("button", { name: "Drop", exact: true }).click();
  await expect(page.getByText(/This will come back as a follow-up|That clears it|You still have it/)).toHaveCount(0);
});

test("an added first capital counts as correct, and the feedback says so", async ({ page }) => {
  const note = page.getByText("You have a capital first letter where the exact answer has a lowercase one.");
  const { expected } = find("three-ifs", "shown").answer;
  await page.goto("/#/do/three-ifs.shown/main");
  await page.getByRole("textbox").fill(expected[0].toUpperCase() + expected.slice(1));
  await page.getByRole("button", { name: "Check my answer" }).click();
  await expect(page.locator(".badge")).toHaveText("Correct");
  await expect(note).toBeVisible();
  await noSidewaysScroll(page);
});

test("the code can be brought back while reading the feedback", async ({ page, isMobile }) => {
  test.skip(!isMobile, "On a wide screen the code stays beside the question.");
  await page.goto("/#/do/remove-in-loop.left/main");
  await answer(page, find("remove-in-loop", "left"), true);
  await page.getByRole("button", { name: "Back to Practice", exact: true }).scrollIntoViewIfNeeded();
  await page.getByRole("button", { name: "Show code" }).click();
  await expect(page.getByRole("dialog").getByLabel("Pseudocode")).toBeVisible();
  await page.getByRole("button", { name: "Back to the question" }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
});

test("an icon shows its name when pointed at or held, and holding it doesn't press it", async ({ page }) => {
  await page.goto("/#/do/remove-in-loop.left/main");
  const name = page.locator(".icon-name");
  const flag = page.getByRole("button", { name: "Flag a problem" });
  await flag.hover();
  await expect(name).toHaveText("Flag a problem");
  const { x, width } = (await name.boundingBox())!;
  expect(x + width).toBeLessThanOrEqual(page.viewportSize()!.width);
  await page.mouse.move(5, 400);
  await expect(name).toHaveCount(0);
  const hold = (time: number) => flag.evaluate(async (el, ms) => {
    const { left, top } = el.getBoundingClientRect();
    const send = (type: string) => el.dispatchEvent(new PointerEvent(type, { pointerType: "touch", bubbles: true, clientX: left + 9, clientY: top + 9 }));
    send("pointerdown");
    await new Promise((done) => setTimeout(done, ms));
    const shown = document.querySelector(".icon-name")?.textContent;
    send("pointerup");
    el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }));
    return shown;
  }, time);
  expect(await hold(700)).toBe("Flag a problem");
  await expect(name).toHaveCount(0);
  await expect(page.getByLabel("What's wrong or confusing?")).toHaveCount(0);
  expect(await hold(50)).toBeUndefined();
  await expect(page.getByLabel("What's wrong or confusing?")).toBeVisible();
});

test("the app opens with no connection", async ({ page, context }) => {
  await page.goto("/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise((done) => navigator.serviceWorker.addEventListener("controllerchange", done, { once: true }));
  });
  await context.setOffline(true);
  await page.reload();
  // Every alphabet's file includes the space, which is what check() tests by default, so name some letters.
  await expect.poll(() => page.evaluate(() => document.fonts.check('16px "Inter Variable"', "Practice"))).toBe(true);
  await page.getByRole("link", { name: "Practice" }).click();
  await pickAlgorithms(page);
  await page.getByRole("button", { name: "Start Sprint" }).click();
  await expect(page.getByRole("heading", { level: 1, name: snippets[0].title })).toBeVisible();
  expect(await page.evaluate(() => document.fonts.check('16px "JetBrains Mono Variable"'))).toBe(true);
});

const written = "/#/do/all-positive.reveals/deeper";
const reply = { verdict: "partly", right: "You saw that `result` is the problem.", fix: "The loop still replaces it.", counterexample: "" };
const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" };
async function turnOnAi(page: Page) {
  await page.goto("/#/");
  await page.getByRole("link", { name: /sync/i }).click();
  await page.getByLabel("Passcode").fill("open sesame");
  await page.getByRole("button", { name: "Turn on" }).click();
  await expect(page.getByText("AI feedback is on.")).toBeVisible();
}

test("the AI checks a written answer, and the learner can overrule it", async ({ page }) => {
  const requests: any[] = [];
  await page.route("https://feedback.test/feedback", async (route) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    requests.push({ body: route.request().postDataJSON(), passcode: await route.request().headerValue("authorization") });
    await route.fulfill({ json: reply, headers: cors });
  });
  await turnOnAi(page);
  await page.goto(written);
  await expect(page.getByRole("textbox")).toHaveAttribute("autocapitalize", "none");
  await page.getByRole("textbox").fill("Start with false.");
  await page.getByRole("button", { name: "Check my answer" }).click();
  await expect(page.getByRole("heading", { name: "What to fix" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Try this example" })).toHaveCount(0);
  await expect(page.locator(".badge")).toHaveText("Partly correct");
  await noSidewaysScroll(page);
  await page.getByRole("button", { name: "Correct", exact: true }).click();
  await expect(page.locator(".badge")).toHaveText("Correct");
  await page.reload();
  await expect(page.getByText("The loop still replaces it.")).toBeVisible();
  await expect(page.locator(".badge")).toHaveText("Correct");
  expect(requests).toEqual([{ passcode: "Bearer open%20sesame", body: { item: "all-positive.reveals", part: "deeper", question: "deeper", answer: "Start with false." } }]);
});

test("a fully correct answer isn't described as partly right, and a missing fix is admitted", async ({ page }) => {
  let next = { verdict: "correct", right: "You saw that the loop replaces it.", fix: "", counterexample: "" };
  await page.route("https://feedback.test/feedback", (route) => route.request().method() === "OPTIONS"
    ? route.fulfill({ status: 204, headers: cors }) : route.fulfill({ json: next, headers: cors }));
  await turnOnAi(page);
  const check = async () => {
    await page.goto(written);
    await page.getByRole("textbox").fill("Take it out of the loop.");
    await page.getByRole("button", { name: "Check my answer" }).click();
    await expect(page.getByText("You saw that the loop replaces it.")).toBeVisible();
  };
  await check();
  await expect(page.getByRole("heading", { name: "The AI found nothing to fix." })).toBeVisible();
  await expect(page.getByRole("heading", { name: "What you got right" })).toHaveCount(0);
  await page.goto("/#/");
  next = { ...next, verdict: "partly" };
  await check();
  await expect(page.getByRole("heading", { name: "What you got right" })).toBeVisible();
  await expect(page.getByText("The AI didn't say what was missing.")).toBeVisible();
});

test("when the AI can't be reached, the learner can rate the answer or try again", async ({ page }) => {
  let online = false;
  await page.route("https://feedback.test/feedback", (route) => {
    if (!online) return route.abort();
    return route.request().method() === "OPTIONS" ? route.fulfill({ status: 204, headers: cors }) : route.fulfill({ json: reply, headers: cors });
  });
  await turnOnAi(page);
  await page.goto(written);
  await page.getByRole("textbox").fill("Start with false.");
  await page.getByRole("button", { name: "Check my answer" }).click();
  await expect(page.getByText("You may be offline.")).toBeVisible();
  await expect(page.getByText("Check your wording")).toBeVisible();
  await page.getByRole("button", { name: "Missed it" }).click();
  await expect(page.locator(".badge")).toHaveText("Missed");
  online = true;
  await page.getByRole("button", { name: "Try the AI again" }).click();
  await expect(page.getByText("The loop still replaces it.")).toBeVisible();
  await expect(page.locator(".badge")).toHaveText("Missed");
});

test("the app shows why the AI couldn't answer", async ({ page }) => {
  await page.route("https://feedback.test/feedback", (route) => route.request().method() === "OPTIONS"
    ? route.fulfill({ status: 204, headers: cors })
    : route.fulfill({ status: 502, json: { error: "Google didn't accept the server's AI key. (Error 400)" }, headers: cors }));
  await turnOnAi(page);
  await page.goto(written);
  await page.getByRole("textbox").fill("Start with false.");
  await page.getByRole("button", { name: "Check my answer" }).click();
  await expect(page.getByText("Google didn't accept the server's AI key. (Error 400)")).toBeVisible();
});

const chain = "/#/do/count-until.follow-up/main";
/** Stands in for the feedback server. Each address has its own reply, and `sent` collects the requests. */
async function standIn(page: Page, replies: Record<string, () => object>) {
  const sent: { path: string; body: any }[] = [];
  await page.route("https://feedback.test/**", async (route) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const path = new URL(route.request().url()).pathname;
    if (path === "/sync") return route.abort(); // Tested in sync.spec.ts.
    sent.push({ path, body: route.request().postDataJSON() });
    await route.fulfill({ json: replies[path]!(), headers: cors });
  });
  return sent;
}

test("the AI responds to the thinking behind a marked answer, without changing the mark", async ({ page }) => {
  const thinking = { verdict: "missed", right: "", fix: "It repeats until `n < 5` is true.", counterexample: "With 4 it displays 4." };
  const sent = await standIn(page, { "/reasoning": () => thinking });
  await turnOnAi(page);
  await page.goto(chain);
  await page.getByRole("button", { name: "Explain your thinking" }).click();
  await expect(page.getByLabel("Explain your thinking (optional)")).toHaveAttribute("autocapitalize", "none");
  await page.getByLabel("Explain your thinking (optional)").fill("It repeats while n is under 5.");
  await page.reload();
  await expect(page.getByLabel("Explain your thinking (optional)")).toHaveValue("It repeats while n is under 5.");
  await page.getByRole("textbox").first().fill("2.5");
  await page.getByRole("button", { name: "Check my answer" }).click();
  await expect(page.getByRole("heading", { name: "Your thinking isn't right yet." })).toBeVisible();
  await expect(page.locator(".badge")).toHaveText("Correct");
  await noSidewaysScroll(page);
  await page.reload();
  await expect(page.getByText("With 4 it displays 4.")).toBeVisible();
  expect(sent).toEqual([{ path: "/reasoning", body: { item: "count-until.follow-up", part: "main", question: "halves", answer: "2.5", verdict: "correct", thinking: "It repeats while n is under 5." } }]);
  await page.goto(chain);
  await page.getByRole("button", { name: "Explain your thinking" }).click();
  await expect(page.getByLabel("Explain your thinking (optional)")).toHaveValue("");
});

test("the learner can ask about the code, more than once", async ({ page }) => {
  let number = 0;
  const sent = await standIn(page, { "/ask": () => ({ reply: `Reply ${++number} about \`UNTIL\`.` }) });
  await turnOnAi(page);
  await page.goto(chain);
  await page.getByRole("textbox").first().fill("2");
  await page.getByRole("button", { name: "Check my answer" }).click();
  await expect(page.locator(".badge")).toHaveText("Missed");
  await expect(page.getByRole("heading", { name: "Your thinking" })).toHaveCount(0);
  await page.getByRole("button", { name: "Ask about this" }).click();
  await expect(page.getByLabel("What do you want to know?")).toHaveAttribute("autocapitalize", "none");
  await page.getByLabel("What do you want to know?").fill("Why isn't it 2?");
  await page.getByRole("button", { name: "Ask the AI" }).click();
  await expect(page.getByText("Reply 1 about")).toBeVisible();
  await page.getByRole("button", { name: "Ask something else" }).click();
  await page.getByLabel("What do you want to know?").fill("And with 8?");
  await page.getByRole("button", { name: "Ask the AI" }).click();
  await expect(page.getByText("Reply 2 about")).toBeVisible();
  await noSidewaysScroll(page);
  await page.reload();
  await expect(page.getByText("Reply 1 about")).toBeVisible();
  expect(sent.map((s) => s.path)).toEqual(["/ask", "/ask"]);
  expect(sent[1]!.body).toMatchObject({ verdict: "missed", answer: "2", thinking: "", ask: "And with 8?", earlier: [{ ask: "Why isn't it 2?", reply: "Reply 1 about `UNTIL`." }] });
});

test("a question that can't be sent is kept, and nothing new shows while AI feedback is off", async ({ page }) => {
  await page.route("https://feedback.test/**", (route) => route.abort());
  await page.goto(chain);
  await expect(page.getByRole("button", { name: "Explain your thinking" })).toHaveCount(0);
  await page.getByRole("textbox").fill("2.5");
  await page.getByRole("button", { name: "Check my answer" }).click();
  await expect(page.getByRole("heading", { name: "Takeaway" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Ask about this" })).toHaveCount(0);
  const review = page.url();
  await turnOnAi(page);
  await page.goto(review);
  await page.getByRole("button", { name: "Ask about this" }).click();
  await page.getByLabel("What do you want to know?").fill("Why?");
  await page.getByRole("button", { name: "Ask the AI" }).click();
  await expect(page.getByText("You may be offline.")).toBeVisible();
  await expect(page.getByLabel("What do you want to know?")).toHaveValue("Why?");
});

const inked = (page: Page) => page.locator("canvas").evaluate((c) => {
  const el = c as HTMLCanvasElement;
  return el.getContext("2d")!.getImageData(0, 0, el.width, el.height).data.some((v, i) => i % 4 === 3 && v > 0);
});
/** Playwright has no pencil, so this sends the events that one would cause. */
const pencil = (page: Page, pointerType: string) => page.locator("canvas").evaluate((el, type) => {
  const box = el.getBoundingClientRect();
  (el as HTMLElement).setPointerCapture = () => {};
  const send = (name: string, x: number) => el.dispatchEvent(new PointerEvent(name, {
    pointerType: type, pointerId: 7, pressure: 0.6, bubbles: true, cancelable: true, clientX: box.left + x, clientY: box.top + 60,
  }));
  send("pointerdown", 40);
  for (let x = 45; x < 160; x += 5) send("pointermove", x);
  send("pointerup", 160);
}, pointerType);

test("scratch pad notes follow the question to its feedback, and are then cleared", async ({ page }) => {
  await page.goto(chain);
  await page.getByRole("button", { name: "Scratch pad" }).click();
  await noSidewaysScroll(page);
  await pencil(page, "touch");
  expect(await inked(page)).toBe(false);
  await pencil(page, "pen");
  expect(await inked(page)).toBe(true);
  await page.getByRole("button", { name: "Undo" }).click();
  expect(await inked(page)).toBe(false);
  await page.getByRole("button", { name: "Draw with finger" }).click();
  await pencil(page, "touch");
  expect(await inked(page)).toBe(true);
  await page.getByRole("button", { name: "Clear" }).click();
  expect(await inked(page)).toBe(false);
  await page.getByRole("button", { name: "Undo" }).click();
  expect(await inked(page)).toBe(true);
  await page.getByRole("button", { name: "Eraser" }).click();
  await pencil(page, "pen");
  expect(await inked(page)).toBe(false);
  await page.getByRole("button", { name: "Undo" }).click();
  // With the eraser chosen, the pencil switches back to writing. Pressed again, it hides the pad and keeps the notes.
  await page.getByRole("button", { name: "Pen", exact: true }).click();
  await expect(page.locator("canvas")).toBeVisible();
  await page.getByRole("button", { name: "Hide scratch pad" }).click();
  await expect(page.locator("canvas")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Eraser" })).toHaveCount(0);
  await page.getByRole("button", { name: "Scratch pad" }).click();
  expect(await inked(page)).toBe(true);
  await page.reload();
  expect(await inked(page)).toBe(true);
  await page.getByRole("textbox").fill("2.5");
  await page.getByRole("button", { name: "Check my answer" }).click();
  await expect(page.getByRole("heading", { name: "Takeaway" })).toBeVisible();
  expect(await inked(page)).toBe(true);
  const review = page.url();
  await page.reload();
  expect(await inked(page)).toBe(true);
  await page.getByRole("button", { name: "Back to Follow-ups", exact: true }).click();
  await expect(page.locator("canvas")).toHaveCount(0);
  await page.goto(review);
  await expect(page.getByRole("heading", { name: "Takeaway" })).toBeVisible();
  await expect(page.locator("canvas")).toHaveCount(0);
});

test("the scratch pad is under the answer in landscape and under the code in portrait, and turning the device keeps it", async ({ page, isMobile }) => {
  const [landscape, portrait] = isMobile ? [[932, 430], [430, 932]] : [[1194, 834], [834, 1194]];
  const turn = ([width, height]: number[]) => page.setViewportSize({ width: width!, height: height! });
  const box = async (selector: string) => (await page.locator(selector).boundingBox())!;
  await turn(portrait!);
  await page.goto(chain);
  await page.getByRole("button", { name: "Scratch pad" }).click();
  await pencil(page, "pen");
  await page.getByRole("button", { name: "Eraser" }).click();
  const underCode = async () => {
    const [code, pad, answers] = [await box(".snippet"), await box(".scratch"), await box(".answers")];
    expect(pad.y).toBeGreaterThanOrEqual(code.y + code.height);
    expect(answers.y).toBeGreaterThanOrEqual(pad.y + pad.height);
  };
  await underCode();
  await turn(landscape!);
  const [code, pad, answers] = [await box(".snippet"), await box(".scratch"), await box(".answers")];
  expect(pad.x).toBeGreaterThanOrEqual(code.x + code.width);
  expect(pad.x).toBe(answers.x);
  expect(pad.y).toBeGreaterThanOrEqual(answers.y + answers.height);
  expect(pad.y - answers.y - answers.height).toBeLessThan(30);
  await noSidewaysScroll(page);
  expect(await inked(page)).toBe(true);
  await expect(page.getByRole("button", { name: "Eraser" })).toHaveAttribute("aria-pressed", "true");
  await turn(portrait!);
  await underCode();
  expect(await inked(page)).toBe(true);
});

test("the home screen fits without scrolling, and Stats counts each question once", async ({ page, isMobile }) => {
  const [first, second] = snippets;
  for (const [snippet, right] of [[first, false], [first, true], [second, true]] as const) {
    await page.goto(`/#/do/${snippet.id}.${snippet.questions[0].id}/main`);
    await answer(page, snippet.questions[0], right);
  }
  await page.goto("/#/");
  const sizes = isMobile ? [[430, 932], [932, 430], [430, 740], [390, 664]] : [[1194, 834], [834, 1194], [1512, 860]];
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width: width!, height: height! });
    await noSidewaysScroll(page);
    expect(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight)).toBeLessThanOrEqual(0);
  }
  await expect(page.getByRole("heading", { level: 1, name: "CSP Gym" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Stats" })).toContainText("2 of 2 correct");
  await page.getByRole("link", { name: "Stats" }).click();
  await expect(page.locator(".score")).toHaveText("2 of 2 correct so far");
  await noSidewaysScroll(page);
  await expect(page.getByRole("link", { name: /Past answers/ })).toContainText("3");
});

test("Back goes up one level, and is missing where it would only repeat Home", async ({ page }) => {
  const header = page.locator("main > header");
  const up = (name: string) => header.getByRole("link", { name: `Back to ${name}`, exact: true });
  const title = (name: string) => expect(page.getByRole("heading", { level: 1, name, exact: true })).toBeVisible();
  for (const [path, name] of [["practice", "Practice"], ["follow-ups", "Follow-ups"], ["stats", "Stats"], ["ai", "Sync and AI feedback"]]) {
    await page.goto(`/#/${path}`);
    await title(name!);
    await expect(header.getByRole("link", { name: "Home", exact: true })).toBeVisible();
    await expect(header.getByRole("link", { name: /^Back/ })).toHaveCount(0);
  }
  const [first, second] = snippets;
  await page.goto("/#/practice");
  await pickAlgorithms(page);
  await page.getByRole("button", { name: "Start Sprint" }).click();
  await expect(up("Practice")).toBeVisible();
  await answer(page, first.questions[0], true);
  await page.getByRole("button", { name: "Next question" }).click();
  await title(second.title);
  await up("Practice").click();
  await title("Practice");

  // An old answer goes back to the list that it was opened from, also after a reload.
  await page.goto("/#/stats");
  await page.getByRole("link", { name: "Past answers" }).click();
  await page.getByRole("link", { name: first.title }).click();
  await page.reload();
  await title(first.title);
  await up("Past answers").click();
  await title("Past answers");
  await up("Stats").click();
  await title("Stats");
  for (const snippet of easier.slice(1, 5)) {
    await page.goto(mainPath(snippet));
    await answer(page, snippet.questions[0], true);
  }
  await page.getByRole("button", { name: "See your results" }).click();
  await title("5 of 5 correct");
  await page.locator(".round a").first().click();
  await up("results").click();
  await title("5 of 5 correct");
  await up("Practice").click();
  await title("Practice");
  await page.goto("/#/flags");
  await up("Stats").click();
  await title("Stats");
});

test("Back from a follow-up or a review goes to Follow-ups", async ({ page }) => {
  const id = snippets[0].id;
  const back = page.locator("main > header").getByRole("link", { name: /^Back/ });
  await page.goto(`/#/do/${id}.follow-up/main`);
  await expect(back).toHaveAccessibleName("Back to Follow-ups");
  await answer(page, snippets[0].followUp.question, false);
  await expect(back).toHaveAccessibleName("Back to Follow-ups");
  await back.click();
  await expect(page.getByRole("heading", { level: 1, name: "Follow-ups" })).toBeVisible();

  const other = snippets[1];
  const question = other.questions[0];
  await page.goto(`/#/do/${other.id}.${question.id}/main`);
  await expect(back).toHaveAccessibleName("Back to Practice");
  await answer(page, question, true);
  await page.goto(`/#/do/${other.id}.${question.id}/main/review`);
  await expect(back).toHaveAccessibleName("Back to Follow-ups");
  await answer(page, question, true);
  await expect(back).toHaveAccessibleName("Back to Follow-ups");
});

/** Progress with one answer to each of the first main questions, a minute apart. Every third one is missed. */
const practiced = (count: number) => {
  const attempts = snippets.slice(0, count).map((s: any, i: number) => {
    const [q] = s.questions;
    const correct = i % 3 > 0;
    const submittedAt = new Date(Date.now() - (count - i) * 60_000 * 60).toISOString();
    const options = q.answer.options?.flatMap((o: any, n: number) => (!!o.correct === correct ? [n] : [])) ?? [];
    return { id: `a${i}`, exerciseId: `${s.id}.${q.id}`, part: "main", submittedAt, seconds: 40 + i * 3, answers: { [q.id]: q.answer.kind === "choice" ? { kind: "choice", picked: options.slice(0, 1) } : { kind: "output", text: "" } }, ratings: { [q.id]: { verdict: correct ? "correct" : "missed", by: "app", at: submittedAt } } };
  });
  return { version: 1, attempts, drafts: {}, flags: [] };
};
const startWith = (page: Page, progress: object) => page.addInitScript((text) => { if (!localStorage.getItem("csp-gym/progress")) localStorage.setItem("csp-gym/progress", text); }, JSON.stringify(progress));

test("Analytics shows the results in six ways, as charts and tables, and leads to practice by topic", async ({ page }) => {
  await startWith(page, practiced(30));
  await page.goto("/#/stats");
  await page.getByRole("button", { name: "Analytics" }).click();
  await expect(page.getByRole("heading", { name: "AI assessment" })).toHaveCount(0);
  const chart = page.getByRole("slider", { name: "Share of correct answers over time" });
  await chart.focus();
  await expect(page.locator(".tooltip")).toContainText("Answers 21–30");
  await page.keyboard.press("ArrowLeft");
  await expect(page.locator(".tooltip")).toContainText("Answers 11–20");
  for (const view of ["Progress over time", "Topic map", "Big ideas", "First tries and reviews", "Time per question"]) {
    await page.getByRole("combobox", { name: /^Show/ }).selectOption(view);
    await expect(page.getByRole("heading", { level: 2, name: view })).toBeVisible();
    await noSidewaysScroll(page);
    await page.getByRole("button", { name: "Table" }).click();
    await expect(page.locator(".numbers table")).toBeVisible();
    await noSidewaysScroll(page);
    await page.getByRole("button", { name: "Chart" }).click();
  }
  await page.getByRole("combobox", { name: /^Show/ }).selectOption("Common mistakes");
  await expect(page.locator(".mistakes li").first()).toContainText("Still open");
  await noSidewaysScroll(page);
  await page.getByRole("combobox", { name: /^Show/ }).selectOption("Topic map");
  await page.getByRole("button", { name: /^3\.8 Iteration/ }).click();
  await page.getByRole("button", { name: "Practice this topic" }).click();
  await expect(page.getByLabel("Section or topic")).toHaveValue("3.8");
  await expect(page.getByRole("button", { name: "Start Endurance" })).toBeDisabled();
  await page.getByRole("button", { name: "Start Sprint" }).click();
  await expect(page).toHaveURL(/#\/do\//);
});

test("a fresh start leaves earlier answers out of the stats, and can be undone", async ({ page }) => {
  await startWith(page, practiced(12));
  await page.goto("/#/stats/analytics");
  await page.getByRole("button", { name: "Start fresh from now" }).click();
  await expect(page.getByText("Results appear here after the first answer.")).toBeVisible();
  await page.goto(mainPath(snippets[20]));
  await answer(page, snippets[20].questions[0], true);
  await page.goto("/#/stats");
  await expect(page.locator(".score")).toHaveText("1 of 1 correct so far");
  await page.getByRole("button", { name: "Analytics" }).click();
  await page.getByRole("button", { name: "Count all my answers again" }).click();
  await page.getByRole("button", { name: "Overview" }).click();
  await expect(page.locator(".score")).toHaveText("9 of 13 correct so far");
});

test("the AI assesses the results once, and its advice is kept with its date", async ({ page }) => {
  const requests: any[] = [];
  let works = false;
  await page.route("https://feedback.test/assess", async (route) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    requests.push(route.request().postDataJSON());
    if (!works) return route.fulfill({ status: 502, json: { error: "Google's AI is too busy. Try again in a minute." }, headers: cors });
    await route.fulfill({ headers: cors, json: { summary: "You read loops well.", strength: "", priorities: [{ topic: "3.8", finding: "You stop one pass early.", action: "Trace a loop that runs `n` times." }] } });
  });
  await startWith(page, practiced(30));
  await turnOnAi(page);
  await page.goto("/#/stats/analytics");
  await page.getByRole("button", { name: "Get an assessment" }).click();
  await expect(page.getByRole("alert")).toContainText("Google's AI is too busy");
  works = true;
  await page.getByRole("button", { name: "Get an assessment" }).click();
  await expect(page.getByText("You stop one pass early.")).toBeVisible();
  await expect(page.getByText(/, based on 30 answers/)).toBeVisible();
  await noSidewaysScroll(page);
  expect(JSON.stringify(requests[1])).not.toContain("text");
  await page.reload();
  await page.getByText(/, based on 30 answers/).click();
  await expect(page.getByText("You stop one pass early.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Get a new assessment" })).toBeDisabled();
  await expect(page.getByText("You have no new answers since the last assessment.")).toBeVisible();
  await page.locator(".priorities").getByRole("button", { name: "Practice this topic" }).click();
  await expect(page.getByLabel("Section or topic")).toHaveValue("3.8");
});

test("the owner can look at the results of someone who shares them, and that person is told", async ({ page }) => {
  let person = "owner";
  await page.route("https://feedback.test/**", async (route) => {
    const url = new URL(route.request().url());
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    if (url.pathname === "/sync") return route.fulfill({ headers: cors, json: { person, ai: true, showResults: person !== "owner", rev: 1, items: [] } });
    await route.fulfill({ headers: cors, json: url.searchParams.get("person") === "sam" ? { attempts: practiced(20).attempts } : { people: ["sam"] } });
  });
  await turnOnAi(page);
  await page.goto("/#/stats/analytics");
  await expect(page.getByText("Results appear here after the first answer.")).toBeVisible();
  await expect(page.getByText(/can see your results/)).toHaveCount(0);
  await page.getByLabel("Whose results").selectOption("sam");
  await expect(page.getByRole("slider")).toBeVisible();
  await expect(page.getByText(/All of sam's answers count here/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "AI assessment" })).toHaveCount(0);
  await page.getByRole("combobox", { name: /^Show/ }).selectOption("Common mistakes");
  await expect(page.locator(".mistakes li").first()).toBeVisible();
  await expect(page.getByRole("button", { name: /^Practice/ })).toHaveCount(0);
  person = "sam";
  await page.evaluate(() => localStorage.removeItem("csp-gym/progress"));
  await page.reload();
  await expect(page.getByText(/can see your results/)).toBeVisible();
  await expect(page.getByLabel("Whose results")).toHaveCount(0);
});
