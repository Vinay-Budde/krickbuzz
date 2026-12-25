export type UserRole = 'fan' | 'admin';
export type ExtraTypeValue = 'wide' | 'noball' | 'bye' | 'legbye';
export type PredictionBucket = '0-5' | '6-10' | '11+';
export type MatchStatusValue = 'scheduled' | 'live' | 'innings_break' | 'completed';
export type ConnectionStatus = 'connected' | 'reconnecting' | 'disconnected';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
}

export interface BallPayload {
  id: string;
  type: 'ball';
  seq: number;
  matchId: string;
  innings: number;
  over: number;
  ball: number;
  legalBall: boolean;
  batsman: string;
  nonStriker: string;
  bowler: string;
  runs: number;
  extras: number;
  extraType: ExtraTypeValue | null;
  totalRuns: number;
  wicket: boolean;
  wicketType: string | null;
  dismissedPlayer: string | null;
  commentary: string;
  aiCommentary: string | null;
  createdAt: string;
}

export interface BatterStats {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  out: boolean;
  dismissal: string | null;
  onStrike: boolean;
}

export interface BowlerStats {
  name: string;
  legalBalls: number;
  overs: string;
  maidens: number;
  runs: number;
  wickets: number;
  economy: number;
  wides: number;
  noBalls: number;
}

export interface OverSummary {
  innings: number;
  over: number;
  displayOver: number;
  runs: number;
  wickets: number;
  completed: boolean;
  balls: Array<{
    seq: number;
    label: string;
    runs: number;
    extras: number;
    extraType: ExtraTypeValue | null;
    wicket: boolean;
    legalBall: boolean;
  }>;
}

export interface InningsScore {
  innings: number;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  extras: {
    total: number;
    wides: number;
    noBalls: number;
    byes: number;
    legByes: number;
  };
  fours: number;
  sixes: number;
  batters: BatterStats[];
  bowlers: BowlerStats[];
  recentOvers: OverSummary[];
}

export interface ScoreboardDTO {
  matchId: string;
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
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  requiredRuns: number | null;
  requiredRunRate: number | null;
  ballsRemaining: number | null;
  striker: BatterStats | null;
  nonStriker: BatterStats | null;
  currentBowler: BowlerStats | null;
  partnership: {
    runs: number;
    balls: number;
    batters: string[];
  };
  lastSeq: number;
  currentOverNumber: number;
  upcomingOverNumber: number;
  isUpcomingOverStarted: boolean;
  fours: number;
  sixes: number;
  extras: {
    total: number;
    wides: number;
    noBalls: number;
    byes: number;
    legByes: number;
  };
  batters: BatterStats[];
  bowlers: BowlerStats[];
  recentOvers: OverSummary[];
  inningsScores: InningsScore[];
  inningsSummaries: Array<{
    innings: number;
    battingTeam: string;
    bowlingTeam: string;
    totalRuns: number;
    wickets: number;
    legalBalls: number;
    summary: string;
    highlights: string[];
    createdAt: string;
  }>;
  updatedAt: string;
}

export interface MatchListItem {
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
  isSimulatorAuto: boolean;
  createdAt: string;
  scoreboard: ScoreboardDTO;
}

export interface PredictionDTO {
  id: string;
  userId: string;
  matchId: string;
  innings: number;
  over: number;
  bucket: PredictionBucket;
  actualRuns: number | null;
  winningBucket: PredictionBucket | null;
  points: number | null;
  locked?: boolean;
  scoredAt: string | null;
  createdAt: string;
}

export interface LeaderboardEntryDTO {
  rank: number;
  userId: string;
  username: string;
  totalPoints: number;
  correctPredictions: number;
  totalPredictions: number;
}

export interface ChatMessageDTO {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  text: string;
  createdAt: string;
}
