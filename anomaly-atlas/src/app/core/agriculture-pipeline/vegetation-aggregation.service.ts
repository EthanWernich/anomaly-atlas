/**
 * Vegetation Aggregation Service
 * 
 * Transforms raw satellite observations into VegetationSnapshots.
 * 
 * LAYER: 2 (Aggregation)
 * 
 * Responsibilities:
 * - Accept validated satellite observations
 * - Group by region and time window
 * - Compute distributional statistics (median, IQR, etc.)
 * - Produce VegetationSnapshot objects
 * 
 * This service does NOT:
 * - Know about baselines
 * - Know about anomaly detection
 * - Filter based on growing season (that's the detector's job)
 * 
 * CONTRACT: Input is validated SatelliteObservation[].
 * Output is VegetationSnapshot[].
 */

import { Injectable } from '@angular/core';
import { SatelliteObservation, VegetationSnapshot } from './agriculture-contracts';
import { DataStatus } from '../ais-pipeline/ais-contracts';
import { getRegionById, getWeekOfYear } from './regions';

@Injectable({
  providedIn: 'root'
})
export class VegetationAggregationService {
  
  /**
   * Maximum cloud cover percentage to include observation.
   */
  private readonly MAX_CLOUD_COVER = 30;
  
  /**
   * Minimum observations required to produce a valid snapshot.
   */
  private readonly MIN_OBSERVATIONS = 3;
  
  /**
   * Aggregate satellite observations into weekly snapshots.
   * 
   * @param observations Validated satellite observations
   * @param dataStatus Data provenance flag
   * @returns Array of VegetationSnapshots
   */
  aggregate(observations: SatelliteObservation[], dataStatus: DataStatus): VegetationSnapshot[] {
    // Filter by cloud cover
    const validObservations = observations.filter(o => o.cloudCover <= this.MAX_CLOUD_COVER);
    
    // Group by region and time window
    const grouped = this.groupByRegionAndWindow(validObservations);
    
    // Convert to snapshots
    const snapshots: VegetationSnapshot[] = [];
    
    for (const [key, obs] of grouped.entries()) {
      if (obs.length < this.MIN_OBSERVATIONS) {
        // Not enough observations - skip silently
        continue;
      }
      
      const snapshot = this.computeSnapshot(key, obs, dataStatus);
      if (snapshot) {
        snapshots.push(snapshot);
      }
    }
    
    return snapshots;
  }
  
  /**
   * Group observations by region and week.
   */
  private groupByRegionAndWindow(
    observations: SatelliteObservation[]
  ): Map<string, SatelliteObservation[]> {
    const grouped = new Map<string, SatelliteObservation[]>();
    
    for (const obs of observations) {
      const weekOfYear = getWeekOfYear(obs.timestamp);
      const year = new Date(obs.timestamp).getFullYear();
      const timeWindow = `${year}-W${weekOfYear.toString().padStart(2, '0')}`;
      const key = `${obs.regionId}|${timeWindow}`;
      
      if (!grouped.has(key)) {
        grouped.set(key, []);
      }
      grouped.get(key)!.push(obs);
    }
    
    return grouped;
  }
  
  /**
   * Compute a snapshot from grouped observations.
   */
  private computeSnapshot(
    key: string,
    observations: SatelliteObservation[],
    dataStatus: DataStatus
  ): VegetationSnapshot | null {
    const [regionId, timeWindow] = key.split('|');
    const region = getRegionById(regionId);
    
    if (!region) {
      return null;
    }
    
    // Extract NDVI values
    const ndviValues = observations.map(o => o.ndvi).sort((a, b) => a - b);
    const n = ndviValues.length;
    
    // Compute statistics
    const meanNDVI = this.computeMean(ndviValues);
    const medianNDVI = this.computeMedian(ndviValues);
    const q1NDVI = this.computePercentile(ndviValues, 25);
    const q3NDVI = this.computePercentile(ndviValues, 75);
    const iqrNDVI = q3NDVI - q1NDVI;
    const stdNDVI = this.computeStdDev(ndviValues, meanNDVI);
    
    // Compute average cloud cover
    const avgCloudCover = this.computeMean(observations.map(o => o.cloudCover));
    
    // Extract week of year from first observation
    const weekOfYear = getWeekOfYear(observations[0].timestamp);
    
    return {
      regionId,
      timeWindow,
      weekOfYear,
      meanNDVI,
      medianNDVI,
      q1NDVI,
      q3NDVI,
      iqrNDVI,
      stdNDVI,
      observationCount: n,
      avgCloudCover,
      capturedAt: new Date().toISOString(),
      dataStatus,
    };
  }
  
  /**
   * Compute mean of an array.
   */
  private computeMean(values: number[]): number {
    if (values.length === 0) return 0;
    return values.reduce((sum, v) => sum + v, 0) / values.length;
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

