/**
 * Agriculture Data Contracts
 * 
 * These interfaces define the canonical shapes for agriculture/vegetation data.
 * All layers must conform to these contracts.
 * 
 * DOMAIN ISOLATION: These contracts are independent of shipping contracts.
 * Cross-domain agreement is handled separately.
 * 
 * IMPORTANT: When real satellite data is available, only the ingestion layer changes.
 * These contracts remain stable.
 */

import { GeoPoint, DataStatus, SignalStrength } from '../ais-pipeline/ais-contracts';

// ============================================================================
// DOMAIN DEFINITIONS
// ============================================================================

/**
 * All supported domains in Anomaly Atlas.
 */
export type AnomalyDomain = 'shipping' | 'agriculture';

/**
 * Agriculture-specific anomaly types.
 */
export type AgricultureAnomalyType = 'crop-stress-drift';

// ============================================================================
// RAW SATELLITE DATA (Layer 0: External Input)
// ============================================================================

/**
 * A single satellite observation for a region.
 * This is the atomic unit of vegetation data entering the system.
 * 
 * Contract: All downstream processing starts from this shape.
 * Real satellite feeds must be transformed to this format at ingestion time.
 */
export interface SatelliteObservation {
  /** Region identifier */
  regionId: string;
  
  /** ISO 8601 UTC timestamp of observation */
  timestamp: string;
  
  /** Normalized Difference Vegetation Index (-1 to 1) */
  ndvi: number;
  
  /** Cloud cover percentage (0-100) - for quality filtering */
  cloudCover: number;
  
  /** Pixel count contributing to this observation */
  pixelCount: number;
}

// ============================================================================
// REGION DEFINITIONS (Layer 1: Spatial Context)
// ============================================================================

/**
 * Definition of an agriculture monitoring region.
 * 
 * Regions are static geographic areas. Satellite observations are assigned
 * to regions based on whether they fall within the bounding polygon.
 * 
 * Contract: Region assignment is deterministic and testable.
 */
export interface AgricultureRegion {
  /** Unique identifier for the region */
  id: string;
  
  /** Human-readable name */
  name: string;
  
  /** Geographic area for display (e.g., "Midwest USA") */
  area: string;
  
  /** Primary crop type (for context, not logic) */
  primaryCrop: string;
  
  /** Centroid for map marker placement */
  centroid: GeoPoint;
  
  /** 
   * Bounding polygon vertices in clockwise order.
   * First and last points should be the same to close the polygon.
   */
  boundingPolygon: GeoPoint[];
  
  /**
   * Growing season months (1-12) for seasonal baseline construction.
   * Anomalies are only detected during growing season.
   */
  growingSeasonMonths: number[];
}

// ============================================================================
// AGGREGATED DATA (Layer 2: Temporal Summaries)
// ============================================================================

/**
 * Aggregated vegetation statistics for a region over a time window.
 * 
 * This is the output of the aggregation layer and input to baseline/detection.
 * It summarizes raw satellite observations into distributional summaries.
 * 
 * Contract: Anomaly detection ONLY sees this shape, never raw observations.
 */
export interface VegetationSnapshot {
  /** Region this snapshot belongs to */
  regionId: string;
  
  /** Time window identifier (ISO week: "2026-W18") */
  timeWindow: string;
  
  /** Week of year (1-52) for seasonal alignment */
  weekOfYear: number;
  
  /** Mean NDVI across all observations in this window */
  meanNDVI: number;
  
  /** Median NDVI */
  medianNDVI: number;
  
  /** 25th percentile NDVI */
  q1NDVI: number;
  
  /** 75th percentile NDVI */
  q3NDVI: number;
  
  /** Interquartile range (Q3 - Q1) */
  iqrNDVI: number;
  
  /** Standard deviation of NDVI */
  stdNDVI: number;
  
  /** Number of valid observations in this window */
  observationCount: number;
  
  /** Average cloud cover (for quality assessment) */
  avgCloudCover: number;
  
  /** ISO timestamp when this snapshot was computed */
  capturedAt: string;
  
