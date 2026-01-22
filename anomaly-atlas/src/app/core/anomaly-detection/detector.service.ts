import { Injectable } from '@angular/core';
import {
  RouteSnapshot,
  CorridorMetadata,
  BaselineDistribution,
  ComputedAnomaly,
  DetectorConfig,
  DEFAULT_DETECTOR_CONFIG,
  DivergenceResult,
} from './models';
import { computeSpatialDivergence, normalizeDistribution } from './divergence';
import { buildBaseline, isVolumeWithinBounds, formatBaselineWindow } from './baseline';
import { PersistenceTracker } from './persistence';

/**
 * Anomaly Detector Service
 * 
 * Core detection engine that answers one question:
 * "Is this shipping corridor behaving unlike itself?"
 * 
 * The detector:
 * 1. Builds baselines from historical data
 * 2. Compares recent observations to baselines using JSD
 * 3. Tracks persistence to filter out noise
 * 4. Generates structured narratives for credible signals
 * 
 * Key principle: Bias toward silence.
 * If the detector feels confident everywhere, it is wrong.
 */
@Injectable({
  providedIn: 'root'
})
export class AnomalyDetectorService {
  private baselines: Map<string, BaselineDistribution> = new Map();
  private corridorMetadata: Map<string, CorridorMetadata> = new Map();
  private persistenceTracker: PersistenceTracker;
  private config: DetectorConfig;
  private lastObservationWindow: string = '';
  
  // Track historical anomalies for "Previously" notes
  private historicalAnomalies: Map<string, string[]> = new Map();

  constructor() {
    this.config = { ...DEFAULT_DETECTOR_CONFIG };
    this.persistenceTracker = new PersistenceTracker(this.config);
  }

  /**
   * Initialize the detector with corridor metadata and historical snapshots.
   */
  initialize(
    metadata: CorridorMetadata[],
    historicalSnapshots: RouteSnapshot[],
    config?: Partial<DetectorConfig>
  ): void {
    if (config) {
      this.config = { ...this.config, ...config };
      this.persistenceTracker = new PersistenceTracker(this.config);
    }

    // Store corridor metadata
    for (const corridor of metadata) {
      this.corridorMetadata.set(corridor.corridorId, corridor);
    }

    // Build baselines for each corridor
    for (const corridor of metadata) {
      const baseline = buildBaseline(historicalSnapshots, corridor.corridorId);
      if (baseline && baseline.windowCount >= this.config.minBaselineWindows) {
        this.baselines.set(corridor.corridorId, baseline);
      }
    }
  }

  /**
   * Process a batch of observation snapshots and return computed anomalies.
   * This is the main entry point for detection.
   */
  processObservations(observations: RouteSnapshot[]): ComputedAnomaly[] {
    const anomalies: ComputedAnomaly[] = [];
    
    // Group observations by window
    const byWindow = new Map<string, RouteSnapshot[]>();
    for (const obs of observations) {
      const existing = byWindow.get(obs.timeWindow) ?? [];
      existing.push(obs);
      byWindow.set(obs.timeWindow, existing);
    }

    // Process windows in chronological order
    const sortedWindows = Array.from(byWindow.keys()).sort();
    
    for (const window of sortedWindows) {
      this.lastObservationWindow = window;
      const windowObs = byWindow.get(window)!;
      
      for (const obs of windowObs) {
        const result = this.evaluateSingleObservation(obs);
        if (result) {
          // Check if this becomes a reportable anomaly
          const anomaly = this.maybeCreateAnomaly(obs, result);
          if (anomaly) {
            anomalies.push(anomaly);
          }
        }
      }
    }

    return anomalies;
  }

  /**
   * Evaluate a single observation against its baseline.
   */
  private evaluateSingleObservation(obs: RouteSnapshot): DivergenceResult | null {
    const baseline = this.baselines.get(obs.corridorId);
    if (!baseline) {
      return null; // No baseline = no detection possible
    }

    // Normalize observation distribution
    const obsDistribution = normalizeDistribution(obs.gridCellCounts);
    
    // Compute spatial divergence
    const jsDivergence = computeSpatialDivergence(
      baseline.normalizedDistribution,
      obsDistribution
    );

    // Check volume bounds
    const volumeWithinBounds = isVolumeWithinBounds(
      obs.totalTransits,
      baseline,
      this.config.volumeBoundsSigma
    );

    // Update persistence tracking
    this.persistenceTracker.update(obs.corridorId, jsDivergence, obs.timeWindow);

    return {
      corridorId: obs.corridorId,
      observationWindow: obs.timeWindow,
      jsDivergence,
      volumeWithinBounds,
    };
  }

  /**
   * Determine if an observation should become a reportable anomaly.
   * 
   * Core rule: Anomaly exists when:
   * - Volume is within bounds (shape change, not volume change)
   * - Spatial divergence exceeds threshold
   * - Divergence persists across windows
   */
  private maybeCreateAnomaly(
    obs: RouteSnapshot,
    result: DivergenceResult
  ): ComputedAnomaly | null {
    // Volume must be within bounds - we're looking for shape change
    if (!result.volumeWithinBounds) {
      return null;
    }

    // Check if there's an active signal
    const signalStrength = this.persistenceTracker.getSignalStrength(obs.corridorId);
    if (!signalStrength) {
      return null;
    }

    const metadata = this.corridorMetadata.get(obs.corridorId);
    const baseline = this.baselines.get(obs.corridorId);
    
    if (!metadata || !baseline) {
      return null;
    }

    const firstWindow = this.persistenceTracker.getFirstExceedanceWindow(obs.corridorId);
    const consecutiveWindows = this.persistenceTracker.getConsecutiveWindows(obs.corridorId);

    return {
      corridorId: obs.corridorId,
      region: metadata.region,
      centroid: metadata.centroid,
      signalStrength,
      firstObserved: this.windowToDate(firstWindow ?? obs.timeWindow),
      baselineWindow: formatBaselineWindow(baseline),
      observationWindow: `Last ${consecutiveWindows * 7} days`,
      narrative: this.generateNarrative(obs, result, baseline, signalStrength),
      confidenceNotes: this.generateConfidenceNotes(obs.corridorId, signalStrength),
      previouslyNotes: this.generatePreviouslyNotes(obs.corridorId),
    };
  }

