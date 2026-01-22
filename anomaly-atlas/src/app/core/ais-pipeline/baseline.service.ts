import { Injectable } from '@angular/core';
import { RouteSnapshot, RouteBaseline, DataStatus } from './ais-contracts';

/**
 * Baseline Builder Service
 * 
 * LAYER: 3 (Historical Norms)
 * 
 * Responsibilities:
 * - Accept historical RouteSnapshots
 * - Produce normalized baseline distributions per corridor
 * - Store baseline metadata (date range, snapshot count)
 * 
 * This service does NOT:
 * - Know about current observations
 * - Know about anomalies
 * - Know about detection thresholds
 * 
 * CONTRACT: Baseline construction is independent of anomaly detection.
 * The detector consumes baselines but has no influence on how they're built.
 */
@Injectable({
  providedIn: 'root'
})
export class BaselineBuilderService {
  private baselines: Map<string, RouteBaseline> = new Map();

  /**
   * Build baseline from historical snapshots for a single corridor.
   * 
   * @param snapshots Historical RouteSnapshots (must be for same corridor)
   * @param minWindows Minimum windows required for valid baseline
   * @returns RouteBaseline or null if insufficient data
   */
  buildBaseline(
    snapshots: RouteSnapshot[],
    minWindows: number = 12
  ): RouteBaseline | null {
    if (snapshots.length < minWindows) {
      // Insufficient data - return silence, not error
      return null;
    }

    // Verify all snapshots are for same corridor
    const corridorId = snapshots[0].corridorId;
    if (!snapshots.every(s => s.corridorId === corridorId)) {
      return null;
    }

    // Sort by time window to get bounds
    const sorted = [...snapshots].sort((a, b) => 
      a.timeWindow.localeCompare(b.timeWindow)
    );

    // Aggregate grid cell counts across all snapshots
    const aggregatedCounts: Record<string, number> = {};
    const transitValues: number[] = [];

    for (const snapshot of snapshots) {
      transitValues.push(snapshot.totalTransits);
      
      for (const [cell, count] of Object.entries(snapshot.gridCellCounts)) {
        aggregatedCounts[cell] = (aggregatedCounts[cell] ?? 0) + count;
      }
    }

    // Normalize to probability distribution
    const total = Object.values(aggregatedCounts).reduce((a, b) => a + b, 0);
    const distribution: Record<string, number> = {};
    
    if (total > 0) {
      for (const [cell, count] of Object.entries(aggregatedCounts)) {
        distribution[cell] = count / total;
      }
    }

    // Calculate transit statistics
    const meanTransits = transitValues.reduce((a, b) => a + b, 0) / transitValues.length;
    const variance = transitValues.reduce(
      (sum, v) => sum + Math.pow(v - meanTransits, 2), 
      0
    ) / transitValues.length;
    const stdTransits = Math.sqrt(variance);

    // Format baseline window string
    const startYear = sorted[0].timeWindow.split('-')[0];
    const endYear = sorted[sorted.length - 1].timeWindow.split('-')[0];
    const baselineWindow = startYear === endYear ? startYear : `${startYear}–${endYear}`;

    // Determine data status (simulated if any source is simulated)
    const dataStatus: DataStatus = snapshots.some(s => s.dataStatus === 'simulated') 
      ? 'simulated' 
      : 'observed';

    return {
      corridorId,
      baselineWindow,
      windowStart: sorted[0].timeWindow,
      windowEnd: sorted[sorted.length - 1].timeWindow,
      windowCount: snapshots.length,
      distribution,
      meanTotalTransits: meanTransits,
      stdTotalTransits: stdTransits,
      dataStatus,
    };
  }

  /**
   * Build baselines for all corridors from a mixed set of snapshots.
   * 
   * @param allSnapshots Snapshots from multiple corridors
   * @param minWindows Minimum windows required per corridor
   * @returns Map of corridor ID to baseline
   */
  buildAllBaselines(
    allSnapshots: RouteSnapshot[],
    minWindows: number = 12
  ): Map<string, RouteBaseline> {
    const baselines = new Map<string, RouteBaseline>();
    
    // Group by corridor
    const byCorridor = new Map<string, RouteSnapshot[]>();
    for (const snapshot of allSnapshots) {
      const existing = byCorridor.get(snapshot.corridorId) ?? [];
      existing.push(snapshot);
      byCorridor.set(snapshot.corridorId, existing);
    }

    // Build baseline for each corridor
    for (const [corridorId, snapshots] of byCorridor.entries()) {
      const baseline = this.buildBaseline(snapshots, minWindows);
      if (baseline) {
        baselines.set(corridorId, baseline);
        this.baselines.set(corridorId, baseline);
      }
      // If baseline is null, corridor is simply not included.
      // This is intentional silence, not an error.
    }

    return baselines;
  }

  /**
   * Get stored baseline for a corridor.
   */
  getBaseline(corridorId: string): RouteBaseline | null {
    return this.baselines.get(corridorId) ?? null;
  }

  /**
   * Get all stored baselines.
   */
  getAllBaselines(): Map<string, RouteBaseline> {
    return new Map(this.baselines);
  }

  /**
   * Check if a corridor has a valid baseline.
   */
  hasBaseline(corridorId: string): boolean {
    return this.baselines.has(corridorId);
  }

  /**
   * Get corridors that have baselines.
   */
  getCorridorsWithBaselines(): string[] {
    return Array.from(this.baselines.keys());
  }

  /**
   * Check if observed volume is within baseline bounds.
   * 
   * @param observed Total transits in observation
   * @param baseline Baseline to compare against
   * @param sigmaBounds Number of standard deviations (default 2)
   * @returns true if volume is within bounds
   */
  isVolumeWithinBounds(
    observed: number,
    baseline: RouteBaseline,
    sigmaBounds: number = 2.0
  ): boolean {
    const { meanTotalTransits, stdTotalTransits } = baseline;
    
    // Handle zero variance (constant traffic)
    if (stdTotalTransits === 0) {
      return observed === meanTotalTransits;
    }

    const lowerBound = meanTotalTransits - sigmaBounds * stdTotalTransits;
    const upperBound = meanTotalTransits + sigmaBounds * stdTotalTransits;

    return observed >= lowerBound && observed <= upperBound;
  }

  /**
   * Clear all stored baselines.
   */
  reset(): void {
    this.baselines.clear();
  }

  /**
   * Get baseline statistics for monitoring.
   */
  getBaselineStats(): {
    corridorCount: number;
    avgWindowCount: number;
    avgDistributionSize: number;
    dataStatus: DataStatus;
  } {
    const baselines = Array.from(this.baselines.values());
    
    if (baselines.length === 0) {
      return {
        corridorCount: 0,
        avgWindowCount: 0,
        avgDistributionSize: 0,
        dataStatus: 'simulated',
      };
    }

    const avgWindowCount = baselines.reduce((sum, b) => sum + b.windowCount, 0) / baselines.length;
    const avgDistributionSize = baselines.reduce(
      (sum, b) => sum + Object.keys(b.distribution).length, 
      0
    ) / baselines.length;
    
    // Data status is 'observed' only if ALL baselines are observed
    const dataStatus: DataStatus = baselines.every(b => b.dataStatus === 'observed')
      ? 'observed'
      : 'simulated';

    return {
      corridorCount: baselines.length,
      avgWindowCount,
      avgDistributionSize,
      dataStatus,
    };
  }
}

