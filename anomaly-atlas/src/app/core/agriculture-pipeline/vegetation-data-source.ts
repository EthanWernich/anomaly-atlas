/**
 * Vegetation Data Source
 * 
 * Unified data source that provides VegetationSnapshots regardless of origin.
 * 
 * SWITCHING: Uses AGRICULTURE_DATA_MODE from agriculture-config.ts.
 * No logic branching downstream. All services receive identical shapes.
 * 
 * CONTRACT: This is the ONLY layer that knows about mock vs live.
 * Downstream services (baseline, detection, suppression) are source-agnostic.
 */

import { Injectable, inject } from '@angular/core';
import { VegetationSnapshot, SatelliteObservation } from './agriculture-contracts';
import { DataStatus } from '../ais-pipeline/ais-contracts';
import { VegetationAggregationService } from './vegetation-aggregation.service';
import { LiveVegetationLoader } from './live-vegetation-loader';
import { AGRICULTURE_REGIONS } from './regions';
import {
  AGRICULTURE_DATA_MODE,
  WARMUP_CONFIG,
  isLiveDataConfigured,
} from './agriculture-config';
import {
  generateHistoricalVegetationData,
  generateObservationVegetationData,
} from './mock-vegetation-data';

// ============================================================================
// WARM-UP STATE
// ============================================================================

interface WarmUpState {
  /** Whether warm-up is in progress */
  active: boolean;
  
  /** Weeks of data loaded per region */
  weeksLoaded: Map<string, number>;
  
  /** Whether warm-up is complete (all regions have enough data) */
  complete: boolean;
}

// ============================================================================
// VEGETATION DATA SOURCE
// ============================================================================

@Injectable({
  providedIn: 'root'
})
export class VegetationDataSource {
  
  private aggregation = inject(VegetationAggregationService);
  private liveLoader = inject(LiveVegetationLoader);
  
  private warmUpState: WarmUpState = {
    active: false,
    weeksLoaded: new Map(),
    complete: false,
  };
  
  private cachedHistoricalSnapshots: VegetationSnapshot[] = [];
  private cachedObservationSnapshots: VegetationSnapshot[] = [];
  
  /**
   * Get the current data mode.
   */
  getDataMode(): 'MOCK' | 'LIVE' {
    return AGRICULTURE_DATA_MODE;
  }
  
  /**
   * Get data status based on current mode.
   */
  getDataStatus(): DataStatus {
    return AGRICULTURE_DATA_MODE === 'LIVE' ? 'observed' : 'simulated';
  }
  
  /**
   * Check if warm-up is complete.
   * 
   * RULE: No anomalies may surface until this returns true.
   */
  isWarmUpComplete(): boolean {
    if (AGRICULTURE_DATA_MODE === 'MOCK') {
      // Mock data is pre-warmed
      return true;
    }
    
    return this.warmUpState.complete;
  }
  
  /**
   * Get warm-up progress.
   */
  getWarmUpProgress(): { weeksLoaded: number; weeksRequired: number; complete: boolean } {
    if (AGRICULTURE_DATA_MODE === 'MOCK') {
      const required = WARMUP_CONFIG.totalWeeksRequired;
      return { weeksLoaded: required, weeksRequired: required, complete: true };
    }
    
    const totalLoaded = Array.from(this.warmUpState.weeksLoaded.values())
      .reduce((sum, weeks) => sum + weeks, 0);
    const avgLoaded = totalLoaded / AGRICULTURE_REGIONS.length;
    
    return {
      weeksLoaded: Math.floor(avgLoaded),
      weeksRequired: WARMUP_CONFIG.totalWeeksRequired,
      complete: this.warmUpState.complete,
    };
  }
  
  /**
   * Load historical vegetation data for baseline construction.
   * 
   * @param startYear First year
   * @param endYear Last year
   * @returns Array of VegetationSnapshots
   */
  async loadHistoricalData(
    startYear: number,
    endYear: number
  ): Promise<VegetationSnapshot[]> {
    if (AGRICULTURE_DATA_MODE === 'MOCK') {
      return this.loadHistoricalFromMock(startYear, endYear);
    } else {
      return this.loadHistoricalFromLive(startYear, endYear);
    }
  }
  
  /**
   * Load observation data for anomaly detection.
   * 
   * @param year Observation year
   * @param startWeek Starting week
   * @param numWeeks Number of weeks
   * @param stressConfig Optional stress injection (mock only)
   * @returns Array of VegetationSnapshots
   */
  async loadObservationData(
    year: number,
    startWeek: number,
    numWeeks: number,
    stressConfig?: {
      regionId: string;
      startWeek: number;
      magnitude: number;
      duration: number;
    }
  ): Promise<VegetationSnapshot[]> {
    if (AGRICULTURE_DATA_MODE === 'MOCK') {
      return this.loadObservationFromMock(year, startWeek, numWeeks, stressConfig);
    } else {
      return this.loadObservationFromLive(year, startWeek, numWeeks);
    }
  }
  
  /**
   * Load a single snapshot for a region and time window.
   * 
   * @param regionId Region identifier
   * @param timeWindow ISO week (e.g., "2024-W18")
   * @returns VegetationSnapshot or null
   */
  async loadSnapshot(
    regionId: string,
    timeWindow: string
  ): Promise<VegetationSnapshot | null> {
    if (AGRICULTURE_DATA_MODE === 'MOCK') {
      // For mock, return from cached observations or generate
      const cached = this.cachedObservationSnapshots.find(
        s => s.regionId === regionId && s.timeWindow === timeWindow
      );
      return cached || null;
    } else {
      return this.liveLoader.loadSnapshot(regionId, timeWindow);
    }
  }
  
