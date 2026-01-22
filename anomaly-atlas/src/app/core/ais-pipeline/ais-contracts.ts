/**
 * AIS Data Contracts
 * 
 * These interfaces define the canonical shapes for AIS data throughout the system.
 * All layers must conform to these contracts.
 * 
 * IMPORTANT: When real AIS data is available, only the ingestion layer changes.
 * These contracts remain stable.
 */

// ============================================================================
// RAW AIS DATA (Layer 0: External Input)
// ============================================================================

/**
 * A single AIS position report from a vessel.
 * This is the atomic unit of data entering the system.
 * 
 * Contract: All downstream processing starts from this shape.
 * Real AIS feeds must be transformed to this format at ingestion time.
 */
export interface AISPosition {
  /** Maritime Mobile Service Identity - unique vessel identifier */
  mmsi: string;
  
  /** Latitude in decimal degrees (-90 to 90) */
  lat: number;
  
  /** Longitude in decimal degrees (-180 to 180) */
  lon: number;
  
  /** ISO 8601 UTC timestamp */
  timestamp: string;
  
  /** Speed over ground in knots */
  speed: number;
  
  /** Vessel type classification (e.g., "cargo", "tanker", "container") */
  vesselType: string;
}

/**
 * Validation result for an AIS position.
 */
export interface AISValidationResult {
  valid: boolean;
  position: AISPosition | null;
  errors: string[];
}

// ============================================================================
// CORRIDOR DEFINITIONS (Layer 1: Spatial Context)
// ============================================================================

/**
 * A point defining a polygon vertex.
 */
export interface GeoPoint {
  lat: number;
  lon: number;
}

/**
 * Definition of a shipping corridor for spatial assignment.
 * 
 * Corridors are static geographic regions. AIS positions are assigned
 * to corridors based on whether they fall within the bounding polygon.
 * 
 * Contract: Corridor assignment is deterministic and testable.
 */
export interface ShippingCorridor {
  /** Unique identifier for the corridor */
  id: string;
  
  /** Human-readable name */
  name: string;
  
  /** Geographic region for display */
  region: string;
  
  /** Centroid for map marker placement */
  centroid: GeoPoint;
  
  /** 
   * Bounding polygon vertices in clockwise order.
   * First and last points should be the same to close the polygon.
   */
  boundingPolygon: GeoPoint[];
  
  /** Grid cell size in degrees for aggregation */
  gridCellSize: number;
}

// ============================================================================
// AGGREGATED DATA (Layer 2: Spatial Summaries)
// ============================================================================

/**
 * Aggregated vessel traffic for a corridor over a time window.
 * 
 * This is the output of the aggregation layer and input to baseline/detection.
 * It summarizes raw AIS positions into spatial distributions.
 * 
 * Contract: Anomaly detection ONLY sees this shape, never raw positions.
 */
export interface RouteSnapshot {
  /** Corridor this snapshot belongs to */
  corridorId: string;
  
  /** Time window identifier (ISO week: "2026-W02") */
  timeWindow: string;
  
  /** 
   * Spatial distribution: grid cell key -> transit count
   * Key format: "lat,lon" (cell center coordinates)
   */
  gridCellCounts: Record<string, number>;
  
  /** Total vessel transits in this window */
  totalTransits: number;
  
  /** ISO timestamp when this snapshot was computed */
  capturedAt: string;
  
  /** Data provenance flag */
  dataStatus: DataStatus;
}

/**
 * Data provenance indicator.
 * This flag must flow through the entire pipeline.
 */
export type DataStatus = 'simulated' | 'observed';

// ============================================================================
// BASELINE DATA (Layer 3: Historical Norms)
// ============================================================================

/**
 * Aggregated baseline representing "normal" behavior for a corridor.
 * 
 * Built from multiple historical RouteSnapshots.
 * Used by anomaly detection to compare against observations.
 * 
 * Contract: Baseline builder only sees RouteSnapshots, never raw positions.
 */
export interface RouteBaseline {
  /** Corridor this baseline represents */
  corridorId: string;
  
  /** Display string for baseline period (e.g., "2019–2024") */
  baselineWindow: string;
  
  /** First time window included in baseline */
  windowStart: string;
  
  /** Last time window included in baseline */
  windowEnd: string;
  
  /** Number of snapshots used to build baseline */
  windowCount: number;
  
  /** 
   * Normalized spatial distribution (probabilities sum to 1).
   * This enables shape comparison independent of volume.
   */
  distribution: Record<string, number>;
  
  /** Mean total transits across baseline windows */
  meanTotalTransits: number;
  
  /** Standard deviation of total transits */
  stdTotalTransits: number;
  
  /** Data provenance flag */
  dataStatus: DataStatus;
}

// ============================================================================
// COMPUTED ANOMALIES (Layer 4: Detection Output)
// ============================================================================

/**
 * Signal strength derived from divergence and persistence.
 * No numbers exposed - only semantic labels.
 */
export type SignalStrength = 'quiet' | 'elevated';

/**
 * A computed anomaly ready for presentation.
 * 
 * This is the output of anomaly detection.
 * The UI layer ONLY sees this shape.
 * 
 * Contract: UI never touches raw AIS data or RouteSnapshots.
 */
export interface ComputedAnomaly {
  /** Corridor where anomaly was detected */
  corridorId: string;
  
  /** Geographic region for display */
  region: string;
  
  /** Map marker position */
  centroid: GeoPoint;
  
  /** Signal classification */
  signalStrength: SignalStrength;
  
