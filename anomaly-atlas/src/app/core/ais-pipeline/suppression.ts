/**
 * Anomaly Suppression Rules
 * 
 * Silence is a first-class output.
 * 
 * This module implements the suppression gate that all anomalies must pass
 * before reaching the UI. If an anomaly requires explanation to justify
 * its existence, it should not be shown.
 * 
 * Core principle: Err on the side of not showing anything.
 * 
 * The system should feel boring most of the time. That is a feature.
 */

import { ComputedAnomaly, RouteBaseline, RouteSnapshot, GeoPoint } from './ais-contracts';
import { isNarrativeValid, isConfidenceNoteValid } from './narrative-templates';

// ============================================================================
// SUPPRESSION RESULT TYPES (Internal Only - Never Surface to UI)
// ============================================================================

/**
 * Reasons an anomaly may be suppressed.
 * These are for internal audit only. Never expose to users.
 */
export type SuppressionReason =
  | 'insufficient_baseline'
  | 'baseline_variance_unstable'
  | 'low_persistence'
  | 'expected_seasonal'
  | 'corridor_instability'
  | 'corridor_poorly_trafficked'
  | 'spatial_redundancy'
  | 'narrative_redundancy'
  | 'low_interpretability'
  | 'ambiguous_attribution'
  | 'data_sparsity'
  | 'coverage_gap';

/**
 * Internal audit log for suppressed anomalies.
 * For developer introspection only. Never surface to users.
 */
export interface SuppressedAnomalyLog {
  corridorId: string;
  suppressionReasons: SuppressionReason[];
  timestamp: string;
}

/**
 * Result of suppression evaluation.
 */
export interface SuppressionResult {
  shouldSurface: boolean;
  reasons: SuppressionReason[];
}

// ============================================================================
// SUPPRESSION CONFIGURATION
// ============================================================================

/**
 * Suppression thresholds.
 * These are intentionally strict. Loosen only with extreme caution.
 */
export interface SuppressionConfig {
  // Baseline requirements
  minBaselineWeeks: number;          // Minimum weeks in baseline
  minBaselineSnapshots: number;      // Minimum snapshot count
  maxBaselineVarianceCoeff: number;  // Max coefficient of variation
  
  // Persistence requirements
  minPersistenceWindows: number;     // Windows above threshold required
  
  // Corridor stability
  minCorridorTraffic: number;        // Minimum transits per window
  minCorridorHistory: number;        // Minimum weeks of corridor existence
  
  // Redundancy
  spatialRedundancyKm: number;       // Minimum distance between anomalies
  
  // Interpretability
  minNarrativeLines: number;         // Minimum lines in narrative
  
  // Seasonal tolerance
  seasonalVarianceTolerance: number; // How much seasonal shift is "normal"
}

/**
 * Default suppression configuration.
 * Biased toward silence.
 */
export const DEFAULT_SUPPRESSION_CONFIG: SuppressionConfig = {
  minBaselineWeeks: 26,              // 6 months minimum
  minBaselineSnapshots: 20,          // At least 20 historical snapshots
  maxBaselineVarianceCoeff: 0.8,     // Variance must be < 80% of mean
  minPersistenceWindows: 3,          // 3 consecutive windows minimum
  minCorridorTraffic: 50,            // At least 50 transits per window
  minCorridorHistory: 52,            // 1 year of corridor data
  spatialRedundancyKm: 200,          // 200km minimum between anomalies
  minNarrativeLines: 4,              // All 4 narrative parts required
  seasonalVarianceTolerance: 0.25,   // 25% seasonal variance is normal
};

// ============================================================================
// SUPPRESSION CONTEXT
// ============================================================================

/**
 * Context needed to evaluate suppression rules.
 */
export interface SuppressionContext {
  baseline: RouteBaseline | null;
  recentSnapshots: RouteSnapshot[];
  corridorAgeWeeks: number;
  consecutiveWindows: number;
  otherAnomalies: ComputedAnomaly[];  // For redundancy check
  currentWeek: number;                 // 1-52 for seasonality
  historicalSeasonalPattern?: Record<number, number>;  // Week -> expected divergence
}

// ============================================================================
// MAIN SUPPRESSION GATE
// ============================================================================

