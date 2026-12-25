import axios from 'axios';
import type {
  AuthUser,
  BallPayload,
  ChatMessageDTO,
  LeaderboardEntryDTO,
  MatchListItem,
  PredictionBucket,
  PredictionDTO,
  ScoreboardDTO,
} from '../types';

const API_BASE = import.meta.env.VITE_API_URL || '';

export const api = axios.create({
  baseURL: `${API_BASE}/api`,
  timeout: 12000,
});

const TOKEN_KEY = 'krikbuzz_token';

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

api.interceptors.request.use((config) => {
  const token = getStoredToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export function getApiErrorMessage(err: unknown, fallback = 'Something went wrong'): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as { error?: string; message?: string } | undefined;
    if (data?.error) return data.error;
    if (data?.message) return data.message;
    if (err.message) return err.message;
  }
  if (err instanceof Error) return err.message;
  return fallback;
}

export const authApi = {
  async signup(name: string, email: string, password: string): Promise<{ token: string; user: AuthUser }> {
    const { data } = await api.post('/auth/signup', { name, email, password });
    return data;
  },
  async login(email: string, password: string): Promise<{ token: string; user: AuthUser }> {
    const { data } = await api.post('/auth/login', { email, password });
    return data;
  },
  async me(): Promise<{ user: AuthUser }> {
    const { data } = await api.get('/auth/me');
    return data;
  },
};

export const matchApi = {
  async list(): Promise<MatchListItem[]> {
    const { data } = await api.get('/matches');
    return data.matches;
  },
  async get(matchId: string): Promise<{ scoreboard: ScoreboardDTO; simulator: unknown }> {
    const { data } = await api.get(`/matches/${encodeURIComponent(matchId)}`);
    return data;
  },
  async getBalls(matchId: string, since = 0): Promise<BallPayload[]> {
    const { data } = await api.get(`/matches/${encodeURIComponent(matchId)}/balls`, {
      params: { since },
    });
    return data.balls;
  },
  async getPredictions(matchId: string): Promise<PredictionDTO[]> {
    const { data } = await api.get(`/matches/${encodeURIComponent(matchId)}/predictions`);
    return data.predictions;
  },
  async submitPrediction(
    matchId: string,
    innings: number,
    over: number,
    bucket: PredictionBucket
  ): Promise<PredictionDTO> {
    const { data } = await api.post(`/matches/${encodeURIComponent(matchId)}/predictions`, {
      innings,
      over,
      bucket,
    });
    return data.prediction ?? data;
  },
  async getLeaderboard(matchId: string): Promise<LeaderboardEntryDTO[]> {
    const { data } = await api.get(`/matches/${encodeURIComponent(matchId)}/leaderboard`);
    return data.leaderboard;
  },
  async getChat(matchId: string): Promise<ChatMessageDTO[]> {
    const { data } = await api.get(`/matches/${encodeURIComponent(matchId)}/chat`);
    return data.messages;
  },
  async sendChat(matchId: string, text: string): Promise<ChatMessageDTO> {
    const { data } = await api.post(`/matches/${encodeURIComponent(matchId)}/chat`, { text });
    return data.message ?? data;
  },
  async ask(
    matchId: string,
    question: string
  ): Promise<{ answer: string; grounded: boolean; source: string }> {
    const { data } = await api.post(`/matches/${encodeURIComponent(matchId)}/ask`, { question });
    return data;
  },
  async simulate(
    matchId: string,
    action: 'start' | 'stop' | 'step' | 'reset',
    intervalMs?: number
  ) {
    const { data } = await api.post(`/matches/${encodeURIComponent(matchId)}/simulate`, {
      action,
      ...(intervalMs ? { intervalMs } : {}),
    });
    return data;
  },
};

export const adminApi = {
  async getStatus() {
    const { data } = await api.get('/admin/status');
    return data;
  },
};
