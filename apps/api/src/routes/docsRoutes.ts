import { Router } from 'express';
import { getProviderPublicStatus } from '../providers/cricketDataProvider.js';

export const docsRouter = Router();

const openApiSpec = {
  openapi: '3.0.3',
  info: {
    title: 'Krikbuzz Live API',
    version: '1.0.0',
    description:
      'Real-time cricket match centre REST API and native WebSocket contract (/ws?matchId=demo&since=0).',
  },
  servers: [{ url: '/api', description: 'API Base Path' }],
  paths: {
    '/health': {
      get: {
        summary: 'Health check',
        responses: { '200': { description: 'Returns { status: "ok" }' } },
      },
    },
    '/auth/signup': {
      post: {
        summary: 'Register a fan account',
        responses: { '201': { description: 'JWT token and fan user' } },
      },
    },
    '/auth/login': {
      post: {
        summary: 'Authenticate and receive JWT token',
        responses: { '200': { description: 'JWT token and user profile' } },
      },
    },
    '/auth/me': {
      get: {
        summary: 'Get authenticated user profile',
        responses: { '200': { description: 'Current user' }, '401': { description: 'Unauthorized' } },
      },
    },
    '/matches': {
      get: {
        summary: 'List all matches with live scoreboards',
        responses: { '200': { description: 'Array of matches' } },
      },
    },
    '/matches/{id}': {
      get: {
        summary: 'Get match scoreboard and simulator status',
        responses: { '200': { description: 'Match details' }, '404': { description: 'Not found' } },
      },
    },
    '/matches/{id}/balls': {
      get: {
        summary: 'Replay balls with seq > since in ascending order',
        parameters: [
          { name: 'id', in: 'path', required: true, schema: { type: 'string' } },
          { name: 'since', in: 'query', required: false, schema: { type: 'integer', default: 0 } },
        ],
        responses: { '200': { description: '{ balls: BallPayload[] }' } },
      },
    },
    '/matches/{id}/predictions': {
      post: { summary: 'Submit over run-bucket prediction (auth required)' },
      get: { summary: 'List authenticated user predictions (auth required)' },
    },
    '/matches/{id}/leaderboard': {
      get: { summary: 'Get live prediction leaderboard' },
    },
    '/matches/{id}/chat': {
      get: { summary: 'Fetch recent fan chat messages' },
      post: { summary: 'Post moderated chat message (5/10s rate limit, HTTP 422 on block)' },
    },
    '/matches/{id}/ask': {
      post: { summary: 'Ask the Match AI (strictly DB-grounded)' },
    },
    '/matches/{id}/simulate': {
      post: { summary: 'Control match simulator (admin only)' },
    },
    '/admin/status': {
      get: { summary: 'System, simulator, and WebSocket telemetry (admin only)' },
    },
  },
};

docsRouter.get('/openapi.json', (_req, res) => {
  res.status(200).json(openApiSpec);
});

docsRouter.get('/providers/status', (_req, res) => {
  res.status(200).json(getProviderPublicStatus());
});
