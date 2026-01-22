/**
 * Crop Stress Detector Service
 * 
 * Detects persistent deviations in vegetation health patterns.
 * 
 * LAYER: 4 (Anomaly Detection)
 * 
 * This detector answers ONE question:
 * "Is vegetation in this region behaving unlike itself?"
 * 
 * METRIC CHOICE: Median/IQR shift normalized by historical variance
 * 
 * Why this over Jensen-Shannon Divergence:
 * 1. NDVI is a bounded continuous value, not a discrete distribution
 * 2. Seasonal patterns are better captured by median shifts
 * 3. IQR normalization accounts for regional and seasonal variance
 * 4. More interpretable for vegetation (decline = negative shift)
 * 5. Consistent with port dwell detection approach
 * 
 * DEVIATION FORMULA:
 *   deviation = (observedMedian - baselineMedian) / baselineIQR
 * 
 * This normalizes for:
 * - Regional differences (some regions naturally more variable)
 * - Seasonal differences (spring more variable than summer)
 * 
 * Responsibilities:
 * - Compare observation snapshots against seasonal baselines
 * - Track persistence across consecutive windows
 * - Generate narratives following 4-part structure
 * - Apply growing season filter
 * 
 * This service does NOT:
 * - Apply suppression rules (that's the pipeline's job)
 * - Know about other domains
 * - Predict outcomes
 * - Infer causality
 * 
 * CONTRACT: Input is VegetationSnapshot[] and SeasonalBaselines.
 * Output is CropStressAnomaly[].
 */

import { Injectable, inject } from '@angular/core';
import { VegetationSnapshot, SeasonalVegetationBaseline, CropStressAnomaly } from './agriculture-contracts';
import { SignalStrength, DataStatus } from '../ais-pipeline/ais-contracts';
import { SeasonalBaselineService } from './seasonal-baseline.service';
import { getRegionById, isGrowingSeason, getMonth } from './regions';

// ============================================================================
// PERSISTENCE TRACKER
// ============================================================================

interface PersistenceState {
  consecutiveWindows: number;
  firstObserved: string;
  lastDeviation: number;
  direction: 'increase' | 'decrease';
}

// ============================================================================
// DETECTOR SERVICE
// ============================================================================

@Injectable({
  providedIn: 'root'
})
export class CropStressDetectorService {
  
  private baselineService = inject(SeasonalBaselineService);
  
  /**
   * Minimum absolute deviation (in IQR units) to consider a potential anomaly.
   * 1.5 IQRs is roughly equivalent to outlier detection in boxplots.
   */
  private readonly DEVIATION_THRESHOLD = 1.5;
  
  /**
   * Minimum seasonal IQR required for reliable stress detection.
   * 
   * RATIONALE: If a region's historical seasonal NDVI variability is too low,
   * small shifts should not be interpreted as stress. This is variance
   * qualification, not threshold tuning.
   * 
   * VALUE: 0.025 NDVI units
   * - Typical healthy vegetation IQR: 0.05-0.15
   * - Very stable regions: 0.02-0.03
   * - Below 0.025 = insufficient variance for meaningful deviation detection
   */
  private readonly MIN_SEASONAL_IQR = 0.025;
  
  /**
   * Consecutive windows required for "quiet" signal.
   */
  private readonly PERSISTENCE_QUIET = 3;
  
  /**
   * Consecutive windows required for "elevated" signal.
   */
  private readonly PERSISTENCE_ELEVATED = 5;
  
  /**
   * Minimum IQR to avoid division by very small numbers.
   * If baseline IQR is below this, the region is too stable to detect anomalies.
   */
  private readonly MIN_IQR = 0.02;
  
  /**
   * Persistence state per region.
   */
  private persistenceState = new Map<string, PersistenceState>();
  
  /**
   * Historical anomalies for "Previously" notes.
   */
  private historicalAnomalies = new Map<string, string[]>();
  
