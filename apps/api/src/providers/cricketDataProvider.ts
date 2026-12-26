export type DataSourceMode = 'DEMO' | 'PROVIDER';

export interface NormalizedTeam {
  id: string;
  name: string;
  shortName: string;
  country?: string;
  logoUrl?: string;
}

export interface NormalizedPlayer {
  id: string;
  name: string;
  teamId: string;
  role: 'batter' | 'bowler' | 'allrounder' | 'wicketkeeper';
  battingStyle?: string;
  bowlingStyle?: string;
  country?: string;
}

export interface NormalizedMatch {
  id: string;
  name: string;
  shortTitle: string;
  venue: string;
  format: string;
  category: 'international' | 'domestic' | 'league' | 'demo';
  status: 'scheduled' | 'live' | 'innings_break' | 'completed';
  source: DataSourceMode;
  teamA: NormalizedTeam;
  teamB: NormalizedTeam;
  startTime?: string;
}

export interface CricketDataProvider {
  readonly name: string;
  readonly mode: DataSourceMode;
  isConfigured(): boolean;
  getStatus(): {
    name: string;
    mode: DataSourceMode;
    configured: boolean;
    rateLimitNote: string;
  };
  fetchMatches(): Promise<NormalizedMatch[]>;
}

/**
 * Default provider backed by the internal Krikbuzz Live simulator & PostgreSQL database.
 * Used automatically whenever no external CRICKET_API_KEY is configured.
 */
export class DemoCricketDataProvider implements CricketDataProvider {
  readonly name = 'internal-simulator';
  readonly mode: DataSourceMode = 'DEMO';

  isConfigured(): boolean {
    return true;
  }

  getStatus() {
    return {
      name: this.name,
      mode: this.mode,
      configured: true,
      rateLimitNote: 'Internal simulator — no external API rate limits.',
    };
  }

  async fetchMatches(): Promise<NormalizedMatch[]> {
    return [];
  }
}

let activeProvider: CricketDataProvider = new DemoCricketDataProvider();

export function getCricketDataProvider(): CricketDataProvider {
  return activeProvider;
}

export function setCricketDataProvider(provider: CricketDataProvider): void {
  activeProvider = provider;
}

export function getProviderPublicStatus() {
  const provider = getCricketDataProvider();
  return {
    provider: provider.name,
    mode: provider.mode,
    configured: provider.isConfigured(),
    rateLimitNote: provider.getStatus().rateLimitNote,
  };
}
