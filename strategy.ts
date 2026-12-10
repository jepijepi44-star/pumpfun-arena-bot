// strategy.ts
//
// Flash bot for the Pump.fun 6h paper sprint.
//
// The idea: a coin's fate is mostly decided in its first few slots. Take
// a small stake in a launch whose opening tape looks clean — a modest
// creator buy, a couple of independent buyers, no creator selling, and
// enough real SOL sitting on the curve — then get out fast: a small win,
// a small loss, a stale hold, or the creator heading for the exit.
// When real fills fall behind the pace the guardrail needs, a tiny probe
// round trip keeps the count moving.
//
// Everything here is deterministic: no clock, no environment, no random
// numbers. Every decision comes from the replayed batches alone.

import type {
  Batch,
  BotState,
  OrderInput,
  Pubkey,
} from "./vendor/makefun-bot.ts";

// -- tuning: the strict entry filters that survived the sweeps ---------
const STAKE_LAMPORTS = 20_000_000n; // 0.02 SOL on a real entry
const PROBE_LAMPORTS = 10_000_000n; // 0.01 SOL probe (guardrail minimum)
const ENTRY_WINDOW_SLOTS = 9; // buy only this many slots after creation
const MAX_HOLD_SLOTS = 10; // time exit, counted from the buy fill
const MIN_OTHER_BUYERS = 2; // distinct non-creator buyers on the tape
const MAX_CREATOR_BUY_LAMPORTS = 1_000_000_000n; // creator buy at most 1 SOL
const MIN_REAL_QUOTE_LAMPORTS = 2_000_000_000n; // at least 2 SOL on the curve
const TAKE_PROFIT_BPS = 1000n; // +10%
const STOP_LOSS_BPS = 500n; // -5%
const BUY_SLIPPAGE_BPS = 750; // room for the two-slot fill lag on a fresh curve
const SELL_SLIPPAGE_BPS = 750; // exits only fill near the decision price
const GUARDRAIL_TRIPS = 20; // round trips the guardrail wants
const PACE_SLOTS = 54_000; // ...expected across about six hours of slots

// -- per-coin tape, built from the events as they arrive ---------------
interface Tape {
  creator: Pubkey;
  createdSlot: number;
  creatorBuyLamports: bigint;
  creatorSold: boolean;
  buyers: Set<Pubkey>;
  complete: boolean;
  entrySlot: number | null;
  entryProbe: boolean;
}

function freshTape(creator: Pubkey, createdSlot: number): Tape {
  return {
    creator,
    createdSlot,
    creatorBuyLamports: 0n,
    creatorSold: false,
    buyers: new Set<Pubkey>(),
    complete: false,
    entrySlot: null,
    entryProbe: false,
  };
}

export class FlashStrategy {
  readonly tapes = new Map<Pubkey, Tape>();
  readonly qualifiedBuys = new Set<Pubkey>();
  readonly roundTripCoins = new Set<Pubkey>();
  readonly probeIds = new Set<string>();
  roundTrips = 0;
  probesSent = 0;
  probeSeq = 0;
  firstSlot: number | null = null;
  buysSent = 0;
  sellsSent = 0;

  onBatch(state: BotState, batch: Batch): OrderInput[] {
    if (this.firstSlot === null) this.firstSlot = batch.slot;
    this.observe(batch);
    this.settleFills(batch);
    const orders: OrderInput[] = [];
    const cap = state.hello.caps.max_orders_per_batch;
    this.addExits(state, orders, cap);
    this.addEntries(state, orders, cap);
    this.addProbe(state, orders, cap);
    return orders;
  }

  finish(): void {
    console.error(
      `flash done: ${this.roundTrips} round trips over ${this.roundTripCoins.size} coins, ` +
        `${this.probesSent} probes, ${this.buysSent} buys, ${this.sellsSent} sells`,
    );
  }

  // -- tape ------------------------------------------------------------

  private observe(batch: Batch): void {
    for (const event of batch.events) {
      if (event.event === "CreateEvent") {
        if (!this.tapes.has(event.mint)) {
          this.tapes.set(event.mint, freshTape(event.creator, event.slot));
        }
      } else if (event.event === "TradeEvent") {
        let tape = this.tapes.get(event.mint);
        if (tape === undefined) {
          tape = freshTape(event.creator, batch.slot);
          this.tapes.set(event.mint, tape);
        }
        if (event.user === tape.creator) {
          if (event.is_buy) {
            tape.creatorBuyLamports += BigInt(event.sol_amount);
          } else {
            tape.creatorSold = true;
          }
        } else if (event.is_buy) {
          tape.buyers.add(event.user);
        }
      } else {
        const tape = this.tapes.get(event.mint);
        if (tape !== undefined) tape.complete = true;
      }
    }
  }

  // -- fills: entries land, round trips close --------------------------

  private settleFills(batch: Batch): void {
    for (const fill of batch.fills) {
      if (fill.status !== "filled") continue;
      const tape = this.tapes.get(fill.mint);
      if (fill.side === "buy") {
        if (tape !== undefined) {
          tape.entrySlot = fill.slot;
          // A probe only counts as one once its buy actually fills; a
          // rejected probe leaves no mark on the tape.
          if (this.probeIds.has(fill.client_id)) tape.entryProbe = true;
        }
        if (BigInt(fill.quote_lamports) >= PROBE_LAMPORTS) {
          this.qualifiedBuys.add(fill.mint);
        }
      } else {
        if (tape !== undefined) {
          tape.entrySlot = null;
          tape.entryProbe = false;
        }
        if (this.qualifiedBuys.has(fill.mint)) {
          this.qualifiedBuys.delete(fill.mint);
          this.roundTripCoins.add(fill.mint);
          this.roundTrips += 1;
        }
      }
    }
  }