  /**
   * Generate structured narrative following the 4-part format:
   * 1. What changed
   * 2. What didn't change
   * 3. Why it's notable
   * 4. What is unknown
   */
  private generateNarrative(
    obs: RouteSnapshot,
    result: DivergenceResult,
    baseline: BaselineDistribution,
    signalStrength: 'quiet' | 'elevated'
  ): string {
    const metadata = this.corridorMetadata.get(obs.corridorId);
    const corridorName = metadata?.name ?? 'this corridor';
    const consecutiveWindows = this.persistenceTracker.getConsecutiveWindows(obs.corridorId);
    
    // 1. What changed
    const changeIntensity = signalStrength === 'elevated' ? 'notable' : 'subtle';
    const whatChanged = `Spatial distribution of vessel traffic shows ${changeIntensity} deviation from historical patterns in ${corridorName}.`;

    // 2. What didn't change
    const whatUnchanged = 'Overall traffic volume remains within historical bounds, consistent with baseline expectations.';

    // 3. Why it's notable
    const windowCount = baseline.windowCount;
    const persistenceNote = consecutiveWindows > 1 
      ? `The pattern has persisted across ${consecutiveWindows} consecutive observation windows.`
      : 'The deviation is recent and under continued observation.';
    const whyNotable = `The deviation represents a departure from ${windowCount}-week baseline spatial patterns. ${persistenceNote}`;

    // 4. What is unknown
    const whatUnknown = 'No causal factor has been identified. Correlation with external events has not been established.';

    return [whatChanged, whatUnchanged, whyNotable, whatUnknown].join('\n');
  }

  /**
   * Generate confidence notes based on signal state.
   */
  private generateConfidenceNotes(
    corridorId: string,
    signalStrength: 'quiet' | 'elevated'
  ): string {
    const consecutiveWindows = this.persistenceTracker.getConsecutiveWindows(corridorId);
    const trend = this.persistenceTracker.getDivergenceTrend(corridorId);

    if (signalStrength === 'quiet') {
      if (consecutiveWindows === 1) {
        return 'Signal is early and low-confidence. Pattern persistence not yet established.';
      }
      return 'Signal is developing. Continued observation required before elevation.';
    }

    // Elevated signal
    if (trend === 'increasing') {
      return 'Deviation is persistent and increasing. Confidence in pattern detection is high.';
    } else if (trend === 'decreasing') {
      return 'Deviation is persistent but showing signs of normalization. Monitoring continues.';
    }
    
    return 'Deviation is persistent and stable. Confidence in pattern detection is moderate to high.';
  }

  /**
   * Generate "Previously" notes for historical context.
   */
  private generatePreviouslyNotes(corridorId: string): string {
    const history = this.historicalAnomalies.get(corridorId);
    
    if (!history || history.length === 0) {
      return 'No prior spatial deviations recorded in this corridor.';
    }

    const lastAnomaly = history[history.length - 1];
    return `Last similar deviation observed ${lastAnomaly}. Returned to baseline.`;
  }

  /**
   * Convert ISO week format to display date.
   */
  private windowToDate(window: string): string {
    // Parse "2026-W02" format
    const match = window.match(/(\d{4})-W(\d{2})/);
    if (!match) return window;

    const year = parseInt(match[1], 10);
    const week = parseInt(match[2], 10);

    // Calculate approximate date (first day of ISO week)
    const jan4 = new Date(year, 0, 4);
    const dayOfWeek = jan4.getDay() || 7;
    const firstMonday = new Date(jan4);
    firstMonday.setDate(jan4.getDate() - dayOfWeek + 1);
    
    const targetDate = new Date(firstMonday);
    targetDate.setDate(firstMonday.getDate() + (week - 1) * 7);

    return targetDate.toISOString().split('T')[0];
  }

  /**
   * Register historical anomaly for "Previously" notes.
   */
  registerHistoricalAnomaly(corridorId: string, description: string): void {
    const existing = this.historicalAnomalies.get(corridorId) ?? [];
    existing.push(description);
    this.historicalAnomalies.set(corridorId, existing);
  }

  /**
   * Get all corridors with active anomalies.
   */
  getActiveAnomalyCorridors(): string[] {
    return this.persistenceTracker.getActiveCorridors();
  }

  /**
   * Check if a corridor has baseline data.
   */
  hasBaseline(corridorId: string): boolean {
    return this.baselines.has(corridorId);
  }

  /**
   * Get current configuration (for testing/debugging).
   */
  getConfig(): DetectorConfig {
    return { ...this.config };
  }

  /**
   * Reset all state.
   */
  reset(): void {
    this.baselines.clear();
    this.corridorMetadata.clear();
    this.persistenceTracker.reset();
    this.historicalAnomalies.clear();
    this.lastObservationWindow = '';
  }
}

