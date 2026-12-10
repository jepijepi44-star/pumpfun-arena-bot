// Flash bot for the make.fun Pump.fun 6H Paper Bot Sprint: Free Entry Trading Bot Arena.
// Second edition of the arena (first entry: pumpfun-flash-bot). Stricter launch
// filters than the first: only clean, well-funded launches with at least two other
// buyers and a small creator buy are taken, and exits stay fast (+10% / -5% / 10 slots).
// The grader runs `node /bot/main.ts`; the strategy lives in strategy.ts and
// the SDK shim is the kit's sdk/ts/makefun-bot.ts, vendored byte for byte.

import { runBot } from './vendor/makefun-bot.ts';
import { createStrategy, DEFAULT_PARAMS } from './strategy.ts';

await runBot(createStrategy(DEFAULT_PARAMS));
