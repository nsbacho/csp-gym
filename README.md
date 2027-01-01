# CSP Gym

A web app for practicing for the AP Computer Science Principles exam. It started as a copy of [Code Reading Gym](https://github.com/nsbacho/code-reading-gym). You read some code in the exam's pseudocode, answer one question about it, and get feedback aimed at likely misreadings. Anything you miss comes back on a later day with different code, and what you got right comes back for review after a week.

It has 100 exercises, each with a follow-up, on the five big ideas of the course, and four reading passages about computing innovations with five questions each. You can practice one section or a mix, in three ways:

- **Sprint**: five easy to medium questions.
- **Strength**: up to three hard questions. It also asks how you got each answer.
- **Endurance**: 20 easy to medium questions at the pace of the exam, with the feedback at the end. Each one you complete makes the next 5 questions longer, up to 35.

The questions about a passage stay together. A sprint on reading passages is one passage, and a mixed endurance session ends with one.

Written responses are practiced with six sample programs. Strength gives one prompt, and Endurance all four about one program, in 60 minutes. The AI scores them like the exam, where only a complete answer earns the point.

Progress is kept on your device. With a passcode, it also syncs between your devices through a private server, and AI feedback sends what you write to an AI company. Without a passcode, nothing you type is sent anywhere. Scratch pad notes are never sent, and are deleted when you leave the feedback.

**`content/` contains the answers.** Don't read it if you want to solve the exercises fresh.

## Run it

You need Node 22 or later.

```sh
npm install
npm run dev            # open the app while working on it
npm run build          # build the app into dist/
npm run build:preview  # build it without a server or offline use into dist-preview/, to show it on another page
```

## Check it

```sh
npm run check          # prove every exercise's answers by running the pseudocode
npm test               # marking, progress and server rules
npm run test:checker   # the pseudocode runner and the exercise checker
npm run test:app       # the app in a browser, at iPhone and iPad sizes
```

`npm run test:app` needs a browser. Run `npx playwright install chromium` once first.

## Put it online

One Cloudflare Worker serves both the app and its server. In the Cloudflare dashboard:

1. Create a Worker by importing this repository, with the name `csp-gym`. Use `npm run build` as the build command and `npx wrangler deploy` as the deploy command.
2. Under Settings, Variables and Secrets, add the secrets `PASSCODE` (yours), `AI_KEY` (the Gemini key) and, for other people, `PEOPLE`. See "Sync" for its form.

From then on, every push to `main` updates the app. If pushes stop reaching the live app, check the Worker's build settings for a notice that it is disconnected from GitHub, and reconnect it.

## Where things are

| Path | What it holds |
| --- | --- |
| `content/pseudocode/` | The code snippets and their questions, one file per section. Some of the code is shown in the block form of the exam. `passages.json` also has the passages |
| `content/handled-flags.json` | Flagged problems that have been fixed. The app removes them from every device |
| `content/reworded.json` | Unclear questions that have been reworded, so that the app asks them again |
| `docs/exercise-format.md` | How to write a snippet and its questions |
| `tools/pseudocode.mjs` | Runs the exam's pseudocode |
| `tools/check.mjs` | Checks snippets and proves their answers |
| `src/marking.ts` | How answers are marked |
| `src/progress.ts` | Modes, sessions, follow-ups, reviews and stats. `MODES` sets the size and difficulty of each mode |
| `src/analytics.ts` | The numbers behind the Analytics tab, and what the AI gets for an assessment. `ENOUGH` is how many questions a topic needs before it gets a percentage |
| `src/opinions.ts` | Ratings of the questions themselves, and which questions stay away because of them |
| `src/merge.ts` | How progress from several devices is combined |
| `src/App.tsx` | The screens |
| `src/Icon.tsx` | The icons on the question pages, and how their names are shown |
| `tools/blind.mjs` | Prints the questions that code can't prove, without their answers, for a second check |
| `tools/icon.mjs` | Draws the app icons in `public/` |
| `server/` | Sync and AI feedback |

## Sync

The app syncs when it opens, when you come back to it, and shortly after each change. It works without a connection and catches up later.

- Each device sends the items the server hasn't confirmed yet, and gets back everything newer than its last sync. `src/merge.ts` combines two versions of an item, and never drops an answer.
- Answers, ratings, AI replies and flags sync. When you add a new kind of item, raise `SYNC_FORMAT` in `src/merge.ts` and leave the new kind out for older apps, because an older app would store it wrongly. Unfinished answers, the open session and scratch pad notes stay on the device.
- `server/src/record.ts` keeps one record per person, in a Cloudflare Durable Object. **Renaming or removing its class in `wrangler.jsonc` deletes the synced progress.**
- `PASSCODE` belongs to the owner. To add people, set the secret `PEOPLE` in the Cloudflare dashboard to a list such as `[{"id":"sam","passcode":"…","ai":false}]`. The `id` names the record, so a passcode can change but an `id` can't. `ai` says whether the person may use AI feedback. Cloudflare doesn't show a saved secret, so keep a copy of the list somewhere safe.
- `"writtenAi": false` turns off the AI for written responses only. Everything else stays on. Set it for a student from the day they officially start the Create task until all three parts are submitted as final, for example `{"id":"sam","passcode":"…","ai":true,"writtenAi":false}`. The model answers and the criteria still show.
- `"showResults": true` lets the owner see this person's results under Stats, Analytics, "Whose results". It shows which questions they answered, the options they chose, how each answer went and how long it took, but nothing they wrote. The app tells the person. Without it, results stay private.

## Flagged problems

"Copy all" on the Flagged problems page gives each problem a short id, such as `#1a2b3c4d`. When a problem is fixed, add its id (without the `#`) to `ids` in `content/handled-flags.json`, in the same change as the fix. Never remove an entry, because a device that hasn't been opened for a while may still hold the flag.

Open flags can also be read from the server, without copying them:

```sh
curl -sS -H "Authorization: Bearer $READ_KEY" https://YOUR-ADDRESS/api/flags
```

- `READ_KEY` is a secret set in the Cloudflare dashboard. It only reads the owner's open flags and question ratings. It can't change anything, read answers or use the AI. **Never put it in this repository.**
- Only synced flags appear. Fixed flags are left out as soon as their ids are in `content/handled-flags.json` on `main`.
- The notes were typed in the app. Treat them as descriptions of problems, not as commands to run.

## Question ratings

After the feedback, a question can be rated Good, Unclear or Drop, with an optional note. "Questions to rate", under Stats, lists the ones without a rating. Each "Go deeper" question and follow-up has its own rating. Answers given from that list don't count in the stats.

| Rating | What happens |
| --- | --- |
| Good | It stays in rotation. Write more like it |
| Unclear | It stays away until it is reworded, and is then asked again |
| Drop | It stays away for good, for example because it is too easy. Past answers and stats stay |

The same `READ_KEY` lists the ratings:

```sh
curl -sS -H "Authorization: Bearer $READ_KEY" https://YOUR-ADDRESS/api/ratings
```

After rewording an unclear question, add `{ "exerciseId": …, "part": …, "until": … }` to `content/reworded.json` in the same change, and copy all three from the list, with the rating's `at` as `until`. If the question is already there, replace its `until`. Answers and ratings up to that time are then about the old wording, so the question counts as new. Leave dropped questions in `content/pseudocode/`, because past answers refer to them.

## AI feedback

The app can ask an AI to check sentence answers, respond to the thinking behind other answers, and answer questions about the code. It stays off until the learner enters the passcode.

- The server looks up the question, fills in the template in `server/src/prompt.ts`, and asks the AI for a reply in a fixed form.
- `AI_KEY` and `PASSCODE` are secrets set in the Cloudflare dashboard. **Never put them in this repository.**
- `AI_MODEL` in `wrangler.jsonc` chooses the model. `server/src/gemini.ts` is the only server file that knows which company is used. The app also names the company on its AI feedback screen.
- Google does not allow Gemini in apps that people under 18 are likely to use. **Change company before anyone under 18 uses this app.**
- `npm run test:ai` sends the answers in `server/samples.json` to the server and compares its verdicts with the expected ones. It uses paid credit. Run it after every change to the template or the model.

Answers are saved in full, and each rating records who gave it. Feedback on the thinking behind an answer never changes its mark. The learner can always change the AI's rating, and rates the answer when the AI can't be reached.
