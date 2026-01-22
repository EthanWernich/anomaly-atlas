import { Injectable, inject } from '@angular/core';
import {
  RouteSnapshot,
  RouteBaseline,
  ComputedAnomaly,
  PipelineStatus,
  CorridorDataStatus,
  SignalStrength,
} from './ais-contracts';
import { AISIngestionService } from './ingestion.service';
import { AISAggregationService } from './aggregation.service';
import { BaselineBuilderService } from './baseline.service';
import { getCorridorById, getAllCorridorIds } from './corridors';
import {
  generateHistoricalAISData,
  generateObservationAISData,
} from './mock-ais-source';
import { computeSpatialDivergence, normalizeDistribution } from '../anomaly-detection/divergence';
import { PersistenceTracker } from '../anomaly-detection/persistence';
import {
  shouldSurfaceAnomaly,
  SuppressionContext,
  SuppressionAuditLog,
  DEFAULT_SUPPRESSION_CONFIG,
} from './suppression';
import {
  buildSpatialDriftNarrative,
  getConfidenceNote,
  HISTORICAL_NOTES,
  formatObservationWindow,
} from './narrative-templates';

/**
 * AIS Data Pipeline Orchestrator
 * 
 * LAYER: 4 (Orchestration)
 * 
 * This service coordinates all pipeline layers:
 * 1. Ingestion (raw AIS → validated positions)
 * 2. Aggregation (positions → RouteSnapshots)
 * 3. Baseline (historical snapshots → baselines)
 * 4. Detection (baselines + observations → anomalies)
 * 5. SUPPRESSION (anomalies → surfaceable anomalies)
 * 
 * SILENCE IS A FIRST-CLASS OUTPUT.
 * 
 * The suppression gate ensures only credible, justified signals reach the UI.
 * Zero anomalies is a valid and expected system state.
 * 
 * LAYER ISOLATION RULES:
 * - Ingestion never sees corridors or aggregation logic
 * - Aggregation never sees baselines or detection logic
 * - Baseline builder never sees current observations
 * - Detector only sees baselines and observations (RouteSnapshots)
 * - Suppression is the final gate before UI
 * - UI only sees anomalies that pass suppression
 */
@Injectable({
  providedIn: 'root'
})
export class AISPipelineService {
  private ingestion = inject(AISIngestionService);
  private aggregation = inject(AISAggregationService);
  private baselineBuilder = inject(BaselineBuilderService);
  
  private persistenceTracker = new PersistenceTracker();
  private observationSnapshots: RouteSnapshot[] = [];
  private computedAnomalies: ComputedAnomaly[] = [];
  private surfacedAnomalies: ComputedAnomaly[] = [];
  private initialized = false;
  private lastUpdated: string = '';

  // Suppression audit log (internal only - never surface to users)
  private suppressionLog = new SuppressionAuditLog();

  // Detection configuration
  private readonly divergenceThreshold = 0.15;
  private readonly persistenceWindowsRequired = 3;
  private readonly volumeBoundsSigma = 2.0;
  private readonly minBaselineWindows = 12;

  // Corridor age tracking (weeks since definition)
  private readonly corridorAges: Record<string, number> = {
    'strait-of-malacca': 260,   // 5 years
    'south-china-sea': 260,
    'gulf-of-aden': 260,
    'north-pacific': 260,
    'english-channel': 260,
    'arabian-sea': 260,
    'cape-good-hope': 260,
    'east-china-sea': 260,
  };

  /**
   * Initialize pipeline with mock data.
   * 
   * This method is replaced when real AIS data is available.
   * All downstream logic remains unchanged.
   */
  initializeWithMockData(): void {
    if (this.initialized) return;

    // Generate mock AIS positions
    const historicalPositions = generateHistoricalAISData(52);
    const observationPositions = generateObservationAISData(10);

    // Run through pipeline
    this.processHistoricalData(historicalPositions);
    this.processObservationData(observationPositions);

    this.initialized = true;
    this.lastUpdated = new Date().toISOString();
  }

  /**
   * Process historical AIS data through ingestion → aggregation → baseline.
   */
  private processHistoricalData(rawPositions: unknown[]): void {
    // Layer 0: Ingestion
    const validPositions = this.ingestion.ingest(rawPositions);
    
    // Layer 2: Aggregation
    const snapshots = this.aggregation.aggregate(validPositions, 'weekly');
    
    // Layer 3: Baseline
    this.baselineBuilder.buildAllBaselines(snapshots, this.minBaselineWindows);
  }

