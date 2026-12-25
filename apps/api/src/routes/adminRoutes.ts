import { Router } from 'express';
import { getAIProvider } from '../ai/provider.js';
import { prisma } from '../config/prisma.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import { matchSimulator } from '../simulator/matchSimulator.js';
import { asyncHandler } from '../utils/errors.js';
import { wsHub } from '../websocket/wsHub.js';

export const adminRouter = Router();

adminRouter.use(requireAuth, requireAdmin);

adminRouter.get(
  '/status',
  asyncHandler(async (_req, res) => {
    const [matchCount, userCount, ballCount, predictionCount, chatCount] =
      await Promise.all([
        prisma.match.count(),
        prisma.user.count(),
        prisma.ball.count(),
        prisma.prediction.count(),
        prisma.chatMessage.count(),
      ]);

    const matches = await prisma.match.findMany({
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        name: true,
        shortTitle: true,
        status: true,
        currentInnings: true,
        battingTeam: true,
        bowlingTeam: true,
        isSimulatorAuto: true,
      },
    });

    res.json({
      simulators: matchSimulator.getStatus(),
      websocket: wsHub.getStats(),
      ai: {
        provider: getAIProvider().name,
        configured: getAIProvider().isConfigured(),
      },
      counts: {
        matches: matchCount,
        users: userCount,
        balls: ballCount,
        predictions: predictionCount,
        chatMessages: chatCount,
      },
      matches,
      uptimeSeconds: Math.floor(process.uptime()),
    });
  })
);
