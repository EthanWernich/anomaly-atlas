/**
 * Port Dwell Pipeline Service
 * 
 * LAYER: 4 (Orchestration)
 * 
 * Coordinates port dwell time anomaly detection:
 * 1. Aggregation (positions → PortDwellSnapshots)
 * 2. Baseline (historical snapshots → PortDwellBaselines)
 * 3. Detection (baselines + observations → TypedComputedAnomaly)
 * 
 * SILENCE IS A FIRST-CLASS OUTPUT.
 * 
 * This pipeline follows the same discipline as route drift:
 * - Persistence required
 * - Suppression rules apply
 * - Zero anomalies is valid
 * 
 * LAYER ISOLATION: This service is independent of route drift detection.
 * Multi-signal interaction is handled at the UI layer, not here.
 */

import { Injectable, inject } from '@angular/core';
import {
  PortDwellSnapshot,
  PortDwellBaseline,
  TypedComputedAnomaly,
  DataStatus,
} from './ais-contracts';
import { PortDwellAggregationService } from './port-dwell-aggregation.service';
import { PortDwellBaselineService } from './port-dwell-baseline.service';
import { PortDwellDetectorService } from './port-dwell-detector.service';
import { getAllPortIds, getPortById } from './ports';
import {
  generateHistoricalDwellSnapshots,
  generateObservationDwellSnapshots,
} from './mock-port-dwell-data';
import {
  shouldSurfaceAnomaly,
  SuppressionContext,
  SuppressionAuditLog,
  DEFAULT_SUPPRESSION_CONFIG,
} from './suppression';

@Injectable({
  providedIn: 'root'
})
export class PortDwellPipelineService {
  private aggregation = inject(PortDwellAggregationService);
  private baselineBuilder = inject(PortDwellBaselineService);
  private detector = inject(PortDwellDetectorService);
  
  private observationSnapshots: PortDwellSnapshot[] = [];
  private computedAnomalies: TypedComputedAnomaly[] = [];
  private surfacedAnomalies: TypedComputedAnomaly[] = [];
  private initialized = false;
  private lastUpdated: string = '';
  private dataStatus: DataStatus = 'simulated';
  
  // Suppression audit log (internal only)
  private suppressionLog = new SuppressionAuditLog();
  
  // Port age tracking (same as route drift)
  private readonly portAges: Record<string, number> = {
    'rotterdam': 260,
    'singapore': 260,
    'shanghai': 260,
    'los-angeles': 260,
    'busan': 260,
    'jebel-ali': 260,
    'hong-kong': 260,
    'antwerp': 260,
  };
  
  /**
   * Initialize pipeline with mock data.
   */
  initializeWithMockData(): void {
    if (this.initialized) return;
    
    // Generate historical dwell snapshots (2 years)
    const historicalSnapshots = generateHistoricalDwellSnapshots(
      '2024-01-01',
      '2025-12-31',
      'simulated'
    );
    
    // Generate observation dwell snapshots (last 10 weeks)
    // Include a subtle disruption at Los Angeles to demonstrate detection
    const observationSnapshots = generateObservationDwellSnapshots(
      '2026-01-01',
      '2026-02-28',
      ['los-angeles'],           // Disrupted port
      ['2026-W04', '2026-W05', '2026-W06', '2026-W07'], // Disruption weeks
      1.6,                       // 60% dwell time increase
      'simulated'
    );
    
    // Process through pipeline
    this.processHistoricalData(historicalSnapshots);
    this.processObservationData(observationSnapshots);
    
    this.initialized = true;
    this.lastUpdated = new Date().toISOString();
  }
  
  /**
   * Process historical snapshots into baselines.
   */
  private processHistoricalData(snapshots: PortDwellSnapshot[]): void {
    // Build baselines (minimum 12 windows, same as route drift)
    this.baselineBuilder.buildAllBaselines(snapshots, 12);
  }
  
  /**
   * Process observation snapshots through detection and suppression.
   */
  private processObservationData(snapshots: PortDwellSnapshot[]): void {
    this.observationSnapshots = snapshots;
    
    // Detect anomalies
    this.computedAnomalies = this.detector.detectAnomalies(snapshots);
    
    // Apply suppression
    this.surfacedAnomalies = this.applySuppression(this.computedAnomalies);
  }
  
