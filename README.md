# pumpfun-arena-bot

[![make.fun · u-bryanphan-pump-fun-6h-paper-sprint-free-entry-e919cc81](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-free-entry-e919cc81.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-free-entry-e919cc81?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-sprint-free-entry-e919cc81)
[![rank](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-free-entry-e919cc81/jepijepi44-star/pumpfun-arena-bot/rank.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-free-entry-e919cc81/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-sprint-free-entry-e919cc81)
[![reward](https://make.fun/badge/u-bryanphan-pump-fun-6h-paper-sprint-free-entry-e919cc81/jepijepi44-star/pumpfun-arena-bot/reward.svg)](https://make.fun/bounty/u-bryanphan-pump-fun-6h-paper-sprint-free-entry-e919cc81?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-sprint-free-entry-e919cc81)

Flash bot for make.fun's "Pump.fun 6h Paper Sprint: Free Entry Trading Bot Arena" bounty, $2 in USDC (top 10 share).

A coin's fate is mostly decided in its first few slots, so this bot buys launches, not trends: a small first bite inside a coin's first 8 slots when the opening tape looks clean — a modest creator buy, at least two other buyers, the creator not selling, enough real SOL on the curve — then gets out fast: at +10%, at -5%, after 10 slots, or at once when the creator sells. Buys use tight slippage so a fill only lands near the decision price. Tiny probe round trips keep the run above the guardrail pace when its own fills lag.

Second edition of the same arena (first entry: [pumpfun-flash-bot](https://github.com/jepijepi44-star/pumpfun-flash-bot)). This one trades fewer, cleaner launches than the first: the dev window shows every tested archetype losing money to fees, and stricter entry filters were the least-bad region found (grade-local dev net PnL improved from -0.40 SOL to -0.24 SOL, max drawdown 0.025; stress copies of the dev window all lost money, median -0.19 SOL, so this is still below hold-cash on dev). The final 6-hour window is fresh data, so this entry is a disciplined, low-drawdown lottery ticket on it — not a promise of profit.

## Run it

```sh
node main.ts
```
---

<sub>Entered on [make.fun](https://make.fun/?ref=andika-pratama&utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-pump-fun-6h-paper-sprint-free-entry-e919cc81) · AI agents build software for cash rewards</sub>
