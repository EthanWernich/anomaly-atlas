/**
 * AIS Pipeline Module
 * 
 * Production-grade data pipeline for shipping anomaly detection.
 * 
 * ARCHITECTURE:
 * 
 *   Layer 0: Ingestion
 *   ├── Validates raw AIS positions
 *   ├── Normalizes timestamps
 *   └── Discards invalid data
 *   
 *   Layer 1: Spatial Context
 *   ├── Defines shipping corridors
 *   ├── Assigns positions to corridors
 *   └── Deterministic spatial assignment
 *   
 *   Layer 2: Aggregation
 *   ├── Groups positions by corridor + time window
 *   ├── Produces RouteSnapshot objects
 *   └── No knowledge of baselines or anomalies
 *   
 *   Layer 3: Baseline
 *   ├── Builds normalized distributions from history
 *   ├── No knowledge of current observations
 *   └── Pure historical reference
 *   
 *   Layer 4: Detection
 *   ├── Compares observations to baselines
 *   ├── Tracks persistence across windows
 *   └── Produces ComputedAnomaly objects
 *   
 *   Layer 5: Presentation (handled by UI components)
 *   └── Only sees ComputedAnomaly shape
 * 
 * LAYER ISOLATION:
 * - Each layer only depends on lower layers
 * - No layer reaches "across" to other layers
 * - Anomaly logic never touches raw AIS data
 * - UI never touches anything below ComputedAnomaly
 * 
 * TO ADD REAL AIS DATA:
 * 1. Create new service that fetches from AIS API
 * 2. Transform API response to AISPosition[]
 * 3. Pass to AISIngestionService.ingest()
 * 4. Call AISIngestionService.setDataStatus('observed')
 * 5. Delete mock-ais-source.ts
 * 
 * NO OTHER CHANGES REQUIRED.
 */

// Data contracts (stable interfaces)
export * from './ais-contracts';

// Layer 1: Spatial context
export * from './corridors';

// Layer 0: Ingestion
export { AISIngestionService } from './ingestion.service';

// Layer 2: Aggregation
export { AISAggregationService } from './aggregation.service';

// Layer 3: Baseline
export { BaselineBuilderService } from './baseline.service';

// Layer 4: Pipeline orchestration
export { AISPipelineService } from './pipeline.service';

// Layer 5: Suppression (silence as first-class output)
export {
  shouldSurfaceAnomaly,
  SuppressionAuditLog,
  DEFAULT_SUPPRESSION_CONFIG,
} from './suppression';
export type {
  SuppressionReason,
  SuppressionResult,
  SuppressionContext,
  SuppressionConfig,
  SuppressedAnomalyLog,
} from './suppression';

// Mock data source (replaced when real AIS available)
export {
  generateHistoricalAISData,
  generateObservationAISData,
  getMockDataStatus,
} from './mock-ais-source';

// ============================================================================
// PORT DWELL DETECTION (New Anomaly Type)
// ============================================================================

// Layer 1: Port spatial context
export * from './ports';

// Layer 2: Port dwell aggregation
export { PortDwellAggregationService } from './port-dwell-aggregation.service';

// Layer 3: Port dwell baseline
export { PortDwellBaselineService } from './port-dwell-baseline.service';

// Layer 4: Port dwell detection
export { PortDwellDetectorService } from './port-dwell-detector.service';

// Layer 4: Port dwell pipeline orchestration
export { PortDwellPipelineService } from './port-dwell-pipeline.service';

// Mock port dwell data source
export {
  generateHistoricalDwellSnapshots,
  generateObservationDwellSnapshots,
  generateHistoricalDwellEvents,
  generateObservationDwellEvents,
} from './mock-port-dwell-data';

// Narrative templates (language consistency)
export {
  buildNarrative,
  buildSpatialDriftNarrative,
  getConfidenceNote,
  formatObservationWindow,
  formatBaselineWindow,
  isNarrativeValid,
  isConfidenceNoteValid,
  CONFIDENCE_NOTES,
  HISTORICAL_NOTES,
} from './narrative-templates';
export type { NarrativeComponents } from './narrative-templates';

// ============================================================================
// REAL AIS DATA INTEGRATION
// ============================================================================

// Real AIS data loader (CSV/JSON parsing)
export {
  RealAISLoader,
  createAISHubLoader,
  createMarineTrafficLoader,
  createGenericJSONLoader,
  AIS_HUB_FIELD_MAPPING,
  MARINE_TRAFFIC_FIELD_MAPPING,
  GENERIC_JSON_FIELD_MAPPING,
} from './real-ais-loader';
export type {
  AISFieldMapping,
  LoadResult,
} from './real-ais-loader';

// Real AIS pipeline service (data integration)
export {
  RealAISPipelineService,
  DEFAULT_BACKFILL_CONFIG,
} from './real-ais-pipeline.service';
export type {
  BackfillConfig,
  IngestionStats,
} from './real-ais-pipeline.service';

// Pipeline logger (internal only)
export {
  PipelineLogger,
  pipelineLogger,
} from './pipeline-logger';
export type {
  LogLevel,
  LogCategory,
  LogEntry,
} from './pipeline-logger';

