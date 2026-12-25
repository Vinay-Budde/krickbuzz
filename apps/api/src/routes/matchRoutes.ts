import { Router } from 'express';
import { z } from 'zod';
import { askTheMatch } from '../ai/aiService.js';
import { prisma } from '../config/prisma.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import { getChatMessages, postChatMessage } from '../services/chatService.js';
import { getMatchBallsSince, listMatches } from '../services/matchService.js';
import {
  getLeaderboard,
  getUserPredictions,
  submitPrediction,
} from '../services/predictionService.js';
import { getMatchScoreboard } from '../services/scoreboardService.js';
import { matchSimulator } from '../simulator/matchSimulator.js';
import { PREDICTION_BUCKETS, type PredictionBucket } from '../types/index.js';
import { AppError, asyncHandler } from '../utils/errors.js';

export const matchRouter = Router();

function getParamId(raw: string | string[]): string {
  return Array.isArray(raw) ? raw[0] : raw;
}

const predictionSchema = z.object({
  innings: z.coerce.number().int().min(1).max(2),
  over: z.coerce.number().int().min(0).max(50),
  bucket: z.enum(PREDICTION_BUCKETS as [PredictionBucket, ...PredictionBucket[]]),
});

const chatSchema = z.object({
  text: z.string().trim().min(1, 'Message text is required').max(400),
});

const askSchema = z.object({
  question: z.string().trim().min(2, 'Please enter a question').max(300),
});

const simulateSchema = z
  .object({
    action: z.enum(['start', 'stop', 'step', 'reset']).default('step'),
    intervalMs: z.coerce.number().int().min(250).max(60000).optional(),
  })
  .default({ action: 'step' });

// GET /api/matches
matchRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const matches = await listMatches();
    res.json({ matches });
  })
);

// GET /api/matches/:id
matchRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const matchId = getParamId(req.params.id);
    const scoreboard = await getMatchScoreboard(matchId);
    const simulatorStatus = matchSimulator.getStatus(matchId);
    res.json({
      match: scoreboard,
      scoreboard,
      simulator: simulatorStatus,
    });
  })
);

// GET /api/matches/:id/scoreboard
matchRouter.get(
  '/:id/scoreboard',
  asyncHandler(async (req, res) => {
    const scoreboard = await getMatchScoreboard(getParamId(req.params.id));
    res.json({ scoreboard });
  })
);

// GET /api/matches/:id/balls?since=<seq>
matchRouter.get(
  '/:id/balls',
  asyncHandler(async (req, res) => {
    const sinceRaw = req.query.since;
    const since =
      typeof sinceRaw === 'string' && sinceRaw.trim() !== ''
        ? Number.parseInt(sinceRaw, 10)
        : 0;
    if (sinceRaw !== undefined && (!Number.isFinite(since) || since < 0)) {
      throw new AppError(400, 'Query parameter "since" must be a non-negative integer', 'INVALID_SINCE');
    }
    const balls = await getMatchBallsSince(getParamId(req.params.id), since);
    res.json({ balls });
  })
);

// POST /api/matches/:id/predictions
matchRouter.post(
  '/:id/predictions',
  requireAuth,
  asyncHandler(async (req, res) => {
    const body = predictionSchema.parse(req.body);
    const prediction = await submitPrediction({
      userId: req.user!.id,
      matchId: getParamId(req.params.id),
      innings: body.innings,
      over: body.over,
      bucket: body.bucket,
    });
    res.status(201).json({ prediction, ...prediction });
  })
);

// GET /api/matches/:id/predictions
matchRouter.get(
  '/:id/predictions',
  requireAuth,
  asyncHandler(async (req, res) => {
    const predictions = await getUserPredictions(req.user!.id, getParamId(req.params.id));
    res.json({ predictions });
  })
);

// GET /api/matches/:id/leaderboard
matchRouter.get(
  '/:id/leaderboard',
  asyncHandler(async (req, res) => {
    const leaderboard = await getLeaderboard(getParamId(req.params.id));
    res.json({ leaderboard });
  })
);

// GET /api/matches/:id/chat
matchRouter.get(
  '/:id/chat',
  asyncHandler(async (req, res) => {
    const limitRaw = typeof req.query.limit === 'string' ? Number.parseInt(req.query.limit, 10) : 60;
    const messages = await getChatMessages(
      getParamId(req.params.id),
      Number.isFinite(limitRaw) ? limitRaw : 60
    );
    res.json({ messages });
  })
);

// POST /api/matches/:id/chat
matchRouter.post(
  '/:id/chat',
  requireAuth,
  asyncHandler(async (req, res) => {
    const body = chatSchema.parse(req.body);
    const message = await postChatMessage({
      matchId: getParamId(req.params.id),
      userId: req.user!.id,
      text: body.text,
    });
    res.status(201).json({ message, ...message });
  })
);

// POST /api/matches/:id/ask
matchRouter.post(
  '/:id/ask',
  asyncHandler(async (req, res) => {
    const body = askSchema.parse(req.body);
    const result = await askTheMatch(getParamId(req.params.id), body.question);
    res.status(200).json(result);
  })
);

// POST /api/matches/:id/simulate (admin only)
matchRouter.post(
  '/:id/simulate',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req, res) => {
    const matchId = getParamId(req.params.id);
    const existing = await prisma.match.findUnique({ where: { id: matchId } });
    if (!existing) {
      throw new AppError(404, `Match '${matchId}' not found`, 'MATCH_NOT_FOUND');
    }

    const body = simulateSchema.parse(req.body ?? {});

    if (body.action === 'start') {
      const handle = matchSimulator.start(matchId, body.intervalMs);
      res.json({
        status: 'started',
        simulator: {
          matchId: handle.matchId,
          running: handle.running,
          intervalMs: handle.intervalMs,
          ticksExecuted: handle.ticksExecuted,
          lastBallSeq: handle.lastBallSeq,
        },
      });
      return;
    }

    if (body.action === 'stop') {
      matchSimulator.stop(matchId);
      res.json({
        status: 'stopped',
        simulator: matchSimulator.getStatus(matchId),
      });
      return;
    }

    if (body.action === 'reset') {
      await matchSimulator.rolloverEndlessMatch(matchId);
      const scoreboard = await getMatchScoreboard(matchId);
      res.json({
        status: 'reset',
        scoreboard,
      });
      return;
    }

    // Default: step one ball immediately
    const ball = await matchSimulator.tick(matchId);
    const scoreboard = await getMatchScoreboard(matchId);
    res.json({
      status: 'stepped',
      ball,
      scoreboard,
    });
  })
);
