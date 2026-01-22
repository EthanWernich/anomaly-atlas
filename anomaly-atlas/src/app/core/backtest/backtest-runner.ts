/**
 * Backtest Runner
 * 
 * Executes the pipeline against historical data and records outputs.
 * 
 * CRITICAL: This runner does NOT modify any pipeline logic.
 * It runs the system exactly as-is and records what happens.
 * 
 * The system must detect anomalies (or not) on its own.
 */

import { Injectable, inject } from '@angular/core';
import { AISIngestionService } from '../ais-pipeline/ingestion.service';
import { AISAggregationService } from '../ais-pipeline/aggregation.service';
import { BaselineBuilderService } from '../ais-pipeline/baseline.service';
import { ComputedAnomaly, RouteSnapshot, RouteBaseline } from '../ais-pipeline/ais-contracts';
import { computeSpatialDivergence, normalizeDistribution } from '../anomaly-detection/divergence';
import { PersistenceTracker } from '../anomaly-detection/persistence';
import { shouldSurfaceAnomaly, DEFAULT_SUPPRESSION_CONFIG, SuppressionContext, SuppressionAuditLog } from '../ais-pipeline/suppression';
import { getCorridorById, getAllCorridorIds } from '../ais-pipeline/corridors';
import { buildSpatialDriftNarrative, getConfidenceNote, HISTORICAL_NOTES } from '../ais-pipeline/narrative-templates';
import { BacktestTimeWindows, SUEZ_BACKTEST_CONFIG, getObservationWeeks } from './backtest-config';
import { generateBaselineData, generateObservationData } from './backtest-data-generator';
import { pipelineLogger } from '../ais-pipeline/pipeline-logger';

// ============================================================================
// BACKTEST OUTPUT TYPES
// ============================================================================

/**
 * Output from a single observation week.
 */
export interface WeeklyObservation {
  /** ISO week identifier */
  week: string;
  
  /** Anomalies surfaced this week */
  anomalies: ComputedAnomaly[];
  
  /** Anomalies computed but suppressed */
  suppressedCount: number;
  
  /** Snapshots processed */
  snapshotsProcessed: number;
  
  /** Corridors with data */
  corridorsWithData: string[];
}

/**
 * Complete backtest results.
 */
export interface BacktestResults {
  /** Configuration used */
  config: BacktestTimeWindows;
  
  /** Baseline statistics */
  baseline: {
    snapshotsCreated: number;
    corridorsWithBaseline: number;
    baselineWindows: Record<string, number>;
  };
  
  /** Weekly observations */
  weeklyResults: WeeklyObservation[];
  
  /** Summary statistics */
  summary: {
    totalWeeks: number;
    weeksWithAnomalies: number;
    totalAnomaliesSurfaced: number;
    totalAnomaliesSuppressed: number;
    corridorsWithAnomalies: string[];
  };
  
  /** All surfaced anomalies (for reference) */
  allSurfacedAnomalies: ComputedAnomaly[];
  
  /** Duration of backtest (ms) */
  durationMs: number;
}

// ============================================================================
// BACKTEST RUNNER
// ============================================================================

/**
 * Backtest Runner Service.
 * 
 * Runs the pipeline against historical data without modification.
 */
@Injectable({
  providedIn: 'root'
})
export class BacktestRunner {
  private ingestion = inject(AISIngestionService);
  private aggregation = inject(AISAggregationService);
  private baselineBuilder = inject(BaselineBuilderService);
  
  // Detection parameters (FROZEN - same as production)
  private readonly divergenceThreshold = 0.15;
  private readonly persistenceWindowsRequired = 3;
  private readonly volumeBoundsSigma = 2.0;
  private readonly minBaselineWindows = 12;
  
  // Corridor ages (same as production)
  private readonly corridorAges: Record<string, number> = {
    'strait-of-malacca': 260,
    'south-china-sea': 260,
    'gulf-of-aden': 260,
    'north-pacific': 260,
    'english-channel': 260,
    'arabian-sea': 260,
    'cape-good-hope': 260,
    'east-china-sea': 260,
  };

  /**
   * Run the March 2021 backtest.
   * 
   * @param disruptionWeeks ISO weeks when disruption should be simulated
   */
  runSuezBacktest(disruptionWeeks: string[] = []): BacktestResults {
    return this.runBacktest(SUEZ_BACKTEST_CONFIG, disruptionWeeks);
  }