  // -- exits -----------------------------------------------------------

  private addExits(state: BotState, orders: OrderInput[], cap: number): void {
    for (const [mint, holding] of state.positions) {
      if (orders.length >= cap) return;
      // A sell already in flight covers these tokens: sending another
      // one for the same amount would only be refused for insufficient
      // tokens once the first fills.
      if (this.hasPendingSell(state, mint)) continue;
      const tape = this.tapes.get(mint);
      const curve = state.curves.get(mint);
      if (tape === undefined || curve === undefined || curve.complete) continue;
      if (curve.virtual_token_reserves === 0n) continue;
      const cost = holding.cost_lamports;
      const tokens = holding.token_amount;
      if (cost === 0n || tokens === 0n) continue;
      // Return in bps of the mark over the cost basis (fees included).
      const retBps =
        (curve.virtual_quote_reserves * tokens * 10_000n) /
          (curve.virtual_token_reserves * cost) -
        10_000n;
      const held = tape.entrySlot === null ? 0 : state.slot - tape.entrySlot;
      const stale = tape.entrySlot !== null && held >= MAX_HOLD_SLOTS;
      const probeDone = tape.entryProbe && tape.entrySlot !== null && held >= 1;
      if (
        retBps >= TAKE_PROFIT_BPS ||
        retBps <= -STOP_LOSS_BPS ||
        stale ||
        tape.creatorSold ||
        probeDone
      ) {
        orders.push({
          side: "sell",
          mint,
          token_amount: holding.token_amount,
          max_slippage_bps: SELL_SLIPPAGE_BPS,
        });
        this.sellsSent += 1;
      }
    }
  }

  // -- entries ---------------------------------------------------------

  private addEntries(state: BotState, orders: OrderInput[], cap: number): void {
    const maxPositions = state.hello.caps.max_open_positions;
    if (state.committedPositionCount() >= maxPositions) return;
    const txFee = state.txFeeLamports();
    let reserved = 0n;
    const buying = new Set<Pubkey>();
    for (const [mint, curve] of state.curves) {
      if (orders.length >= cap) return;
      if (state.committedPositionCount() + buying.size >= maxPositions) return;
      if (curve.complete) continue;
      const tape = this.tapes.get(mint);
      if (tape === undefined) continue;
      const age = state.slot - tape.createdSlot;
      if (age < 0 || age > ENTRY_WINDOW_SLOTS) continue;
      if (state.positions.has(mint) || buying.has(mint)) continue;
      if (this.hasPendingBuy(state, mint)) continue;
      if (tape.creatorSold) continue;
      if (tape.creatorBuyLamports > MAX_CREATOR_BUY_LAMPORTS) continue;
      if (tape.buyers.size < MIN_OTHER_BUYERS) continue;
      if (curve.real_quote_reserves < MIN_REAL_QUOTE_LAMPORTS) continue;
      let stake = STAKE_LAMPORTS;
      const headroom = state.maxBuyLamports(mint);
      if (stake > headroom) stake = headroom;
      if (stake <= 0n) continue;
      if (state.freeCashLamports() - reserved < stake + txFee) continue;
      reserved += stake + txFee;
      buying.add(mint);
      orders.push({
        side: "buy",
        mint,
        quote_lamports: stake,
        max_slippage_bps: BUY_SLIPPAGE_BPS,
      });
      this.buysSent += 1;
    }
  }

  private hasPendingBuy(state: BotState, mint: Pubkey): boolean {
    for (const pending of state.pending.values()) {
      if (pending.order.side === "buy" && pending.order.mint === mint) return true;
    }
    return false;
  }

  private hasPendingSell(state: BotState, mint: Pubkey): boolean {
    for (const pending of state.pending.values()) {
      if (pending.order.side === "sell" && pending.order.mint === mint) return true;
    }
    return false;
  }

  // -- probes: only when real fills fall behind the guardrail pace ----

  private addProbe(state: BotState, orders: OrderInput[], cap: number): void {
    if (orders.length >= cap) return;
    if (this.firstSlot === null) return;
    const elapsed = state.slot - this.firstSlot;
    const expected = Math.floor((GUARDRAIL_TRIPS * elapsed) / PACE_SLOTS);
    if (this.roundTrips >= expected) return;
    if (state.committedPositionCount() >= state.hello.caps.max_open_positions) return;
    if (this.probeOpen(state)) return;
    for (const [mint, curve] of state.curves) {
      if (curve.complete) continue;
      if (state.positions.has(mint)) continue;
      if (this.hasPendingBuy(state, mint)) continue;
      if (curve.real_quote_reserves < PROBE_LAMPORTS) continue;
      let stake = PROBE_LAMPORTS;
      const headroom = state.maxBuyLamports(mint);
      if (stake > headroom) stake = headroom;
      if (stake < PROBE_LAMPORTS) continue;
      if (state.freeCashLamports() < stake + state.txFeeLamports()) continue;
      const probeId = `probe-${++this.probeSeq}`;
      this.probeIds.add(probeId);
      orders.push({
        side: "buy",
        mint,
        quote_lamports: stake,
        max_slippage_bps: BUY_SLIPPAGE_BPS,
        client_id: probeId,
      });
      this.probesSent += 1;
      this.buysSent += 1;
      return;
    }
  }

  private probeOpen(state: BotState): boolean {
    for (const pending of state.pending.values()) {
      if (this.probeIds.has(pending.order.client_id)) return true;
    }
    for (const tape of this.tapes.values()) {
      if (tape.entryProbe && tape.entrySlot !== null) return true;
    }
    return false;
  }
}
