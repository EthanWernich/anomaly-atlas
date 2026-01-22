/**
 * Real AIS Pipeline Service
 * 
 * Extends the base pipeline to support real AIS data ingestion.
 * 
 * KEY PRINCIPLE: Downstream behavior is IDENTICAL to mock data.
 * If anomaly logic or UI behavior changes, this integration has failed.
 * 
 * ARCHITECTURE:
 * 1. RealAISLoader parses CSV/JSON files
 * 2. AISIngestionService validates and normalizes
 * 3. AISAggregationService aggregates into snapshots
 * 4. BaselineBuilderService builds baselines from historical snapshots
 * 5. AISPipelineService detects anomalies and applies suppression
 * 
 * All downstream layers (3-5) remain UNTOUCHED.
 * Only the data source changes.
 */

import { Injectable, inject } from '@angular/core';
import { AISPosition, RouteSnapshot, DataStatus } from './ais-contracts';
import { AISIngestionService } from './ingestion.service';
import { AISAggregationService } from './aggregation.service';
import { BaselineBuilderService } from './baseline.service';
import { AISPipelineService } from './pipeline.service';
import { RealAISLoader, LoadResult, AISFieldMapping, AIS_HUB_FIELD_MAPPING } from './real-ais-loader';
import { pipelineLogger } from './pipeline-logger';

// ============================================================================
// BACKFILL CONFIGURATION
// ============================================================================

/**
 * Configuration for historical data backfill.
 */
export interface BackfillConfig {
  /** Minimum baseline windows required before anomaly detection starts */
  minBaselineWindows: number;
  
  /** Time unit for aggregation */
  aggregationUnit: 'daily' | 'weekly';
  
  /** Whether to sort data chronologically before processing */
  sortChronologically: boolean;
}

/**
 * Default backfill configuration.
 * Biased toward silence during warmup.
 */
export const DEFAULT_BACKFILL_CONFIG: BackfillConfig = {
  minBaselineWindows: 26, // 6 months minimum
  aggregationUnit: 'weekly',
  sortChronologically: true,
};

// ============================================================================
// INGESTION STATISTICS
// ============================================================================

/**
 * Statistics from an ingestion run.
 * For internal monitoring only - never surface to UI.
 */
export interface IngestionStats {
  /** Total records loaded from files */
  recordsLoaded: number;
  
  /** Records that passed parsing */
  recordsParsed: number;
  
  /** Records that passed validation */
  recordsValidated: number;
  
  /** Records discarded during parsing */
  parseFailures: number;
  
  /** Records discarded during validation */
  validationFailures: number;
  
  /** Snapshots created */
  snapshotsCreated: number;
  
  /** Data status applied */
  dataStatus: DataStatus;
  
  /** Duration of ingestion (ms) */
  durationMs: number;
}

// ============================================================================
// REAL AIS PIPELINE SERVICE
// ============================================================================

/**
 * Real AIS Pipeline Service.
 * 
 * Provides methods to ingest real AIS data while preserving
 * all downstream pipeline behavior.
 */
@Injectable({
  providedIn: 'root'
})
export class RealAISPipelineService {
  private ingestion = inject(AISIngestionService);
  private aggregation = inject(AISAggregationService);
  private baselineBuilder = inject(BaselineBuilderService);
  private basePipeline = inject(AISPipelineService);
  
  private loader: RealAISLoader;
  private historicalSnapshots: RouteSnapshot[] = [];
  private observationSnapshots: RouteSnapshot[] = [];
  private isWarmupComplete: boolean = false;
  private lastIngestionStats: IngestionStats | null = null;

  constructor() {
    this.loader = new RealAISLoader(AIS_HUB_FIELD_MAPPING);
  }

  /**
   * Configure field mapping for the AIS data source.
   */
  setFieldMapping(mapping: AISFieldMapping): void {
    this.loader.setFieldMapping(mapping);
  }

  // ============================================================================
  // HISTORICAL DATA INGESTION (Baseline Building)
  // ============================================================================

  /**
   * Ingest historical AIS data from CSV content.
   * 
   * This builds the baseline. Must be called BEFORE observation ingestion.
   * Data is processed in chronological order for deterministic baselines.
   * 
   * SILENCE RULE: Until minimum baseline windows are met, no anomalies surface.
   * 
   * @param csvContent Raw CSV content
   * @param config Backfill configuration
   */
  ingestHistoricalCSV(
    csvContent: string,
    config: BackfillConfig = DEFAULT_BACKFILL_CONFIG
  ): IngestionStats {
    const startTime = Date.now();
    
    // Step 1: Parse CSV
    const loadResult = this.loader.parseCSV(csvContent);
    pipelineLogger.logIngestionBatch(
      loadResult.totalRows,
      loadResult.parsedRows,
      loadResult.failedRows,
      'real'
    );

    // Step 2: Process through pipeline
    const stats = this.processHistoricalData(loadResult, config, startTime);
    
    return stats;
  }