  /** ISO date when anomaly was first detected */
  firstObserved: string;
  
  /** Display string for baseline period */
  baselineWindow: string;
  
  /** Display string for observation period */
  observationWindow: string;
  
  /** Structured narrative (4-part format) */
  narrative: string;
  
  /** Trust/uncertainty notes */
  confidenceNotes: string;
  
  /** Historical context */
  previouslyNotes: string;
  
  /** Data provenance - MUST be preserved from source data */
  dataStatus: DataStatus;
}

// ============================================================================
// PORT DEFINITIONS (Layer 1: Spatial Context - Ports)
// ============================================================================

/**
 * Definition of a port for dwell-time analysis.
 * 
 * Ports are static geographic regions. Vessel dwell time is calculated
 * when a vessel enters and exits the bounding polygon at low speed.
 * 
 * Contract: Port assignment is deterministic and testable.
 */
export interface Port {
  /** Unique identifier for the port */
  id: string;
  
  /** Human-readable name */
  name: string;
  
  /** Geographic region for display */
  region: string;
  
  /** Centroid for map marker placement */
  centroid: GeoPoint;
  
  /** 
   * Bounding polygon vertices in clockwise order.
   * First and last points should be the same to close the polygon.
   */
  boundingPolygon: GeoPoint[];
  
  /** Speed threshold in knots to consider vessel "in port" */
  speedThreshold: number;
}

// ============================================================================
// PORT DWELL EVENTS (Layer 2: Temporal Summaries)
// ============================================================================

/**
 * A single vessel dwell event at a port.
 * Derived from AIS positions: vessel enters port area at low speed,
 * then exits.
 */
export interface PortDwellEvent {
  /** Port where dwell occurred */
  portId: string;
  
  /** Vessel identifier */
  mmsi: string;
  
  /** ISO 8601 UTC timestamp of arrival */
  arrivalTime: string;
  
  /** ISO 8601 UTC timestamp of departure */
  departureTime: string;
  
  /** Dwell duration in hours */
  dwellHours: number;
  
  /** Vessel type for potential segmentation */
  vesselType: string;
}

/**
 * Aggregated dwell statistics for a port over a time window.
 * 
 * This is the output of port aggregation and input to baseline/detection.
 * It summarizes raw dwell events into distributional summaries.
 * 
 * Contract: Port anomaly detection ONLY sees this shape.
 */
export interface PortDwellSnapshot {
  /** Port this snapshot belongs to */
  portId: string;
  
  /** Time window identifier (ISO week: "2026-W02") */
  timeWindow: string;
  
  /** Number of dwell events in this window */
  eventCount: number;
  
  /** Median dwell time in hours */
  medianDwellHours: number;
  
  /** 25th percentile dwell time */
  q1DwellHours: number;
  
  /** 75th percentile dwell time */
  q3DwellHours: number;
  
  /** Interquartile range (Q3 - Q1) */
  iqrDwellHours: number;
  
  /** ISO timestamp when this snapshot was computed */
  capturedAt: string;
  
  /** Data provenance flag */
  dataStatus: DataStatus;
}

// ============================================================================
// PORT BASELINES (Layer 3: Historical Norms - Ports)
// ============================================================================

/**
 * Aggregated baseline representing "normal" dwell behavior for a port.
 * 
 * Built from multiple historical PortDwellSnapshots.
 * Used by anomaly detection to compare against observations.
 * 
 * Contract: Uses median and IQR, NOT averages.
 */
export interface PortDwellBaseline {
  /** Port this baseline represents */
  portId: string;
  
  /** Display string for baseline period (e.g., "2019–2024") */
  baselineWindow: string;
  
  /** First time window included in baseline */
  windowStart: string;
  
  /** Last time window included in baseline */
  windowEnd: string;
  
  /** Number of snapshots used to build baseline */
  windowCount: number;
  
  /** Baseline median dwell time in hours */
  baselineMedianDwellHours: number;
  
  /** Baseline IQR for normalization */
  baselineIQRDwellHours: number;
  
  /** Median event count per window (for stability assessment) */
  baselineMedianEventCount: number;
  
  /** IQR of event counts (for variance stability check) */
  baselineIQREventCount: number;
  
  /** Data provenance flag */
  dataStatus: DataStatus;
}

// ============================================================================
// ANOMALY TYPE EXTENSION
// ============================================================================

/**
 * All supported shipping anomaly types.
 */
export type ShippingAnomalyType = 'route-drift' | 'port-dwell-drift';

/**
 * Extended computed anomaly with type discrimination.
 */
export interface TypedComputedAnomaly extends ComputedAnomaly {
  /** Anomaly type discriminator */
  anomalyType: ShippingAnomalyType;
  
  /** Port name (only for port-dwell-drift) */
  portName?: string;
}

// ============================================================================
// PIPELINE METADATA
// ============================================================================

/**
 * Status of the data pipeline for a corridor.
 * Used to determine if anomaly detection can proceed.
 */
export interface CorridorDataStatus {
  corridorId: string;
  hasBaseline: boolean;
  baselineWindowCount: number;
  hasRecentObservations: boolean;
  observationWindowCount: number;
  lastObservationWindow: string | null;
  dataStatus: DataStatus;
}

/**
 * Pipeline health summary.
 */
export interface PipelineStatus {
  corridorsWithBaseline: number;
  corridorsWithObservations: number;
  corridorsReady: number; // Both baseline and observations
  totalCorridors: number;
  dataStatus: DataStatus;
  lastUpdated: string;
}

