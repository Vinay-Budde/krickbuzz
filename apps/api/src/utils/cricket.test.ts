import { describe, expect, it } from 'vitest';
import type { Ball } from '@prisma/client';
import {
  calculateRunRate,
  computeInningsScore,
  determineBucket,
  formatOvers,
  isLegalDelivery,
  scorePredictionBucket,
} from './cricket.js';

function makeBall(overrides: Partial<Ball> & { seq: number }): Ball {
  const extraType = overrides.extraType ?? null;
  const legalBall =
    overrides.legalBall ?? (extraType !== 'wide' && extraType !== 'noball');
  const runs = overrides.runs ?? 0;
  const extras = overrides.extras ?? 0;
  return {
    id: `ball-${overrides.seq}`,
    matchId: 'demo',
    seq: overrides.seq,
    innings: overrides.innings ?? 1,
    over: overrides.over ?? 0,
    ball: overrides.ball ?? 1,
    legalBall,
    batsman: overrides.batsman ?? 'Batter A',
    nonStriker: overrides.nonStriker ?? 'Batter B',
    bowler: overrides.bowler ?? 'Bowler X',
    runs,
    extras,
    extraType,
    totalRuns: overrides.totalRuns ?? runs + extras,
    wicket: overrides.wicket ?? false,
    wicketType: overrides.wicketType ?? null,
    dismissedPlayer: overrides.dismissedPlayer ?? null,
    commentary: overrides.commentary ?? 'test',
    aiCommentary: null,
    createdAt: new Date(),
  };
}

describe('Cricket scoring utilities', () => {
  it('formats overs accurately from legal ball count', () => {
    expect(formatOvers(0)).toBe('0.0');
    expect(formatOvers(1)).toBe('0.1');
    expect(formatOvers(6)).toBe('1.0');
    expect(formatOvers(33)).toBe('5.3');
    expect(formatOvers(120)).toBe('20.0');
  });

  it('calculates run rate using legal balls only', () => {
    expect(calculateRunRate(0, 0)).toBe(0);
    expect(calculateRunRate(36, 36)).toBe(6);
    expect(calculateRunRate(45, 30)).toBe(9);
    expect(calculateRunRate(10, 4)).toBe(15);
  });

  it('identifies legal deliveries correctly', () => {
    expect(isLegalDelivery(null)).toBe(true);
    expect(isLegalDelivery('bye')).toBe(true);
    expect(isLegalDelivery('legbye')).toBe(true);
    expect(isLegalDelivery('wide')).toBe(false);
    expect(isLegalDelivery('noball')).toBe(false);
  });

  it('classifies prediction buckets and awards exact/adjacent/zero points', () => {
    expect(determineBucket(0)).toBe('0-5');
    expect(determineBucket(5)).toBe('0-5');
    expect(determineBucket(6)).toBe('6-10');
    expect(determineBucket(10)).toBe('6-10');
    expect(determineBucket(11)).toBe('11+');
    expect(determineBucket(24)).toBe('11+');

    expect(scorePredictionBucket('6-10', '6-10')).toBe(10);
    expect(scorePredictionBucket('0-5', '6-10')).toBe(3);
    expect(scorePredictionBucket('6-10', '11+')).toBe(3);
    expect(scorePredictionBucket('11+', '6-10')).toBe(3);
    expect(scorePredictionBucket('0-5', '11+')).toBe(0);
    expect(scorePredictionBucket('11+', '0-5')).toBe(0);
  });

  it('computes team total, wickets, extras, boundaries, and overs accurately', () => {
    const balls: Ball[] = [
      makeBall({ seq: 1, over: 0, ball: 1, runs: 0 }), // dot
      makeBall({ seq: 2, over: 0, ball: 2, runs: 4 }), // four
      makeBall({ seq: 3, over: 0, ball: 2, extras: 1, extraType: 'wide' }), // wide (illegal)
      makeBall({ seq: 4, over: 0, ball: 2, runs: 6, extras: 1, extraType: 'noball' }), // noball + 6 (illegal)
      makeBall({ seq: 5, over: 0, ball: 3, extras: 2, extraType: 'bye' }), // bye (legal)
      makeBall({ seq: 6, over: 0, ball: 4, runs: 1 }), // single
      makeBall({ seq: 7, over: 0, ball: 5, wicket: true, wicketType: 'caught' }), // wicket
      makeBall({ seq: 8, over: 0, ball: 6, runs: 2 }), // over completes
    ];

    const result = computeInningsScore({
      innings: 1,
      battingTeam: 'Mumbai Titans',
      bowlingTeam: 'Royal Strikers',
      balls,
    });

    expect(result.score.runs).toBe(17); // 0+4+1+7+2+1+0+2
    expect(result.score.legalBalls).toBe(6);
    expect(result.score.overs).toBe('1.0');
    expect(result.score.wickets).toBe(1);
    expect(result.score.fours).toBe(1);
    expect(result.score.sixes).toBe(1);
    expect(result.score.extras.total).toBe(4);
    expect(result.score.extras.wides).toBe(1);
    expect(result.score.extras.noBalls).toBe(1);
    expect(result.score.extras.byes).toBe(2);
    expect(result.score.runRate).toBe(17);
  });

  it('tracks maidens when a completed over concedes zero bowler runs', () => {
    const balls = [
      makeBall({ seq: 1, over: 0, ball: 1, runs: 0 }),
      makeBall({ seq: 2, over: 0, ball: 2, runs: 0 }),
      makeBall({ seq: 3, over: 0, ball: 3, runs: 0 }),
      makeBall({ seq: 4, over: 0, ball: 4, extras: 1, extraType: 'bye' }), // byes don't ruin maiden
      makeBall({ seq: 5, over: 0, ball: 5, runs: 0 }),
      makeBall({ seq: 6, over: 0, ball: 6, runs: 0 }),
    ];

    const result = computeInningsScore({
      innings: 1,
      battingTeam: 'Team A',
      bowlingTeam: 'Team B',
      balls,
    });

    expect(result.score.bowlers[0].maidens).toBe(1);
    expect(result.score.bowlers[0].runs).toBe(0);
    expect(result.score.runs).toBe(1);
  });
});
