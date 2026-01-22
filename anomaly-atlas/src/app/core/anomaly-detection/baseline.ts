/**
 * Baseline Construction
 * 
 * Aggregates multiple historical route snapshots into a single baseline
 * that represents "normal" behavior for a shipping corridor.
 * 
 * The baseline captures:
 * - Typical spatial distribution of vessel traffic
 * - Mean and standard deviation of total transits (for volume bounds)
 */

import { RouteSnapshot, BaselineDistribution } from './models';
import { normalizeDistribution } from './divergence';

/**
 * Aggregate multiple snapshots into a single baseline distribution.
 * 
 * The spatial distribution is averaged across all windows, then normalized.
 * This produces a "typical shape" that is volume-independent.
 */
export function buildBaseline(
  snapshots: RouteSnapshot[],
  corridorId: string
): BaselineDistribution | null {
  const corridorSnapshots = snapshots.filter(s => s.corridorId === corridorId);
  
  if (corridorSnapshots.length === 0) {
    return null;
  }

  // Sort by time window to get chronological bounds
  const sorted = [...corridorSnapshots].sort((a, b) => 
    a.timeWindow.localeCompare(b.timeWindow)
  );

  // Aggregate grid cell counts across all windows
  const aggregatedCounts: Record<string, number> = {};
  const transitValues: number[] = [];

  for (const snapshot of corridorSnapshots) {
    transitValues.push(snapshot.totalTransits);
    
    for (const [cell, count] of Object.entries(snapshot.gridCellCounts)) {
      aggregatedCounts[cell] = (aggregatedCounts[cell] ?? 0) + count;
    }
  }

  // Compute transit statistics
  const meanTransits = transitValues.reduce((a, b) => a + b, 0) / transitValues.length;
  const variance = transitValues.reduce((sum, v) => sum + Math.pow(v - meanTransits, 2), 0) / transitValues.length;
  const stdTransits = Math.sqrt(variance);

  // Normalize the aggregated distribution
  const normalizedDistribution = normalizeDistribution(aggregatedCounts);

  return {
    corridorId,
    windowStart: sorted[0].timeWindow,
    windowEnd: sorted[sorted.length - 1].timeWindow,
    windowCount: corridorSnapshots.length,
    normalizedDistribution,
    meanTotalTransits: meanTransits,
    stdTotalTransits: stdTransits,
  };
}

/**
 * Check if observed traffic volume is within historical bounds.
 * 
 * @param observed Total transits in observation window
 * @param baseline The baseline distribution with mean/std
 * @param sigmaBounds Number of standard deviations to consider "normal"
 * @returns true if volume is within bounds
 */
export function isVolumeWithinBounds(
  observed: number,
  baseline: BaselineDistribution,
  sigmaBounds: number = 2.0
): boolean {
  const { meanTotalTransits, stdTotalTransits } = baseline;
  
  // Handle edge case of zero variance (constant traffic)
  if (stdTotalTransits === 0) {
    return observed === meanTotalTransits;
  }

  const lowerBound = meanTotalTransits - sigmaBounds * stdTotalTransits;
  const upperBound = meanTotalTransits + sigmaBounds * stdTotalTransits;

  return observed >= lowerBound && observed <= upperBound;
}

/**
 * Format baseline window string for display.
 * Converts "2019-W01" to "2025-W52" into "2019–2025"
 */
export function formatBaselineWindow(baseline: BaselineDistribution): string {
  const startYear = baseline.windowStart.split('-')[0];
  const endYear = baseline.windowEnd.split('-')[0];
  
  if (startYear === endYear) {
    return startYear;
  }
  
  return `${startYear}–${endYear}`;
}

/**
 * Format observation window for display.
 * Converts recent weeks into "Last N days" format.
 */
export function formatObservationWindow(
  currentWindow: string,
  windowsAgo: number
): string {
  const days = windowsAgo * 7;
  return `Last ${days} days`;
}

