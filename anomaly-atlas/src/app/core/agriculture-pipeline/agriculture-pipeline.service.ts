/**
 * Agriculture Pipeline Service
 * 
 * Orchestrates the agriculture anomaly detection pipeline.
 * 
 * LAYER: 5 (Pipeline Orchestration)
 * 
 * Responsibilities:
 * - Initialize pipeline (data source determined by configuration)
 * - Coordinate baseline and detection services
 * - Apply suppression rules (including warm-up suppression)
 * - Provide anomalies to UI layer
 * 
 * DATA SOURCE AGNOSTIC:
 * - Pipeline does not know if data is mock or live
 * - Data source is selected via AGRICULTURE_DATA_MODE configuration
 * - VegetationDataSource handles the switching
 * - No logic branching based on source in this file
 * 
 * SUPPRESSION PHILOSOPHY:
 * - Silence is preferred over marginal signals
 * - Warm-up period: suppress ALL anomalies until 2 seasonal cycles
 * - If agriculture becomes louder than shipping, suppress more
 * 
 * CONTRACT: UI only calls getAnomalies() and getPipelineStatus().
 */

import { Injectable, inject } from '@angular/core';
import {
  CropStressAnomaly,
  AgriculturePipelineStatus,
  VegetationSnapshot,
} from './agriculture-contracts';
import { DataStatus } from '../ais-pipeline/ais-contracts';
import { SeasonalBaselineService } from './seasonal-baseline.service';
import { CropStressDetectorService } from './crop-stress-detector.service';
import { VegetationDataSource } from './vegetation-data-source';
import { AGRICULTURE_REGIONS } from './regions';
import { AGRICULTURE_DATA_MODE, WARMUP_CONFIG } from './agriculture-config';

// ============================================================================
// SUPPRESSION CONFIGURATION
// ============================================================================

interface AgricultureSuppressionConfig {
  /** Minimum weeks of stable baseline required */
  minBaselineWeeks: number;
  
  /** Suppress during non-growing season */
  requireGrowingSeason: boolean;
  
  /** Maximum cloud cover for reliable observation */
  maxCloudCover: number;
  
  /** Minimum observation count for reliable snapshot */
  minObservationCount: number;
  
  /** Suppress if coefficient of variation too high */
  maxCoefficientOfVariation: number;
}

const DEFAULT_SUPPRESSION_CONFIG: AgricultureSuppressionConfig = {
  minBaselineWeeks: 40, // At least 40/52 weeks with stable baselines
  requireGrowingSeason: true,
  maxCloudCover: 30,
  minObservationCount: 3,
  maxCoefficientOfVariation: 0.3,
};

// ============================================================================
// SUPPRESSION LOG
// ============================================================================

interface SuppressionLogEntry {
  regionId: string;
  reasons: string[];
  timestamp: string;
}

// ============================================================================
// PIPELINE SERVICE
// ============================================================================

@Injectable({
  providedIn: 'root'
})
export class AgriculturePipelineService {
  
  private dataSource = inject(VegetationDataSource);
  private baseline = inject(SeasonalBaselineService);
  private detector = inject(CropStressDetectorService);
  
  private config = DEFAULT_SUPPRESSION_CONFIG;
  
  private historicalSnapshots: VegetationSnapshot[] = [];
  private observationSnapshots: VegetationSnapshot[] = [];
  private detectedAnomalies: CropStressAnomaly[] = [];
  private surfacedAnomalies: CropStressAnomaly[] = [];
  
  private suppressionLog: SuppressionLogEntry[] = [];
  
  private initialized = false;
  private lastUpdated = '';
  
  /**
   * Initialize the pipeline.
   * 
   * Data source is determined by AGRICULTURE_DATA_MODE configuration.
   * This method does not know or care if data is mock or live.
   */
  async initialize(): Promise<void> {
    if (this.initialized) {
      return;
    }
    
    console.log(`[AgriculturePipeline] Initializing (mode: ${AGRICULTURE_DATA_MODE})`);
    
    // Step 1: Load historical data for baseline construction
    // VegetationDataSource handles mock vs live internally
    this.historicalSnapshots = await this.dataSource.loadHistoricalData(2018, 2023);
    console.log(`[AgriculturePipeline] Loaded ${this.historicalSnapshots.length} historical snapshots`);
    
    // Step 2: Build seasonal baselines
    this.baseline.buildBaselines(this.historicalSnapshots);
    console.log('[AgriculturePipeline] Built seasonal baselines');
    
    // Step 3: Load observation data
    // For mock: includes stress injection for testing
    // For live: fetches current satellite observations
    this.observationSnapshots = await this.dataSource.loadObservationData(
      2024,
      18, // Start at week 18 (early May)
      12, // 12 weeks of observation
      {
        regionId: 'us-corn-belt',
        startWeek: 24,
        magnitude: -0.15, // Moderate NDVI decline (mock only)
        duration: 8,
      }
    );
    console.log(`[AgriculturePipeline] Loaded ${this.observationSnapshots.length} observation snapshots`);
    
    // Step 4: Detect anomalies
    const dataStatus = this.dataSource.getDataStatus();
    this.detectedAnomalies = this.detector.detect(this.observationSnapshots, dataStatus);
    console.log(`[AgriculturePipeline] Detected ${this.detectedAnomalies.length} raw anomalies`);
    
    // Step 5: Apply suppression (including warm-up suppression)
    this.surfacedAnomalies = this.applySuppression(this.detectedAnomalies);
    console.log(`[AgriculturePipeline] Surfaced ${this.surfacedAnomalies.length} anomalies after suppression`);
    
    this.initialized = true;
    this.lastUpdated = new Date().toISOString();
    
    console.log('[AgriculturePipeline] Initialization complete');
  }
  
