import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { getMatchGroundTruthSnapshot } from '../services/scoreboardService.js';
import type { BallPayload } from '../types/index.js';
import { formatOvers } from '../utils/cricket.js';
import { wsHub } from '../websocket/wsHub.js';
import { getAIProvider } from './provider.js';

export interface ModerationResult {
  allowed: boolean;
  reason?: string;
  source: 'ai' | 'heuristic' | 'fallback-allow' | 'fallback-block';
}

const ABUSIVE_PATTERNS: RegExp[] = [
  /\b(kill|murder|stab|shoot|bomb|die|suicide|rape)\b/i,
  /\b(idiot|moron|loser|stupid|trash|scumbag|bastard|bitch|asshole|fuck|fucking|shit|dick|cunt|whore|slut|retard|nigger|faggot)\b/i,
  /\b(go\s+die|hurt\s+yourself|threaten|i\s+will\s+find\s+you|hate\s+speech)\b/i,
];

function heuristicModeration(text: string): ModerationResult {
  const normalized = text.replace(/[^a-zA-Z0-9\s]/g, ' ').replace(/\s+/g, ' ');
  for (const pattern of ABUSIVE_PATTERNS) {
    if (pattern.test(text) || pattern.test(normalized)) {
      return {
        allowed: false,
        reason: 'Message contains abusive, hateful, or threatening language.',
        source: 'heuristic',
      };
    }
  }
  return { allowed: true, source: 'heuristic' };
}

export async function moderateChatMessage(text: string): Promise<ModerationResult> {
  // Fast deterministic pre-check for blatant threats/slurs so even AI latency cannot let them through
  const preCheck = heuristicModeration(text);
  if (!preCheck.allowed) {
    return preCheck;
  }

  const provider = getAIProvider();
  if (!provider.isConfigured()) {
    if (env.MODERATION_FALLBACK_POLICY === 'block') {
      return {
        allowed: false,
        reason: 'Moderation service unavailable; message blocked by safety policy.',
        source: 'fallback-block',
      };
    }
    if (env.MODERATION_FALLBACK_POLICY === 'allow') {
      return { allowed: true, source: 'fallback-allow' };
    }
    return preCheck;
  }

  try {
    const systemInstruction =
      'You are a strict live sports chat moderator. Reply ONLY with valid JSON: {"allowed": true} or {"allowed": false, "reason": "short reason"}. Block abusive, hateful, harassing, sexually explicit, racist, violent, or threatening messages. Allow enthusiastic sports banter and criticism of match performance.';
    const raw = await provider.generateText(
      `Moderate this fan chat message:\n"${text.replace(/"/g, '\\"')}"`,
      systemInstruction,
      4500
    );

    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]) as { allowed?: boolean; reason?: string };
      if (typeof parsed.allowed === 'boolean') {
        return {
          allowed: parsed.allowed,
          reason: parsed.allowed
            ? undefined
            : parsed.reason || 'Message violates community guidelines.',
          source: 'ai',
        };
      }
    }
  } catch (err) {
    console.warn(
      '[AI Moderation] Falling back due to error:',
      err instanceof Error ? err.message : err
    );
  }

  if (env.MODERATION_FALLBACK_POLICY === 'block') {
    return {
      allowed: false,
      reason: 'Moderation service temporarily unavailable.',
      source: 'fallback-block',
    };
  }
  if (env.MODERATION_FALLBACK_POLICY === 'allow') {
    return { allowed: true, source: 'fallback-allow' };
  }
  return preCheck;
}

