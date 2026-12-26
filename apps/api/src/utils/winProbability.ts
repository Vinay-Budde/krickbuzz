export interface WinProbabilityInput {
  currentInnings: number;
  runs: number;
  wickets: number;
  legalBalls: number;
  totalOvers: number;
  targetRuns: number | null;
  status?: 'scheduled' | 'live' | 'innings_break' | 'completed';
  winnerTeam?: string | null;
  battingTeam: string;
  bowlingTeam: string;
}

export interface WinProbabilityResult {
  battingTeam: string;
  bowlingTeam: string;
  battingTeamPct: number;
  bowlingTeamPct: number;
  method: 'deterministic-v1';
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-x));
}

/**
 * Transparent, deterministic win probability calculator based on match state.
 * - First innings: compares projected score vs format par (8.2 rpo for T20, 5.5 rpo for longer formats)
 *   adjusted by wickets remaining.
 * - Second innings: compares required run rate against format par and resources remaining.
 * Always guarantees battingTeamPct + bowlingTeamPct === 100.
 */
export function calculateWinProbability(input: WinProbabilityInput): WinProbabilityResult {
  const maxBalls = Math.max(6, input.totalOvers * 6);
  const ballsRemaining = Math.max(0, maxBalls - input.legalBalls);
  const wicketsInHand = Math.max(0, 10 - input.wickets);
  const parRate = input.totalOvers <= 20 ? 8.2 : 5.5;

  if (input.status === 'completed' && input.winnerTeam) {
    const batWon = input.winnerTeam === input.battingTeam;
    return {
      battingTeam: input.battingTeam,
      bowlingTeam: input.bowlingTeam,
      battingTeamPct: batWon ? 100 : 0,
      bowlingTeamPct: batWon ? 0 : 100,
      method: 'deterministic-v1',
    };
  }

  let rawBatProb = 0.5;

  if (input.currentInnings >= 2 && input.targetRuns !== null) {
    const runsNeeded = Math.max(0, input.targetRuns - input.runs);
    if (runsNeeded === 0) {
      rawBatProb = 1;
    } else if (wicketsInHand === 0 || ballsRemaining === 0) {
      rawBatProb = 0;
    } else {
      const rrr = (runsNeeded / ballsRemaining) * 6;
      const resourceFactor = (wicketsInHand / 10) * 0.75 + (ballsRemaining / maxBalls) * 0.25;
      // Positive logit favours batting team when RRR is below par and resources are high
      const scoreDiff = (parRate - rrr) * 0.42 + (resourceFactor - 0.5) * 1.4;
      rawBatProb = sigmoid(scoreDiff);
    }
  } else {
    // First innings: compare current run rate against par, adjusted for wickets lost
    if (input.legalBalls === 0 && input.wickets === 0) {
      rawBatProb = 0.5;
    } else {
      const crr = input.legalBalls > 0 ? (input.runs / input.legalBalls) * 6 : parRate;
      const rateEdge = (crr - parRate) * 0.28;
      const wicketPenalty = (input.wickets - (input.legalBalls / maxBalls) * 5) * -0.25;
      rawBatProb = sigmoid(rateEdge + wicketPenalty);
    }
  }

  const battingTeamPct = clamp(Math.round(rawBatProb * 100), 0, 100);
  const bowlingTeamPct = 100 - battingTeamPct;

  return {
    battingTeam: input.battingTeam,
    bowlingTeam: input.bowlingTeam,
    battingTeamPct,
    bowlingTeamPct,
    method: 'deterministic-v1',
  };
}
