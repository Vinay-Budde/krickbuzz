import { prisma } from '../config/prisma.js';
import { moderateChatMessage } from '../ai/aiService.js';
import type { ChatMessageDTO, UserRole } from '../types/index.js';
import { AppError } from '../utils/errors.js';
import { wsHub } from '../websocket/wsHub.js';

const RATE_LIMIT_WINDOW_MS = 10_000;
const RATE_LIMIT_MAX_MESSAGES = 5;

// In-memory sliding window per userId (for single-instance; Redis sorted set recommended for multi-instance)
const userMessageTimestamps = new Map<string, number[]>();

export function resetChatRateLimits(): void {
  userMessageTimestamps.clear();
}

function checkRateLimit(userId: string): { allowed: boolean; retryAfterMs: number } {
  const now = Date.now();
  const existing = userMessageTimestamps.get(userId) ?? [];
  const recent = existing.filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);

  if (recent.length >= RATE_LIMIT_MAX_MESSAGES) {
    const oldest = recent[0];
    const retryAfterMs = Math.max(250, RATE_LIMIT_WINDOW_MS - (now - oldest));
    userMessageTimestamps.set(userId, recent);
    return { allowed: false, retryAfterMs };
  }

  recent.push(now);
  userMessageTimestamps.set(userId, recent);
  return { allowed: true, retryAfterMs: 0 };
}

export async function getChatMessages(
  matchId: string,
  limit = 60
): Promise<ChatMessageDTO[]> {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    select: { id: true },
  });
  if (!match) {
    throw new AppError(404, `Match '${matchId}' not found`, 'MATCH_NOT_FOUND');
  }

  const safeLimit = Math.min(Math.max(1, Math.floor(limit)), 200);
  const messages = await prisma.chatMessage.findMany({
    where: { matchId },
    include: {
      user: { select: { id: true, name: true, role: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: safeLimit,
  });

  return messages.reverse().map((m) => ({
    id: m.id,
    matchId: m.matchId,
    userId: m.userId,
    userName: m.user.name,
    userRole: m.user.role as UserRole,
    text: m.text,
    createdAt: m.createdAt.toISOString(),
  }));
}

export async function postChatMessage(input: {
  matchId: string;
  userId: string;
  text: string;
}): Promise<ChatMessageDTO> {
  const { matchId, userId } = input;
  const text = input.text.trim();

  if (text.length === 0) {
    throw new AppError(400, 'Message cannot be empty', 'EMPTY_MESSAGE');
  }
  if (text.length > 400) {
    throw new AppError(400, 'Message cannot exceed 400 characters', 'MESSAGE_TOO_LONG');
  }

  const match = await prisma.match.findUnique({
    where: { id: matchId },
    select: { id: true },
  });
  if (!match) {
    throw new AppError(404, `Match '${matchId}' not found`, 'MATCH_NOT_FOUND');
  }

  // Enforce strict backend rate limit: 5 messages per 10 seconds per user
  const rate = checkRateLimit(userId);
  if (!rate.allowed) {
    throw new AppError(
      429,
      `Rate limit exceeded: max ${RATE_LIMIT_MAX_MESSAGES} messages per 10 seconds. Try again in ${Math.ceil(
        rate.retryAfterMs / 1000
      )}s.`,
      'RATE_LIMITED',
      { retryAfterMs: rate.retryAfterMs }
    );
  }

  // AI Moderation BEFORE persisting or broadcasting
  const moderation = await moderateChatMessage(text);
  if (!moderation.allowed) {
    throw new AppError(
      422,
      moderation.reason || 'Message blocked by chat moderation.',
      'MODERATION_BLOCKED',
      { source: moderation.source }
    );
  }

  const saved = await prisma.chatMessage.create({
    data: {
      matchId,
      userId,
      text,
    },
    include: {
      user: { select: { id: true, name: true, role: true } },
    },
  });

  const dto: ChatMessageDTO = {
    id: saved.id,
    matchId: saved.matchId,
    userId: saved.userId,
    userName: saved.user.name,
    userRole: saved.user.role as UserRole,
    text: saved.text,
    createdAt: saved.createdAt.toISOString(),
  };

  wsHub.broadcast(matchId, {
    type: 'chat',
    matchId,
    data: dto,
  });

  return dto;
}
