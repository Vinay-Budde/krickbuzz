import type { Ball } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { env } from '../config/env.js';
import { generateInningsSummary, scheduleBallCommentary } from '../ai/aiService.js';
import { scoreOverPredictions } from '../services/predictionService.js';
import { getMatchScoreboard } from '../services/scoreboardService.js';
import { DEMO_MATCH_ID, ensureDemoMatchExists } from '../services/matchService.js';
import type { ExtraTypeValue } from '../types/index.js';
import { formatOvers, isLegalDelivery, serializeBall } from '../utils/cricket.js';
import { wsHub } from '../websocket/wsHub.js';
import { getRoster } from './matchData.js';

type WicketKind = 'bowled' | 'caught' | 'lbw' | 'run_out' | 'stumped';

interface DeliveryOutcome {
  runs: number;
  extras: number;
  extraType: ExtraTypeValue | null;
  wicket: boolean;
  wicketType: WicketKind | null;
  commentary: string;
}

interface SimulatorHandle {
  matchId: string;
  timer: NodeJS.Timeout | null;
  intervalMs: number;
  running: boolean;
  startedAt: string;
  ticksExecuted: number;
  lastBallSeq: number;
  lastTickAt: string | null;
}

function pickRandom<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function rollDelivery(batsman: string, bowler: string): DeliveryOutcome {
  const r = Math.random();

  if (r < 0.045) {
    const type = pickRandom<WicketKind>(['caught', 'bowled', 'lbw', 'stumped', 'run_out']);
    const lines: Record<WicketKind, string> = {
      caught: `OUT! ${batsman} mistimes ${bowler} and is safely caught in the deep.`,
      bowled: `CLEAN BOWLED! ${bowler} shatters the stumps to dismiss ${batsman}.`,
      lbw: `OUT LBW! ${bowler} traps ${batsman} right in front of middle stump.`,
      stumped: `STUMPED! ${batsman} steps out to ${bowler} and misses — sharp glovework!`,
      run_out: `RUN OUT! Mix-up in the middle and ${batsman} is caught short of the crease.`,
    };
    return {
      runs: 0,
      extras: 0,
      extraType: null,
      wicket: true,
      wicketType: type,
      commentary: lines[type],
    };
  }

  if (r < 0.095) {
    const extraRuns = Math.random() < 0.85 ? 1 : 2;
    return {
      runs: 0,
      extras: extraRuns,
      extraType: 'wide',
      wicket: false,
      wicketType: null,
      commentary: `Wide signalled! ${bowler} drifts down leg side — ${extraRuns} extra run${extraRuns > 1 ? 's' : ''}.`,
    };
  }

  if (r < 0.125) {
    const batRuns = pickRandom([0, 1, 4]);
    return {
      runs: batRuns,
      extras: 1,
      extraType: 'noball',
      wicket: false,
      wicketType: null,
      commentary:
        batRuns > 0
          ? `No-ball! ${bowler} oversteps and ${batsman} punches ${batRuns} off the bat.`
          : `No-ball called against ${bowler}! Free hit coming up.`,
    };
  }

  if (r < 0.155) {
    const isLegBye = Math.random() < 0.65;
    const extraRuns = pickRandom([1, 1, 2, 4]);
    const kind: ExtraTypeValue = isLegBye ? 'legbye' : 'bye';
    return {
      runs: 0,
      extras: extraRuns,
      extraType: kind,
      wicket: false,
      wicketType: null,
      commentary: `${extraRuns} ${isLegBye ? 'leg-bye' : 'bye'}${extraRuns > 1 ? 's' : ''} sneaked off ${bowler}'s delivery.`,
    };
  }

  // Normal legal delivery
  const normal = Math.random();
  if (normal < 0.31) {
    return {
      runs: 0,
      extras: 0,
      extraType: null,
      wicket: false,
      wicketType: null,
      commentary: pickRandom([
        `Dot ball. ${batsman} defends ${bowler} solidly back down the pitch.`,
        `No run. Good length from ${bowler}, tapped to point.`,
        `Beaten! ${bowler} zips one past ${batsman}'s outside edge.`,
      ]),
    };
  }
  if (normal < 0.63) {
    return {
      runs: 1,
      extras: 0,
      extraType: null,
      wicket: false,
      wicketType: null,
      commentary: pickRandom([
        `${batsman} nudges ${bowler} into the gap for a quick single.`,
        `Worked smoothly off the pads for 1 run.`,
        `Driven to long-off for a comfortable single.`,
      ]),
    };
  }
  if (normal < 0.77) {
    return {
      runs: 2,
      extras: 0,
      extraType: null,
      wicket: false,
      wicketType: null,
      commentary: `${batsman} places ${bowler} into the deep and sprints back for two.`,
    };
  }
  if (normal < 0.80) {
    return {
      runs: 3,
      extras: 0,
      extraType: null,
      wicket: false,
      wicketType: null,
      commentary: `Great running! ${batsman} collects three off ${bowler}.`,
    };
  }
  if (normal < 0.93) {
    return {
      runs: 4,
      extras: 0,
      extraType: null,
      wicket: false,
      wicketType: null,
      commentary: pickRandom([
        `FOUR! ${batsman} drives ${bowler} gloriously through the covers!`,
        `FOUR! Short from ${bowler} and pulled firmly to the boundary by ${batsman}!`,
        `FOUR! Pierces the gap at mid-wicket — racing away to the rope!`,
      ]),
    };
  }
  return {
    runs: 6,
    extras: 0,
    extraType: null,
    wicket: false,
    wicketType: null,
    commentary: pickRandom([
      `SIX! ${batsman} launches ${bowler} high over long-on into the stands!`,
      `SIX! Clean strike from ${batsman}, dispatched deep over mid-wicket!`,
      `SIX! Huge hit! That sailed effortlessly beyond the rope.`,
    ]),
  };
}

