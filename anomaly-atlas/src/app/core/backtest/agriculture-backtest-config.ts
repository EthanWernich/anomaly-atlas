/**
 * Agriculture Backtest Configuration
 * 
 * Backtest: 2012 US Midwest Drought
 * 
 * Event: Severe drought across the US Corn Belt during summer 2012.
 * This was one of the most significant droughts since the 1950s,
 * causing widespread crop stress visible in satellite NDVI data.
 * 
 * VALIDATION PRINCIPLE:
 * This backtest validates that the crop stress detection system
 * would have surfaced a quiet signal during a known historical event,
 * without foreknowledge and without assistance.
 */

export interface AgricultureBacktestConfig {
  /** Target region for stress detection */
  targetRegionId: string;
  
  /** Baseline period (years before event) */
  baselineStartYear: number;
  baselineEndYear: number;
  
  /** Observation period */
  observationYear: number;
  observationStartWeek: number;
  observationEndWeek: number;
  
  /** Expected stress timing */
  expectedStressStartWeek: number;
  expectedStressPeakWeek: number;
  
  /** Stress characteristics */
  stressMagnitude: number; // NDVI decline relative to baseline
  stressDuration: number; // weeks
}

/**
 * 2012 US Midwest Drought Backtest
 * 
 * Timeline:
 * - May 2012: Drought conditions begin developing
 * - June 2012: Severe drought spreads across Corn Belt
 * - July 2012: Peak stress, NDVI significantly below normal
 * - August 2012: Conditions persist
 * - September 2012: Some recovery begins
 * 
 * Expected behavior:
 * - Quiet signal should emerge around weeks 24-26 (June)
 * - Signal should elevate by weeks 28-30 (July)
 * - Signal should persist through week 36 (early September)
 */
export const BACKTEST_2012_DROUGHT: AgricultureBacktestConfig = {
  targetRegionId: 'us-corn-belt',
  
  // Baseline: 2007-2011 (5 years before drought)
  baselineStartYear: 2007,
  baselineEndYear: 2011,
  
  // Observation: 2012 growing season
  observationYear: 2012,
  observationStartWeek: 14, // Early April
  observationEndWeek: 40, // Early October
  
  // Expected stress timing
  expectedStressStartWeek: 24, // Mid-June
  expectedStressPeakWeek: 30, // Late July
  
  // Stress characteristics
  stressMagnitude: -0.15, // ~15% NDVI decline
  stressDuration: 12, // weeks
};

/**
 * 2021 Brazil Drought Backtest
 * 
 * Brazil experienced significant drought in 2021, affecting
 * soybean production in Mato Grosso.
 */
export const BACKTEST_2021_BRAZIL: AgricultureBacktestConfig = {
  targetRegionId: 'brazil-mato-grosso',
  
  // Baseline: 2016-2020
  baselineStartYear: 2016,
  baselineEndYear: 2020,
  
  // Observation: 2021 growing season (Southern Hemisphere)
  observationYear: 2021,
  observationStartWeek: 40, // October (start of growing season)
  observationEndWeek: 52,
  
  // Expected stress timing
  expectedStressStartWeek: 44, // Early November
  expectedStressPeakWeek: 48, // Early December
  
  // Stress characteristics
  stressMagnitude: -0.12,
  stressDuration: 8,
};

/**
 * Silence Test: Normal Year (No Anomaly Expected)
 * 
 * 2019 was a relatively normal year for US Corn Belt.
 * System should remain silent.
 */
export const BACKTEST_2019_NORMAL: AgricultureBacktestConfig = {
  targetRegionId: 'us-corn-belt',
  
  baselineStartYear: 2014,
  baselineEndYear: 2018,
  
  observationYear: 2019,
  observationStartWeek: 14,
  observationEndWeek: 40,
  
  // No expected stress
  expectedStressStartWeek: 0,
  expectedStressPeakWeek: 0,
  
  stressMagnitude: 0, // No stress
  stressDuration: 0,
};

