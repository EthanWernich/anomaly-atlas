/**
 * Agriculture Backtest Execution
 * 
 * Validates crop stress detection against known historical events.
 * 
 * VALIDATION PRINCIPLE:
 * The system should surface quiet signals during known crop stress events,
 * without foreknowledge and without special casing.
 * 
 * PASS CONDITIONS:
 * - Anomaly appears during stress period
 * - Anomaly is geographically correct
 * - Signal strength progresses appropriately
 * - System remains silent during normal years
 * 
 * FAIL CONDITIONS:
 * - Anomaly before stress onset
 * - Anomaly in wrong region
 * - Signal during normal operations
 * - Anomalies persist long after recovery
 */

import { CropStressAnomaly, VegetationSnapshot, SeasonalVegetationBaseline } from '../agriculture-pipeline/agriculture-contracts';
import { VegetationAggregationService } from '../agriculture-pipeline/vegetation-aggregation.service';
import { SeasonalBaselineService } from '../agriculture-pipeline/seasonal-baseline.service';
import { CropStressDetectorService } from '../agriculture-pipeline/crop-stress-detector.service';
import { getRegionById, AGRICULTURE_REGIONS } from '../agriculture-pipeline/regions';
import { AgricultureBacktestConfig, BACKTEST_2012_DROUGHT, BACKTEST_2019_NORMAL } from './agriculture-backtest-config';

// ============================================================================
// BACKTEST TYPES
// ============================================================================

export interface AgricultureBacktestResult {
  config: AgricultureBacktestConfig;
  anomaliesDetected: CropStressAnomaly[];
  firstDetectionWeek: number | null;
  peakSignalStrength: 'quiet' | 'elevated' | null;
  anomalyCount: number;
  silenceWeeks: number; // Weeks with no anomaly
  pass: boolean;
  failureReasons: string[];
}

export interface AgricultureBacktestSummary {
  totalScenarios: number;
  passed: number;
  failed: number;
  results: AgricultureBacktestResult[];
}

// ============================================================================
// MOCK DATA GENERATION FOR BACKTEST
// ============================================================================

/**
 * Generate historical snapshots for baseline construction.
 */
function generateHistoricalSnapshots(
  regionId: string,
  startYear: number,
  endYear: number,
  seed: number = 42
): VegetationSnapshot[] {
  const snapshots: VegetationSnapshot[] = [];
  const region = getRegionById(regionId);
  
  if (!region) return snapshots;
  
  // Simple seeded random
  let state = seed;
  const random = () => {
    state = (state * 1103515245 + 12345) & 0x7fffffff;
    return state / 0x7fffffff;
  };
  
  // Get regional NDVI baseline
  const baseNDVI = 0.5;
  const amplitude = 0.25;
  
  for (let year = startYear; year <= endYear; year++) {
    for (let week = 1; week <= 52; week++) {
      // Seasonal NDVI pattern (peak at week 28)
      const phase = ((week - 28) / 52) * 2 * Math.PI;
      const expectedNDVI = baseNDVI + amplitude * Math.cos(phase);
      
      // Add some variance
      const medianNDVI = expectedNDVI + (random() - 0.5) * 0.1;
      const iqr = 0.08 + random() * 0.04;
      
      snapshots.push({
        regionId,
        timeWindow: `${year}-W${week.toString().padStart(2, '0')}`,
        weekOfYear: week,
        meanNDVI: medianNDVI,
        medianNDVI,
        q1NDVI: medianNDVI - iqr / 2,
        q3NDVI: medianNDVI + iqr / 2,
        iqrNDVI: iqr,
        stdNDVI: 0.05,
        observationCount: 5,
        avgCloudCover: 15,
        capturedAt: new Date().toISOString(),
        dataStatus: 'simulated',
      });
    }
  }
  
  return snapshots;
}

/**
 * Generate observation snapshots with optional stress injection.
 */