  /**
   * Apply suppression rules.
   * 
   * Reuses the same suppression logic as route drift.
   */
  private applySuppression(anomalies: TypedComputedAnomaly[]): TypedComputedAnomaly[] {
    const surfaced: TypedComputedAnomaly[] = [];
    const currentWeek = this.getCurrentWeekNumber();
    
    for (const anomaly of anomalies) {
      const context = this.buildSuppressionContext(anomaly, surfaced, currentWeek);
      const result = shouldSurfaceAnomaly(anomaly, context, DEFAULT_SUPPRESSION_CONFIG);
      
      if (result.shouldSurface) {
        surfaced.push(anomaly);
      } else {
        this.suppressionLog.record(anomaly.corridorId, result.reasons);
      }
    }
    
    return surfaced;
  }
  
  /**
   * Build suppression context.
   */
  private buildSuppressionContext(
    anomaly: TypedComputedAnomaly,
    alreadySurfaced: TypedComputedAnomaly[],
    currentWeek: number
  ): SuppressionContext {
    const baseline = this.baselineBuilder.getBaseline(anomaly.corridorId);
    const portSnapshots = this.observationSnapshots.filter(
      s => s.portId === anomaly.corridorId
    );
    
    // Convert port baseline to route baseline shape for suppression compatibility
    const routeBaseline = baseline ? {
      corridorId: baseline.portId,
      baselineWindow: baseline.baselineWindow,
      windowStart: baseline.windowStart,
      windowEnd: baseline.windowEnd,
      windowCount: baseline.windowCount,
      distribution: {},  // Not used for port dwell
      meanTotalTransits: baseline.baselineMedianEventCount,
      stdTotalTransits: baseline.baselineIQREventCount,
      dataStatus: baseline.dataStatus,
    } : null;
    
    // Convert port snapshots to route snapshot shape
    const routeSnapshots = portSnapshots.map(s => ({
      corridorId: s.portId,
      timeWindow: s.timeWindow,
      gridCellCounts: {},
      totalTransits: s.eventCount,
      capturedAt: s.capturedAt,
      dataStatus: s.dataStatus,
    }));
    
    return {
      baseline: routeBaseline,
      recentSnapshots: routeSnapshots,
      corridorAgeWeeks: this.portAges[anomaly.corridorId] ?? 0,
      consecutiveWindows: 3, // From detector
      otherAnomalies: alreadySurfaced,
      currentWeek,
      historicalSeasonalPattern: undefined,
    };
  }
  
  private getCurrentWeekNumber(): number {
    const now = new Date();
    const start = new Date(now.getFullYear(), 0, 1);
    const diff = now.getTime() - start.getTime();
    const oneWeek = 604800000;
    return Math.ceil(diff / oneWeek);
  }
  
  // =========================================================================
  // PUBLIC API
  // =========================================================================
  
  /**
   * Get surfaced port dwell anomalies.
   * 
   * Zero anomalies is a valid and expected state.
   */
  getAnomalies(): TypedComputedAnomaly[] {
    if (!this.initialized) {
      this.initializeWithMockData();
    }
    return this.surfacedAnomalies;
  }
  
  /**
   * Get pipeline status.
   */
  getPipelineStatus() {
    const baselines = this.baselineBuilder.getAllBaselines();
    const portsWithObs = [...new Set(this.observationSnapshots.map(s => s.portId))];
    const ready = Array.from(baselines.keys()).filter(id => portsWithObs.includes(id));
    
    return {
      portsWithBaseline: baselines.size,
      portsWithObservations: portsWithObs.length,
      portsReady: ready.length,
      totalPorts: getAllPortIds().length,
      dataStatus: this.dataStatus,
      lastUpdated: this.lastUpdated,
    };
  }
  
  /**
   * Get suppression stats (internal debugging).
   */
  getSuppressionStats() {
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
   * Reset pipeline state.
   */
  reset(): void {
    this.baselineBuilder.reset();
    this.detector.reset();
    this.suppressionLog.clear();
    this.observationSnapshots = [];
    this.computedAnomalies = [];
    this.surfacedAnomalies = [];
    this.initialized = false;
    this.lastUpdated = '';
  }
  
  isInitialized(): boolean {
    return this.initialized;
  }
}