interface ReconstructedState {
  innings: number;
  legalBalls: number;
  wickets: number;
  totalRuns: number;
  striker: string;
  nonStriker: string;
  bowler: string;
  nextBatterIdx: number;
  lastSeq: number;
  currentOver: number;
  legalInCurrentOver: number;
}

function reconstructInningsState(
  innings: number,
  battingTeam: string,
  bowlingTeam: string,
  allMatchBalls: Ball[]
): ReconstructedState {
  const batRoster = getRoster(battingTeam);
  const bowlRoster = getRoster(bowlingTeam);
  const innBalls = allMatchBalls
    .filter((b) => b.innings === innings)
    .sort((a, b) => a.seq - b.seq);
  const lastSeq = allMatchBalls.reduce((m, b) => (b.seq > m ? b.seq : m), 0);

  if (innBalls.length === 0) {
    return {
      innings,
      legalBalls: 0,
      wickets: 0,
      totalRuns: 0,
      striker: batRoster.batters[0],
      nonStriker: batRoster.batters[1],
      bowler: bowlRoster.bowlers[0],
      nextBatterIdx: 2,
      lastSeq,
      currentOver: 0,
      legalInCurrentOver: 0,
    };
  }

  let legalBalls = 0;
  let wickets = 0;
  let totalRuns = 0;
  const seenBatters = new Set<string>();
  const outBatters = new Set<string>();

  let striker = innBalls[0].batsman;
  let nonStriker = innBalls[0].nonStriker;
  let bowler = innBalls[0].bowler;

  const overLegalMap = new Map<number, number>();

  for (const b of innBalls) {
    seenBatters.add(b.batsman);
    seenBatters.add(b.nonStriker);
    totalRuns += b.totalRuns;
    if (b.legalBall) {
      legalBalls += 1;
      overLegalMap.set(b.over, (overLegalMap.get(b.over) ?? 0) + 1);
    }

    striker = b.batsman;
    nonStriker = b.nonStriker;
    bowler = b.bowler;

    // Handle strike rotation from runs
    const ranRuns =
      b.extraType === 'bye' || b.extraType === 'legbye'
        ? b.extras
        : b.extraType === 'wide'
          ? Math.max(0, b.extras - 1)
          : b.runs;
    if (ranRuns % 2 === 1) {
      [striker, nonStriker] = [nonStriker, striker];
    }

    // Handle wicket replacement
    if (b.wicket) {
      wickets += 1;
      const dismissed = b.dismissedPlayer || b.batsman;
      outBatters.add(dismissed);
      const nextBatter =
        batRoster.batters.find((n) => !seenBatters.has(n) && !outBatters.has(n)) ??
        batRoster.batters[Math.min(seenBatters.size, batRoster.batters.length - 1)];
      if (striker === dismissed) {
        striker = nextBatter;
      } else if (nonStriker === dismissed) {
        nonStriker = nextBatter;
      }
      seenBatters.add(nextBatter);
    }

    // Over completion rotation
    const legalInOver = overLegalMap.get(b.over) ?? 0;
    if (b.legalBall && legalInOver === 6) {
      [striker, nonStriker] = [nonStriker, striker];
      const nextOverIndex = b.over + 1;
      bowler = bowlRoster.bowlers[nextOverIndex % bowlRoster.bowlers.length];
    }
  }

  const currentOver = Math.floor(legalBalls / 6);
  const legalInCurrentOver = legalBalls % 6;

  return {
    innings,
    legalBalls,
    wickets,
    totalRuns,
    striker,
    nonStriker,
    bowler,
    nextBatterIdx: seenBatters.size,
    lastSeq,
    currentOver,
    legalInCurrentOver,
  };
}