  /**
   * Ingest historical AIS data from JSON content.
   */
  ingestHistoricalJSON(
    jsonContent: string,
    config: BackfillConfig = DEFAULT_BACKFILL_CONFIG
  ): IngestionStats {
    const startTime = Date.now();
    
    const loadResult = this.loader.parseJSON(jsonContent);
    pipelineLogger.logIngestionBatch(
      loadResult.totalRows,
      loadResult.parsedRows,
      loadResult.failedRows,
      'real'
    );

    return this.processHistoricalData(loadResult, config, startTime);
  }

  /**
   * Ingest historical AIS data from pre-parsed records.
   */
  ingestHistoricalRecords(
    records: unknown[],
    config: BackfillConfig = DEFAULT_BACKFILL_CONFIG
  ): IngestionStats {
    const startTime = Date.now();
    
    const loadResult = this.loader.parseRecords(records);
    pipelineLogger.logIngestionBatch(
      loadResult.totalRows,
      loadResult.parsedRows,
      loadResult.failedRows,
      'real'
    );

    return this.processHistoricalData(loadResult, config, startTime);
  }

  /**
   * Process historical data through the pipeline.
   */
  private processHistoricalData(
    loadResult: LoadResult,
    config: BackfillConfig,
    startTime: number
  ): IngestionStats {
    // Set data status to 'observed' for real data
    this.ingestion.setDataStatus('observed');

    // Step 2: Sort chronologically if configured
    let positions = loadResult.positions;
    if (config.sortChronologically) {
      positions = this.sortByTimestamp(positions);
    }

    // Step 3: Validate through ingestion layer (may discard more records)
    const validPositions = this.ingestion.ingest(positions);
    const validationFailures = positions.length - validPositions.length;

    pipelineLogger.logIngestionDiscards(
      loadResult.failedRows + validationFailures,
      loadResult.errors.slice(0, 5)
    );

    // Step 4: Aggregate into snapshots
    const newSnapshots = this.aggregation.aggregate(
      validPositions,
      config.aggregationUnit
    );

    // Step 5: Add to historical snapshots
    this.historicalSnapshots = this.mergeSnapshots(
      this.historicalSnapshots,
      newSnapshots
    );

    // Step 6: Build baselines from all historical data
    this.baselineBuilder.reset();
    this.baselineBuilder.buildAllBaselines(
      this.historicalSnapshots,
      config.minBaselineWindows
    );

    // Log baseline status
    const baselines = this.baselineBuilder.getAllBaselines();
    for (const [corridorId, baseline] of baselines.entries()) {
      pipelineLogger.logBaselineBuilt(
        corridorId,
        baseline.windowCount,
        baseline.windowStart,
        baseline.windowEnd
      );
    }

    // Check warmup status
    this.checkWarmupStatus(config.minBaselineWindows);

    const durationMs = Date.now() - startTime;

    const stats: IngestionStats = {
      recordsLoaded: loadResult.totalRows,
      recordsParsed: loadResult.parsedRows,
      recordsValidated: validPositions.length,
      parseFailures: loadResult.failedRows,
      validationFailures,
      snapshotsCreated: newSnapshots.length,
      dataStatus: 'observed',
      durationMs,
    };

    this.lastIngestionStats = stats;
    return stats;
  }

  // ============================================================================
  // OBSERVATION DATA INGESTION (Anomaly Detection)
  // ============================================================================

  /**
   * Ingest observation AIS data from CSV content.
   * 
   * This triggers anomaly detection against the built baseline.
   * MUST be called AFTER historical ingestion.
   * 
   * SILENCE RULE: If warmup is not complete, no anomalies surface.
   */
  ingestObservationCSV(csvContent: string): IngestionStats {
    const startTime = Date.now();
    
    const loadResult = this.loader.parseCSV(csvContent);
    pipelineLogger.logIngestionBatch(
      loadResult.totalRows,
      loadResult.parsedRows,
      loadResult.failedRows,
      'real'
    );

    return this.processObservationData(loadResult, startTime);
  }

  /**
   * Ingest observation AIS data from JSON content.
   */
  ingestObservationJSON(jsonContent: string): IngestionStats {
    const startTime = Date.now();
    
    const loadResult = this.loader.parseJSON(jsonContent);
    return this.processObservationData(loadResult, startTime);
  }

  /**
   * Ingest observation AIS data from pre-parsed records.
   */
  ingestObservationRecords(records: unknown[]): IngestionStats {
    const startTime = Date.now();
    
    const loadResult = this.loader.parseRecords(records);
    return this.processObservationData(loadResult, startTime);
  }

