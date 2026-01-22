/**
 * Agriculture Pipeline Configuration
 * 
 * Central configuration for the agriculture data pipeline.
 * 
 * SWITCHING RULE:
 * Change AGRICULTURE_DATA_MODE to switch between mock and live.
 * No logic branching based on source in downstream code.
 * The pipeline is source-agnostic.
 */

// ============================================================================
// DATA MODE CONFIGURATION
// ============================================================================

/**
 * Data source mode for agriculture pipeline.
 * 
 * - "MOCK": Use synthetic data from mock-vegetation-data.ts
 * - "LIVE": Use real MODIS MOD13Q1 satellite data
 */
export type AgricultureDataMode = 'MOCK' | 'LIVE';

/**
 * Current data source mode.
 * 
 * CHANGE THIS TO SWITCH DATA SOURCES.
 * No other code changes required.
 */
export const AGRICULTURE_DATA_MODE: AgricultureDataMode = 'LIVE';

// ============================================================================
// LIVE DATA SOURCE CONFIGURATION
// ============================================================================

/**
 * Live data source specification.
 * 
 * PRIMARY SOURCE: MODIS MOD13Q1
 * - Product: MOD13Q1 (Terra MODIS Vegetation Indices)
 * - Resolution: 250m
 * - Temporal: 16-day composite
 * - Coverage: Global
 * - Band: NDVI (_250m_16_days_NDVI)
 * - Scale factor: 0.0001 (raw values / 10000 = NDVI)
 * - Valid range: -2000 to 10000 (scaled: -0.2 to 1.0)
 * 
 * API: NASA AppEEARS (Application for Extracting and Exploring Analysis Ready Samples)
 * - Endpoint: https://appeears.earthdatacloud.nasa.gov/api
 * - Authentication: NASA Earthdata Bearer Token
 * - Task-based workflow: Submit -> Poll -> Download
 * 
 * DO NOT mix with other sensors (Sentinel-2, Landsat) until MODIS is stable.
 */
export const LIVE_DATA_SOURCE = {
  product: 'MOD13Q1.061',
  layer: '_250m_16_days_NDVI',
  resolution: 250, // meters
  temporalResolution: 16, // days
  scaleFactor: 0.0001,
  validRange: { min: -2000, max: 10000 },
  noDataValue: -3000,
  apiEndpoint: 'https://appeears.earthdatacloud.nasa.gov/api',
} as const;

// ============================================================================
// WARM-UP CONFIGURATION
// ============================================================================

/**
 * Warm-up period requirements.
 * 
 * RULE: No agriculture anomalies may surface until warm-up is complete.
 * During warm-up, all anomalies are suppressed silently.
 * No "warming up" indicators in UI.
 */
export const WARMUP_CONFIG = {
  /** Minimum seasonal cycles before allowing anomaly surfacing */
  minSeasonalCycles: 2,
  
  /** Weeks per seasonal cycle */
  weeksPerCycle: 52,
  
  /** Total weeks required for warm-up */
  get totalWeeksRequired(): number {
    return this.minSeasonalCycles * this.weeksPerCycle; // 104 weeks
  },
  
  /** Whether to use historical replay for faster warm-up */
  useHistoricalReplay: true,
  
  /** Historical years to replay if useHistoricalReplay is true */
  replayYears: [2019, 2020, 2021, 2022, 2023],
} as const;

// ============================================================================
// CREDENTIAL CONFIGURATION
// ============================================================================

/**
 * Live data credentials.
 * 
 * SECURITY: These should be loaded from environment variables.
 * Never commit actual credentials to source control.
 */
export interface LiveDataCredentials {
  /** NASA Earthdata API token */
  earthdataToken?: string;
}

/**
 * Get credentials from environment.
 * Returns undefined if not configured.
 */
export function getLiveDataCredentials(): LiveDataCredentials {
  // In browser environment, these would come from a secure config service
  // For now, return empty (live mode will fail gracefully)
  return {
    earthdataToken: undefined,
  };
}

/**
 * Check if live data is properly configured.
 */
export function isLiveDataConfigured(): boolean {
  if (AGRICULTURE_DATA_MODE !== 'LIVE') {
    return false;
  }
  
  const credentials = getLiveDataCredentials();
  return !!credentials.earthdataToken;
}

