import { describe, expect, it } from 'vitest';
import { answerDeterministically } from './aiService.js';
import type { getMatchGroundTruthSnapshot } from '../services/scoreboardService.js';

type Snapshot = Awaited<ReturnType<typeof getMatchGroundTruthSnapshot>>;

function makeSnapshot(): Snapshot {
  return {
    scoreboard: {
      matchId: 'demo',
      name: 'Mumbai Titans vs Royal Strikers',
      shortTitle: 'MUM vs RYL',
      venue: 'Wankhede Stadium, Mumbai',
      format: 'T20',
      totalOvers: 20,
      status: 'live',
      currentInnings: 2,
      teamA: 'Mumbai Titans',
      teamB: 'Royal Strikers',
      teamAShort: 'MUM',
      teamBShort: 'RYL',
      battingTeam: 'Royal Strikers',
      bowlingTeam: 'Mumbai Titans',
      targetRuns: 171,
      winnerTeam: null,
      resultSummary: null,
      runs: 112,
      wickets: 3,
      legalBalls: 78,
      overs: '13.0',
      runRate: 8.62,
      requiredRuns: 59,
      requiredRunRate: 8.43,
      ballsRemaining: 42,
      striker: {
        name: 'Vihaan Reddy',
        runs: 48,
        balls: 31,
        fours: 5,
        sixes: 2,
        strikeRate: 154.8,
        out: false,
        dismissal: null,
        onStrike: true,
      },
      nonStriker: {
        name: 'Dhruv Menon',
        runs: 22,
        balls: 19,
        fours: 2,
        sixes: 0,
        strikeRate: 115.8,
        out: false,
        dismissal: null,
        onStrike: false,
      },
      currentBowler: {
        name: 'Dev Patel',
        legalBalls: 18,
        overs: '3.0',
        maidens: 0,
        runs: 21,
        wickets: 2,
        economy: 7.0,
        wides: 1,
        noBalls: 0,
      },
      partnership: { runs: 41, balls: 27, batters: ['Vihaan Reddy', 'Dhruv Menon'] },
      lastSeq: 200,
      currentOverNumber: 13,
      upcomingOverNumber: 13,
      isUpcomingOverStarted: false,
      fours: 11,
      sixes: 4,
      extras: { total: 6, wides: 4, noBalls: 1, byes: 0, legByes: 1 },
      batters: [],
      bowlers: [],
      recentOvers: [],
      inningsScores: [
        {
          innings: 1,
          battingTeam: 'Mumbai Titans',
          bowlingTeam: 'Royal Strikers',
          runs: 170,
          wickets: 6,
          legalBalls: 120,
          overs: '20.0',
          runRate: 8.5,
          extras: { total: 8, wides: 5, noBalls: 1, byes: 1, legByes: 1 },
          fours: 15,
          sixes: 7,
          batters: [
            {
              name: 'Aarav Sharma',
              runs: 68,
              balls: 44,
              fours: 7,
              sixes: 3,
              strikeRate: 154.5,
              out: true,
              dismissal: 'caught b Zain Qureshi',
              onStrike: false,
            },
          ],
          bowlers: [],
          recentOvers: [],
        },
        {
          innings: 2,
          battingTeam: 'Royal Strikers',
          bowlingTeam: 'Mumbai Titans',
          runs: 112,
          wickets: 3,
          legalBalls: 78,
          overs: '13.0',
          runRate: 8.62,
          extras: { total: 6, wides: 4, noBalls: 1, byes: 0, legByes: 1 },
          fours: 11,
          sixes: 4,
          batters: [
            {
              name: 'Vihaan Reddy',
              runs: 48,
              balls: 31,
              fours: 5,
              sixes: 2,
              strikeRate: 154.8,
              out: false,
              dismissal: null,
              onStrike: true,
            },
          ],
          bowlers: [],
          recentOvers: [],
        },
      ],
      inningsSummaries: [
        {
          innings: 1,
          battingTeam: 'Mumbai Titans',
          bowlingTeam: 'Royal Strikers',
          totalRuns: 170,
          wickets: 6,
          legalBalls: 120,
          summary: 'Mumbai Titans finished strongly.',
          highlights: ['Aarav scored 68', '7 sixes hit', 'Zain took 3 wickets'],
          createdAt: new Date().toISOString(),
        },
      ],
      updatedAt: new Date().toISOString(),
    },
    totalBallsRecorded: 198,
    totalFours: 26,
    totalSixes: 11,
    totalWickets: 9,
    topBatters: [
      { name: 'Aarav Sharma', team: 'Mumbai Titans', runs: 68, balls: 44, fours: 7, sixes: 3, out: true },
      { name: 'Vihaan Reddy', team: 'Royal Strikers', runs: 48, balls: 31, fours: 5, sixes: 2, out: false },
    ],
    allBatters: [
      { name: 'Aarav Sharma', team: 'Mumbai Titans', runs: 68, balls: 44, fours: 7, sixes: 3, out: true },
      { name: 'Vihaan Reddy', team: 'Royal Strikers', runs: 48, balls: 31, fours: 5, sixes: 2, out: false },
    ],
    topBowlers: [
      { name: 'Zain Qureshi', team: 'Royal Strikers', wickets: 3, runs: 28, legalBalls: 24, overs: '4.0', economy: 7.0 },
    ],
    allBowlers: [
      { name: 'Zain Qureshi', team: 'Royal Strikers', wickets: 3, runs: 28, legalBalls: 24, overs: '4.0', economy: 7.0 },
    ],
    previousOver: {
      overNumber: 12,
      displayOver: 13,
      runs: 9,
      wickets: 1,
      bowler: 'Dev Patel',
      events: [],
    },
  };
}