export class MatchSimulator {
  private handles = new Map<string, SimulatorHandle>();
  private matchLocks = new Map<string, Promise<unknown>>();
  private highestSeqCache = new Map<string, number>();

  private withLock<T>(matchId: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.matchLocks.get(matchId) ?? Promise.resolve();
    const next = prev.catch(() => undefined).then(fn);
    this.matchLocks.set(matchId, next);
    return next;
  }

  async ensureDemoStarted(): Promise<void> {
    await ensureDemoMatchExists();
    if (env.DEMO_MATCH_AUTO_START) {
      this.start(DEMO_MATCH_ID, env.SIMULATOR_INTERVAL_MS);
    }
  }

  start(matchId: string, intervalMs = env.SIMULATOR_INTERVAL_MS): SimulatorHandle {
    const safeInterval = Math.max(250, Math.floor(intervalMs));
    const existing = this.handles.get(matchId);

    if (existing && existing.running && existing.timer) {
      // Prevent duplicate simulator timers for the same match
      return existing;
    }

    const handle: SimulatorHandle = {
      matchId,
      timer: null,
      intervalMs: safeInterval,
      running: true,
      startedAt: new Date().toISOString(),
      ticksExecuted: existing?.ticksExecuted ?? 0,
      lastBallSeq: existing?.lastBallSeq ?? 0,
      lastTickAt: existing?.lastTickAt ?? null,
    };

    handle.timer = setInterval(() => {
      void this.tick(matchId).catch((err) => {
        console.error(`[Simulator:${matchId}] tick error:`, err);
      });
    }, safeInterval);
    handle.timer.unref?.();

    this.handles.set(matchId, handle);
    console.log(`🏏 Match simulator running for '${matchId}' (every ${safeInterval}ms)`);
    return handle;
  }

  stop(matchId: string): boolean {
    const handle = this.handles.get(matchId);
    if (!handle) return false;
    if (handle.timer) {
      clearInterval(handle.timer);
      handle.timer = null;
    }
    handle.running = false;
    console.log(`⏸ Match simulator paused for '${matchId}'`);
    return true;
  }

  stopAll(): void {
    for (const matchId of [...this.handles.keys()]) {
      this.stop(matchId);
    }
  }

  getStatus(matchId?: string) {
    if (matchId) {
      const h = this.handles.get(matchId);
      if (!h) return null;
      return {
        matchId: h.matchId,
        running: h.running,
        intervalMs: h.intervalMs,
        startedAt: h.startedAt,
        ticksExecuted: h.ticksExecuted,
        lastBallSeq: h.lastBallSeq,
        lastTickAt: h.lastTickAt,
      };
    }

    return [...this.handles.values()].map((h) => ({
      matchId: h.matchId,
      running: h.running,
      intervalMs: h.intervalMs,
      startedAt: h.startedAt,
      ticksExecuted: h.ticksExecuted,
      lastBallSeq: h.lastBallSeq,
      lastTickAt: h.lastTickAt,
    }));
  }