  /**
   * Process observation AIS data through ingestion → aggregation → detection → SUPPRESSION.
   */
  private processObservationData(rawPositions: unknown[]): void {
    // Layer 0: Ingestion
    const validPositions = this.ingestion.ingest(rawPositions);
    
    // Layer 2: Aggregation
    this.observationSnapshots = this.aggregation.aggregate(validPositions, 'weekly');
    
    // Layer 4: Detection
    this.computedAnomalies = this.detectAnomalies(this.observationSnapshots);
    
    // Layer 5: SUPPRESSION - The final gate
    // Only anomalies that pass ALL suppression rules reach the UI
    this.surfacedAnomalies = this.applySuppression(this.computedAnomalies);
  }

  /**
   * Apply suppression rules to filter anomalies.
   * 
   * CORE PRINCIPLE: If an anomaly requires explanation to justify
   * its existence, it should not be shown.
   * 
   * Zero surfaced anomalies is a valid and expected outcome.
   */
  private applySuppression(anomalies: ComputedAnomaly[]): ComputedAnomaly[] {
    const surfaced: ComputedAnomaly[] = [];
    const currentWeek = this.getCurrentWeekNumber();

    for (const anomaly of anomalies) {
      const context = this.buildSuppressionContext(anomaly, surfaced, currentWeek);
      const result = shouldSurfaceAnomaly(anomaly, context, DEFAULT_SUPPRESSION_CONFIG);

      if (result.shouldSurface) {
        surfaced.push(anomaly);
      } else {
        // Log suppression for internal audit (never surface to users)
        this.suppressionLog.record(anomaly.corridorId, result.reasons);
      }
    }

    return surfaced;
  }

  /**
   * Build context needed for suppression evaluation.
   */
  private buildSuppressionContext(
    anomaly: ComputedAnomaly,
    alreadySurfaced: ComputedAnomaly[],
    currentWeek: number
  ): SuppressionContext {
    const baseline = this.baselineBuilder.getBaseline(anomaly.corridorId);
    const corridorSnapshots = this.aggregation.filterByCorrridor(
      this.observationSnapshots,
      anomaly.corridorId
    );

    return {
      baseline,
      recentSnapshots: corridorSnapshots,
      corridorAgeWeeks: this.corridorAges[anomaly.corridorId] ?? 0,
      consecutiveWindows: this.persistenceTracker.getConsecutiveWindows(anomaly.corridorId),
      otherAnomalies: alreadySurfaced,
      currentWeek,
      // No seasonal pattern data yet - would come from historical analysis
      historicalSeasonalPattern: undefined,
    };
  }

  /**
   * Get current ISO week number (1-52).
   */
  private getCurrentWeekNumber(): number {
    const now = new Date();
    const start = new Date(now.getFullYear(), 0, 1);
    const diff = now.getTime() - start.getTime();
    const oneWeek = 604800000;
    return Math.ceil(diff / oneWeek);
  }

  /**
   * Detect anomalies by comparing observations to baselines.
   * 
   * Core logic:
   * - Volume must be within bounds (shape change, not volume change)
   * - Spatial divergence must exceed threshold
   * - Divergence must persist across windows
   * 
   * SILENCE HANDLING:
   * - Missing baseline → no anomaly (not an error)
   * - Sparse data → no anomaly (not an error)
   * - Below threshold → no anomaly (correct behavior)
   */
  private detectAnomalies(observations: RouteSnapshot[]): ComputedAnomaly[] {
    const anomalies: ComputedAnomaly[] = [];
    const dataStatus = this.ingestion.getDataStatus();

    // Group observations by corridor and process in window order
    const byCorridor = new Map<string, RouteSnapshot[]>();
    for (const obs of observations) {
      const existing = byCorridor.get(obs.corridorId) ?? [];
      existing.push(obs);
      byCorridor.set(obs.corridorId, existing);
    }

    // Process each corridor
    for (const corridorId of getAllCorridorIds()) {
      const baseline = this.baselineBuilder.getBaseline(corridorId);
      
      // SILENCE: No baseline means no detection possible - this is correct behavior
      if (!baseline) continue;

      const corridorObs = byCorridor.get(corridorId) ?? [];
      
      // SILENCE: No observations means no detection possible
      if (corridorObs.length === 0) continue;

      // Sort by window and process
      const sortedObs = [...corridorObs].sort((a, b) => 
        a.timeWindow.localeCompare(b.timeWindow)
      );

      for (const obs of sortedObs) {
        const result = this.evaluateObservation(obs, baseline);
        
        if (result.shouldReport) {
          const corridor = getCorridorById(corridorId);
          if (!corridor) continue;

          anomalies.push({
            corridorId,
            region: corridor.region,
            centroid: corridor.centroid,
            signalStrength: result.signalStrength!,
            firstObserved: this.windowToDate(result.firstWindow!),
            baselineWindow: baseline.baselineWindow,
            observationWindow: `Last ${result.consecutiveWindows! * 7} days`,
            narrative: this.generateNarrative(corridor.name, baseline, result),
            confidenceNotes: this.generateConfidenceNotes(result),
            previouslyNotes: this.getHistoricalNotes(corridorId),
            dataStatus,
          });
        }
      }
    }

    return anomalies;
  }