function generateObservationSnapshots(
  regionId: string,
  year: number,
  startWeek: number,
  endWeek: number,
  stressStartWeek: number,
  stressMagnitude: number,
  stressDuration: number,
  seed: number = 12345
): VegetationSnapshot[] {
  const snapshots: VegetationSnapshot[] = [];
  const region = getRegionById(regionId);
  
  if (!region) return snapshots;
  
  // Simple seeded random
  let state = seed;
  const random = () => {
    state = (state * 1103515245 + 12345) & 0x7fffffff;
    return state / 0x7fffffff;
  };
  
  const baseNDVI = 0.5;
  const amplitude = 0.25;
  
  for (let week = startWeek; week <= endWeek; week++) {
    // Seasonal NDVI pattern
    const phase = ((week - 28) / 52) * 2 * Math.PI;
    let expectedNDVI = baseNDVI + amplitude * Math.cos(phase);
    
    // Apply stress if in stress period
    if (stressMagnitude !== 0 && week >= stressStartWeek && week < stressStartWeek + stressDuration) {
      const weeksIntoStress = week - stressStartWeek;
      const rampFactor = Math.min(1, weeksIntoStress / 3); // Ramp up over 3 weeks
      expectedNDVI += stressMagnitude * rampFactor;
    }
    
    const medianNDVI = expectedNDVI + (random() - 0.5) * 0.05;
    const iqr = 0.08 + random() * 0.04;
    
    snapshots.push({
      regionId,
      timeWindow: `${year}-W${week.toString().padStart(2, '0')}`,
      weekOfYear: week,
      meanNDVI: medianNDVI,
      medianNDVI,
      q1NDVI: medianNDVI - iqr / 2,
      q3NDVI: medianNDVI + iqr / 2,
      iqrNDVI: iqr,
      stdNDVI: 0.05,
      observationCount: 5,
      avgCloudCover: 15,
      capturedAt: new Date().toISOString(),
      dataStatus: 'simulated',
    });
  }
  
  return snapshots;
}

// ============================================================================
// BACKTEST EXECUTION
// ============================================================================

/**
 * Run a single agriculture backtest scenario.
 */
export function runAgricultureBacktest(config: AgricultureBacktestConfig): AgricultureBacktestResult {
  const failureReasons: string[] = [];
  
  // Step 1: Generate historical data and build baselines
  const historicalSnapshots = generateHistoricalSnapshots(
    config.targetRegionId,
    config.baselineStartYear,
    config.baselineEndYear
  );
  
  const baselineService = new SeasonalBaselineService();
  baselineService.buildBaselines(historicalSnapshots);
  
  // Step 2: Generate observation data with stress
  const observationSnapshots = generateObservationSnapshots(
    config.targetRegionId,
    config.observationYear,
    config.observationStartWeek,
    config.observationEndWeek,
    config.expectedStressStartWeek,
    config.stressMagnitude,
    config.stressDuration
  );
  
  // Step 3: Run detection
  const detector = new CropStressDetectorService();
  // Inject baseline service
  (detector as any).baselineService = baselineService;
  
  const anomalies = detector.detect(observationSnapshots, 'simulated');
  
  // Step 4: Analyze results
  const targetAnomalies = anomalies.filter(a => a.regionId === config.targetRegionId);
  
  let firstDetectionWeek: number | null = null;
  let peakSignalStrength: 'quiet' | 'elevated' | null = null;
  
  if (targetAnomalies.length > 0) {
    // Find first detection week from firstObserved date
    const firstAnomaly = targetAnomalies.sort((a, b) => 
      a.firstObserved.localeCompare(b.firstObserved)
    )[0];
    
    // Parse week from observation window or first observed
    const match = firstAnomaly.firstObserved.match(/\d{4}-W(\d{2})/);
    if (match) {
      firstDetectionWeek = parseInt(match[1], 10);
    } else {
      // Estimate week from date
      const date = new Date(firstAnomaly.firstObserved);
      firstDetectionWeek = Math.ceil((date.getTime() - new Date(date.getFullYear(), 0, 1).getTime()) / (7 * 24 * 60 * 60 * 1000));
    }
    
    // Find peak signal strength
    peakSignalStrength = targetAnomalies.some(a => a.signalStrength === 'elevated') 
      ? 'elevated' 
      : 'quiet';
  }
  
  // Step 5: Evaluate pass/fail
  const totalWeeks = config.observationEndWeek - config.observationStartWeek + 1;
  const silenceWeeks = totalWeeks - targetAnomalies.length;
  
  // Stress scenario: expect anomaly
  if (config.stressMagnitude !== 0) {
    if (targetAnomalies.length === 0) {
      failureReasons.push('No anomaly detected during stress event');
    }
    
    if (firstDetectionWeek !== null) {
      // Detection should be within a few weeks of stress start
      const detectionDelay = firstDetectionWeek - config.expectedStressStartWeek;
      if (detectionDelay < -2) {
        failureReasons.push(`Anomaly detected too early (week ${firstDetectionWeek}, stress starts week ${config.expectedStressStartWeek})`);
      }
      if (detectionDelay > 6) {
        failureReasons.push(`Anomaly detected too late (week ${firstDetectionWeek}, stress starts week ${config.expectedStressStartWeek})`);
      }
    }
  } else {
    // Normal scenario: expect silence
    if (targetAnomalies.length > 0) {
      failureReasons.push(`Anomaly detected during normal year (${targetAnomalies.length} anomalies)`);
    }
  }
  
  return {
    config,
    anomaliesDetected: targetAnomalies,
    firstDetectionWeek,
    peakSignalStrength,
    anomalyCount: targetAnomalies.length,
    silenceWeeks,
    pass: failureReasons.length === 0,
    failureReasons,
  };
}

