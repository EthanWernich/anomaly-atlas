/**
 * Seasonal Baseline Service
 * 
 * Builds week-of-year specific baselines for vegetation patterns.
 * 
 * LAYER: 3 (Baseline Construction)
 * 
 * CRITICAL: Vegetation patterns are highly seasonal.
 * A baseline for week 18 must be built from historical week-18 data only.
 * Comparing week 18 against week 40 would be meaningless.
 * 
 * Responsibilities:
 * - Accept historical VegetationSnapshots
 * - Group by region and week-of-year
 * - Compute seasonal baselines with stability assessment
 * - Store baselines for detector access
 * 
 * This service does NOT:
 * - Know about anomaly detection
 * - Filter based on growing season
 * - Compute divergence
 * 
 * CONTRACT: Input is VegetationSnapshot[].
 * Output is SeasonalVegetationBaseline[] indexed by region+week.
 */

import { Injectable } from '@angular/core';
import { VegetationSnapshot, SeasonalVegetationBaseline } from './agriculture-contracts';
import { DataStatus } from '../ais-pipeline/ais-contracts';
import { getRegionById } from './regions';

@Injectable({
  providedIn: 'root'
})
export class SeasonalBaselineService {
  
  /**
   * Minimum years required for a stable baseline.
   */
  private readonly MIN_YEARS_FOR_BASELINE = 3;
  
  /**
   * Maximum coefficient of variation for stable baseline.
   * CV = stdDev / mean. Above this, baseline is too variable.
   */
  private readonly MAX_CV_FOR_STABLE = 0.3;
  
  /**
   * Baselines indexed by "regionId|weekOfYear".
   */
  private baselines = new Map<string, SeasonalVegetationBaseline>();
  
  /**
   * Build seasonal baselines from historical snapshots.
   * 
   * @param snapshots Historical vegetation snapshots
   */
  buildBaselines(snapshots: VegetationSnapshot[]): void {
    // Group by region and week of year
    const grouped = this.groupByRegionAndWeek(snapshots);
    
    // Build baseline for each region+week combination
    for (const [key, weekSnapshots] of grouped.entries()) {
      const baseline = this.buildSingleBaseline(key, weekSnapshots);
      if (baseline) {
        this.baselines.set(key, baseline);
      }
    }
  }
  
  /**
   * Get baseline for a specific region and week of year.
   */
  getBaseline(regionId: string, weekOfYear: number): SeasonalVegetationBaseline | null {
    const key = `${regionId}|${weekOfYear}`;
    return this.baselines.get(key) || null;
  }
  
  /**
   * Check if a stable baseline exists for a region and week.
   */
  hasStableBaseline(regionId: string, weekOfYear: number): boolean {
    const baseline = this.getBaseline(regionId, weekOfYear);
    return baseline !== null && baseline.isStable;
  }
  
  /**
   * Get all baselines for a region.
   */
  getBaselinesForRegion(regionId: string): SeasonalVegetationBaseline[] {
    const baselines: SeasonalVegetationBaseline[] = [];
    for (const [key, baseline] of this.baselines.entries()) {
      if (key.startsWith(`${regionId}|`)) {
        baselines.push(baseline);
      }
    }
    return baselines;
  }
  
  /**
   * Get count of stable baselines for a region (out of 52 weeks).
   */
  getStableBaselineCount(regionId: string): number {
    return this.getBaselinesForRegion(regionId).filter(b => b.isStable).length;
  }
  
  /**
   * Reset all baselines.
   */
  reset(): void {
    this.baselines.clear();
  }
  
  /**
   * Group snapshots by region and week of year.
   */
  private groupByRegionAndWeek(
    snapshots: VegetationSnapshot[]
  ): Map<string, VegetationSnapshot[]> {
    const grouped = new Map<string, VegetationSnapshot[]>();
    
    for (const snapshot of snapshots) {
      const key = `${snapshot.regionId}|${snapshot.weekOfYear}`;
      
      if (!grouped.has(key)) {
        grouped.set(key, []);
      }
      grouped.get(key)!.push(snapshot);
    }
    
    return grouped;
  }
  