  /**
   * Run a backtest with custom configuration.
   */
  runBacktest(
    config: BacktestTimeWindows,
    disruptionWeeks: string[] = []
  ): BacktestResults {
    const startTime = Date.now();
    
    pipelineLogger.info('pipeline', 'Backtest started', { config });
    
    // Reset state
    this.baselineBuilder.reset();
    const persistenceTracker = new PersistenceTracker();
    const suppressionLog = new SuppressionAuditLog();
    
    // Step 1: Generate and process baseline data
    pipelineLogger.info('pipeline', 'Generating baseline data...');
    const baselinePositions = generateBaselineData(config);
    
    // Ingest baseline
    this.ingestion.setDataStatus('observed');
    const validBaselinePositions = this.ingestion.ingest(baselinePositions);
    
    // Aggregate baseline
    const baselineSnapshots = this.aggregation.aggregate(validBaselinePositions, 'weekly');
    
    // Build baselines
    this.baselineBuilder.buildAllBaselines(baselineSnapshots, this.minBaselineWindows);
    
    const baselineStats = {
      snapshotsCreated: baselineSnapshots.length,
      corridorsWithBaseline: this.baselineBuilder.getAllBaselines().size,
      baselineWindows: {} as Record<string, number>,
    };
    
    for (const [corridorId, baseline] of this.baselineBuilder.getAllBaselines()) {
      baselineStats.baselineWindows[corridorId] = baseline.windowCount;
    }
    
    pipelineLogger.info('pipeline', 'Baseline built', baselineStats);
    
    // Step 2: Generate observation data
    pipelineLogger.info('pipeline', 'Generating observation data...', { disruptionWeeks });
    const observationPositions = generateObservationData(config, disruptionWeeks);
    
    // Ingest observations
    const validObservationPositions = this.ingestion.ingest(observationPositions);
    
    // Aggregate observations
    const observationSnapshots = this.aggregation.aggregate(validObservationPositions, 'weekly');
    
    // Step 3: Process each observation week
    const observationWeeks = getObservationWeeks(config);
    const weeklyResults: WeeklyObservation[] = [];
    const allSurfacedAnomalies: ComputedAnomaly[] = [];
    
    for (const week of observationWeeks) {
      // Get snapshots for this week
      const weekSnapshots = observationSnapshots.filter(s => s.timeWindow === week);
      
      // Detect anomalies
      const { surfaced, suppressed } = this.detectAnomaliesForWeek(
        weekSnapshots,
        persistenceTracker,
        suppressionLog,
        allSurfacedAnomalies
      );
      
      weeklyResults.push({
        week,
        anomalies: surfaced,
        suppressedCount: suppressed,
        snapshotsProcessed: weekSnapshots.length,
        corridorsWithData: [...new Set(weekSnapshots.map(s => s.corridorId))],
      });
      
      allSurfacedAnomalies.push(...surfaced);
      
      // Log week results
      if (surfaced.length > 0) {
        pipelineLogger.info('detection', `Week ${week}: ${surfaced.length} anomaly(s) surfaced`, {
          regions: surfaced.map(a => a.region),
        });
      }
    }
    
    // Step 4: Compile summary
    const summary = {
      totalWeeks: weeklyResults.length,
      weeksWithAnomalies: weeklyResults.filter(w => w.anomalies.length > 0).length,
      totalAnomaliesSurfaced: allSurfacedAnomalies.length,
      totalAnomaliesSuppressed: weeklyResults.reduce((sum, w) => sum + w.suppressedCount, 0),
      corridorsWithAnomalies: [...new Set(allSurfacedAnomalies.map(a => a.corridorId))],
    };
    
    const durationMs = Date.now() - startTime;
    
    pipelineLogger.info('pipeline', 'Backtest complete', summary);
    
    return {
      config,
      baseline: baselineStats,
      weeklyResults,
      summary,
      allSurfacedAnomalies,
      durationMs,
    };
  }