function buildGroundedFallbackCommentary(ball: BallPayload): string {
  if (ball.wicket) {
    const kind = ball.wicketType ? ball.wicketType.replace('_', ' ') : 'out';
    return `Huge breakthrough! ${ball.bowler} strikes — ${ball.dismissedPlayer || ball.batsman} is ${kind}.`;
  }
  if (ball.extraType === 'wide') {
    return `Wide ball from ${ball.bowler}, adding ${ball.extras} extra run${ball.extras > 1 ? 's' : ''} to the total.`;
  }
  if (ball.extraType === 'noball') {
    return ball.runs > 0
      ? `No-ball by ${ball.bowler} and ${ball.batsman} takes ${ball.runs} off the bat — total ${ball.totalRuns} runs!`
      : `No-ball called against ${ball.bowler} — an extra run added and a free hit coming up.`;
  }
  if (ball.extraType === 'bye' || ball.extraType === 'legbye') {
    return `${ball.extras} ${ball.extraType === 'bye' ? 'bye' : 'leg-bye'} run${ball.extras > 1 ? 's' : ''} taken off ${ball.bowler}'s delivery.`;
  }
  if (ball.runs === 6) {
    return `Maximum! ${ball.batsman} launches ${ball.bowler} straight over the rope for six!`;
  }
  if (ball.runs === 4) {
    return `Crisp timing from ${ball.batsman} — sends ${ball.bowler}'s ball racing to the fence for four!`;
  }
  if (ball.runs === 0) {
    return `Tight line from ${ball.bowler}; ${ball.batsman} gets no run off that delivery.`;
  }
  return `${ball.batsman} works ${ball.bowler} away for ${ball.runs} run${ball.runs > 1 ? 's' : ''}.`;
}

export function scheduleBallCommentary(ball: BallPayload): void {
  // Fire-and-forget async task so live ball persistence & WS broadcast are NEVER blocked
  setImmediate(() => {
    void generateAndStoreBallCommentary(ball);
  });
}

