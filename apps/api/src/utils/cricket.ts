import type { Ball } from '@prisma/client';
import type {
  BatterStats,
  BowlerStats,
  ExtraTypeValue,
  InningsScore,
  OverSummary,
  PredictionBucket,
  ScoreboardDTO,
  MatchStatusValue,
  BallPayload,
} from '../types/index.js';

export function formatOvers(legalBalls: number): string {
  const safe = Math.max(0, Math.floor(legalBalls));
  const completed = Math.floor(safe / 6);
  const rem = safe % 6;
  return `${completed}.${rem}`;
}

export function calculateRunRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Number(((runs / legalBalls) * 6).toFixed(2));
}

export function calculateStrikeRate(runs: number, ballsFaced: number): number {
  if (ballsFaced <= 0) return 0;
  return Number(((runs / ballsFaced) * 100).toFixed(1));
}

export function isLegalDelivery(extraType: ExtraTypeValue | null | undefined): boolean {
  return extraType !== 'wide' && extraType !== 'noball';
}

export function determineBucket(overRuns: number): PredictionBucket {
  if (overRuns <= 5) return '0-5';
  if (overRuns <= 10) return '6-10';
  return '11+';
}

const BUCKET_INDEX: Record<PredictionBucket, number> = {
  '0-5': 0,
  '6-10': 1,
  '11+': 2,
};

export function scorePredictionBucket(
  predicted: PredictionBucket,
  actual: PredictionBucket
): number {
  const diff = Math.abs(BUCKET_INDEX[predicted] - BUCKET_INDEX[actual]);
  if (diff === 0) return 10;
  if (diff === 1) return 3;
  return 0;
}

export function serializeBall(ball: Ball): BallPayload {
  return {
    id: ball.id,
    type: 'ball',
    seq: ball.seq,
    matchId: ball.matchId,
    innings: ball.innings,
    over: ball.over,
    ball: ball.ball,
    legalBall: ball.legalBall,
    batsman: ball.batsman,
    nonStriker: ball.nonStriker,
    bowler: ball.bowler,
    runs: ball.runs,
    extras: ball.extras,
    extraType: (ball.extraType as ExtraTypeValue | null) ?? null,
    totalRuns: ball.totalRuns,
    wicket: ball.wicket,
    wicketType: ball.wicketType ?? null,
    dismissedPlayer: ball.dismissedPlayer ?? null,
    commentary: ball.commentary,
    aiCommentary: ball.aiCommentary ?? null,
    createdAt: ball.createdAt.toISOString(),
  };
}

function getBallLabel(ball: Ball): string {
  if (ball.wicket) return 'W';
  if (ball.extraType === 'wide') return ball.extras > 1 ? `${ball.extras}Wd` : 'Wd';
  if (ball.extraType === 'noball') return ball.runs > 0 ? `${ball.runs}+Nb` : 'Nb';
  if (ball.extraType === 'bye') return `${ball.extras}B`;
  if (ball.extraType === 'legbye') return `${ball.extras}Lb`;
  return String(ball.runs);
}

export interface ComputeInningsInput {
  innings: number;
  battingTeam: string;
  bowlingTeam: string;
  balls: Ball[];
}

export interface ComputedInningsResult {
  score: InningsScore;
  strikerName: string | null;
  nonStrikerName: string | null;
  currentBowlerName: string | null;
  partnership: { runs: number; balls: number; batters: string[] };
}