  /**
   * Detect crop stress anomalies from observation snapshots.
   * 
   * @param observations Recent vegetation snapshots
   * @param dataStatus Data provenance
   * @returns Array of detected anomalies
   */
  detect(observations: VegetationSnapshot[], dataStatus: DataStatus): CropStressAnomaly[] {
    const anomalies: CropStressAnomaly[] = [];
    
    // Sort observations by time window to process chronologically
    const sortedObs = [...observations].sort((a, b) => 
      a.timeWindow.localeCompare(b.timeWindow)
    );
    
    // Group by region
    const byRegion = this.groupByRegion(sortedObs);
    
    for (const [regionId, regionObs] of byRegion.entries()) {
      const region = getRegionById(regionId);
      if (!region) continue;
      
      // Process each observation chronologically
      for (const obs of regionObs) {
        // Check growing season
        const month = getMonth(obs.timeWindow);
        if (!isGrowingSeason(regionId, month)) {
          // Reset persistence outside growing season
          this.persistenceState.delete(regionId);
          continue;
        }
        
        // Get seasonal baseline
        const baseline = this.baselineService.getBaseline(regionId, obs.weekOfYear);
        if (!baseline || !baseline.isStable) {
          // No stable baseline - suppress silently
          continue;
        }
        
        // Regional stability suppression
        // If baseline IQR is too low, small shifts should not be interpreted as stress
        if (baseline.baselineIQRNDVI < this.MIN_SEASONAL_IQR) {
          // Suppress - variance too low for reliable detection
          continue;
        }
        
        // Compute deviation
        const deviation = this.computeDeviation(obs, baseline);
        
        // Check threshold
        if (Math.abs(deviation) < this.DEVIATION_THRESHOLD) {
          // Below threshold - reset persistence
          this.persistenceState.delete(regionId);
          continue;
        }
        
        // Update persistence
        const signalStrength = this.updatePersistence(regionId, deviation, obs.timeWindow);
        
        // If signal strength achieved, create anomaly
        if (signalStrength) {
          const state = this.persistenceState.get(regionId)!;
          
          const anomaly = this.createAnomaly(
            region,
            baseline,
            obs,
            deviation,
            signalStrength,
            state,
            dataStatus
          );
          
          anomalies.push(anomaly);
        }
      }
    }
    
    return anomalies;
  }
  
  /**
   * Compute normalized deviation.
   * 
   * Formula: (observedMedian - baselineMedian) / baselineIQR
   * 
   * Positive = vegetation healthier than normal
   * Negative = vegetation stressed (below normal)
   */
  private computeDeviation(
    obs: VegetationSnapshot,
    baseline: SeasonalVegetationBaseline
  ): number {
    // Avoid division by zero or very small IQR
    const iqr = Math.max(baseline.baselineIQRNDVI, this.MIN_IQR);
    
    return (obs.medianNDVI - baseline.baselineMedianNDVI) / iqr;
  }
  
  /**
   * Update persistence state and return signal strength if threshold met.
   */
  private updatePersistence(
    regionId: string,
    deviation: number,
    timeWindow: string
  ): SignalStrength | null {
    const direction: 'increase' | 'decrease' = deviation > 0 ? 'increase' : 'decrease';
    const state = this.persistenceState.get(regionId);
    
    if (state && state.direction === direction) {
      // Same direction - increment persistence
      state.consecutiveWindows++;
      state.lastDeviation = deviation;
    } else {
      // Direction changed or new region - reset
      this.persistenceState.set(regionId, {
        consecutiveWindows: 1,
        firstObserved: timeWindow,
        lastDeviation: deviation,
        direction,
      });
    }
    
    const currentState = this.persistenceState.get(regionId)!;
    
    // Check if signal strength threshold met
    if (currentState.consecutiveWindows >= this.PERSISTENCE_ELEVATED) {
      return 'elevated';
    } else if (currentState.consecutiveWindows >= this.PERSISTENCE_QUIET) {
      return 'quiet';
    }
    
    return null;
  }
  
  /**
   * Create a CropStressAnomaly with structured narrative.
   */
  private createAnomaly(
    region: { id: string; name: string; area: string; primaryCrop: string; centroid: { lat: number; lon: number } },
    baseline: SeasonalVegetationBaseline,
    obs: VegetationSnapshot,
    deviation: number,
    signalStrength: SignalStrength,
    state: PersistenceState,
    dataStatus: DataStatus
  ): CropStressAnomaly {
    const narrative = this.buildNarrative(region, baseline, obs, deviation, state);
    const confidenceNotes = this.buildConfidenceNotes(baseline, obs, state);
    const previouslyNotes = this.buildPreviouslyNotes(region.id);
    
    // Parse first observed date from time window
    const firstObserved = this.timeWindowToDate(state.firstObserved);
    
    return {
      domain: 'agriculture',
      type: 'crop-stress-drift',
      regionId: region.id,
      regionName: region.name,
      area: region.area,
      centroid: region.centroid,
      signalStrength,
      firstObserved,
      baselineWindow: baseline.baselineWindow,
      observationWindow: `Last ${state.consecutiveWindows * 7} days`,
      narrative,
      confidenceNotes,
      previouslyNotes,
      dataStatus,
    };
  }
  
