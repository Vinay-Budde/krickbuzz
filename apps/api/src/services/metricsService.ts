import type { NextFunction, Request, Response } from 'express';

class MetricsRegistry {
  private wsConnectionsActive = 0;
  private wsConnectionsRejected = 0;
  private wsConnectionsPerMatch = new Map<string, number>();
  private ballDeliveriesTotal = 0;
  private ballDeliveryLatencyMsSum = 0;
  private ballDeliveryLatencyMsCount = 0;
  private cacheHits = 0;
  private cacheMisses = 0;
  private aiFailures = 0;
  private outboxPending = 0;
  private outboxDeadLetter = 0;
  private apiRequestsTotal = new Map<string, number>();
  private apiLatencySamplesMs: number[] = [];

  setWsConnections(total: number, perMatch: Record<string, number>): void {
    this.wsConnectionsActive = total;
    this.wsConnectionsPerMatch.clear();
    for (const [k, v] of Object.entries(perMatch)) {
      this.wsConnectionsPerMatch.set(k, v);
    }
  }

  incWsRejected(): void {
    this.wsConnectionsRejected += 1;
  }

  observeBallDelivery(latencyMs: number): void {
    this.ballDeliveriesTotal += 1;
    this.ballDeliveryLatencyMsSum += Math.max(0, latencyMs);
    this.ballDeliveryLatencyMsCount += 1;
  }

  incCacheHit(): void {
    this.cacheHits += 1;
  }

  incCacheMiss(): void {
    this.cacheMisses += 1;
  }

  incAiFailure(): void {
    this.aiFailures += 1;
  }

  setOutboxStats(pending: number, deadLetter: number): void {
    this.outboxPending = pending;
    this.outboxDeadLetter = deadLetter;
  }

  observeApiRequest(method: string, route: string, status: number, durationMs: number): void {
    const key = `${method}|${route}|${status}`;
    this.apiRequestsTotal.set(key, (this.apiRequestsTotal.get(key) ?? 0) + 1);
    this.apiLatencySamplesMs.push(durationMs);
    if (this.apiLatencySamplesMs.length > 2000) {
      this.apiLatencySamplesMs.shift();
    }
  }

  private percentile(p: number): number {
    if (this.apiLatencySamplesMs.length === 0) return 0;
    const sorted = [...this.apiLatencySamplesMs].sort((a, b) => a - b);
    const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
    return Number(sorted[idx].toFixed(2));
  }

  toPrometheusText(): string {
    const mem = process.memoryUsage();
    const lines: string[] = [
      '# HELP krikbuzz_ws_connections_active Current active WebSocket connections',
      '# TYPE krikbuzz_ws_connections_active gauge',
      `krikbuzz_ws_connections_active ${this.wsConnectionsActive}`,
      '# HELP krikbuzz_ws_connections_rejected_total Total rejected WebSocket connections',
      '# TYPE krikbuzz_ws_connections_rejected_total counter',
      `krikbuzz_ws_connections_rejected_total ${this.wsConnectionsRejected}`,
      '# HELP krikbuzz_ws_connections_per_match Active WebSocket connections per match',
      '# TYPE krikbuzz_ws_connections_per_match gauge',
    ];

    for (const [matchId, count] of this.wsConnectionsPerMatch.entries()) {
      lines.push(`krikbuzz_ws_connections_per_match{match_id="${matchId}"} ${count}`);
    }

    const avgBallLatency =
      this.ballDeliveryLatencyMsCount > 0
        ? (this.ballDeliveryLatencyMsSum / this.ballDeliveryLatencyMsCount).toFixed(2)
        : '0';

    lines.push(
      '# HELP krikbuzz_ball_deliveries_total Total live balls broadcast',
      '# TYPE krikbuzz_ball_deliveries_total counter',
      `krikbuzz_ball_deliveries_total ${this.ballDeliveriesTotal}`,
      '# HELP krikbuzz_ball_delivery_latency_ms_avg Average ball delivery latency (ms)',
      '# TYPE krikbuzz_ball_delivery_latency_ms_avg gauge',
      `krikbuzz_ball_delivery_latency_ms_avg ${avgBallLatency}`,
      '# HELP krikbuzz_cache_hits_total Redis/memory cache hits',
      '# TYPE krikbuzz_cache_hits_total counter',
      `krikbuzz_cache_hits_total ${this.cacheHits}`,
      '# HELP krikbuzz_cache_misses_total Redis/memory cache misses',
      '# TYPE krikbuzz_cache_misses_total counter',
      `krikbuzz_cache_misses_total ${this.cacheMisses}`,
      '# HELP krikbuzz_ai_failures_total AI provider errors requiring fallback',
      '# TYPE krikbuzz_ai_failures_total counter',
      `krikbuzz_ai_failures_total ${this.aiFailures}`,
      '# HELP krikbuzz_outbox_pending Pending outbox events awaiting publication',
      '# TYPE krikbuzz_outbox_pending gauge',
      `krikbuzz_outbox_pending ${this.outboxPending}`,
      '# HELP krikbuzz_outbox_dead_letter Dead-lettered outbox events',
      '# TYPE krikbuzz_outbox_dead_letter gauge',
      `krikbuzz_outbox_dead_letter ${this.outboxDeadLetter}`,
      '# HELP krikbuzz_api_latency_ms_p95 API request latency p95 (ms)',
      '# TYPE krikbuzz_api_latency_ms_p95 gauge',
      `krikbuzz_api_latency_ms_p95 ${this.percentile(95)}`,
      '# HELP krikbuzz_api_latency_ms_p99 API request latency p99 (ms)',
      '# TYPE krikbuzz_api_latency_ms_p99 gauge',
      `krikbuzz_api_latency_ms_p99 ${this.percentile(99)}`,
      '# HELP process_resident_memory_bytes Resident set size in bytes',
      '# TYPE process_resident_memory_bytes gauge',
      `process_resident_memory_bytes ${mem.rss}`,
      '# HELP process_heap_used_bytes V8 heap used in bytes',
      '# TYPE process_heap_used_bytes gauge',
      `process_heap_used_bytes ${mem.heapUsed}`
    );

    lines.push(
      '# HELP krikbuzz_api_requests_total Total HTTP API requests',
      '# TYPE krikbuzz_api_requests_total counter'
    );
    for (const [key, count] of this.apiRequestsTotal.entries()) {
      const [method, route, status] = key.split('|');
      lines.push(
        `krikbuzz_api_requests_total{method="${method}",route="${route}",status="${status}"} ${count}`
      );
    }

    return lines.join('\n') + '\n';
  }
}

export const metrics = new MetricsRegistry();

export function metricsMiddleware(req: Request, res: Response, next: NextFunction): void {
  const start = process.hrtime.bigint();
  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
    const route = req.route?.path ? `${req.baseUrl}${req.route.path}` : req.path;
    metrics.observeApiRequest(req.method, route, res.statusCode, durationMs);
  });
  next();
}