export function computeInningsScore(input: ComputeInningsInput): ComputedInningsResult {
  const { innings, battingTeam, bowlingTeam, balls } = input;
  const sorted = [...balls].sort((a, b) => a.seq - b.seq);

  let totalRuns = 0;
  let wickets = 0;
  let legalBalls = 0;
  let wides = 0;
  let noBalls = 0;
  let byes = 0;
  let legByes = 0;
  let fours = 0;
  let sixes = 0;

  const batterMap = new Map<string, BatterStats>();
  const batterOrder: string[] = [];
  const bowlerMap = new Map<string, BowlerStats>();
  const bowlerOrder: string[] = [];
  const overMap = new Map<number, { balls: Ball[]; bowlerRuns: Map<string, number> }>();

  let partnershipRuns = 0;
  let partnershipBalls = 0;
  let activePair: string[] = [];

  const ensureBatter = (name: string): BatterStats => {
    let b = batterMap.get(name);
    if (!b) {
      b = {
        name,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        strikeRate: 0,
        out: false,
        dismissal: null,
        onStrike: false,
      };
      batterMap.set(name, b);
      batterOrder.push(name);
    }
    return b;
  };

  const ensureBowler = (name: string): BowlerStats => {
    let bw = bowlerMap.get(name);
    if (!bw) {
      bw = {
        name,
        legalBalls: 0,
        overs: '0.0',
        maidens: 0,
        runs: 0,
        wickets: 0,
        economy: 0,
        wides: 0,
        noBalls: 0,
      };
      bowlerMap.set(name, bw);
      bowlerOrder.push(name);
    }
    return bw;
  };

  let lastStriker: string | null = null;
  let lastNonStriker: string | null = null;
  let lastBowler: string | null = null;

  for (const ball of sorted) {
    const extraType = (ball.extraType as ExtraTypeValue | null) ?? null;
    const isLegal = ball.legalBall && isLegalDelivery(extraType);

    totalRuns += ball.totalRuns;
    if (isLegal) legalBalls += 1;

    if (extraType === 'wide') wides += ball.extras;
    if (extraType === 'noball') noBalls += ball.extras;
    if (extraType === 'bye') byes += ball.extras;
    if (extraType === 'legbye') legByes += ball.extras;

    if (ball.runs === 4) fours += 1;
    if (ball.runs === 6) sixes += 1;

    const striker = ensureBatter(ball.batsman);
    ensureBatter(ball.nonStriker);
    const bowler = ensureBowler(ball.bowler);

    // Batter runs & balls faced
    striker.runs += ball.runs;
    if (extraType !== 'wide') {
      striker.balls += 1;
    }
    if (ball.runs === 4) striker.fours += 1;
    if (ball.runs === 6) striker.sixes += 1;
    striker.strikeRate = calculateStrikeRate(striker.runs, striker.balls);

    // Bowler stats
    const bowlerChargedRuns =
      ball.runs + (extraType === 'wide' || extraType === 'noball' ? ball.extras : 0);
    bowler.runs += bowlerChargedRuns;
    if (isLegal) bowler.legalBalls += 1;
    if (extraType === 'wide') bowler.wides += 1;
    if (extraType === 'noball') bowler.noBalls += 1;
    bowler.overs = formatOvers(bowler.legalBalls);
    bowler.economy = calculateRunRate(bowler.runs, bowler.legalBalls);

    // Track overs
    let overEntry = overMap.get(ball.over);
    if (!overEntry) {
      overEntry = { balls: [], bowlerRuns: new Map() };
      overMap.set(ball.over, overEntry);
    }
    overEntry.balls.push(ball);
    overEntry.bowlerRuns.set(
      ball.bowler,
      (overEntry.bowlerRuns.get(ball.bowler) ?? 0) + bowlerChargedRuns
    );

    // Partnership
    partnershipRuns += ball.totalRuns;
    if (extraType !== 'wide') partnershipBalls += 1;
    activePair = [ball.batsman, ball.nonStriker];

    // Wickets
    if (ball.wicket) {
      wickets += 1;
      const outName = ball.dismissedPlayer || ball.batsman;
      const outBatter = ensureBatter(outName);
      outBatter.out = true;
      outBatter.dismissal =
        ball.wicketType === 'run_out'
          ? 'run out'
          : `${ball.wicketType ?? 'out'} b ${ball.bowler}`;

      if (ball.wicketType !== 'run_out') {
        bowler.wickets += 1;
      }

      // Reset partnership on wicket
      partnershipRuns = 0;
      partnershipBalls = 0;
      activePair = activePair.filter((n) => n !== outName);
    }

    // Track next striker estimate from this delivery
    let nextStriker = ball.batsman;
    let nextNonStriker = ball.nonStriker;
    const ranRuns =
      extraType === 'bye' || extraType === 'legbye'
        ? ball.extras
        : extraType === 'wide'
          ? Math.max(0, ball.extras - 1)
          : ball.runs;
    if (ranRuns % 2 === 1) {
      [nextStriker, nextNonStriker] = [nextNonStriker, nextStriker];
    }
    const legalInOver = overEntry.balls.filter((b) => b.legalBall).length;
    if (isLegal && legalInOver === 6) {
      [nextStriker, nextNonStriker] = [nextNonStriker, nextStriker];
    }

    lastStriker = nextStriker;
    lastNonStriker = nextNonStriker;
    lastBowler = ball.bowler;
  }

  // Maidens calculation
  const recentOvers: OverSummary[] = [];
  const overKeys = [...overMap.keys()].sort((a, b) => a - b);
  for (const overNum of overKeys) {
    const entry = overMap.get(overNum)!;
    const overLegalCount = entry.balls.filter((b) => b.legalBall).length;
    const completed = overLegalCount >= 6;
    if (completed && entry.bowlerRuns.size === 1) {
      const [bwName, bwRuns] = [...entry.bowlerRuns.entries()][0];
      if (bwRuns === 0) {
        const bw = bowlerMap.get(bwName);
        if (bw) bw.maidens += 1;
      }
    }

    recentOvers.push({
      innings,
      over: overNum,
      displayOver: overNum + 1,
      runs: entry.balls.reduce((sum, b) => sum + b.totalRuns, 0),
      wickets: entry.balls.filter((b) => b.wicket).length,
      completed,
      balls: entry.balls.map((b) => ({
        seq: b.seq,
        label: getBallLabel(b),
        runs: b.runs,
        extras: b.extras,
        extraType: (b.extraType as ExtraTypeValue | null) ?? null,
        wicket: b.wicket,
        legalBall: b.legalBall,
      })),
    });
  }

  // Mark on-strike flag
  const batters = batterOrder.map((name) => {
    const b = batterMap.get(name)!;
    return { ...b, onStrike: !b.out && name === lastStriker };
  });

  const bowlers = bowlerOrder.map((name) => bowlerMap.get(name)!);

  const score: InningsScore = {
    innings,
    battingTeam,
    bowlingTeam,
    runs: totalRuns,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: calculateRunRate(totalRuns, legalBalls),
    extras: {
      total: wides + noBalls + byes + legByes,
      wides,
      noBalls,
      byes,
      legByes,
    },
    fours,
    sixes,
    batters,
    bowlers,
    recentOvers,
  };

  return {
    score,
    strikerName: lastStriker,
    nonStrikerName: lastNonStriker,
    currentBowlerName: lastBowler,
    partnership: {
      runs: partnershipRuns,
      balls: partnershipBalls,
      batters: activePair,
    },
  };
}

