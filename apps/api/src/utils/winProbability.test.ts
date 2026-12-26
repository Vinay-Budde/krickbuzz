import { describe, expect, it } from 'vitest';
import { calculateWinProbability } from './winProbability.js';

describe('calculateWinProbability', () => {
  it('starts at 50/50 before first ball is bowled', () => {
    const res = calculateWinProbability({
      currentInnings: 1,
      runs: 0,
      wickets: 0,
      legalBalls: 0,
      totalOvers: 20,
      targetRuns: null,
      battingTeam: 'Mumbai Titans',
      bowlingTeam: 'Royal Strikers',
    });
    expect(res.battingTeamPct).toBe(50);
    expect(res.bowlingTeamPct).toBe(50);
    expect(res.battingTeamPct + res.bowlingTeamPct).toBe(100);
  });

  it('always sums to 100% during live chase and favours batting team when ahead', () => {
    const ahead = calculateWinProbability({
      currentInnings: 2,
      runs: 140,
      wickets: 2,
      legalBalls: 90,
      totalOvers: 20,
      targetRuns: 160,
      battingTeam: 'Royal Strikers',
      bowlingTeam: 'Mumbai Titans',
    });
    expect(ahead.battingTeamPct + ahead.bowlingTeamPct).toBe(100);
    expect(ahead.battingTeamPct).toBeGreaterThan(70);

    const behind = calculateWinProbability({
      currentInnings: 2,
      runs: 95,
      wickets: 7,
      legalBalls: 102,
      totalOvers: 20,
      targetRuns: 180,
      battingTeam: 'Royal Strikers',
      bowlingTeam: 'Mumbai Titans',
    });
    expect(behind.battingTeamPct + behind.bowlingTeamPct).toBe(100);
    expect(behind.bowlingTeamPct).toBeGreaterThan(80);
  });

  it('returns 100/0 when target is reached or match is completed', () => {
    const chased = calculateWinProbability({
      currentInnings: 2,
      runs: 165,
      wickets: 4,
      legalBalls: 110,
      totalOvers: 20,
      targetRuns: 165,
      battingTeam: 'Royal Strikers',
      bowlingTeam: 'Mumbai Titans',
    });
    expect(chased.battingTeamPct).toBe(100);
    expect(chased.bowlingTeamPct).toBe(0);
  });
});
