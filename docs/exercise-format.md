# Exercise format

Each file in `content/pseudocode/` is a pack: `format`, `packId`, `title`, `language` ("pseudocode"), `section` and `snippets`. Run `npm run check` after every change. It checks the form and proves the answers by running the code.

All questions are original. Never copy questions from College Board or from prep books.

## Snippet

| Field | What it holds |
| --- | --- |
| `id` | Never change it, because saved progress refers to it |
| `status` | `draft` until it has been reviewed, then `ready`. The app shows both |
| `difficulty` | `easy`, `medium` or `hard`. Sprint uses the first two, Strength uses `hard` |
| `title`, `intro` | The title must not give the answer away. `intro` is optional |
| `topics` | Topic numbers from the course description, such as `"3.8"`. The feedback shows them as what the question assesses, with the names and descriptions in `content/topics.json`. A `deeper` question or a `followUp` that assesses something else has its own `topics` |
| `trap` | The misreading that the exercise is about. The learner never sees it |
| `grid` | Optional, for the robot: `rows` with `#` black, `.` open and `G` goal, `start` as `[row, column]` from 1, and `facing` |
| `table` | Optional rows of cells. The first row is the heading |
| `network` | Optional drawing: `devices` with a column and row for each name, and `links` as pairs of names |
| `code` | One line of code per text, at most 44 characters. Empty when there is only a grid or a table, or when the question is about an idea |
| `blocks` | Optional. `true` shows the code, also in the options, in the exam's block form. The blocks are drawn from `code`, so nothing else changes. A follow-up has its own |
| `takeaway` | One or two sentences to remember |
| `questions` | One or more. A second question about the same code can have a `change`, a list of `[old text, new text]` |
| `followUp` | Different code with the same trap: `intro`, `grid`, `code` and one `question`. It is shown alone, days later, so it can't refer back to the first question |

## Reading passages

`passages.json` also has `passages`, by id. Each has a `title`, its paragraphs in `text`, and optional `charts`. Five snippets name the passage in `passage`, in the order they are asked. Their follow-ups stand alone and are about something else. Keep them easy or medium, because Strength doesn't use passages.

A flowchart has a `title`, `blocks` and `arrows`. A block is `[kind, text, column, row]`, with the column 1 or 2 and one of the exam's kinds: `oval` for the start, `io`, `decision` or `result`. An arrow is `[from, to]`, and the two out of a decision also have `"Yes"` and `"No"`.

## Written responses

`written.json` has `programs`, by id, and four snippets for each, one for every prompt on the exam: `written-1`, `written-2a`, `written-2b` and `written-2c`. They have no follow-ups. Strength asks one, and Endurance asks all four about one program.

A program has a `title`, a description in `about`, its whole `code`, the `inputs` for a run, and `reference`: the first and last line of the `procedure`, the `call`, where the list is `store`d and where it is `use`d. The learner sees the description and these four parts, like a Personalized Project Reference. The AI also sees the rest.

The answers are of the kind `explain` with `"point": true`. `lookFor` lists what the one point needs, and `slips` are weak answers. What a model answer says about the program is proved with `tests`, which can also have `inputs`. Another Claude should check the rest, because no program can.

## Question

`id`, `type`, `prompt`, `answer` and `explanation`. Optional: `intro`, `input`, `picture`, `tests`, and `deeper`, a harder extra question about the same code. The types are listed in `src/content.ts`.

### Kinds of answer

| `kind` | Fields | How it is proved |
| --- | --- | --- |
| `choice` | Four `options`. `"pick": 2` for two answers | See below |
| `output` | `expected`, `commonWrong` | The code must display `expected` |
| `value` | `expected` or `throws`, `commonWrong`, `canError` | The `value` in `tests`, or `input`, must have that value |
| `trace` | `after`, `columns`, `rows`, `commonWrong` | One row each time the line `after` has run |
| `explain` | `model`, `lookFor`, `slips` | Not proved. The AI or the learner rates it |

### Options

Each has a `why`, and `"correct": true` on the right ones. An option shows one of these:

- `text`, with `predicts`: what the code would do in each test if the option were true. The correct option must match every test, and each wrong one must miss at least one. Choose tests that tell all the options apart.
- `code`: runs in place of the snippet's code. It must do the same as the snippet's code in every test, or give the test's `expected` result.
- `call`, with `should`, the value it is meant to return. The question asks which calls go wrong, so an option is correct when the real result differs.

With `"random": "possible"` or `"impossible"` in the answer, `predicts` is checked against every outcome of `RANDOM`. With `"random": "chance"`, `predicts` is the percentage of runs that give the `expected` result of the test.

When there is no code and no grid, nothing can be run, so options have only `text` and `why`. The checker counts these questions. Someone has to answer each of them without seeing the key.

### Tests

A test can `replace` text in the code, add lines `before` and `after` it, name a `value` to work out, and give an `expected` result. The result of a robot exercise is `"goal"` or `"not the goal"`. An error is `"error"`.

## The pseudocode

`tools/pseudocode.mjs` follows the exam reference sheet. It refuses code whose result the sheet leaves open, such as displaying a whole list or dividing by zero, so that no question depends on a guess. `concat` and `substring` also run, but the intro has to describe them, as the exam does. The checker also refuses loops that go through two lists with the same index, which the course leaves out.