/**
 * Determine if an anomaly should be surfaced to the UI.
 * 
 * This is the final gate. All anomalies must pass.
 * If ANY rule triggers suppression, the anomaly is not shown.
 * 
 * @param anomaly The computed anomaly to evaluate
 * @param context Supporting data for evaluation
 * @param config Suppression configuration
 * @returns Whether the anomaly should be surfaced
 */
export function shouldSurfaceAnomaly(
  anomaly: ComputedAnomaly,
  context: SuppressionContext,
  config: SuppressionConfig = DEFAULT_SUPPRESSION_CONFIG
): SuppressionResult {
  const reasons: SuppressionReason[] = [];

  // Rule 1: Insufficient Baseline
  if (checkInsufficientBaseline(context, config)) {
    reasons.push('insufficient_baseline');
  }

  // Rule 2: Baseline Variance Unstable
  if (checkBaselineVarianceUnstable(context, config)) {
    reasons.push('baseline_variance_unstable');
  }

  // Rule 3: Low Persistence
  if (checkLowPersistence(context, config)) {
    reasons.push('low_persistence');
  }

  // Rule 4: Expected Seasonal Behavior
  if (checkExpectedSeasonal(anomaly, context, config)) {
    reasons.push('expected_seasonal');
  }

  // Rule 5: Corridor Instability
  const corridorInstabilityResult = checkCorridorInstability(context, config);
  if (corridorInstabilityResult) {
    reasons.push(corridorInstabilityResult);
  }

  // Rule 6: Redundancy
  const redundancyResult = checkRedundancy(anomaly, context, config);
  if (redundancyResult) {
    reasons.push(redundancyResult);
  }

  // Rule 7: Low Interpretability
  if (checkLowInterpretability(anomaly, config)) {
    reasons.push('low_interpretability');
  }

  // Rule 8: Ambiguous Attribution
  const attributionResult = checkAmbiguousAttribution(context);
  if (attributionResult) {
    reasons.push(attributionResult);
  }

  return {
    shouldSurface: reasons.length === 0,
    reasons,
  };
}

// ============================================================================
// INDIVIDUAL SUPPRESSION RULES
// ============================================================================

/**
 * Rule 1: Insufficient Baseline
 * 
 * Do not surface if baseline is too short or has too few snapshots.
 * Without adequate history, deviation is meaningless.
 */
function checkInsufficientBaseline(
  context: SuppressionContext,
  config: SuppressionConfig
): boolean {
  if (!context.baseline) {
    return true; // No baseline = always suppress
  }

  // Check minimum weeks
  const baselineWeeks = getBaselineWeeks(context.baseline);
  if (baselineWeeks < config.minBaselineWeeks) {
    return true;
  }

  // Check minimum snapshots
  if (context.baseline.windowCount < config.minBaselineSnapshots) {
    return true;
  }

  return false;
}

/**
 * Rule 2: Baseline Variance Unstable
 * 
 * If historical behavior is highly variable, current deviation may be normal.
 */
function checkBaselineVarianceUnstable(
  context: SuppressionContext,
  config: SuppressionConfig
): boolean {
  if (!context.baseline) {
    return true;
  }

  const { meanTotalTransits, stdTotalTransits } = context.baseline;
  
  // Coefficient of variation: std / mean
  if (meanTotalTransits === 0) {
    return true; // No traffic = unstable by definition
  }

  const cv = stdTotalTransits / meanTotalTransits;
  return cv > config.maxBaselineVarianceCoeff;
}

/**
 * Rule 3: Low Persistence
 * 
 * A single spike is noise, not signal.
 * Threshold exceeded in only one window = suppress.
 */
function checkLowPersistence(
  context: SuppressionContext,
  config: SuppressionConfig
): boolean {
  return context.consecutiveWindows < config.minPersistenceWindows;
}

/**
 * Rule 4: Expected Seasonal Behavior
 * 
 * If deviation matches known seasonal patterns, it's not anomalous.
 * Seasonal shifts within tolerance are normal behavior.
 */
