/**
 * Persistence Tracking
 * 
 * A single deviation spike is noise, not signal.
 * This module tracks divergence across consecutive time windows
 * to determine if a pattern is persistent.
 * 
 * Rules:
 * - Above threshold for 1-2 windows → "quiet" (early signal)
 * - Above threshold for N+ windows → "elevated" (persistent)
 * - Below threshold → resets persistence counter
 */

import { PersistenceRecord, SignalStrength, DetectorConfig, DEFAULT_DETECTOR_CONFIG } from './models';

/**
 * Manages persistence state for all corridors.
 */
export class PersistenceTracker {
  private records: Map<string, PersistenceRecord> = new Map();
  private config: DetectorConfig;

  constructor(config: Partial<DetectorConfig> = {}) {
    this.config = { ...DEFAULT_DETECTOR_CONFIG, ...config };
  }

  /**
   * Update persistence state for a corridor based on new divergence observation.
   * 
   * @param corridorId The corridor being observed
   * @param divergence The JSD value from current observation
   * @param window The time window identifier
   * @returns Updated persistence record
   */
  update(
    corridorId: string,
    divergence: number,
    window: string
  ): PersistenceRecord {
    const existing = this.records.get(corridorId);
    const exceedsThreshold = divergence >= this.config.divergenceThreshold;

    if (!existing) {
      // First observation for this corridor
      const record: PersistenceRecord = {
        corridorId,
        consecutiveWindows: exceedsThreshold ? 1 : 0,
        firstExceedanceWindow: exceedsThreshold ? window : '',
        divergenceHistory: [divergence],
        currentlyActive: exceedsThreshold,
      };
      this.records.set(corridorId, record);
      return record;
    }

    // Update existing record
    const newHistory = [...existing.divergenceHistory.slice(-10), divergence];

    if (exceedsThreshold) {
      if (existing.currentlyActive) {
        // Continue streak
        existing.consecutiveWindows++;
      } else {
        // Start new streak
        existing.consecutiveWindows = 1;
        existing.firstExceedanceWindow = window;
        existing.currentlyActive = true;
      }
    } else {
      // Reset streak
      existing.consecutiveWindows = 0;
      existing.currentlyActive = false;
    }

    existing.divergenceHistory = newHistory;
    return existing;
  }

  /**
   * Determine signal strength based on persistence.
   * 
   * This is the core logic that prevents noise from surfacing:
   * - No persistence → no anomaly
   * - Early persistence → quiet
   * - Sustained persistence → elevated
   */
  getSignalStrength(corridorId: string): SignalStrength | null {
    const record = this.records.get(corridorId);
    
    if (!record || !record.currentlyActive) {
      return null; // No anomaly
    }

    if (record.consecutiveWindows >= this.config.persistenceWindowsRequired) {
      return 'elevated';
    }

    // Active but not yet persistent enough for elevation
    return 'quiet';
  }

  /**
   * Get the number of consecutive windows a corridor has been above threshold.
   */
  getConsecutiveWindows(corridorId: string): number {
    return this.records.get(corridorId)?.consecutiveWindows ?? 0;
  }

  /**
   * Get the first window where the current streak began.
   */
  getFirstExceedanceWindow(corridorId: string): string | null {
    const record = this.records.get(corridorId);
    if (!record || !record.currentlyActive) {
      return null;
    }
    return record.firstExceedanceWindow;
  }

  /**
   * Check if a corridor has any active anomaly signal.
   */
  hasActiveSignal(corridorId: string): boolean {
    const record = this.records.get(corridorId);
    return record?.currentlyActive ?? false;
  }

  /**
   * Get recent divergence trend for confidence assessment.
   * Returns "increasing", "decreasing", or "stable".
   */
  getDivergenceTrend(corridorId: string): 'increasing' | 'decreasing' | 'stable' {
    const record = this.records.get(corridorId);
    if (!record || record.divergenceHistory.length < 3) {
      return 'stable';
    }

    const recent = record.divergenceHistory.slice(-3);
    const diffs = recent.slice(1).map((v, i) => v - recent[i]);
    const avgDiff = diffs.reduce((a, b) => a + b, 0) / diffs.length;

    if (avgDiff > 0.02) return 'increasing';
    if (avgDiff < -0.02) return 'decreasing';
    return 'stable';
  }

  /**
   * Reset all persistence tracking.
   */
  reset(): void {
    this.records.clear();
  }

  /**
   * Get all corridors with active signals.
   */
  getActiveCorridors(): string[] {
    return Array.from(this.records.entries())
      .filter(([_, record]) => record.currentlyActive)
      .map(([id, _]) => id);
  }
}

