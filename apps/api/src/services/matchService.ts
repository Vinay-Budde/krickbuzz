import { prisma } from '../config/prisma.js';
import type { BallPayload, ScoreboardDTO } from '../types/index.js';
import { serializeBall } from '../utils/cricket.js';
import { AppError } from '../utils/errors.js';
import { getMatchScoreboard } from './scoreboardService.js';

export const DEMO_MATCH_ID = 'demo';

export async function ensureDemoMatchExists() {
  const existing = await prisma.match.findUnique({ where: { id: DEMO_MATCH_ID } });
  if (existing) return existing;

  return prisma.match.create({
    data: {
      id: DEMO_MATCH_ID,
      name: 'Mumbai Titans vs Royal Strikers',
      shortTitle: 'MUM vs RYL',
      venue: 'Wankhede Stadium, Mumbai',
      format: 'T20',
      totalOvers: 20,
      status: 'live',
      currentInnings: 1,
      teamA: 'Mumbai Titans',
      teamB: 'Royal Strikers',
      teamAShort: 'MUM',
      teamBShort: 'RYL',
      battingTeam: 'Mumbai Titans',
      bowlingTeam: 'Royal Strikers',
      tossWinner: 'Mumbai Titans',
      tossDecision: 'bat',
      isSimulatorAuto: true,
    },
  });
}

export async function listMatches(): Promise<
  Array<{
    id: string;
    name: string;
    shortTitle: string;
    venue: string;
    format: string;
    totalOvers: number;
    status: string;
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
    isSimulatorAuto: boolean;
    createdAt: string;
    scoreboard: ScoreboardDTO;
  }>
> {
  const matches = await prisma.match.findMany({
    orderBy: [{ status: 'asc' }, { createdAt: 'asc' }],
  });

  // Prioritize 'demo' match first
  const ordered = [...matches].sort((a, b) => {
    if (a.id === DEMO_MATCH_ID) return -1;
    if (b.id === DEMO_MATCH_ID) return 1;
    return a.createdAt.getTime() - b.createdAt.getTime();
  });

  const results = await Promise.all(
    ordered.map(async (m) => {
      const scoreboard = await getMatchScoreboard(m.id);
      return {
        id: m.id,
        name: m.name,
        shortTitle: m.shortTitle,
        venue: m.venue,
        format: m.format,
        totalOvers: m.totalOvers,
        status: m.status,
        currentInnings: m.currentInnings,
        teamA: m.teamA,
        teamB: m.teamB,
        teamAShort: m.teamAShort,
        teamBShort: m.teamBShort,
        battingTeam: m.battingTeam,
        bowlingTeam: m.bowlingTeam,
        targetRuns: m.targetRuns,
        winnerTeam: m.winnerTeam,
        resultSummary: m.resultSummary,
        isSimulatorAuto: m.isSimulatorAuto,
        createdAt: m.createdAt.toISOString(),
        scoreboard,
      };
    })
  );

  return results;
}

export async function getMatchBallsSince(
  matchId: string,
  sinceSeq: number
): Promise<BallPayload[]> {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    select: { id: true },
  });
  if (!match) {
    throw new AppError(404, `Match '${matchId}' not found`, 'MATCH_NOT_FOUND');
  }

  const safeSince = Number.isFinite(sinceSeq) && sinceSeq >= 0 ? Math.floor(sinceSeq) : 0;

  const balls = await prisma.ball.findMany({
    where: {
      matchId,
      seq: { gt: safeSince },
    },
    orderBy: { seq: 'asc' },
  });

  return balls.map(serializeBall);
}
