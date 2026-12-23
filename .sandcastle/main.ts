import { run } from "@ai-hero/sandcastle";
import { bwrap } from "@ai-hero/sandcastle/sandboxes/bwrap";
import { seatbelt } from "@ai-hero/sandcastle/sandboxes/seatbelt";
import { commandCode } from "./commandCode.ts";

// Run this with: npm run sandcastle

const model = process.env.SANDCASTLE_MODEL ?? "deepseek/deepseek-v4.1-flash";

await run({
  agent: commandCode(model),
  sandbox:
    process.platform === "darwin" ? seatbelt({ fsevents: true }) : bwrap(),
  promptFile: "./.sandcastle/prompt.md",
});
