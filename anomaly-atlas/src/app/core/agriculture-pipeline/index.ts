/**
 * Agriculture Pipeline Module
 * 
 * Public API for agriculture anomaly detection.
 * 
 * DOMAIN: Agriculture (Crop Stress Drift)
 * 
 * This module is independent of shipping.
 * Cross-domain agreement is handled in the agreement module.
 * 
 * DATA SOURCE:
 * - Controlled by AGRICULTURE_DATA_MODE in agriculture-config.ts
 * - Set to "MOCK" for synthetic data, "LIVE" for MODIS satellite data
 * - No logic branching downstream - pipeline is source-agnostic
 */

// Configuration
export {
  AGRICULTURE_DATA_MODE,
  LIVE_DATA_SOURCE,
  WARMUP_CONFIG,
  getLiveDataCredentials,
  isLiveDataConfigured,
} from './agriculture-config';
export type { AgricultureDataMode, LiveDataCredentials } from './agriculture-config';

// Contracts
export * from './agriculture-contracts';

// Region definitions
export * from './regions';

// Services
export { VegetationAggregationService } from './vegetation-aggregation.service';
export { SeasonalBaselineService } from './seasonal-baseline.service';
export { CropStressDetectorService } from './crop-stress-detector.service';
export { AgriculturePipelineService } from './agriculture-pipeline.service';

// Data source (unified mock/live loader)
export { VegetationDataSource } from './vegetation-data-source';

// Live data loader (internal, used by VegetationDataSource)
export { LiveVegetationLoader } from './live-vegetation-loader';

// Mock data generators (for testing/backtesting)
export {
  generateHistoricalVegetationData,
  generateObservationVegetationData,
  generateMockSnapshots,
} from './mock-vegetation-data';

