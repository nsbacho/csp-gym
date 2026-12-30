// Prints the questions that running code can't prove, without their answers, so that someone who hasn't seen the key can answer them.
// Usage: node tools/blind.mjs pack.json [more.json]
import { readFile } from "node:fs/promises";

for (const file of process.argv.slice(2)) {
  const { passages = {}, snippets } = JSON.parse(await readFile(file, "utf8"));
  let shown;
  for (const s of snippets) {
    if (s.passage && s.passage !== shown) {
      const { title, text, charts = [] } = passages[shown = s.passage];
      console.log([`# Passage ${s.passage}: ${title}`, ...text, ...charts.map(({ title, blocks, arrows }) => `Flowchart: ${title}\n${arrows.map(([a, b, label]) => `[${blocks[a][1]}] --${label ?? ""}--> [${blocks[b][1]}]`).join("\n")}`)].join("\n\n") + "\n");
    }
    const forms = [...s.questions.map((q) => [q.id, s, q]), ...(s.followUp ? [["follow-up", s.followUp, s.followUp.question]] : [])];
    for (const [id, { intro, table, network, code, grid }, q] of forms) {
      if (q.answer.kind !== "choice" || code.length > 0 || grid) continue;
      console.log([
        `## ${s.id}.${id}`, s.passage && (id === "follow-up" ? "(Stands alone, not about the passage.)" : `(About the passage ${s.passage}.)`), q.intro ?? intro, network && `Direct connections: ${network.links.map((l) => l.join("-")).join(", ")}`, table?.map((row) => row.join(" | ")).join("\n"), `**${q.prompt}**`,
        q.answer.options.map((o, i) => `${"ABCD"[i]}. ${o.text}`).join("\n"),
      ].filter(Boolean).join("\n\n") + "\n");
    }
  }
}