  /**
   * Evaluate a single observation against its baseline.
   */
  private evaluateObservation(
    obs: RouteSnapshot,
    baseline: RouteBaseline
  ): {
    shouldReport: boolean;
    signalStrength: SignalStrength | null;
    divergence: number;
    volumeInBounds: boolean;
    consecutiveWindows: number | null;
    firstWindow: string | null;
  } {
    // Normalize observation distribution
    const obsDistribution = normalizeDistribution(obs.gridCellCounts);
    
    // Compute spatial divergence
    const divergence = computeSpatialDivergence(baseline.distribution, obsDistribution);
    
    // Check volume bounds
    const volumeInBounds = this.baselineBuilder.isVolumeWithinBounds(
      obs.totalTransits,
      baseline,
      this.volumeBoundsSigma
    );

    // Update persistence tracker
    this.persistenceTracker.update(obs.corridorId, divergence, obs.timeWindow);

    // SILENCE RULE: Volume must be in bounds (we detect shape change, not volume change)
    if (!volumeInBounds) {
      return {
        shouldReport: false,
        signalStrength: null,
        divergence,
        volumeInBounds,
        consecutiveWindows: null,
        firstWindow: null,
      };
    }

    // Check signal strength
    const signalStrength = this.getSignalStrength(obs.corridorId);
    
    // SILENCE RULE: No active signal means no anomaly
    if (!signalStrength) {
      return {
        shouldReport: false,
        signalStrength: null,
        divergence,
        volumeInBounds,
        consecutiveWindows: null,
        firstWindow: null,
      };
    }

    const consecutiveWindows = this.persistenceTracker.getConsecutiveWindows(obs.corridorId);
    const firstWindow = this.persistenceTracker.getFirstExceedanceWindow(obs.corridorId);

    return {
      shouldReport: true,
      signalStrength,
      divergence,
      volumeInBounds,
      consecutiveWindows,
      firstWindow,
    };
  }

  /**
   * Get signal strength based on persistence.
   */
  private getSignalStrength(corridorId: string): SignalStrength | null {
    const consecutive = this.persistenceTracker.getConsecutiveWindows(corridorId);
    
    if (consecutive === 0) {
      return null; // No signal
    }
    
    if (consecutive >= this.persistenceWindowsRequired) {
      return 'elevated';
    }
    
    return 'quiet';
  }

  /**
   * Generate structured narrative using shared templates.
   * 
   * CONSISTENCY: Uses buildSpatialDriftNarrative from narrative-templates.ts
   * to ensure consistent language across all anomalies.
   */
  private generateNarrative(
    corridorName: string,
    baseline: RouteBaseline,
    result: { signalStrength: SignalStrength | null; consecutiveWindows: number | null }
  ): string {
    const intensity = result.signalStrength === 'elevated' ? 'measurable' : 'subtle';
    return buildSpatialDriftNarrative(
      corridorName,
      intensity,
      baseline.windowCount,
      result.consecutiveWindows ?? 1
    );
  }

  /**
   * Generate confidence notes using shared templates.
   * 
   * CONSISTENCY: Uses getConfidenceNote from narrative-templates.ts
   * to ensure consistent language across all anomalies.
   */
  private generateConfidenceNotes(
    result: { signalStrength: SignalStrength | null; consecutiveWindows: number | null }
  ): string {
    return getConfidenceNote(
      result.signalStrength ?? 'quiet',
      result.consecutiveWindows ?? 1
    );
  }