  async tick(matchId: string): Promise<ReturnType<typeof serializeBall> | null> {
    return this.withLock(matchId, async () => {
      const match = await prisma.match.findUnique({ where: { id: matchId } });
      if (!match) return null;

      // If match finished, rollover cleanly for endless demo match (keeps seq monotonically increasing!)
      if (match.status === 'completed') {
        if (match.isSimulatorAuto) {
          await this.rolloverEndlessMatch(match.id);
          return null;
        }
        this.stop(matchId);
        return null;
      }

      if (match.status === 'innings_break') {
        // Transition to innings 2
        await prisma.match.update({
          where: { id: matchId },
          data: {
            status: 'live',
            currentInnings: 2,
            battingTeam: match.bowlingTeam,
            bowlingTeam: match.battingTeam,
          },
        });
        const scoreboard = await getMatchScoreboard(matchId);
        wsHub.broadcast(matchId, {
          type: 'scoreboard',
          matchId,
          data: scoreboard,
        });
        return null;
      }

      const allBalls = await prisma.ball.findMany({
        where: { matchId },
        orderBy: { seq: 'asc' },
      });

      const state = reconstructInningsState(
        match.currentInnings,
        match.battingTeam,
        match.bowlingTeam,
        allBalls
      );

      // Compute next strictly increasing sequence number (survives rollovers & restarts)
      const cachedSeq = this.highestSeqCache.get(matchId) ?? 0;
      const nextSeq = Math.max(state.lastSeq, cachedSeq) + 1;
      this.highestSeqCache.set(matchId, nextSeq);

      const outcome = rollDelivery(state.striker, state.bowler);
      const isLegal = isLegalDelivery(outcome.extraType);
      const ballNumberInOver = isLegal
        ? state.legalInCurrentOver + 1
        : state.legalInCurrentOver;
      const totalRunsThisBall = outcome.runs + outcome.extras;

      // 1) PERSIST ball in PostgreSQL BEFORE broadcasting!
      const savedBall = await prisma.ball.create({
        data: {
          matchId,
          seq: nextSeq,
          innings: match.currentInnings,
          over: state.currentOver,
          ball: ballNumberInOver,
          legalBall: isLegal,
          batsman: state.striker,
          nonStriker: state.nonStriker,
          bowler: state.bowler,
          runs: outcome.runs,
          extras: outcome.extras,
          extraType: outcome.extraType,
          totalRuns: totalRunsThisBall,
          wicket: outcome.wicket,
          wicketType: outcome.wicketType,
          dismissedPlayer: outcome.wicket ? state.striker : null,
          commentary: outcome.commentary,
        },
      });

      const payload = serializeBall(savedBall);

      // 2) BROADCAST immediately to all connected WS clients (never blocked by AI!)
      wsHub.broadcastBall(matchId, payload);

      const handle = this.handles.get(matchId);
      if (handle) {
        handle.ticksExecuted += 1;
        handle.lastBallSeq = nextSeq;
        handle.lastTickAt = new Date().toISOString();
      }

      // 3) Check over completion & score predictions
      const newLegalBalls = state.legalBalls + (isLegal ? 1 : 0);
      const newWickets = state.wickets + (outcome.wicket ? 1 : 0);
      const newTeamRuns = state.totalRuns + totalRunsThisBall;
      const overFinished = isLegal && ballNumberInOver === 6;

      if (overFinished) {
        await scoreOverPredictions(matchId, match.currentInnings, state.currentOver);
      }

      // 4) Check innings / match completion transitions
      const maxBalls = match.totalOvers * 6;
      const chasedTarget =
        match.currentInnings === 2 &&
        match.targetRuns !== null &&
        newTeamRuns >= match.targetRuns;
      const inningsEnded = newWickets >= 10 || newLegalBalls >= maxBalls || chasedTarget;

      if (inningsEnded) {
        // Score predictions for partial final over if not already scored
        if (!overFinished) {
          await scoreOverPredictions(matchId, match.currentInnings, state.currentOver);
        }

        if (match.currentInnings === 1) {
          const target = newTeamRuns + 1;
          await prisma.match.update({
            where: { id: matchId },
            data: {
              status: 'innings_break',
              targetRuns: target,
            },
          });
          // Async AI innings summary (never blocks delivery)
          void generateInningsSummary({
            matchId,
            innings: 1,
            battingTeam: match.battingTeam,
            bowlingTeam: match.bowlingTeam,
            totalRuns: newTeamRuns,
            wickets: newWickets,
            legalBalls: newLegalBalls,
          });
        } else {
          const target = match.targetRuns ?? newTeamRuns + 1;
          let winnerTeam: string | null = null;
          let resultSummary = 'Match Tied';
          if (newTeamRuns >= target) {
            winnerTeam = match.battingTeam;
            const wktsLeft = Math.max(0, 10 - newWickets);
            resultSummary = `${match.battingTeam} won by ${wktsLeft} wicket${wktsLeft === 1 ? '' : 's'}`;
          } else if (newTeamRuns < target - 1) {
            winnerTeam = match.bowlingTeam;
            const runMargin = target - 1 - newTeamRuns;
            resultSummary = `${match.bowlingTeam} won by ${runMargin} run${runMargin === 1 ? '' : 's'}`;
          }
          await prisma.match.update({
            where: { id: matchId },
            data: {
              status: 'completed',
              winnerTeam,
              resultSummary,
            },
          });
          void generateInningsSummary({
            matchId,
            innings: 2,
            battingTeam: match.battingTeam,
            bowlingTeam: match.bowlingTeam,
            totalRuns: newTeamRuns,
            wickets: newWickets,
            legalBalls: newLegalBalls,
          });
        }
      } else if (match.status !== 'live') {
        await prisma.match.update({
          where: { id: matchId },
          data: { status: 'live' },
        });
      }

      // 5) Broadcast updated backend-calculated scoreboard
      const scoreboard = await getMatchScoreboard(matchId);
      wsHub.broadcast(matchId, {
        type: 'scoreboard',
        matchId,
        data: scoreboard,
      });

      // 6) Schedule async AI commentary (fire-and-forget, never delays live feed)
      scheduleBallCommentary(payload);

      return payload;
    });
  }

