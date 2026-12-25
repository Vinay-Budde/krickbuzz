import { prisma } from '../config/prisma.js';
import type { LeaderboardEntryDTO, PredictionBucket } from '../types/index.js';
import { determineBucket, scorePredictionBucket } from '../utils/cricket.js';
import { AppError } from '../utils/errors.js';
import { wsHub } from '../websocket/wsHub.js';

export async function submitPrediction(input: {
  userId: string;
  matchId: string;
  innings: number;
  over: number;
  bucket: PredictionBucket;
}) {
  const { userId, matchId, innings, over, bucket } = input;

  return prisma.$transaction(async (tx) => {
    const match = await tx.match.findUnique({ where: { id: matchId } });
    if (!match) {
      throw new AppError(404, `Match '${matchId}' not found`, 'MATCH_NOT_FOUND');
    }

    if (match.status === 'completed') {
      throw new AppError(409, 'This match is completed; predictions are closed', 'MATCH_COMPLETED');
    }

    if (over >= match.totalOvers) {
      throw new AppError(
        400,
        `Over must be between 0 and ${match.totalOvers - 1}`,
        'INVALID_OVER'
      );
    }

    if (innings < match.currentInnings) {
      throw new AppError(
        409,
        `Innings ${innings} has already finished and is locked`,
        'OVER_LOCKED'
      );
    }

    // Lock check: if ANY ball has already been bowled in (matchId, innings, over), reject.
    const startedBall = await tx.ball.findFirst({
      where: { matchId, innings, over },
      select: { id: true },
    });

    if (startedBall) {
      throw new AppError(
        409,
        `Over ${over} in innings ${innings} has already started and is locked`,
        'OVER_LOCKED'
      );
    }

    // Duplicate check (also enforced by unique DB constraint)
    const existing = await tx.prediction.findUnique({
      where: {
        userId_matchId_innings_over: { userId, matchId, innings, over },
      },
    });
    if (existing) {
      throw new AppError(
        409,
        `You already submitted a prediction for innings ${innings}, over ${over}`,
        'DUPLICATE_PREDICTION'
      );
    }

    const prediction = await tx.prediction.create({
      data: {
        userId,
        matchId,
        innings,
        over,
        bucket,
      },
    });

    return {
      id: prediction.id,
      userId: prediction.userId,
      matchId: prediction.matchId,
      innings: prediction.innings,
      over: prediction.over,
      bucket: prediction.bucket as PredictionBucket,
      actualRuns: prediction.actualRuns,
      winningBucket: prediction.winningBucket as PredictionBucket | null,
      points: prediction.points,
      scoredAt: prediction.scoredAt?.toISOString() ?? null,
      createdAt: prediction.createdAt.toISOString(),
    };
  });
}

export async function getUserPredictions(userId: string, matchId: string) {
  const predictions = await prisma.prediction.findMany({
    where: { userId, matchId },
    orderBy: [{ innings: 'desc' }, { over: 'desc' }],
  });

  // Determine which overs have already started (locked)
  const startedOvers = await prisma.ball.groupBy({
    by: ['innings', 'over'],
    where: { matchId },
  });
  const lockedSet = new Set(startedOvers.map((s) => `${s.innings}:${s.over}`));

  return predictions.map((p) => ({
    id: p.id,
    userId: p.userId,
    matchId: p.matchId,
    innings: p.innings,
    over: p.over,
    bucket: p.bucket as PredictionBucket,
    actualRuns: p.actualRuns,
    winningBucket: p.winningBucket as PredictionBucket | null,
    points: p.points,
    locked: lockedSet.has(`${p.innings}:${p.over}`),
    scoredAt: p.scoredAt?.toISOString() ?? null,
    createdAt: p.createdAt.toISOString(),
  }));
}

export async function scoreOverPredictions(
  matchId: string,
  innings: number,
  over: number
): Promise<{ scoredCount: number; actualRuns: number; winningBucket: PredictionBucket }> {
  const result = await prisma.$transaction(async (tx) => {
    const balls = await tx.ball.findMany({
      where: { matchId, innings, over },
      select: { totalRuns: true },
    });

    const actualRuns = balls.reduce((sum, b) => sum + b.totalRuns, 0);
    const winningBucket = determineBucket(actualRuns);

    const pending = await tx.prediction.findMany({
      where: { matchId, innings, over, points: null },
    });

    const now = new Date();
    for (const pred of pending) {
      const pts = scorePredictionBucket(pred.bucket as PredictionBucket, winningBucket);
      await tx.prediction.update({
        where: { id: pred.id },
        data: {
          actualRuns,
          winningBucket,
          points: pts,
          scoredAt: now,
        },
      });
    }

    return { scoredCount: pending.length, actualRuns, winningBucket };
  });

  if (result.scoredCount > 0) {
    wsHub.broadcast(matchId, {
      type: 'prediction_scored',
      matchId,
      data: {
        innings,
        over,
        actualRuns: result.actualRuns,
        winningBucket: result.winningBucket,
        scoredCount: result.scoredCount,
      },
    });

    const entries = await getLeaderboard(matchId);
    wsHub.broadcast(matchId, {
      type: 'leaderboard',
      matchId,
      data: { entries },
    });
  }

  return result;
}

export async function getLeaderboard(matchId: string): Promise<LeaderboardEntryDTO[]> {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    select: { id: true },
  });
  if (!match) {
    throw new AppError(404, `Match '${matchId}' not found`, 'MATCH_NOT_FOUND');
  }

  const predictions = await prisma.prediction.findMany({
    where: { matchId },
    include: {
      user: {
        select: { id: true, name: true },
      },
    },
  });

  const statsMap = new Map<
    string,
    {
      userId: string;
      username: string;
      totalPoints: number;
      correctPredictions: number;
      totalPredictions: number;
    }
  >();

  for (const p of predictions) {
    let entry = statsMap.get(p.userId);
    if (!entry) {
      entry = {
        userId: p.userId,
        username: p.user.name,
        totalPoints: 0,
        correctPredictions: 0,
        totalPredictions: 0,
      };
      statsMap.set(p.userId, entry);
    }
    entry.totalPredictions += 1;
    if (p.points !== null) {
      entry.totalPoints += p.points;
      if (p.points === 10) {
        entry.correctPredictions += 1;
      }
    }
  }

  const sorted = [...statsMap.values()].sort(
    (a, b) =>
      b.totalPoints - a.totalPoints ||
      b.correctPredictions - a.correctPredictions ||
      b.totalPredictions - a.totalPredictions ||
      a.username.localeCompare(b.username)
  );

  return sorted.map((entry, idx) => ({
    rank: idx + 1,
    ...entry,
  }));
}
