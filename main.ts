// main.ts — entrypoint: wires the flash strategy to the replay shim.
//
// The grader runs `node main.ts`. The shim owns the wire (stdin/stdout);
// the strategy owns every trading decision.

import { runBot } from "./vendor/makefun-bot.ts";
import { FlashStrategy } from "./strategy.ts";

const strategy = new FlashStrategy();

await runBot({
  onBatch: (state, batch) => strategy.onBatch(state, batch),
  onDone: () => strategy.finish(),
});