  /**
   * Detect anomalies for a single week's snapshots.
   * 
   * This uses EXACTLY the same logic as the production pipeline.
   */
  private detectAnomaliesForWeek(
    snapshots: RouteSnapshot[],
    persistenceTracker: PersistenceTracker,
    suppressionLog: SuppressionAuditLog,
    alreadySurfaced: ComputedAnomaly[]
  ): { surfaced: ComputedAnomaly[]; suppressed: number } {
    const computed: ComputedAnomaly[] = [];
    
    // Group by corridor
    const byCorridor = new Map<string, RouteSnapshot[]>();
    for (const snapshot of snapshots) {
      const existing = byCorridor.get(snapshot.corridorId) ?? [];
      existing.push(snapshot);
      byCorridor.set(snapshot.corridorId, existing);
    }
    
    // Process each corridor
    for (const corridorId of getAllCorridorIds()) {
      const baseline = this.baselineBuilder.getBaseline(corridorId);
      if (!baseline) continue;
      
      const corridorSnapshots = byCorridor.get(corridorId) ?? [];
      if (corridorSnapshots.length === 0) continue;
      
      for (const snapshot of corridorSnapshots) {
        const result = this.evaluateObservation(snapshot, baseline, persistenceTracker);
        
        if (result.shouldReport) {
          const corridor = getCorridorById(corridorId);
          if (!corridor) continue;
          
          computed.push({
            corridorId,
            region: corridor.region,
            centroid: corridor.centroid,
            signalStrength: result.signalStrength!,
            firstObserved: this.windowToDate(result.firstWindow!),
            baselineWindow: baseline.baselineWindow,
            observationWindow: `Last ${result.consecutiveWindows! * 7} days`,
            narrative: this.generateNarrative(corridor.name, baseline, result),
            confidenceNotes: this.generateConfidenceNotes(result),
            previouslyNotes: HISTORICAL_NOTES.NONE_RECORDED,
            dataStatus: 'observed',
          });
        }
      }
    }
    
    // Apply suppression
    const surfaced: ComputedAnomaly[] = [];
    let suppressed = 0;
    const currentWeek = this.getCurrentWeekNumber();
    
    for (const anomaly of computed) {
      const context = this.buildSuppressionContext(
        anomaly,
        surfaced,
        currentWeek,
        snapshots,
        persistenceTracker
      );
      
      const result = shouldSurfaceAnomaly(anomaly, context, DEFAULT_SUPPRESSION_CONFIG);
      
      if (result.shouldSurface) {
        surfaced.push(anomaly);
      } else {
        suppressed++;
        suppressionLog.record(anomaly.corridorId, result.reasons);
      }
    }
    
    return { surfaced, suppressed };
  }

  /**
   * Evaluate a single observation against baseline.
   * Same logic as production pipeline.
   */
  private evaluateObservation(
    obs: RouteSnapshot,
    baseline: RouteBaseline,
    persistenceTracker: PersistenceTracker
  ) {
    const obsDistribution = normalizeDistribution(obs.gridCellCounts);
    const divergence = computeSpatialDivergence(baseline.distribution, obsDistribution);
    
    const volumeInBounds = this.baselineBuilder.isVolumeWithinBounds(
      obs.totalTransits,
      baseline,
      this.volumeBoundsSigma
    );
    
    persistenceTracker.update(obs.corridorId, divergence, obs.timeWindow);
    
    if (!volumeInBounds) {
      return { shouldReport: false, signalStrength: null, consecutiveWindows: null, firstWindow: null };
    }
    
    const consecutive = persistenceTracker.getConsecutiveWindows(obs.corridorId);
    
    if (consecutive === 0) {
      return { shouldReport: false, signalStrength: null, consecutiveWindows: null, firstWindow: null };
    }
    
    const signalStrength = consecutive >= this.persistenceWindowsRequired ? 'elevated' : 'quiet';
    const firstWindow = persistenceTracker.getFirstExceedanceWindow(obs.corridorId);
    
    return {
      shouldReport: true,
      signalStrength: signalStrength as 'quiet' | 'elevated',
      consecutiveWindows: consecutive,
      firstWindow,
    };
  }

  private buildSuppressionContext(
    anomaly: ComputedAnomaly,
    alreadySurfaced: ComputedAnomaly[],
    currentWeek: number,
    recentSnapshots: RouteSnapshot[],
    persistenceTracker: PersistenceTracker
  ): SuppressionContext {
    const baseline = this.baselineBuilder.getBaseline(anomaly.corridorId);
    const corridorSnapshots = recentSnapshots.filter(s => s.corridorId === anomaly.corridorId);

    return {
      baseline,
      recentSnapshots: corridorSnapshots,
      corridorAgeWeeks: this.corridorAges[anomaly.corridorId] ?? 0,
      consecutiveWindows: persistenceTracker.getConsecutiveWindows(anomaly.corridorId),
      otherAnomalies: alreadySurfaced,
      currentWeek,
      historicalSeasonalPattern: undefined,
    };
  }