  /**
   * Initialize with mock data (legacy method for backwards compatibility).
   */
  initializeWithMockData(): void {
    // Synchronous wrapper - initialize() is async but mock data is synchronous
    this.initialize();
  }
  
  /**
   * Apply suppression rules to detected anomalies.
   * 
   * SUPPRESSION RULES (in order of priority):
   * 0. Warm-up period - suppress ALL until 2 seasonal cycles complete
   * 1. Insufficient baseline coverage
   * 2. Incomplete narrative structure
   */
  private applySuppression(anomalies: CropStressAnomaly[]): CropStressAnomaly[] {
    // WARM-UP SUPPRESSION: If not complete, suppress everything silently
    if (!this.dataSource.isWarmUpComplete()) {
      for (const anomaly of anomalies) {
        this.suppressionLog.push({
          regionId: anomaly.regionId,
          reasons: ['Warm-up period in progress'],
          timestamp: new Date().toISOString(),
        });
      }
      // Complete silence during warm-up. No UI indicator.
      return [];
    }
    
    const surfaced: CropStressAnomaly[] = [];
    
    for (const anomaly of anomalies) {
      const reasons = this.evaluateSuppression(anomaly);
      
      if (reasons.length > 0) {
        // Suppress
        this.suppressionLog.push({
          regionId: anomaly.regionId,
          reasons,
          timestamp: new Date().toISOString(),
        });
      } else {
        // Surface
        surfaced.push(anomaly);
      }
    }
    
    return surfaced;
  }
  
  /**
   * Evaluate suppression rules for a single anomaly.
   * Returns array of suppression reasons (empty = no suppression).
   */
  private evaluateSuppression(anomaly: CropStressAnomaly): string[] {
    const reasons: string[] = [];
    
    // Rule 1: Insufficient baseline coverage
    const stableCount = this.baseline.getStableBaselineCount(anomaly.regionId);
    if (stableCount < this.config.minBaselineWeeks) {
      reasons.push(`Insufficient baseline: ${stableCount}/${this.config.minBaselineWeeks} stable weeks`);
    }
    
    // Rule 2: Check narrative quality (must have all 4 parts)
    const narrativeParts = anomaly.narrative.split('\n');
    if (narrativeParts.length < 4) {
      reasons.push('Incomplete narrative structure');
    }
    
    return reasons;
  }
  
  /**
   * Get surfaced anomalies.
   */
  getAnomalies(): CropStressAnomaly[] {
    if (!this.initialized) {
      this.initializeWithMockData();
    }
    return [...this.surfacedAnomalies];
  }
  
  /**
   * Get pipeline status.
   */
  getPipelineStatus(): AgriculturePipelineStatus {
    const regionsWithBaselines = AGRICULTURE_REGIONS.filter(r => 
      this.baseline.getStableBaselineCount(r.id) > 0
    ).length;
    
    const regionsWithObservations = new Set(
      this.observationSnapshots.map(s => s.regionId)
    ).size;
    
    const regionsReady = AGRICULTURE_REGIONS.filter(r => {
      const hasBaseline = this.baseline.getStableBaselineCount(r.id) >= this.config.minBaselineWeeks;
      const hasObs = this.observationSnapshots.some(s => s.regionId === r.id);
      return hasBaseline && hasObs;
    }).length;
    
    const warmUpProgress = this.dataSource.getWarmUpProgress();
    
    return {
      regionsWithBaselines,
      regionsWithObservations,
      regionsReady,
      totalRegions: AGRICULTURE_REGIONS.length,
      dataStatus: this.dataSource.getDataStatus(),
      lastUpdated: this.lastUpdated,
      liveMode: AGRICULTURE_DATA_MODE === 'LIVE',
      warmUpActive: !this.dataSource.isWarmUpComplete(),
      warmUpWeeksLoaded: warmUpProgress.weeksLoaded,
      warmUpWeeksRequired: warmUpProgress.weeksRequired,
    };
  }
  
  /**
   * Get suppression statistics.
   */
  getSuppressionStats(): { total: number; suppressed: number; surfaced: number } {
    return {
      total: this.detectedAnomalies.length,
      suppressed: this.detectedAnomalies.length - this.surfacedAnomalies.length,
      surfaced: this.surfacedAnomalies.length,
    };
  }
  
  /**
   * Get suppression log (for auditing).
   */
  getSuppressionLog(): ReadonlyArray<SuppressionLogEntry> {
    return [...this.suppressionLog];
  }
  
  /**
   * Check if initialized.
   */
  isInitialized(): boolean {
    return this.initialized;
  }
  
  /**
   * Get current data mode.
   */
  getDataMode(): 'MOCK' | 'LIVE' {
    return AGRICULTURE_DATA_MODE;
  }
  
  /**
   * Reset pipeline.
   */
  reset(): void {
    this.baseline.reset();
    this.detector.reset();
    this.dataSource.reset();
    this.historicalSnapshots = [];
    this.observationSnapshots = [];
    this.detectedAnomalies = [];
    this.surfacedAnomalies = [];
    this.suppressionLog = [];
    this.initialized = false;
    this.lastUpdated = '';
  }
}