export interface MatchMetaForScoreboard {
  id: string;
  name: string;
  shortTitle: string;
  venue: string;
  format: string;
  totalOvers: number;
  status: MatchStatusValue;
  currentInnings: number;
  teamA: string;
  teamB: string;
  teamAShort: string;
  teamBShort: string;
  battingTeam: string;
  bowlingTeam: string;
  targetRuns: number | null;
  winnerTeam: string | null;
  resultSummary: string | null;
  updatedAt: Date;
}

export function buildScoreboardDTO(
  match: MatchMetaForScoreboard,
  allBalls: Ball[],
  inningsSummaries: ScoreboardDTO['inningsSummaries'] = []
): ScoreboardDTO {
  const inn1Balls = allBalls.filter((b) => b.innings === 1);
  const inn2Balls = allBalls.filter((b) => b.innings === 2);

  // Determine teams for innings 1 and 2
  const inn1Batting =
    match.currentInnings === 1 ? match.battingTeam : match.bowlingTeam;
  const inn1Bowling =
    match.currentInnings === 1 ? match.bowlingTeam : match.battingTeam;

  const inningsScores: InningsScore[] = [];
  const inn1Result = computeInningsScore({
    innings: 1,
    battingTeam: inn1Batting,
    bowlingTeam: inn1Bowling,
    balls: inn1Balls,
  });
  inningsScores.push(inn1Result.score);

  let inn2Result: ComputedInningsResult | null = null;
  if (match.currentInnings >= 2 || inn2Balls.length > 0) {
    inn2Result = computeInningsScore({
      innings: 2,
      battingTeam: inn1Bowling,
      bowlingTeam: inn1Batting,
      balls: inn2Balls,
    });
    inningsScores.push(inn2Result.score);
  }

  const activeResult =
    match.currentInnings >= 2 && inn2Result ? inn2Result : inn1Result;
  const activeScore = activeResult.score;
  const activeBalls = match.currentInnings >= 2 ? inn2Balls : inn1Balls;

  const lastSeq = allBalls.reduce((max, b) => (b.seq > max ? b.seq : max), 0);

  // Determine over prediction state (0-indexed over matching Ball.over)
  const completedOversCount = Math.floor(activeScore.legalBalls / 6);
  const startedOvers = new Set(activeBalls.map((b) => b.over));
  const currentOverNumber =
    startedOvers.has(completedOversCount)
      ? completedOversCount
      : completedOversCount;
  let upcomingOverNumber = completedOversCount;
  if (startedOvers.has(upcomingOverNumber)) {
    upcomingOverNumber = completedOversCount + 1;
  }
  const isUpcomingOverStarted = startedOvers.has(upcomingOverNumber);

  const totalMatchBalls = match.totalOvers * 6;
  const ballsRemaining =
    match.currentInnings === 2
      ? Math.max(0, totalMatchBalls - activeScore.legalBalls)
      : null;
  const target =
    match.targetRuns ??
    (match.currentInnings === 2 ? inn1Result.score.runs + 1 : null);
  const requiredRuns =
    match.currentInnings === 2 && target !== null
      ? Math.max(0, target - activeScore.runs)
      : null;
  const requiredRunRate =
    requiredRuns !== null && ballsRemaining !== null && ballsRemaining > 0
      ? Number(((requiredRuns / ballsRemaining) * 6).toFixed(2))
      : null;

  const striker =
    activeResult.strikerName
      ? activeScore.batters.find((b) => b.name === activeResult.strikerName && !b.out) ??
        activeScore.batters.find((b) => !b.out) ??
        null
      : null;
  const nonStriker =
    activeResult.nonStrikerName
      ? activeScore.batters.find(
          (b) => b.name === activeResult.nonStrikerName && !b.out && b.name !== striker?.name
        ) ??
        activeScore.batters.find((b) => !b.out && b.name !== striker?.name) ??
        null
      : null;
  const currentBowler =
    activeResult.currentBowlerName
      ? activeScore.bowlers.find((b) => b.name === activeResult.currentBowlerName) ?? null
      : null;

  return {
    matchId: match.id,
    name: match.name,
    shortTitle: match.shortTitle,
    venue: match.venue,
    format: match.format,
    totalOvers: match.totalOvers,
    status: match.status,
    currentInnings: match.currentInnings,
    teamA: match.teamA,
    teamB: match.teamB,
    teamAShort: match.teamAShort,
    teamBShort: match.teamBShort,
    battingTeam: match.battingTeam,
    bowlingTeam: match.bowlingTeam,
    targetRuns: target,
    winnerTeam: match.winnerTeam,
    resultSummary: match.resultSummary,
    runs: activeScore.runs,
    wickets: activeScore.wickets,
    legalBalls: activeScore.legalBalls,
    overs: activeScore.overs,
    runRate: activeScore.runRate,
    requiredRuns,
    requiredRunRate,
    ballsRemaining,
    striker,
    nonStriker,
    currentBowler,
    partnership: activeResult.partnership,
    lastSeq,
    currentOverNumber,
    upcomingOverNumber,
    isUpcomingOverStarted,
    fours: activeScore.fours,
    sixes: activeScore.sixes,
    extras: activeScore.extras,
    batters: activeScore.batters,
    bowlers: activeScore.bowlers,
    recentOvers: activeScore.recentOvers.slice(-8).reverse(),
    inningsScores,
    inningsSummaries,
    updatedAt: match.updatedAt.toISOString(),
  };
}