  async rolloverEndlessMatch(matchId: string): Promise<void> {
    const match = await prisma.match.findUnique({ where: { id: matchId } });
    if (!match) return;

    const lastBall = await prisma.ball.findFirst({
      where: { matchId },
      orderBy: { seq: 'desc' },
      select: { seq: true },
    });
    if (lastBall) {
      this.highestSeqCache.set(
        matchId,
        Math.max(this.highestSeqCache.get(matchId) ?? 0, lastBall.seq)
      );
    }

    // Clear old innings summaries & balls for the fresh cycle (seq stays strictly increasing via highestSeqCache!)
    await prisma.$transaction([
      prisma.ball.deleteMany({ where: { matchId } }),
      prisma.inningsSummary.deleteMany({ where: { matchId } }),
      prisma.prediction.deleteMany({ where: { matchId } }),
      prisma.match.update({
        where: { id: matchId },
        data: {
          status: 'live',
          currentInnings: 1,
          battingTeam: match.teamA,
          bowlingTeam: match.teamB,
          targetRuns: null,
          winnerTeam: null,
          resultSummary: null,
        },
      }),
    ]);

    const scoreboard = await getMatchScoreboard(matchId);
    wsHub.broadcast(matchId, {
      type: 'scoreboard',
      matchId,
      data: scoreboard,
    });
    console.log(
      `🔄 Rolled over match '${matchId}' to new live cycle (next seq > ${this.highestSeqCache.get(matchId) ?? 0})`
    );
  }
}

export const matchSimulator = new MatchSimulator();
export { formatOvers };
