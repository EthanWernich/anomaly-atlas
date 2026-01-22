/**
 * Port Dwell Anomaly Detector Service
 * 
 * LAYER: 4 (Anomaly Detection)
 * 
 * Detects persistent deviations in port dwell time behavior.
 * Reuses the same discipline as route drift detection:
 * - Persistence required
 * - Suppression rules apply
 * - No predictions or causes
 * 
 * This service answers: "Are vessels spending meaningfully more (or less)
 * time in this port than they normally do?"
 */

import { Injectable, inject } from '@angular/core';
import { 
  PortDwellSnapshot, 
  PortDwellBaseline,
  TypedComputedAnomaly,
  SignalStrength,
  DataStatus
} from './ais-contracts';
import { PortDwellBaselineService } from './port-dwell-baseline.service';
import { getPortById, getAllPortIds } from './ports';

/**
 * Persistence tracker for port dwell deviations.
 * Tracks consecutive windows where deviation exceeds threshold.
 */
class PortDwellPersistenceTracker {
  private portStates = new Map<string, { 
    consecutive: number; 
    firstWindow: string | null;
    direction: 'increase' | 'decrease' | null;
  }>();
  
  /**
   * Default deviation threshold (normalized).
   * Deviation = (obsMedian - baselineMedian) / baselineIQR
   * A threshold of 1.5 means 1.5 IQRs from the baseline median.
   */
  private deviationThreshold = 1.5;
  
  setThreshold(threshold: number): void {
    this.deviationThreshold = threshold;
  }
  
  /**
   * Update persistence state for a port.
   */
  update(
    portId: string, 
    normalizedDeviation: number, 
    timeWindow: string
  ): void {
    const absoluteDeviation = Math.abs(normalizedDeviation);
    const direction = normalizedDeviation > 0 ? 'increase' : 'decrease';
    const current = this.portStates.get(portId);
    
    if (absoluteDeviation >= this.deviationThreshold) {
      // Deviation exceeds threshold
      if (current && current.consecutive > 0 && current.direction === direction) {
        // Same direction - increment
        this.portStates.set(portId, {
          consecutive: current.consecutive + 1,
          firstWindow: current.firstWindow,
          direction,
        });
      } else {
        // New deviation or direction changed
        this.portStates.set(portId, {
          consecutive: 1,
          firstWindow: timeWindow,
          direction,
        });
      }
    } else {
      // Below threshold - reset
      this.portStates.set(portId, {
        consecutive: 0,
        firstWindow: null,
        direction: null,
      });
    }
  }
  
  getConsecutiveWindows(portId: string): number {
    return this.portStates.get(portId)?.consecutive ?? 0;
  }
  
  getFirstExceedanceWindow(portId: string): string | null {
    return this.portStates.get(portId)?.firstWindow ?? null;
  }
  
  getDeviationDirection(portId: string): 'increase' | 'decrease' | null {
    return this.portStates.get(portId)?.direction ?? null;
  }
  
  reset(): void {
    this.portStates.clear();
  }
}

@Injectable({
  providedIn: 'root'
})
export class PortDwellDetectorService {
  private baselineService = inject(PortDwellBaselineService);
  private persistenceTracker = new PortDwellPersistenceTracker();
  
  /**
   * Detection parameters.
   * FROZEN - same discipline as route drift.
   */
  private readonly deviationThreshold = 1.5;        // IQRs from median
  private readonly persistenceWindowsRequired = 3;  // Same as route drift
  private readonly minEventCount = 5;               // Minimum vessels for signal
  
  /**
   * Port age tracking (weeks since definition).
   * Used for suppression.
   */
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
  
  constructor() {
    this.persistenceTracker.setThreshold(this.deviationThreshold);
  }
  
  /**
   * Detect port dwell anomalies from observation snapshots.
   */
  detectAnomalies(
    observationSnapshots: PortDwellSnapshot[]
  ): TypedComputedAnomaly[] {
    const anomalies: TypedComputedAnomaly[] = [];
    
    // Group by port
    const byPort = new Map<string, PortDwellSnapshot[]>();
    for (const snapshot of observationSnapshots) {
      const existing = byPort.get(snapshot.portId) ?? [];
      existing.push(snapshot);
      byPort.set(snapshot.portId, existing);
    }
    
    // Process each port
    for (const portId of getAllPortIds()) {
      const baseline = this.baselineService.getBaseline(portId);
      if (!baseline) continue;
      
      const portSnapshots = byPort.get(portId) ?? [];
      if (portSnapshots.length === 0) continue;
      
      // Process snapshots in time order
      const sorted = [...portSnapshots].sort((a, b) => 
        a.timeWindow.localeCompare(b.timeWindow)
      );
      
      for (const snapshot of sorted) {
        const result = this.evaluateSnapshot(snapshot, baseline);
        
        if (result.shouldReport) {
          const port = getPortById(portId);
          if (!port) continue;
          
          anomalies.push({
            anomalyType: 'port-dwell-drift',
            portName: port.name,
            corridorId: portId, // Using portId as corridorId for compatibility
            region: port.region,
            centroid: port.centroid,
            signalStrength: result.signalStrength!,
            firstObserved: this.windowToDate(result.firstWindow!),
            baselineWindow: baseline.baselineWindow,
            observationWindow: `Last ${result.consecutiveWindows! * 7} days`,
            narrative: this.generateNarrative(port.name, baseline, result),
            confidenceNotes: this.generateConfidenceNotes(result),
            previouslyNotes: this.getHistoricalNotes(portId),
            dataStatus: snapshot.dataStatus,
          });
        }
      }
    }
    
    return anomalies;
  }
  