  /**
   * Process observation data through the pipeline.
   */
  private processObservationData(
    loadResult: LoadResult,
    startTime: number
  ): IngestionStats {
    // Set data status to 'observed'
    this.ingestion.setDataStatus('observed');

    // Sort by timestamp
    const positions = this.sortByTimestamp(loadResult.positions);

    // Validate
    const validPositions = this.ingestion.ingest(positions);
    const validationFailures = positions.length - validPositions.length;

    // Aggregate
    const newSnapshots = this.aggregation.aggregate(validPositions, 'weekly');

    // Merge with existing observations
    this.observationSnapshots = this.mergeSnapshots(
      this.observationSnapshots,
      newSnapshots
    );

    pipelineLogger.logAggregation(
      newSnapshots.length,
      this.aggregation.getCorridorsFromSnapshots(newSnapshots).length,
      this.aggregation.getTimeWindowsFromSnapshots(newSnapshots).length,
      newSnapshots.reduce((sum, s) => sum + s.totalTransits, 0)
    );

    const durationMs = Date.now() - startTime;

    const stats: IngestionStats = {
      recordsLoaded: loadResult.totalRows,
      recordsParsed: loadResult.parsedRows,
      recordsValidated: validPositions.length,
      parseFailures: loadResult.failedRows,
      validationFailures,
      snapshotsCreated: newSnapshots.length,
      dataStatus: 'observed',
      durationMs,
    };

    this.lastIngestionStats = stats;
    return stats;
  }

  // ============================================================================
  // HELPER METHODS
  // ============================================================================

  /**
   * Sort positions by timestamp (chronological order).
   */
  private sortByTimestamp(positions: AISPosition[]): AISPosition[] {
    return [...positions].sort((a, b) => 
      new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
    );
  }

  /**
   * Merge new snapshots with existing, avoiding duplicates.
   */
  private mergeSnapshots(
    existing: RouteSnapshot[],
    incoming: RouteSnapshot[]
  ): RouteSnapshot[] {
    const merged = new Map<string, RouteSnapshot>();

    // Add existing
    for (const snapshot of existing) {
      const key = `${snapshot.corridorId}|${snapshot.timeWindow}`;
      merged.set(key, snapshot);
    }

    // Add or update with incoming (newer wins)
    for (const snapshot of incoming) {
      const key = `${snapshot.corridorId}|${snapshot.timeWindow}`;
      const existing = merged.get(key);
      
      if (!existing || new Date(snapshot.capturedAt) > new Date(existing.capturedAt)) {
        merged.set(key, snapshot);
      }
    }

    // Return sorted by time window
    return Array.from(merged.values()).sort((a, b) =>
      a.timeWindow.localeCompare(b.timeWindow)
    );
  }

  /**
   * Check if warmup is complete (enough baseline data).
   */
  private checkWarmupStatus(minBaselineWindows: number): void {
    const baselines = this.baselineBuilder.getAllBaselines();
    
    // Warmup is complete if at least one corridor has enough baseline windows
    this.isWarmupComplete = Array.from(baselines.values()).some(
      baseline => baseline.windowCount >= minBaselineWindows
    );

    if (!this.isWarmupComplete) {
      pipelineLogger.info('pipeline', 'Warmup not complete - early silence expected', {
        corridorsWithBaseline: baselines.size,
        minRequiredWindows: minBaselineWindows,
      });
    }
  }

  // ============================================================================
  // PUBLIC API
  // ============================================================================

  /**
   * Get warmup status.
   * If false, no anomalies will be surfaced (expected behavior).
   */
  isWarmupCompleted(): boolean {
    return this.isWarmupComplete;
  }

  /**
   * Get last ingestion statistics.
   */
  getLastIngestionStats(): IngestionStats | null {
    return this.lastIngestionStats;
  }

  /**
   * Get historical snapshot count.
   */
  getHistoricalSnapshotCount(): number {
    return this.historicalSnapshots.length;
  }

  /**
   * Get observation snapshot count.
   */
  getObservationSnapshotCount(): number {
    return this.observationSnapshots.length;
  }

  /**
   * Get all historical snapshots (for debugging).
   */
  getHistoricalSnapshots(): RouteSnapshot[] {
    return [...this.historicalSnapshots];
  }

  /**
   * Get all observation snapshots (for debugging).
   */
  getObservationSnapshots(): RouteSnapshot[] {
    return [...this.observationSnapshots];
  }

  /**
   * Reset real data pipeline state.
   * Does not affect mock data pipeline.
   */
  reset(): void {
    this.historicalSnapshots = [];
    this.observationSnapshots = [];
    this.isWarmupComplete = false;
    this.lastIngestionStats = null;
    this.baselineBuilder.reset();
    this.ingestion.setDataStatus('simulated');
    pipelineLogger.info('pipeline', 'Real AIS pipeline reset');
  }

  /**
   * Get pipeline logger for debugging.
   */
  getLogger() {
    return pipelineLogger;
  }
}

