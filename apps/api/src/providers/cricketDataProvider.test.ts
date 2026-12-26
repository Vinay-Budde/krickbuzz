import { describe, expect, it } from 'vitest';
import {
  DemoCricketDataProvider,
  getCricketDataProvider,
  getProviderPublicStatus,
  setCricketDataProvider,
  type CricketDataProvider,
} from './cricketDataProvider.js';

describe('CricketDataProvider abstraction', () => {
  it('defaults to internal DEMO simulator mode without exposing secrets', () => {
    setCricketDataProvider(new DemoCricketDataProvider());
    const status = getProviderPublicStatus();
    expect(status.mode).toBe('DEMO');
    expect(status.provider).toBe('internal-simulator');
    expect(status.configured).toBe(true);
    expect(status).not.toHaveProperty('apiKey');
  });

  it('allows swapping in a custom external provider without changing consumers', async () => {
    const custom: CricketDataProvider = {
      name: 'mock-official-feed',
      mode: 'PROVIDER',
      isConfigured: () => true,
      getStatus: () => ({
        name: 'mock-official-feed',
        mode: 'PROVIDER',
        configured: true,
        rateLimitNote: '100 req/min',
      }),
      fetchMatches: async () => [
        {
          id: 'ext-1',
          name: 'India vs Australia',
          shortTitle: 'IND vs AUS',
          venue: 'MCG, Melbourne',
          format: 'T20',
          category: 'international',
          status: 'live',
          source: 'PROVIDER',
          teamA: { id: 'ind', name: 'India', shortName: 'IND' },
          teamB: { id: 'aus', name: 'Australia', shortName: 'AUS' },
        },
      ],
    };

    setCricketDataProvider(custom);
    expect(getCricketDataProvider().mode).toBe('PROVIDER');
    const matches = await getCricketDataProvider().fetchMatches();
    expect(matches).toHaveLength(1);
    expect(matches[0].source).toBe('PROVIDER');

    // Restore default demo provider
    setCricketDataProvider(new DemoCricketDataProvider());
  });
});
