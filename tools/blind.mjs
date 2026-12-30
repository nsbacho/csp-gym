// Prints the questions that running code can't prove, without their answers, so that someone who hasn't seen the key can answer them.
// Usage: node tools/blind.mjs pack.json [more.json]
import { readFile } from "node:fs/promises";

for (const file of process.argv.slice(2)) {
  for (const s of JSON.parse(await readFile(file, "utf8")).snippets) {
    const forms = [...s.questions.map((q) => [q.id, s, q]), ["follow-up", s.followUp, s.followUp.question]];
    for (const [id, { intro, table, network, code, grid }, q] of forms) {
      if (q.answer.kind !== "choice" || code.length > 0 || grid) continue;
      console.log([
        `## ${s.id}.${id}`, q.intro ?? intro, network && `Direct connections: ${network.links.map((l) => l.join("-")).join(", ")}`, table?.map((row) => row.join(" | ")).join("\n"), `**${q.prompt}**`,
        q.answer.options.map((o, i) => `${"ABCD"[i]}. ${o.text}`).join("\n"),
      ].filter(Boolean).join("\n\n") + "\n");
    }
  }
}