function checkExpectedSeasonal(
  anomaly: ComputedAnomaly,
  context: SuppressionContext,
  config: SuppressionConfig
): boolean {
  // If no seasonal pattern data, cannot check
  if (!context.historicalSeasonalPattern) {
    return false; // Don't suppress without evidence
  }

  const expectedDivergence = context.historicalSeasonalPattern[context.currentWeek];
  if (expectedDivergence === undefined) {
    return false;
  }

  // If current behavior is within seasonal tolerance of historical seasonal behavior,
  // this is expected, not anomalous
  // Note: We don't have divergence in ComputedAnomaly (by design), so we use
  // signal strength as a proxy. Quiet signals during high-variance seasons = suppress.
  if (anomaly.signalStrength === 'quiet' && expectedDivergence > config.seasonalVarianceTolerance) {
    return true; // Expected seasonal variation
  }

  return false;
}

/**
 * Rule 5: Corridor Instability
 * 
 * Anomalies in unstable corridors are meaningless.
 * - Newly defined corridors
 * - Structurally changing corridors
 * - Poorly trafficked corridors
 */
function checkCorridorInstability(
  context: SuppressionContext,
  config: SuppressionConfig
): SuppressionReason | null {
  // Check corridor age
  if (context.corridorAgeWeeks < config.minCorridorHistory) {
    return 'corridor_instability';
  }

  // Check traffic volume
  if (context.recentSnapshots.length > 0) {
    const avgTraffic = context.recentSnapshots.reduce(
      (sum, s) => sum + s.totalTransits, 0
    ) / context.recentSnapshots.length;

    if (avgTraffic < config.minCorridorTraffic) {
      return 'corridor_poorly_trafficked';
    }
  }

  return null;
}

/**
 * Rule 6: Redundancy
 * 
 * Do not show multiple anomalies that say the same thing.
 * - Spatial duplicates
 * - Narrative duplicates
 * 
 * One clear anomaly is better than five noisy ones.
 */
function checkRedundancy(
  anomaly: ComputedAnomaly,
  context: SuppressionContext,
  config: SuppressionConfig
): SuppressionReason | null {
  for (const other of context.otherAnomalies) {
    // Skip self
    if (other.corridorId === anomaly.corridorId) {
      continue;
    }

    // Check spatial proximity
    const distance = haversineDistance(anomaly.centroid, other.centroid);
    if (distance < config.spatialRedundancyKm) {
      // Nearby anomaly exists - suppress the weaker one
      if (anomaly.signalStrength === 'quiet' && other.signalStrength === 'elevated') {
        return 'spatial_redundancy';
      }
    }

    // Check narrative similarity
    if (areNarrativesSimilar(anomaly.narrative, other.narrative)) {
      // Same story - suppress if weaker
      if (anomaly.signalStrength === 'quiet') {
        return 'narrative_redundancy';
      }
    }
  }

  return null;
}

/**
 * Rule 7: Low Interpretability
 * 
 * If we cannot produce a proper narrative, we don't understand it.
 * If we don't understand it, we don't show it.
 * 
 * Uses shared validation from narrative-templates.ts for consistency.
 * 
 * Narrative must have all 4 parts:
 * - What changed
 * - What didn't
 * - Why it's notable
 * - What is unknown
 * 
 * Confidence notes must not use forbidden language.
 */
function checkLowInterpretability(
  anomaly: ComputedAnomaly,
  config: SuppressionConfig
): boolean {
  // Check narrative structure and content
  if (!isNarrativeValid(anomaly.narrative)) {
    return true;
  }
  
  // Check confidence notes don't use forbidden language
  if (anomaly.confidenceNotes && !isConfidenceNoteValid(anomaly.confidenceNotes)) {
    return true;
  }

  // Additional check: ensure minimum line count from config
  const lines = anomaly.narrative.split('\n').filter(l => l.trim().length > 0);
  if (lines.length < config.minNarrativeLines) {
    return true;
  }

  return false;
}

/**
 * Rule 8: Ambiguous Attribution
 * 
 * If deviation could be explained by data quality issues, suppress.
 * - Data sparsity
 * - Coverage gaps
 * - Known outages
 */