  /**
   * Evaluate a single snapshot against baseline.
   */
  private evaluateSnapshot(
    snapshot: PortDwellSnapshot,
    baseline: PortDwellBaseline
  ): {
    shouldReport: boolean;
    signalStrength: SignalStrength | null;
    normalizedDeviation: number;
    eventCountStable: boolean;
    consecutiveWindows: number | null;
    firstWindow: string | null;
    direction: 'increase' | 'decrease' | null;
  } {
    // Compute normalized deviation
    const normalizedDeviation = this.baselineService.computeNormalizedDeviation(
      snapshot.medianDwellHours,
      baseline
    );
    
    // Check event count stability
    const eventCountStable = this.baselineService.isEventCountStable(
      snapshot.eventCount,
      baseline,
      2.0
    );
    
    // Update persistence tracker
    this.persistenceTracker.update(
      snapshot.portId,
      normalizedDeviation,
      snapshot.timeWindow
    );
    
    // Get persistence state
    const consecutive = this.persistenceTracker.getConsecutiveWindows(snapshot.portId);
    const firstWindow = this.persistenceTracker.getFirstExceedanceWindow(snapshot.portId);
    const direction = this.persistenceTracker.getDeviationDirection(snapshot.portId);
    
    // Apply suppression rules
    
    // Rule 1: Event count instability (traffic volume changed)
    if (!eventCountStable) {
      return { 
        shouldReport: false, 
        signalStrength: null, 
        normalizedDeviation,
        eventCountStable,
        consecutiveWindows: null, 
        firstWindow: null,
        direction: null,
      };
    }
    
    // Rule 2: Insufficient event count
    if (snapshot.eventCount < this.minEventCount) {
      return {
        shouldReport: false,
        signalStrength: null,
        normalizedDeviation,
        eventCountStable,
        consecutiveWindows: null,
        firstWindow: null,
        direction: null,
      };
    }
    
    // Rule 3: No deviation
    if (consecutive === 0) {
      return {
        shouldReport: false,
        signalStrength: null,
        normalizedDeviation,
        eventCountStable,
        consecutiveWindows: null,
        firstWindow: null,
        direction: null,
      };
    }
    
    // Determine signal strength based on persistence
    const signalStrength: SignalStrength = 
      consecutive >= this.persistenceWindowsRequired ? 'elevated' : 'quiet';
    
    return {
      shouldReport: true,
      signalStrength,
      normalizedDeviation,
      eventCountStable,
      consecutiveWindows: consecutive,
      firstWindow,
      direction,
    };
  }
  
  /**
   * Generate structured 4-part narrative.
   */
  private generateNarrative(
    portName: string,
    baseline: PortDwellBaseline,
    result: {
      signalStrength: SignalStrength | null;
      consecutiveWindows: number | null;
      direction: 'increase' | 'decrease' | null;
    }
  ): string {
    const directionWord = result.direction === 'increase' ? 'increased' : 'decreased';
    const intensity = result.signalStrength === 'elevated' ? 'measurably' : 'subtly';
    const persistenceNote = result.consecutiveWindows && result.consecutiveWindows > 1
      ? `The shift has persisted across ${result.consecutiveWindows} consecutive observation windows.`
      : 'The deviation is recent and under continued observation.';
    
    return [
      `Median dwell time at ${portName} has ${intensity} ${directionWord} relative to historical norms.`,
      'Vessel arrival volumes remain within expected ranges.',
      `This represents a departure from ${baseline.windowCount}-week dwell-time patterns. ${persistenceNote}`,
      'The persistence and cause of the deviation remain unclear.',
    ].join('\n');
  }
  
  /**
   * Generate confidence notes.
   */
  private generateConfidenceNotes(
    result: {
      signalStrength: SignalStrength | null;
      consecutiveWindows: number | null;
    }
  ): string {
    if (result.signalStrength === 'quiet') {
      if (result.consecutiveWindows === 1) {
        return 'Signal is early and low-confidence. Pattern persistence not yet established.';
      }
      return 'Signal is developing. Additional observation windows required.';
    }
    return 'Deviation has persisted across multiple observation windows. Underlying cause remains unidentified.';
  }
  
  /**
   * Get historical notes for a port.
   */
  private getHistoricalNotes(portId: string): string {
    const notes: Record<string, string> = {
      'rotterdam': 'Similar dwell-time elevation observed during 2020 port disruptions.',
      'los-angeles': 'Extended dwell times previously recorded during 2021 congestion period.',
    };
    return notes[portId] ?? 'No prior dwell-time deviations recorded at this port.';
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
  
  /**
   * Get port age in weeks.
   */
  getPortAge(portId: string): number {
    return this.portAges[portId] ?? 0;
  }
  
  /**
   * Reset detector state.
   */
  reset(): void {
    this.persistenceTracker.reset();
  }
}