  /**
   * Build a single seasonal baseline from snapshots for the same week of year.
   */
  private buildSingleBaseline(
    key: string,
    snapshots: VegetationSnapshot[]
  ): SeasonalVegetationBaseline | null {
    const [regionId, weekStr] = key.split('|');
    const weekOfYear = parseInt(weekStr, 10);
    const region = getRegionById(regionId);
    
    if (!region) {
      return null;
    }
    
    // Count unique years
    const years = new Set(snapshots.map(s => s.timeWindow.split('-')[0]));
    const yearCount = years.size;
    
    // Determine stability
    let isStable = yearCount >= this.MIN_YEARS_FOR_BASELINE;
    let stabilityNotes: string | undefined;
    
    if (yearCount < this.MIN_YEARS_FOR_BASELINE) {
      stabilityNotes = `Insufficient historical data: ${yearCount} year(s), need ${this.MIN_YEARS_FOR_BASELINE}`;
    }
    
    // Compute median NDVI across all snapshots for this week
    const ndviValues = snapshots.map(s => s.medianNDVI).sort((a, b) => a - b);
    const baselineMedianNDVI = this.computeMedian(ndviValues);
    
    // Compute IQR of NDVI values
    const q1 = this.computePercentile(ndviValues, 25);
    const q3 = this.computePercentile(ndviValues, 75);
    const baselineIQRNDVI = q3 - q1;
    
    // Check coefficient of variation for stability
    const mean = ndviValues.reduce((a, b) => a + b, 0) / ndviValues.length;
    const stdDev = this.computeStdDev(ndviValues, mean);
    const cv = mean !== 0 ? stdDev / Math.abs(mean) : Infinity;
    
    if (cv > this.MAX_CV_FOR_STABLE) {
      isStable = false;
      stabilityNotes = stabilityNotes 
        ? `${stabilityNotes}; High variance (CV=${cv.toFixed(2)})`
        : `High variance (CV=${cv.toFixed(2)})`;
    }
    
    // Compute observation count statistics
    const obsCounts = snapshots.map(s => s.observationCount);
    const baselineMeanObservationCount = obsCounts.reduce((a, b) => a + b, 0) / obsCounts.length;
    const baselineStdObservationCount = this.computeStdDev(obsCounts, baselineMeanObservationCount);
    
    // Determine data status (simulated if any input is simulated)
    const dataStatus: DataStatus = snapshots.some(s => s.dataStatus === 'simulated') 
      ? 'simulated' 
      : 'observed';
    
    // Compute baseline window string
    const sortedYears = Array.from(years).sort();
    const baselineWindow = sortedYears.length > 1
      ? `${sortedYears[0]}–${sortedYears[sortedYears.length - 1]}`
      : sortedYears[0];
    
    return {
      regionId,
      weekOfYear,
      baselineWindow,
      yearCount,
      baselineMedianNDVI,
      baselineIQRNDVI,
      baselineMeanObservationCount,
      baselineStdObservationCount,
      isStable,
      stabilityNotes,
      dataStatus,
    };
  }
  
  /**
   * Compute median of a sorted array.
   */
  private computeMedian(sortedValues: number[]): number {
    const n = sortedValues.length;
    if (n === 0) return 0;
    
    const mid = Math.floor(n / 2);
    return n % 2 === 0
      ? (sortedValues[mid - 1] + sortedValues[mid]) / 2
      : sortedValues[mid];
  }
  
  /**
   * Compute percentile of a sorted array.
   */
  private computePercentile(sortedValues: number[], percentile: number): number {
    const n = sortedValues.length;
    if (n === 0) return 0;
    
    const index = (percentile / 100) * (n - 1);
    const lower = Math.floor(index);
    const upper = Math.ceil(index);
    
    if (lower === upper) {
      return sortedValues[lower];
    }
    
    const fraction = index - lower;
    return sortedValues[lower] * (1 - fraction) + sortedValues[upper] * fraction;
  }
  
  /**
   * Compute standard deviation.
   */
  private computeStdDev(values: number[], mean: number): number {
    if (values.length < 2) return 0;
    
    const squaredDiffs = values.map(v => Math.pow(v - mean, 2));
    const variance = squaredDiffs.reduce((sum, v) => sum + v, 0) / (values.length - 1);
    return Math.sqrt(variance);
  }
}