  private generateNarrative(
    corridorName: string,
    baseline: RouteBaseline,
    result: { signalStrength: 'quiet' | 'elevated' | null; consecutiveWindows: number | null }
  ): string {
    const intensity = result.signalStrength === 'elevated' ? 'measurable' : 'subtle';
    return buildSpatialDriftNarrative(
      corridorName,
      intensity,
      baseline.windowCount,
      result.consecutiveWindows ?? 1
    );
  }

  private generateConfidenceNotes(
    result: { signalStrength: 'quiet' | 'elevated' | null; consecutiveWindows: number | null }
  ): string {
    return getConfidenceNote(
      result.signalStrength ?? 'quiet',
      result.consecutiveWindows ?? 1
    );
  }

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

  private getCurrentWeekNumber(): number {
    const now = new Date();
    const start = new Date(now.getFullYear(), 0, 1);
    const diff = now.getTime() - start.getTime();
    const oneWeek = 604800000;
    return Math.ceil(diff / oneWeek);
  }
}

// ============================================================================
// RESULT FORMATTING
// ============================================================================

/**
 * Format backtest results for display.
 */
export function formatBacktestResults(results: BacktestResults): string {
  const lines: string[] = [];
  
  lines.push('═══════════════════════════════════════════════════════════════');
  lines.push('  ANOMALY ATLAS BACKTEST RESULTS');
  lines.push('═══════════════════════════════════════════════════════════════');
  lines.push('');
  lines.push('CONFIGURATION');
  lines.push(`  Baseline: ${results.config.baselineStart} → ${results.config.baselineEnd}`);
  lines.push(`  Observation: ${results.config.observationStart} → ${results.config.observationEnd}`);
  lines.push('');
  lines.push('BASELINE STATUS');
  lines.push(`  Snapshots created: ${results.baseline.snapshotsCreated}`);
  lines.push(`  Corridors with baseline: ${results.baseline.corridorsWithBaseline}`);
  lines.push('');
  lines.push('OBSERVATION SUMMARY');
  lines.push(`  Total weeks: ${results.summary.totalWeeks}`);
  lines.push(`  Weeks with anomalies: ${results.summary.weeksWithAnomalies}`);
  lines.push(`  Total anomalies surfaced: ${results.summary.totalAnomaliesSurfaced}`);
  lines.push(`  Total anomalies suppressed: ${results.summary.totalAnomaliesSuppressed}`);
  lines.push('');
  
  if (results.allSurfacedAnomalies.length > 0) {
    lines.push('SURFACED ANOMALIES');
    for (const anomaly of results.allSurfacedAnomalies) {
      lines.push(`  ─────────────────────────────────────────────────────────────`);
      lines.push(`  Region: ${anomaly.region}`);
      lines.push(`  Signal Strength: ${anomaly.signalStrength}`);
      lines.push(`  First Observed: ${anomaly.firstObserved}`);
      lines.push(`  Observation Window: ${anomaly.observationWindow}`);
      lines.push(`  Narrative:`);
      for (const line of anomaly.narrative.split('\n')) {
        lines.push(`    ${line}`);
      }
      lines.push(`  Confidence: ${anomaly.confidenceNotes}`);
    }
  } else {
    lines.push('SURFACED ANOMALIES');
    lines.push('  None. The system remained silent.');
    lines.push('  (This may be correct behavior depending on suppression rules.)');
  }
  
  lines.push('');
  lines.push('WEEKLY BREAKDOWN');
  for (const week of results.weeklyResults) {
    const anomalyCount = week.anomalies.length;
    const status = anomalyCount > 0 ? `${anomalyCount} anomaly(s)` : 'silent';
    lines.push(`  ${week.week}: ${status}`);
  }
  
  lines.push('');
  lines.push(`Duration: ${results.durationMs}ms`);
  lines.push('═══════════════════════════════════════════════════════════════');
  
  return lines.join('\n');
}

