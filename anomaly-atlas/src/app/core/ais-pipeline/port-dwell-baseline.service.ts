/**
 * Port Dwell Baseline Builder Service
 * 
 * LAYER: 3 (Baseline Construction)
 * 
 * Builds historical baselines for port dwell times.
 * Uses MEDIAN and IQR, NOT averages.
 * 
 * This service does NOT:
 * - Know about current observations
 * - Make anomaly decisions
 * - Touch raw AIS data
 * 
 * CONTRACT: Produces PortDwellBaseline from historical PortDwellSnapshots.
 */

import { Injectable } from '@angular/core';
import { PortDwellSnapshot, PortDwellBaseline, DataStatus } from './ais-contracts';

@Injectable({
  providedIn: 'root'
})
export class PortDwellBaselineService {
  private baselines = new Map<string, PortDwellBaseline>();
  
  /**
   * Minimum windows required for stable baseline.
   * Aligned with route drift requirements.
   */
  private readonly minBaselineWindows = 12;
  
  /**
   * Build baselines for all ports from historical snapshots.
   * 
   * @param snapshots Historical port dwell snapshots
   * @param minWindows Minimum windows required (default: 12)
   */
  buildAllBaselines(
    snapshots: PortDwellSnapshot[],
    minWindows: number = this.minBaselineWindows
  ): void {
    // Group snapshots by port
    const byPort = new Map<string, PortDwellSnapshot[]>();
    
    for (const snapshot of snapshots) {
      const existing = byPort.get(snapshot.portId) ?? [];
      existing.push(snapshot);
      byPort.set(snapshot.portId, existing);
    }
    
    // Build baseline for each port
    for (const [portId, portSnapshots] of byPort) {
      if (portSnapshots.length < minWindows) {
        // Insufficient history - no baseline
        continue;
      }
      
      const baseline = this.buildPortBaseline(portId, portSnapshots);
      if (baseline) {
        this.baselines.set(portId, baseline);
      }
    }
  }
  
  /**
   * Build baseline for a single port.
   */
  private buildPortBaseline(
    portId: string,
    snapshots: PortDwellSnapshot[]
  ): PortDwellBaseline | null {
    // Sort by time window
    const sorted = [...snapshots].sort((a, b) => 
      a.timeWindow.localeCompare(b.timeWindow)
    );
    
    // Extract median dwell times from each snapshot
    const medianDwellTimes = sorted.map(s => s.medianDwellHours);
    const eventCounts = sorted.map(s => s.eventCount);
    
    // Compute baseline statistics using median and IQR (NOT averages)
    const baselineMedianDwell = this.percentile(medianDwellTimes.sort((a, b) => a - b), 0.5);
    const baselineQ1Dwell = this.percentile(medianDwellTimes.sort((a, b) => a - b), 0.25);
    const baselineQ3Dwell = this.percentile(medianDwellTimes.sort((a, b) => a - b), 0.75);
    const baselineIQRDwell = baselineQ3Dwell - baselineQ1Dwell;
    
    // Event count statistics for stability assessment
    const sortedEventCounts = eventCounts.sort((a, b) => a - b);
    const baselineMedianEventCount = this.percentile(sortedEventCounts, 0.5);
    const baselineQ1EventCount = this.percentile(sortedEventCounts, 0.25);
    const baselineQ3EventCount = this.percentile(sortedEventCounts, 0.75);
    const baselineIQREventCount = baselineQ3EventCount - baselineQ1EventCount;
    
    // Determine data status from source snapshots
    const dataStatus: DataStatus = sorted.every(s => s.dataStatus === 'observed') 
      ? 'observed' 
      : 'simulated';
    
    // Build baseline window string
    const windowStart = sorted[0].timeWindow;
    const windowEnd = sorted[sorted.length - 1].timeWindow;
    const startYear = windowStart.split('-')[0];
    const endYear = windowEnd.split('-')[0];
    const baselineWindow = startYear === endYear ? startYear : `${startYear}–${endYear}`;
    
    return {
      portId,
      baselineWindow,
      windowStart,
      windowEnd,
      windowCount: sorted.length,
      baselineMedianDwellHours: baselineMedianDwell,
      baselineIQRDwellHours: Math.max(baselineIQRDwell, 0.1), // Prevent division by zero
      baselineMedianEventCount,
      baselineIQREventCount: Math.max(baselineIQREventCount, 1),
      dataStatus,
    };
  }
  
  /**
   * Get baseline for a port.
   */
  getBaseline(portId: string): PortDwellBaseline | null {
    return this.baselines.get(portId) ?? null;
  }
  
  /**
   * Get all baselines.
   */
  getAllBaselines(): Map<string, PortDwellBaseline> {
    return this.baselines;
  }
  
  /**
   * Check if current event count is within baseline bounds.
   * Used to filter out periods with abnormal traffic volume.
   */
  isEventCountStable(
    currentEventCount: number,
    baseline: PortDwellBaseline,
    sigmaMultiplier: number = 2.0
  ): boolean {
    // Use IQR-based bounds
    const lowerBound = baseline.baselineMedianEventCount - (sigmaMultiplier * baseline.baselineIQREventCount);
    const upperBound = baseline.baselineMedianEventCount + (sigmaMultiplier * baseline.baselineIQREventCount);
    
    return currentEventCount >= Math.max(lowerBound, 3) && currentEventCount <= upperBound;
  }
  
  /**
   * Compute normalized deviation score.
   * 
   * deviation = (obsMedian - baselineMedian) / baselineIQR
   * 
   * This normalizes for port-specific behavior.
   */
  computeNormalizedDeviation(
    observedMedianDwell: number,
    baseline: PortDwellBaseline
  ): number {
    return (observedMedianDwell - baseline.baselineMedianDwellHours) / baseline.baselineIQRDwellHours;
  }
  
  /**
   * Calculate percentile from sorted array.
   */
  private percentile(sortedValues: number[], p: number): number {
    const n = sortedValues.length;
    if (n === 0) return 0;
    if (n === 1) return sortedValues[0];
    
    const index = p * (n - 1);
    const lower = Math.floor(index);
    const upper = Math.ceil(index);
    
    if (lower === upper || upper >= n) {
      return sortedValues[Math.min(lower, n - 1)];
    }
    
    const fraction = index - lower;
    return sortedValues[lower] * (1 - fraction) + sortedValues[upper] * fraction;
  }
  
  /**
   * Reset all baselines.
   */
  reset(): void {
    this.baselines.clear();
  }
}

