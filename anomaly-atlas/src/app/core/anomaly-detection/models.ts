/**
 * Anomaly Detection Data Models
 * 
 * These models represent pre-aggregated AIS data and computed anomalies.
 * The shapes are designed to work with real AIS feeds without logic changes.
 */

/**
 * A spatial snapshot of vessel traffic in a shipping corridor.
 * Grid cells represent normalized spatial bins (e.g., 0.5° x 0.5° tiles).
 * Counts are vessel transits through each cell during the time window.
 */
export interface RouteSnapshot {
  corridorId: string;
  timeWindow: string; // ISO week format: "2026-W02"
  gridCellCounts: Record<string, number>; // "lat,lon" -> count
  totalTransits: number;
  capturedAt: string; // ISO date when snapshot was computed
}

/**
 * Corridor metadata for geographic context.
 */
export interface CorridorMetadata {
  corridorId: string;
  name: string;
  region: string;
  centroid: { lat: number; lon: number };
  gridCells: string[]; // Expected cell keys for this corridor
}

/**
 * Aggregated baseline representing "normal" behavior.
 * Constructed from multiple historical snapshots.
 */
export interface BaselineDistribution {
  corridorId: string;
  windowStart: string; // First window in baseline
  windowEnd: string; // Last window in baseline
  windowCount: number; // Number of snapshots aggregated
  normalizedDistribution: Record<string, number>; // Probabilities sum to 1
  meanTotalTransits: number;
  stdTotalTransits: number;
}

/**
 * Result of comparing observation to baseline.
 */
export interface DivergenceResult {
  corridorId: string;
  observationWindow: string;
  jsDivergence: number; // 0 = identical, 1 = maximally different
  volumeWithinBounds: boolean; // Is total traffic within historical norms?
}

/**
 * Tracks anomaly persistence across observation windows.
 */
export interface PersistenceRecord {
  corridorId: string;
  consecutiveWindows: number;
  firstExceedanceWindow: string;
  divergenceHistory: number[]; // Recent JSD values
  currentlyActive: boolean;
}

/**
 * Signal strength derived from divergence and persistence.
 * No numbers exposed - only semantic labels.
 */
export type SignalStrength = 'quiet' | 'elevated';

/**
 * Final computed anomaly ready for UI consumption.
 * This is the output contract - the UI should only see this shape.
 */
export interface ComputedAnomaly {
  corridorId: string;
  region: string;
  centroid: { lat: number; lon: number };
  signalStrength: SignalStrength;
  firstObserved: string;
  baselineWindow: string;
  observationWindow: string;
  narrative: string;
  confidenceNotes: string;
  previouslyNotes: string;
}

/**
 * Configuration for the anomaly detector.
 * These thresholds are internal - never exposed to UI.
 */
export interface DetectorConfig {
  // JSD threshold for considering deviation notable
  divergenceThreshold: number; // Default: 0.15
  
  // Consecutive windows required for "elevated" status
  persistenceWindowsRequired: number; // Default: 3
  
  // How many std deviations for volume to be "within bounds"
  volumeBoundsSigma: number; // Default: 2.0
  
  // Minimum windows of history required for baseline
  minBaselineWindows: number; // Default: 12
}

export const DEFAULT_DETECTOR_CONFIG: DetectorConfig = {
  divergenceThreshold: 0.15,
  persistenceWindowsRequired: 3,
  volumeBoundsSigma: 2.0,
  minBaselineWindows: 12,
};