  /**
   * Get historical anomaly notes for a corridor.
   * 
   * CONSISTENCY: Uses HISTORICAL_NOTES templates from narrative-templates.ts.
   */
  private getHistoricalNotes(corridorId: string): string {
    // Static historical records (would come from persistent storage in production)
    const records: Record<string, string> = {
      'strait-of-malacca': HISTORICAL_NOTES.buildSimilarPrevious(4, 6),
      'arabian-sea': HISTORICAL_NOTES.buildSimilarPrevious(3, 8),
    };
    
    return records[corridorId] ?? HISTORICAL_NOTES.NONE_RECORDED;
  }

  /**
   * Convert ISO week to date string.
   */
  private windowToDate(window: string): string {
    const match = window.match(/(\d{4})-W(\d{2})/);
    if (!match) return window;

    const year = parseInt(match[1], 10);
    const week = parseInt(match[2], 10);

    const jan4 = new Date(year, 0, 4);
    const dayOfWeek = jan4.getDay() || 7;
    const firstMonday = new Date(jan4);
    firstMonday.setDate(jan4.getDate() - dayOfWeek + 1);
    
    const targetDate = new Date(firstMonday);
    targetDate.setDate(firstMonday.getDate() + (week - 1) * 7);

    return targetDate.toISOString().split('T')[0];
  }

  // =========================================================================
  // PUBLIC API
  // =========================================================================

  /**
   * Get surfaced anomalies.
   * 
   * These are anomalies that have passed ALL suppression rules.
   * Zero anomalies is a valid and expected system state.
   * 
   * The platform should feel boring most of the time. That is a feature.
   */
  getAnomalies(): ComputedAnomaly[] {
    if (!this.initialized) {
      this.initializeWithMockData();
    }
    return this.surfacedAnomalies;
  }

  /**
   * Get pipeline status for monitoring.
   */
  getPipelineStatus(): PipelineStatus {
    const baselines = this.baselineBuilder.getAllBaselines();
    const corridorsWithObs = this.aggregation.getCorridorsFromSnapshots(this.observationSnapshots);
    const ready = Array.from(baselines.keys()).filter(id => corridorsWithObs.includes(id));

    return {
      corridorsWithBaseline: baselines.size,
      corridorsWithObservations: corridorsWithObs.length,
      corridorsReady: ready.length,
      totalCorridors: getAllCorridorIds().length,
      dataStatus: this.ingestion.getDataStatus(),
      lastUpdated: this.lastUpdated,
    };
  }

  /**
   * Get suppression statistics (internal debugging only).
   * Never surface these to users.
   */
  getSuppressionStats(): {
    computed: number;
    surfaced: number;
    suppressed: number;
    suppressionRate: number;
    reasonCounts: Record<string, number>;
  } {
    const computed = this.computedAnomalies.length;
    const surfaced = this.surfacedAnomalies.length;
    const suppressed = computed - surfaced;

    return {
      computed,
      surfaced,
      suppressed,
      suppressionRate: computed > 0 ? suppressed / computed : 0,
      reasonCounts: this.suppressionLog.getStats(),
    };
  }

  /**
   * Get data status for a specific corridor.
   */
  getCorridorStatus(corridorId: string): CorridorDataStatus {
    const baseline = this.baselineBuilder.getBaseline(corridorId);
    const corridorObs = this.aggregation.filterByCorrridor(this.observationSnapshots, corridorId);
    const sortedObs = [...corridorObs].sort((a, b) => a.timeWindow.localeCompare(b.timeWindow));

    return {
      corridorId,
      hasBaseline: baseline !== null,
      baselineWindowCount: baseline?.windowCount ?? 0,
      hasRecentObservations: corridorObs.length > 0,
      observationWindowCount: corridorObs.length,
      lastObservationWindow: sortedObs.length > 0 ? sortedObs[sortedObs.length - 1].timeWindow : null,
      dataStatus: this.ingestion.getDataStatus(),
    };
  }

  /**
   * Reset pipeline state.
   */
  reset(): void {
    this.baselineBuilder.reset();
    this.persistenceTracker.reset();
    this.suppressionLog.clear();
    this.observationSnapshots = [];
    this.computedAnomalies = [];
    this.surfacedAnomalies = [];
    this.initialized = false;
    this.lastUpdated = '';
  }

  /**
   * Check if pipeline is initialized.
   */
  isInitialized(): boolean {
    return this.initialized;
  }
}