async function generateAndStoreBallCommentary(ball: BallPayload): Promise<void> {
  let commentary = buildGroundedFallbackCommentary(ball);
  const provider = getAIProvider();

  if (provider.isConfigured()) {
    try {
      const factSheet = {
        innings: ball.innings,
        over: ball.over,
        ball: ball.ball,
        batsman: ball.batsman,
        bowler: ball.bowler,
        runsOffBat: ball.runs,
        extras: ball.extras,
        extraType: ball.extraType,
        totalRuns: ball.totalRuns,
        wicket: ball.wicket,
        wicketType: ball.wicketType,
        dismissedPlayer: ball.dismissedPlayer,
      };
      const systemInstruction =
        'You are a lively cricket TV commentator. Write EXACTLY one short, engaging commentary sentence (max 22 words). Use ONLY the facts provided in the JSON. NEVER invent player totals, strike rates, stadium names, speeds, shot directions if unsure, or prior match history.';
      const generated = await provider.generateText(
        `Generate one-line commentary for this delivery:\n${JSON.stringify(factSheet)}`,
        systemInstruction,
        5000
      );
      if (generated && generated.length <= 220) {
        commentary = generated.replace(/^["']|["']$/g, '').trim();
      }
    } catch (err) {
      console.warn(
        '[AI Commentary] Using deterministic grounded fallback:',
        err instanceof Error ? err.message : err
      );
    }
  }

  try {
    await prisma.ball.update({
      where: { id: ball.id },
      data: { aiCommentary: commentary },
    });

    wsHub.broadcast(ball.matchId, {
      type: 'ball_commentary',
      seq: ball.seq,
      matchId: ball.matchId,
      data: {
        seq: ball.seq,
        id: ball.id,
        aiCommentary: commentary,
      },
    });
  } catch (err) {
    console.warn('[AI Commentary] Failed to persist/broadcast:', err);
  }
}

export interface AskAnswerResult {
  answer: string;
  grounded: boolean;
  source: 'gemini' | 'database-engine';
  factsUsed: Record<string, unknown>;
}

export function answerDeterministically(
  question: string,
  snap: Awaited<ReturnType<typeof getMatchGroundTruthSnapshot>>
): { answer: string; grounded: boolean; factsUsed: Record<string, unknown> } {
  const q = question.toLowerCase();
  const sb = snap.scoreboard;
  const inn1Summary = sb.inningsSummaries.find((s) => s.innings === 1) ?? null;
  const inn2Summary = sb.inningsSummaries.find((s) => s.innings === 2) ?? null;
  const inn1Score = sb.inningsScores.find((s) => s.innings === 1) ?? null;
  const inn2Score = sb.inningsScores.find((s) => s.innings === 2) ?? null;
  const firstInningsRuns = inn1Summary?.totalRuns ?? inn1Score?.runs ?? null;
  const firstInningsWickets = inn1Summary?.wickets ?? inn1Score?.wickets ?? null;
  const firstInningsOvers =
    inn1Score?.overs ??
    (inn1Summary ? formatOvers(inn1Summary.legalBalls) : null);
  const firstInningsTeam = inn1Summary?.battingTeam ?? inn1Score?.battingTeam ?? null;
  const computedTarget =
    sb.targetRuns ??
    (firstInningsRuns !== null && (sb.currentInnings >= 2 || inn1Summary !== null)
      ? firstInningsRuns + 1
      : null);

  if (snap.totalBallsRecorded === 0 && !inn1Summary) {
    return {
      answer:
        'No deliveries have been recorded in this match yet, so I cannot provide match statistics yet.',
      grounded: true,
      factsUsed: { totalBallsRecorded: 0 },
    };
  }

  // Ask about unavailable / out-of-scope stats explicitly without hallucinating
  if (
    /\b(weather|temperature|humidity|ticket|umpire|referee|salary|age|wife|born|career|ipl\s+20\d\d|world\s+cup|next\s+match|predict\s+winner|who\s+will\s+win|pitch\s+report|head\s+to\s+head|drs|review\s+count|ball\s+speed|km\/h|mph|fastest\s+ball|injury|net\s+worth|crowd\s+size|attendance)\b/.test(
      q
    )
  ) {
    return {
      answer:
        'That information is not available in the stored match database. I can only answer using recorded ball-by-ball statistics for this match.',
      grounded: true,
      factsUsed: { available: false },
    };
  }

  // Target score
  if (/\b(target|chasing|runs\s+to\s+chase|what\s+is\s+the\s+target)\b/.test(q)) {
    if (computedTarget === null) {
      return {
        answer: 'The target is not set yet because the first innings has not finished.',
        grounded: true,
        factsUsed: { targetRuns: null, currentInnings: sb.currentInnings },
      };
    }
    const baseText =
      firstInningsRuns !== null
        ? ` (based on the first innings total of ${firstInningsRuns})`
        : '';
    return {
      answer: `The target is ${computedTarget} runs${baseText}.`,
      grounded: true,
      factsUsed: { targetRuns: computedTarget, firstInningsRuns },
    };
  }

  // Runs required to win
  if (/\b(required\s+to\s+win|runs\s+required|need\s+to\s+win|needed\s+to\s+win|runs\s+needed|how\s+many\s+more\s+runs)\b/.test(q)) {
    if (computedTarget === null || sb.currentInnings < 2) {
      return {
        answer: 'Runs required to win are not available yet because the second innings chase has not begun.',
        grounded: true,
        factsUsed: { targetRuns: computedTarget, currentInnings: sb.currentInnings },
      };
    }
    const required = Math.max(0, computedTarget - sb.runs);
    const ballsText =
      sb.ballsRemaining !== null ? ` off ${sb.ballsRemaining} ball${sb.ballsRemaining === 1 ? '' : 's'}` : '';
    const rrrText =
      sb.requiredRunRate !== null ? ` (required run rate ${sb.requiredRunRate})` : '';
    return {
      answer:
        required === 0
          ? `${sb.battingTeam} have reached the target of ${computedTarget}.`
          : `${sb.battingTeam} need ${required} more run${required === 1 ? '' : 's'} to win${ballsText} to reach the target of ${computedTarget}${rrrText}.`,
      grounded: true,
      factsUsed: {
        battingTeam: sb.battingTeam,
        requiredRuns: required,
        ballsRemaining: sb.ballsRemaining,
        targetRuns: computedTarget,
        requiredRunRate: sb.requiredRunRate,
      },
    };
  }

  const asksFirstInnings = /\b(first|1st)\s+innings\b/.test(q);
  const asksSecondInnings = /\b(second|2nd)\s+innings\b/.test(q);

  // Top scorer in specific innings
  if (
    (asksFirstInnings || asksSecondInnings) &&
    /\b(top\s+scorer|highest\s+scorer|most\s+runs|leading\s+run|best\s+batsman|best\s+batter)\b/.test(q)
  ) {
    const targetInn = asksFirstInnings ? 1 : 2;
    const innScore = targetInn === 1 ? inn1Score : inn2Score;
    if (!innScore || innScore.batters.length === 0) {
      return {
        answer: `No batting records are available yet for innings ${targetInn}.`,
        grounded: true,
        factsUsed: { innings: targetInn },
      };
    }
    const top = [...innScore.batters].sort((a, b) => b.runs - a.runs || a.balls - b.balls)[0];
    return {
      answer: `${top.name} (${innScore.battingTeam}) was the top scorer in innings ${targetInn} with ${top.runs} run${top.runs === 1 ? '' : 's'} off ${top.balls} ball${top.balls === 1 ? '' : 's'} (${top.fours} fours, ${top.sixes} sixes).`,
      grounded: true,
      factsUsed: { innings: targetInn, topScorer: top },
    };
  }

  // First innings wickets
  if (asksFirstInnings && /\b(wicket|wickets|outs|fallen)\b/.test(q)) {
    if (firstInningsWickets === null) {
      return {
        answer: 'First innings wicket records are not available yet.',
        grounded: true,
        factsUsed: { innings: 1 },
      };
    }
    return {
      answer: `${firstInningsWickets} wicket${firstInningsWickets === 1 ? '' : 's'} fell in the first innings${firstInningsTeam ? ` (${firstInningsTeam})` : ''}.`,
      grounded: true,
      factsUsed: { innings: 1, wickets: firstInningsWickets, battingTeam: firstInningsTeam },
    };
  }

  // First / second innings total or summary
  if (asksFirstInnings || asksSecondInnings) {
    const targetInn = asksFirstInnings ? 1 : 2;
    const summary = targetInn === 1 ? inn1Summary : inn2Summary;
    const score = targetInn === 1 ? inn1Score : inn2Score;
    if (!summary && (!score || score.legalBalls === 0 && score.runs === 0)) {
      return {
        answer: `Innings ${targetInn} records are not available yet.`,
        grounded: true,
        factsUsed: { innings: targetInn },
      };
    }
    const runs = summary?.totalRuns ?? score!.runs;
    const wkts = summary?.wickets ?? score!.wickets;
    const ov = score?.overs ?? formatOvers(summary!.legalBalls);
    const team = summary?.battingTeam ?? score!.battingTeam;
    const summaryNote = summary?.summary ? ` ${summary.summary}` : '';
    return {
      answer: `In innings ${targetInn}, ${team} scored ${runs}/${wkts} in ${ov} overs.${summaryNote}`,
      grounded: true,
      factsUsed: { innings: targetInn, battingTeam: team, totalRuns: runs, wickets: wkts, overs: ov },
    };
  }

  // Current batting / bowling teams
  if (/\b(which\s+team|batting\s+team|bowling\s+team|who\s+is\s+bowling|who\s+is\s+fielding)\b/.test(q)) {
    return {
      answer: `${sb.battingTeam} are currently batting and ${sb.bowlingTeam} are bowling in innings ${sb.currentInnings}.`,
      grounded: true,
      factsUsed: { battingTeam: sb.battingTeam, bowlingTeam: sb.bowlingTeam, currentInnings: sb.currentInnings },
    };
  }

  // Named player lookup first if question asks about a specific batter/bowler
  for (const b of snap.allBatters) {
    const first = b.name.toLowerCase().split(' ')[0];
    const last = b.name.toLowerCase().split(' ').slice(-1)[0];
    if (q.includes(b.name.toLowerCase()) || (last.length > 3 && q.includes(last)) || (first.length > 3 && q.includes(first))) {
      if (/\b(run|score|scored|bat|four|six|ball|strike|out|how\s+many)\b/.test(q)) {
        return {
          answer: `${b.name} (${b.team}) has scored ${b.runs} run${b.runs === 1 ? '' : 's'} off ${b.balls} ball${b.balls === 1 ? '' : 's'} (${b.fours} four${b.fours === 1 ? '' : 's'}, ${b.sixes} six${b.sixes === 1 ? '' : 'es'}) and is ${b.out ? 'out' : 'not out'}.`,
          grounded: true,
          factsUsed: { batter: b },
        };
      }
    }
  }

  // Highest individual score / Top scorer overall
  if (/\b(top\s+scorer|highest\s+scorer|highest\s+individual|most\s+runs|leading\s+run|best\s+batsman|best\s+batter)\b/.test(q)) {
    const top = snap.topBatters[0];
    if (!top) {
      return {
        answer: 'No batting data is available yet for this match.',
        grounded: true,
        factsUsed: {},
      };
    }
    return {
      answer: `${top.name} (${top.team}) is the top scorer with ${top.runs} run${top.runs === 1 ? '' : 's'} off ${top.balls} ball${top.balls === 1 ? '' : 's'} (${top.fours} fours, ${top.sixes} sixes).`,
      grounded: true,
      factsUsed: { topScorer: top },
    };
  }

  // Most wickets / best bowler
  if (/\b(most\s+wickets|top\s+wicket|leading\s+wicket|best\s+bowler|highest\s+wicket)\b/.test(q)) {
    const topBw = snap.topBowlers[0];
    if (!topBw || topBw.wickets === 0) {
      return {
        answer:
          snap.totalWickets === 0
            ? 'No wickets have fallen yet in this match.'
            : `No bowler-credited wickets are recorded yet.`,
        grounded: true,
        factsUsed: { topBowlers: snap.topBowlers.slice(0, 3) },
      };
    }
    return {
      answer: `${topBw.name} (${topBw.team}) has taken the most wickets with ${topBw.wickets} wicket${topBw.wickets === 1 ? '' : 's'} for ${topBw.runs} runs in ${topBw.overs} overs (economy ${topBw.economy}).`,
      grounded: true,
      factsUsed: { topBowler: topBw },
    };
  }

  // Previous over
  if (/\b(previous\s+over|last\s+over|recent\s+over)\b/.test(q)) {
    const prev = snap.previousOver;
    if (!prev) {
      return {
        answer: 'No over has been completed yet in the current innings.',
        grounded: true,
        factsUsed: { previousOver: null },
      };
    }
    return {
      answer: `In Over ${prev.displayOver} (bowled by ${prev.bowler}), ${prev.runs} run${prev.runs === 1 ? '' : 's'} ${prev.wickets > 0 ? `and ${prev.wickets} wicket${prev.wickets === 1 ? '' : 's'}` : 'and 0 wickets'} were recorded.`,
      grounded: true,
      factsUsed: { previousOver: prev },
    };
  }

  // Sixes
  if (/\b(six|sixes|6s)\b/.test(q)) {
    const innSixes = sb.sixes;
    return {
      answer: `There have been ${snap.totalSixes} six${snap.totalSixes === 1 ? '' : 'es'} hit in the match overall (${innSixes} in the current innings).`,
      grounded: true,
      factsUsed: { matchSixes: snap.totalSixes, currentInningsSixes: innSixes },
    };
  }

  // Fours
  if (/\b(four|fours|4s|boundaries)\b/.test(q)) {
    const innFours = sb.fours;
    return {
      answer: `There have been ${snap.totalFours} four${snap.totalFours === 1 ? '' : 's'} hit in the match overall (${innFours} in the current innings).`,
      grounded: true,
      factsUsed: { matchFours: snap.totalFours, currentInningsFours: innFours },
    };
  }

  // Current run rate
  if (/\b(run\s+rate|crr|scoring\s+rate|rrr|required\s+rate)\b/.test(q)) {
    const extra =
      sb.requiredRunRate !== null
        ? ` The required run rate is ${sb.requiredRunRate}.`
        : '';
    return {
      answer: `The current run rate for ${sb.battingTeam} is ${sb.runRate} runs per over (${sb.runs}/${sb.wickets} in ${sb.overs} overs).${extra}`,
      grounded: true,
      factsUsed: {
        runRate: sb.runRate,
        requiredRunRate: sb.requiredRunRate,
        runs: sb.runs,
        wickets: sb.wickets,
        overs: sb.overs,
      },
    };
  }

  // Wickets fallen
  if (/\b(wicket|wickets|outs|fallen)\b/.test(q)) {
    return {
      answer: `${sb.battingTeam} have lost ${sb.wickets} wicket${sb.wickets === 1 ? '' : 's'} in the current innings (${snap.totalWickets} total wicket${snap.totalWickets === 1 ? '' : 's'} in the match).`,
      grounded: true,
      factsUsed: { currentInningsWickets: sb.wickets, totalWickets: snap.totalWickets },
    };
  }

  // Current batsman / who is batting
  if (/\b(current\s+batsman|current\s+batter|who\s+is\s+batting|on\s+strike|striker|crease)\b/.test(q)) {
    if (!sb.striker) {
      return {
        answer: 'Current batter details are unavailable at the moment.',
        grounded: true,
        factsUsed: {},
      };
    }
    const partnerText = sb.nonStriker
      ? ` with ${sb.nonStriker.name} (${sb.nonStriker.runs} off ${sb.nonStriker.balls})`
      : '';
    return {
      answer: `${sb.striker.name} is on strike with ${sb.striker.runs} run${sb.striker.runs === 1 ? '' : 's'} off ${sb.striker.balls} ball${sb.striker.balls === 1 ? '' : 's'}${partnerText}.`,
      grounded: true,
      factsUsed: { striker: sb.striker, nonStriker: sb.nonStriker },
    };
  }

  // Current score
  if (/\b(score|status|summary|what\s+is\s+happening|how\s+is|match\s+update)\b/.test(q)) {
    const chaseText =
      computedTarget !== null && sb.currentInnings === 2
        ? ` Target: ${computedTarget}, needing ${Math.max(0, computedTarget - sb.runs)} more run${Math.max(0, computedTarget - sb.runs) === 1 ? '' : 's'}.`
        : '';
    return {
      answer: `${sb.battingTeam} are ${sb.runs}/${sb.wickets} in ${sb.overs} overs (Innings ${sb.currentInnings}, run rate ${sb.runRate}) against ${sb.bowlingTeam}.${chaseText}`,
      grounded: true,
      factsUsed: {
        battingTeam: sb.battingTeam,
        bowlingTeam: sb.bowlingTeam,
        runs: sb.runs,
        wickets: sb.wickets,
        overs: sb.overs,
        runRate: sb.runRate,
        targetRuns: computedTarget,
      },
    };
  }

  return {
    answer:
      'I could not find specific database records to answer that question. I can answer questions about the first innings score, target, runs required to win, current score, run rate, wickets, fours, sixes, top scorer, current batters, top bowler, and previous over.',
    grounded: true,
    factsUsed: { available: false },
  };
}

export async function askTheMatch(
  matchId: string,
  question: string
): Promise<AskAnswerResult> {
  const snap = await getMatchGroundTruthSnapshot(matchId);
  const sb = snap.scoreboard;

  const contextPayload = {
    match: {
      id: sb.matchId,
      name: sb.name,
      status: sb.status,
      venue: sb.venue,
      currentInnings: sb.currentInnings,
      battingTeam: sb.battingTeam,
      bowlingTeam: sb.bowlingTeam,
      score: `${sb.runs}/${sb.wickets}`,
      overs: sb.overs,
      runRate: sb.runRate,
      targetRuns: sb.targetRuns,
      requiredRuns: sb.requiredRuns,
      requiredRunRate: sb.requiredRunRate,
      currentInningsFours: sb.fours,
      currentInningsSixes: sb.sixes,
    },
    matchTotals: {
      totalBallsRecorded: snap.totalBallsRecorded,
      totalFours: snap.totalFours,
      totalSixes: snap.totalSixes,
      totalWickets: snap.totalWickets,
    },
    currentBatters: {
      striker: sb.striker,
      nonStriker: sb.nonStriker,
    },
    currentBowler: sb.currentBowler,
    topBatters: snap.topBatters,
    topBowlers: snap.topBowlers,
    previousOver: snap.previousOver,
  };

  const deterministic = answerDeterministically(question, snap);
  const provider = getAIProvider();

  if (!provider.isConfigured()) {
    return {
      answer: deterministic.answer,
      grounded: true,
      source: 'database-engine',
      factsUsed: deterministic.factsUsed,
    };
  }

  try {
    const systemInstruction =
      'You are Krikbuzz Live\'s strictly grounded AI cricket analyst. Answer the user\'s question in 1-2 clear sentences using ONLY the verified JSON match statistics provided below. NEVER invent, estimate, or extrapolate any number, player, venue detail, weather, or outside record. If the JSON does not contain the answer, respond: "That information is not available in the stored match data."';
    const generated = await provider.generateText(
      `VERIFIED_MATCH_DATA:\n${JSON.stringify(contextPayload)}\n\nQUESTION: ${question}`,
      systemInstruction,
      7000
    );

    if (generated) {
      return {
        answer: generated.trim(),
        grounded: true,
        source: 'gemini',
        factsUsed: contextPayload.match,
      };
    }
  } catch (err) {
    console.warn(
      '[AI Ask] Falling back to deterministic DB engine:',
      err instanceof Error ? err.message : err
    );
  }

  return {
    answer: deterministic.answer,
    grounded: true,
    source: 'database-engine',
    factsUsed: deterministic.factsUsed,
  };
}

export async function generateInningsSummary(params: {
  matchId: string;
  innings: number;
  battingTeam: string;
  bowlingTeam: string;
  totalRuns: number;
  wickets: number;
  legalBalls: number;
}): Promise<{ summary: string; highlights: string[] }> {
  const balls = await prisma.ball.findMany({
    where: { matchId: params.matchId, innings: params.innings },
    orderBy: { seq: 'asc' },
  });

  const overs = formatOvers(params.legalBalls);
  const fours = balls.filter((b) => b.runs === 4).length;
  const sixes = balls.filter((b) => b.runs === 6).length;

  // Compute top batter & top bowler from balls
  const batRuns = new Map<string, number>();
  const bowlWkts = new Map<string, number>();
  for (const b of balls) {
    batRuns.set(b.batsman, (batRuns.get(b.batsman) ?? 0) + b.runs);
    if (b.wicket && b.wicketType !== 'run_out') {
      bowlWkts.set(b.bowler, (bowlWkts.get(b.bowler) ?? 0) + 1);
    }
  }
  const topBat = [...batRuns.entries()].sort((a, b) => b[1] - a[1])[0];
  const topBowl = [...bowlWkts.entries()].sort((a, b) => b[1] - a[1])[0];

  const defaultHighlights: string[] = [
    `${params.battingTeam} posted ${params.totalRuns}/${params.wickets} in ${overs} overs with ${fours} fours and ${sixes} sixes.`,
    topBat
      ? `${topBat[0]} led the batting effort with ${topBat[1]} runs.`
      : `Solid team effort across the batting order.`,
    topBowl
      ? `${topBowl[0]} was the standout bowler, picking up ${topBowl[1]} wicket${topBowl[1] > 1 ? 's' : ''}.`
      : `Disciplined bowling display kept the run flow in check.`,
  ];

  let summary = `${params.battingTeam} finished Innings ${params.innings} on ${params.totalRuns}/${params.wickets} (${overs} ov).`;
  let highlights = defaultHighlights;

  const provider = getAIProvider();
  if (provider.isConfigured()) {
    try {
      const facts = {
        innings: params.innings,
        battingTeam: params.battingTeam,
        bowlingTeam: params.bowlingTeam,
        score: `${params.totalRuns}/${params.wickets}`,
        overs,
        fours,
        sixes,
        topBatter: topBat ? { name: topBat[0], runs: topBat[1] } : null,
        topBowler: topBowl ? { name: topBowl[0], wickets: topBowl[1] } : null,
      };
      const raw = await provider.generateText(
        `Write an innings summary JSON with keys "summary" (1 sentence) and "highlights" (array of exactly 3 short bullet strings) using ONLY:\n${JSON.stringify(facts)}`,
        'Return strictly valid JSON only. Never invent stats.',
        6000
      );
      const match = raw.match(/\{[\s\S]*\}/);
      if (match) {
        const parsed = JSON.parse(match[0]) as { summary?: string; highlights?: string[] };
        if (parsed.summary && Array.isArray(parsed.highlights) && parsed.highlights.length === 3) {
          summary = parsed.summary;
          highlights = parsed.highlights.slice(0, 3).map(String);
        }
      }
    } catch {
      // Use deterministic grounded summary
    }
  }

  await prisma.inningsSummary.upsert({
    where: {
      matchId_innings: {
        matchId: params.matchId,
        innings: params.innings,
      },
    },
    create: {
      matchId: params.matchId,
      innings: params.innings,
      battingTeam: params.battingTeam,
      bowlingTeam: params.bowlingTeam,
      totalRuns: params.totalRuns,
      wickets: params.wickets,
      legalBalls: params.legalBalls,
      summary,
      highlights,
    },
    update: {
      totalRuns: params.totalRuns,
      wickets: params.wickets,
      legalBalls: params.legalBalls,
      summary,
      highlights,
    },
  });

  wsHub.broadcast(params.matchId, {
    type: 'innings_summary',
    matchId: params.matchId,
    data: {
      innings: params.innings,
      battingTeam: params.battingTeam,
      bowlingTeam: params.bowlingTeam,
      totalRuns: params.totalRuns,
      wickets: params.wickets,
      legalBalls: params.legalBalls,
      summary,
      highlights,
    },
  });

  return { summary, highlights };
}