function checkAmbiguousAttribution(
  context: SuppressionContext
): SuppressionReason | null {
  // Check for data sparsity in recent observations
  if (context.recentSnapshots.length > 0) {
    const avgCells = context.recentSnapshots.reduce(
      (sum, s) => sum + Object.keys(s.gridCellCounts).length, 0
    ) / context.recentSnapshots.length;

    // If average grid cell coverage is very low, data may be sparse
    if (avgCells < 5) {
      return 'data_sparsity';
    }

    // Check for coverage gaps (windows with zero transits)
    const hasGaps = context.recentSnapshots.some(s => s.totalTransits === 0);
    if (hasGaps) {
      return 'coverage_gap';
    }
  }

  return null;
}

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Calculate weeks in baseline window.
 */
function getBaselineWeeks(baseline: RouteBaseline): number {
  const start = parseWeek(baseline.windowStart);
  const end = parseWeek(baseline.windowEnd);
  
  if (!start || !end) return 0;
  
  const diffMs = end.getTime() - start.getTime();
  return Math.floor(diffMs / (7 * 24 * 60 * 60 * 1000));
}

/**
 * Parse ISO week string to Date.
 */
function parseWeek(weekStr: string): Date | null {
  const match = weekStr.match(/(\d{4})-W(\d{2})/);
  if (!match) return null;

  const year = parseInt(match[1], 10);
  const week = parseInt(match[2], 10);

  const jan4 = new Date(year, 0, 4);
  const dayOfWeek = jan4.getDay() || 7;
  const firstMonday = new Date(jan4);
  firstMonday.setDate(jan4.getDate() - dayOfWeek + 1);
  
  const targetDate = new Date(firstMonday);
  targetDate.setDate(firstMonday.getDate() + (week - 1) * 7);
  
  return targetDate;
}

/**
 * Haversine distance between two points in kilometers.
 */
function haversineDistance(a: GeoPoint, b: GeoPoint): number {
  const R = 6371; // Earth's radius in km
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  
  const x = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.sin(dLon / 2) * Math.sin(dLon / 2) * Math.cos(lat1) * Math.cos(lat2);
  const c = 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
  
  return R * c;
}

function toRad(deg: number): number {
  return deg * Math.PI / 180;
}

/**
 * Check if two narratives are materially similar.
 */
function areNarrativesSimilar(a: string, b: string): boolean {
  // Simple similarity check: same corridor description words
  const wordsA = new Set(a.toLowerCase().split(/\s+/).filter(w => w.length > 4));
  const wordsB = new Set(b.toLowerCase().split(/\s+/).filter(w => w.length > 4));
  
  let overlap = 0;
  for (const word of wordsA) {
    if (wordsB.has(word)) overlap++;
  }
  
  const similarity = overlap / Math.max(wordsA.size, wordsB.size);
  return similarity > 0.7; // 70% word overlap = similar
}

// ============================================================================
// AUDIT TRAIL (Internal Only)
// ============================================================================

/**
 * Suppression audit log.
 * For developer introspection only. Never surface to users.
 */
export class SuppressionAuditLog {
  private logs: SuppressedAnomalyLog[] = [];
  private maxLogs = 1000; // Circular buffer

  /**
   * Record a suppression event.
   */
  record(corridorId: string, reasons: SuppressionReason[]): void {
    if (reasons.length === 0) return; // Nothing to log

    this.logs.push({
      corridorId,
      suppressionReasons: reasons,
      timestamp: new Date().toISOString(),
    });

    // Trim to max size
    if (this.logs.length > this.maxLogs) {
      this.logs = this.logs.slice(-this.maxLogs);
    }
  }

  /**
   * Get recent suppressions (for debugging).
   */
  getRecent(count: number = 50): SuppressedAnomalyLog[] {
    return this.logs.slice(-count);
  }

  /**
   * Get suppression statistics.
   */
  getStats(): Record<SuppressionReason, number> {
    const stats: Partial<Record<SuppressionReason, number>> = {};
    
    for (const log of this.logs) {
      for (const reason of log.suppressionReasons) {
        stats[reason] = (stats[reason] ?? 0) + 1;
      }
    }

    return stats as Record<SuppressionReason, number>;
  }

  /**
   * Clear logs.
   */
  clear(): void {
    this.logs = [];
  }
}