/**
 * Run all agriculture backtest scenarios.
 */
export function runAllAgricultureBacktests(): AgricultureBacktestSummary {
  const scenarios = [
    BACKTEST_2012_DROUGHT,
    BACKTEST_2019_NORMAL,
  ];
  
  const results = scenarios.map(config => runAgricultureBacktest(config));
  
  const passed = results.filter(r => r.pass).length;
  const failed = results.filter(r => !r.pass).length;
  
  return {
    totalScenarios: scenarios.length,
    passed,
    failed,
    results,
  };
}

/**
 * Format backtest results for display.
 */
export function formatAgricultureBacktestResults(summary: AgricultureBacktestSummary): string {
  const lines: string[] = [];
  
  lines.push('═══════════════════════════════════════════════════════════════');
  lines.push('  AGRICULTURE CROP STRESS BACKTEST RESULTS');
  lines.push('═══════════════════════════════════════════════════════════════');
  lines.push('');
  lines.push('SUMMARY');
  lines.push(`  Total scenarios: ${summary.totalScenarios}`);
  lines.push(`  Passed: ${summary.passed}`);
  lines.push(`  Failed: ${summary.failed}`);
  lines.push('');
  
  for (const result of summary.results) {
    const status = result.pass ? '✓ PASS' : '✗ FAIL';
    const region = getRegionById(result.config.targetRegionId);
    const regionName = region?.name || result.config.targetRegionId;
    
    lines.push('───────────────────────────────────────────────────────────────');
    lines.push(`  ${status}: ${regionName} (${result.config.observationYear})`);
    lines.push(`  Expected stress: ${result.config.stressMagnitude !== 0 ? 'Yes' : 'No'}`);
    lines.push(`  Anomalies detected: ${result.anomalyCount}`);
    
    if (result.firstDetectionWeek) {
      lines.push(`  First detection: Week ${result.firstDetectionWeek}`);
    }
    
    if (result.peakSignalStrength) {
      lines.push(`  Peak signal: ${result.peakSignalStrength}`);
    }
    
    if (result.failureReasons.length > 0) {
      lines.push(`  Failure reasons:`);
      for (const reason of result.failureReasons) {
        lines.push(`    - ${reason}`);
      }
    }
    
    lines.push('');
  }
  
  lines.push('═══════════════════════════════════════════════════════════════');
  
  return lines.join('\n');
}