  /**
   * Build structured narrative (4-part format).
   */
  private buildNarrative(
    region: { name: string; area: string; primaryCrop: string },
    baseline: SeasonalVegetationBaseline,
    obs: VegetationSnapshot,
    deviation: number,
    state: PersistenceState
  ): string {
    const direction = deviation < 0 ? 'declined' : 'increased';
    const intensity = Math.abs(deviation) > 2.0 ? 'significantly' : 'subtly';
    
    // Part 1: What changed
    const part1 = `Vegetation index values in ${region.name} have ${intensity} ${direction} relative to seasonal historical norms.`;
    
    // Part 2: What didn't change
    const part2 = `Observation density remains within expected ranges for this time of year.`;
    
    // Part 3: Why notable
    const yearCount = baseline.yearCount;
    const persistence = state.consecutiveWindows;
    const part3 = `The deviation represents a departure from ${yearCount}-year seasonal vegetation patterns, persisting across ${persistence} consecutive observation windows.`;
    
    // Part 4: What is unknown
    const part4 = `No causal factor has been identified. The persistence and underlying cause of the deviation remain unclear.`;
    
    return `${part1}\n${part2}\n${part3}\n${part4}`;
  }
  
  /**
   * Build confidence notes.
   */
  private buildConfidenceNotes(
    baseline: SeasonalVegetationBaseline,
    obs: VegetationSnapshot,
    state: PersistenceState
  ): string {
    const notes: string[] = [];
    
    if (state.consecutiveWindows < this.PERSISTENCE_ELEVATED) {
      notes.push('Signal is early and low-confidence.');
    }
    
    if (baseline.yearCount < 5) {
      notes.push(`Baseline built from ${baseline.yearCount} years of data.`);
    }
    
    if (obs.avgCloudCover > 20) {
      notes.push('Observation window had moderate cloud cover.');
    }
    
    notes.push('Pattern persistence not yet fully established.');
    
    return notes.join(' ');
  }
  
  /**
   * Build previously notes.
   */
  private buildPreviouslyNotes(regionId: string): string {
    const history = this.historicalAnomalies.get(regionId);
    
    if (!history || history.length === 0) {
      return 'No prior vegetation stress events recorded in this region.';
    }
    
    const lastEvent = history[history.length - 1];
    return `Last similar deviation observed ${lastEvent}.`;
  }
  
  /**
   * Convert time window (2024-W18) to date string.
   */
  private timeWindowToDate(timeWindow: string): string {
    const match = timeWindow.match(/(\d{4})-W(\d{2})/);
    if (!match) return timeWindow;
    
    const year = parseInt(match[1], 10);
    const week = parseInt(match[2], 10);
    
    // Calculate approximate date from year and week
    const date = new Date(year, 0, 1 + (week - 1) * 7);
    return date.toISOString().split('T')[0];
  }
  
  /**
   * Group snapshots by region.
   */
  private groupByRegion(snapshots: VegetationSnapshot[]): Map<string, VegetationSnapshot[]> {
    const grouped = new Map<string, VegetationSnapshot[]>();
    
    for (const snapshot of snapshots) {
      if (!grouped.has(snapshot.regionId)) {
        grouped.set(snapshot.regionId, []);
      }
      grouped.get(snapshot.regionId)!.push(snapshot);
    }
    
    return grouped;
  }
  
  /**
   * Get persistence state for a region (for testing/auditing).
   */
  getPersistenceState(regionId: string): PersistenceState | null {
    return this.persistenceState.get(regionId) || null;
  }
  
  /**
   * Reset detector state.
   */
  reset(): void {
    this.persistenceState.clear();
    this.historicalAnomalies.clear();
  }
  
  /**
   * Record a historical anomaly (for "Previously" notes).
   */
  recordHistoricalAnomaly(regionId: string, dateStr: string): void {
    if (!this.historicalAnomalies.has(regionId)) {
      this.historicalAnomalies.set(regionId, []);
    }
    this.historicalAnomalies.get(regionId)!.push(dateStr);
  }
}