  // ==========================================================================
  // MOCK DATA LOADING
  // ==========================================================================
  
  private loadHistoricalFromMock(
    startYear: number,
    endYear: number
  ): VegetationSnapshot[] {
    console.log(`[VegetationDataSource] Loading mock historical data ${startYear}-${endYear}`);
    
    // Generate raw satellite observations
    const rawObservations = generateHistoricalVegetationData(startYear, endYear, 42);
    
    // Aggregate to snapshots
    const snapshots = this.aggregation.aggregate(rawObservations, 'simulated');
    
    // Cache for later use
    this.cachedHistoricalSnapshots = snapshots;
    
    console.log(`[VegetationDataSource] Generated ${snapshots.length} historical snapshots`);
    return snapshots;
  }
  
  private loadObservationFromMock(
    year: number,
    startWeek: number,
    numWeeks: number,
    stressConfig?: {
      regionId: string;
      startWeek: number;
      magnitude: number;
      duration: number;
    }
  ): VegetationSnapshot[] {
    console.log(`[VegetationDataSource] Loading mock observation data ${year} W${startWeek}-W${startWeek + numWeeks - 1}`);
    
    // Generate raw satellite observations with optional stress
    const rawObservations = generateObservationVegetationData(
      year,
      startWeek,
      numWeeks,
      stressConfig,
      12345
    );
    
    // Aggregate to snapshots
    const snapshots = this.aggregation.aggregate(rawObservations, 'simulated');
    
    // Cache for later use
    this.cachedObservationSnapshots = snapshots;
    
    console.log(`[VegetationDataSource] Generated ${snapshots.length} observation snapshots`);
    return snapshots;
  }
  
  // ==========================================================================
  // LIVE DATA LOADING
  // ==========================================================================
  
  private async loadHistoricalFromLive(
    startYear: number,
    endYear: number
  ): Promise<VegetationSnapshot[]> {
    console.log(`[VegetationDataSource] Loading live historical data ${startYear}-${endYear}`);
    
    if (!isLiveDataConfigured()) {
      console.warn('[VegetationDataSource] Live data not configured, falling back to mock');
      return this.loadHistoricalFromMock(startYear, endYear);
    }
    
    // Start warm-up
    this.warmUpState.active = true;
    this.warmUpState.complete = false;
    
    const allSnapshots: VegetationSnapshot[] = [];
    
    for (const region of AGRICULTURE_REGIONS) {
      console.log(`[VegetationDataSource] Loading historical data for ${region.id}`);
      
      const regionSnapshots = await this.liveLoader.loadHistoricalSnapshots(
        region.id,
        startYear,
        endYear
      );
      
      allSnapshots.push(...regionSnapshots);
      
      // Track warm-up progress
      this.warmUpState.weeksLoaded.set(region.id, regionSnapshots.length);
      
      // Check if this region has enough data
      const hasEnough = regionSnapshots.length >= WARMUP_CONFIG.totalWeeksRequired;
      console.log(`[VegetationDataSource] ${region.id}: ${regionSnapshots.length} weeks (${hasEnough ? 'ready' : 'warming up'})`);
    }
    
    // Check if all regions are warmed up
    const allWarmedUp = AGRICULTURE_REGIONS.every(region => {
      const weeks = this.warmUpState.weeksLoaded.get(region.id) || 0;
      return weeks >= WARMUP_CONFIG.totalWeeksRequired;
    });
    
    this.warmUpState.complete = allWarmedUp;
    this.warmUpState.active = !allWarmedUp;
    
    console.log(`[VegetationDataSource] Warm-up ${allWarmedUp ? 'complete' : 'in progress'}`);
    
    // Cache snapshots
    this.cachedHistoricalSnapshots = allSnapshots;
    
    return allSnapshots;
  }
  
  private async loadObservationFromLive(
    year: number,
    startWeek: number,
    numWeeks: number
  ): Promise<VegetationSnapshot[]> {
    console.log(`[VegetationDataSource] Loading live observation data ${year} W${startWeek}-W${startWeek + numWeeks - 1}`);
    
    if (!isLiveDataConfigured()) {
      console.warn('[VegetationDataSource] Live data not configured, falling back to mock');
      return this.loadObservationFromMock(year, startWeek, numWeeks);
    }
    
    const allSnapshots: VegetationSnapshot[] = [];
    
    for (const region of AGRICULTURE_REGIONS) {
      for (let week = startWeek; week < startWeek + numWeeks; week++) {
        const timeWindow = `${year}-W${week.toString().padStart(2, '0')}`;
        const snapshot = await this.liveLoader.loadSnapshot(region.id, timeWindow);
        
        if (snapshot) {
          allSnapshots.push(snapshot);
        }
      }
    }
    
    // Cache snapshots
    this.cachedObservationSnapshots = allSnapshots;
    
    return allSnapshots;
  }
  
  /**
   * Reset cached data.
   */
  reset(): void {
    this.cachedHistoricalSnapshots = [];
    this.cachedObservationSnapshots = [];
    this.warmUpState = {
      active: false,
      weeksLoaded: new Map(),
      complete: false,
    };
  }
}