describe('Ask the Match deterministic DB-grounded Q&A', () => {
  const snap = makeSnapshot();

  it('answers first innings total and summary', () => {
    const res = answerDeterministically('What was the first innings total?', snap);
    expect(res.answer).toContain('170/6');
    expect(res.answer).toContain('Mumbai Titans');
  });

  it('answers target score using first innings total + 1 / stored target', () => {
    const res = answerDeterministically('What is the target?', snap);
    expect(res.answer).toContain('171');
  });

  it('answers runs required to win', () => {
    const res = answerDeterministically('How many runs are required to win?', snap);
    expect(res.answer).toContain('59');
    expect(res.answer).toContain('42 balls');
  });

  it('answers top scorer in the first innings vs overall', () => {
    const r1 = answerDeterministically('Who scored the most runs in the first innings?', snap);
    expect(r1.answer).toContain('Aarav Sharma');
    expect(r1.answer).toContain('68');

    const r2 = answerDeterministically('Who scored the most runs in the 2nd innings?', snap);
    expect(r2.answer).toContain('Vihaan Reddy');
    expect(r2.answer).toContain('48');
  });

  it('answers wickets fallen in the first innings', () => {
    const res = answerDeterministically('How many wickets fell in the first innings?', snap);
    expect(res.answer).toContain('6 wickets');
    expect(res.answer).toContain('first innings');
  });

  it('answers batting and bowling teams', () => {
    const res = answerDeterministically('Which team is currently batting?', snap);
    expect(res.answer).toContain('Royal Strikers');
    expect(res.answer).toContain('Mumbai Titans');
  });

  it('answers highest individual score, fours, sixes, top bowler, and previous over', () => {
    expect(answerDeterministically('What is the highest individual score?', snap).answer).toContain('Aarav Sharma');
    expect(answerDeterministically('How many fours have been hit?', snap).answer).toContain('26');
    expect(answerDeterministically('How many sixes have been hit?', snap).answer).toContain('11');
    expect(answerDeterministically('Which bowler has taken the most wickets?', snap).answer).toContain('Zain Qureshi');
    expect(answerDeterministically('What happened in the previous over?', snap).answer).toContain('9 runs');
  });

  it('refuses unavailable external questions without inventing data', () => {
    const res = answerDeterministically('What is the weather forecast and ball speed?', snap);
    expect(res.answer.toLowerCase()).toContain('not available');
  });
});