  /** Data provenance flag */
  dataStatus: DataStatus;
}

// ============================================================================
// SEASONAL BASELINES (Layer 3: Historical Norms)
// ============================================================================

/**
 * Seasonal baseline for a region at a specific week of year.
 * 
 * CRITICAL: Vegetation patterns are highly seasonal.
 * Baselines must be built per-week-of-year, not globally.
 * 
 * Built from multiple years of historical VegetationSnapshots
 * for the SAME week of year.
 * 
 * Contract: Uses median and IQR for robustness against outliers.
 */
export interface SeasonalVegetationBaseline {
  /** Region this baseline represents */
  regionId: string;
  
  /** Week of year (1-52) this baseline applies to */
  weekOfYear: number;
  
  /** Display string for baseline period (e.g., "2018–2023") */
  baselineWindow: string;
  
  /** Number of years contributing to this baseline */
  yearCount: number;
  
  /** Baseline median NDVI for this week of year */
  baselineMedianNDVI: number;
  
  /** Baseline IQR for normalization */
  baselineIQRNDVI: number;
  
  /** Mean observation count per week (for stability assessment) */
  baselineMeanObservationCount: number;
  
  /** Standard deviation of observation counts */
  baselineStdObservationCount: number;
  
  /** Flag indicating if baseline is stable enough for detection */
  isStable: boolean;
  
  /** Reason if not stable */
  stabilityNotes?: string;
  
  /** Data provenance flag */
  dataStatus: DataStatus;
}

// ============================================================================
// COMPUTED ANOMALIES (Layer 4: Detection Output)
// ============================================================================

/**
 * A computed crop stress anomaly ready for presentation.
 * 
 * This is the output of agriculture anomaly detection.
 * The UI layer ONLY sees this shape.
 * 
 * Contract: UI never touches raw satellite data or VegetationSnapshots.
 */
export interface CropStressAnomaly {
  /** Domain discriminator */
  domain: 'agriculture';
  
  /** Anomaly type */
  type: 'crop-stress-drift';
  
  /** Region where anomaly was detected */
  regionId: string;
  
  /** Human-readable region name */
  regionName: string;
  
  /** Geographic area for display */
  area: string;
  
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
// UNIFIED ANOMALY TYPE
// ============================================================================

/**
 * Union type for all anomalies across domains.
 * Used by UI layer to render anomalies uniformly.
 */
export type UnifiedAnomaly = 
  | { domain: 'shipping'; anomaly: import('../ais-pipeline/ais-contracts').ComputedAnomaly | import('../ais-pipeline/ais-contracts').TypedComputedAnomaly }
  | { domain: 'agriculture'; anomaly: CropStressAnomaly };

// ============================================================================
// PIPELINE METADATA
// ============================================================================

/**
 * Status of the agriculture pipeline for a region.
 */
export interface AgricultureRegionStatus {
  regionId: string;
  hasSeasonalBaselines: boolean;
  seasonalBaselineCount: number; // Out of 52 weeks
  stableBaselineCount: number;
  hasRecentObservations: boolean;
  observationWindowCount: number;
  lastObservationWindow: string | null;
  isGrowingSeason: boolean;
  dataStatus: DataStatus;
}

/**
 * Agriculture pipeline health summary.
 */
export interface AgriculturePipelineStatus {
  regionsWithBaselines: number;
  regionsWithObservations: number;
  regionsReady: number; // Both baseline and observations
  totalRegions: number;
  dataStatus: DataStatus;
  lastUpdated: string;
  
  /** Whether live satellite data is enabled */
  liveMode?: boolean;
  
  /** Whether pipeline is in warm-up (suppressing all anomalies) */
  warmUpActive?: boolean;
  
  /** Weeks of historical data loaded for warm-up */
  warmUpWeeksLoaded?: number;
  
  /** Weeks required for warm-up completion */
  warmUpWeeksRequired?: number;
}

// Re-export for convenience
export type { GeoPoint, DataStatus, SignalStrength } from '../ais-pipeline/ais-contracts';

