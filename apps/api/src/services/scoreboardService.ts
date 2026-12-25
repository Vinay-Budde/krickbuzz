import { prisma } from '../config/prisma.js';
import type { MatchStatusValue, ScoreboardDTO } from '../types/index.js';
import { buildScoreboardDTO } from '../utils/cricket.js';
import { AppError } from '../utils/errors.js';

export async function getMatchScoreboard(matchId: string): Promise<ScoreboardDTO> {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    include: {
      inningsSummary: {
        orderBy: { innings: 'asc' },
      },
    },
  });

  if (!match) {
    throw new AppError(404, `Match '${matchId}' not found`, 'MATCH_NOT_FOUND');
  }

  const balls = await prisma.ball.findMany({
    where: { matchId },
    orderBy: { seq: 'asc' },
  });

  const summaries = match.inningsSummary.map((s) => ({
    innings: s.innings,
    battingTeam: s.battingTeam,
    bowlingTeam: s.bowlingTeam,
    totalRuns: s.totalRuns,
    wickets: s.wickets,
    legalBalls: s.legalBalls,
    summary: s.summary,
    highlights: Array.isArray(s.highlights) ? (s.highlights as string[]) : [],
    createdAt: s.createdAt.toISOString(),
  }));

  return buildScoreboardDTO(
    {
      ...match,
      status: match.status as MatchStatusValue,
    },
    balls,
    summaries
  );
}

export async function getMatchGroundTruthSnapshot(matchId: string) {
  const scoreboard = await getMatchScoreboard(matchId);
  const allBalls = await prisma.ball.findMany({
    where: { matchId },
    orderBy: { seq: 'asc' },
  });

  // Aggregate cross-innings batting & bowling totals for accurate "top scorer" / "most wickets" answers
  const allBatters = new Map<
    string,
    { name: string; team: string; runs: number; balls: number; fours: number; sixes: number; out: boolean }
  >();
  const allBowlers = new Map<
    string,
    { name: string; team: string; wickets: number; runs: number; legalBalls: number; overs: string; economy: number }
  >();

  for (const inn of scoreboard.inningsScores) {
    for (const b of inn.batters) {
      const prev = allBatters.get(b.name);
      if (prev) {
        prev.runs += b.runs;
        prev.balls += b.balls;
        prev.fours += b.fours;
        prev.sixes += b.sixes;
        prev.out = prev.out || b.out;
      } else {
        allBatters.set(b.name, {
          name: b.name,
          team: inn.battingTeam,
          runs: b.runs,
          balls: b.balls,
          fours: b.fours,
          sixes: b.sixes,
          out: b.out,
        });
      }
    }
    for (const bw of inn.bowlers) {
      const prev = allBowlers.get(bw.name);
      if (prev) {
        prev.wickets += bw.wickets;
        prev.runs += bw.runs;
        prev.legalBalls += bw.legalBalls;
        prev.overs = `${Math.floor(prev.legalBalls / 6)}.${prev.legalBalls % 6}`;
        prev.economy =
          prev.legalBalls > 0 ? Number(((prev.runs / prev.legalBalls) * 6).toFixed(2)) : 0;
      } else {
        allBowlers.set(bw.name, {
          name: bw.name,
          team: inn.bowlingTeam,
          wickets: bw.wickets,
          runs: bw.runs,
          legalBalls: bw.legalBalls,
          overs: bw.overs,
          economy: bw.economy,
        });
      }
    }
  }

  const battersSorted = [...allBatters.values()].sort(
    (a, b) => b.runs - a.runs || a.balls - b.balls
  );
  const bowlersSorted = [...allBowlers.values()].sort(
    (a, b) => b.wickets - a.wickets || a.runs - b.runs
  );

  const totalFours = allBalls.filter((b) => b.runs === 4).length;
  const totalSixes = allBalls.filter((b) => b.runs === 6).length;
  const totalWickets = allBalls.filter((b) => b.wicket).length;

  // Previous completed over
  const activeInnBalls = allBalls.filter((b) => b.innings === scoreboard.currentInnings);
  const oversInActive = new Map<number, typeof allBalls>();
  for (const b of activeInnBalls) {
    const list = oversInActive.get(b.over) ?? [];
    list.push(b);
    oversInActive.set(b.over, list);
  }
  const completedOverNums = [...oversInActive.entries()]
    .filter(([, list]) => list.filter((b) => b.legalBall).length >= 6)
    .map(([num]) => num)
    .sort((a, b) => a - b);

  const prevOverNum =
    completedOverNums.length > 0 ? completedOverNums[completedOverNums.length - 1] : null;
  const prevOverBalls = prevOverNum !== null ? oversInActive.get(prevOverNum) ?? [] : [];

  return {
    scoreboard,
    totalBallsRecorded: allBalls.length,
    totalFours,
    totalSixes,
    totalWickets,
    topBatters: battersSorted.slice(0, 6),
    allBatters: battersSorted,
    topBowlers: bowlersSorted.slice(0, 6),
    allBowlers: bowlersSorted,
    previousOver:
      prevOverNum !== null
        ? {
            overNumber: prevOverNum,
            displayOver: prevOverNum + 1,
            runs: prevOverBalls.reduce((s, b) => s + b.totalRuns, 0),
            wickets: prevOverBalls.filter((b) => b.wicket).length,
            bowler: prevOverBalls[0]?.bowler ?? 'Unknown',
            events: prevOverBalls.map((b) => ({
              seq: b.seq,
              ball: b.ball,
              batsman: b.batsman,
              runs: b.runs,
              extras: b.extras,
              extraType: b.extraType,
              wicket: b.wicket,
              commentary: b.commentary,
            })),
          }
        : null,
  };
}
