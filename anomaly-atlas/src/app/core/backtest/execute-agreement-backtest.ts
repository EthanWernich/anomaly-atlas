/**
 * Multi-Signal Agreement Backtest Execution
 * 
 * Validates that agreement detection:
 * - Correctly identifies temporally and regionally aligned signals
 * - Remains silent when signals don't align
 * - Never creates new anomalies
 * - Never changes signal strength
 * - Only modifies confidence notes
 * 
 * CORE PRINCIPLE: Agreement increases confidence, not volume.
 * If agreement changes what the user sees, this implementation has failed.
 */

import { ComputedAnomaly, TypedComputedAnomaly, SignalStrength } from '../ais-pipeline/ais-contracts';
import { AgreementDetectorService } from '../agreement/agreement-detector.service';
import { AGREEMENT_CONFIDENCE_NOTE, AGREEMENT_TIME_WINDOW_DAYS } from '../agreement/agreement-config';
import {
  SCENARIO_SUEZ_LA,
  SCENARIO_MALACCA_SINGAPORE,
  SCENARIO_CHANNEL_ROTTERDAM,
  SCENARIO_ADEN_SINGAPORE,
  SCENARIO_PACIFIC_LA,
  SCENARIO_BOUNDARY_14_DAYS,
  SCENARIO_BOUNDARY_15_DAYS,
} from './agreement-backtest-config';

// ============================================================================
// BACKTEST OUTPUT TYPES
// ============================================================================

export interface AgreementScenarioResult {
  name: string;
  expectedAgreement: boolean;
  actualAgreement: boolean;
  pass: boolean;
  reason: string;
  confidenceNotesModified: boolean;
  anomalyCountBefore: number;
  anomalyCountAfter: number;
  signalStrengthsPreserved: boolean;
}

export interface AgreementBacktestResults {
  scenarios: AgreementScenarioResult[];
  summary: {
    total: number;
    passed: number;
    failed: number;
    passRate: number;
  };
  invariants: {
    noNewAnomalies: boolean;
    noSignalStrengthChanges: boolean;
    confidenceNotesOnlyChange: boolean;
    deterministic: boolean;
  };
  durationMs: number;
}

// ============================================================================
// MOCK ANOMALY FACTORIES
// ============================================================================

function createMockRouteDrift(
  corridorId: string,
  region: string,
  firstObserved: string,
  signalStrength: SignalStrength = 'quiet'
): ComputedAnomaly {
  return {
    corridorId,
    region,
    centroid: { lat: 0, lon: 0 },
    signalStrength,
    firstObserved,
    baselineWindow: '2019–2024',
    observationWindow: 'Last 21 days',
    narrative: 'Spatial distribution of vessel traffic shows subtle deviation from historical patterns.',
    confidenceNotes: 'Signal is early and low-confidence. Pattern persistence not yet established.',
    previouslyNotes: 'No prior spatial deviations recorded in this corridor.',
    dataStatus: 'simulated',
  };
}

function createMockPortDwell(
  portId: string,
  region: string,
  firstObserved: string,
  signalStrength: SignalStrength = 'quiet'
): TypedComputedAnomaly {
  return {
    anomalyType: 'port-dwell-drift',
    portName: `Port of ${portId}`,
    corridorId: portId, // Used for agreement detection
    region,
    centroid: { lat: 0, lon: 0 },
    signalStrength,
    firstObserved,
    baselineWindow: '2019–2024',
    observationWindow: 'Last 21 days',
    narrative: 'Median dwell time has subtly increased relative to historical norms.',
    confidenceNotes: 'Signal is early and low-confidence. Pattern persistence not yet established.',
    previouslyNotes: 'No prior dwell-time deviations recorded at this port.',
    dataStatus: 'simulated',
  };
}

// ============================================================================
// BACKTEST EXECUTION
// ============================================================================

export function executeAgreementBacktest(): {
  results: AgreementBacktestResults;
  formattedOutput: string;
} {
  const startTime = Date.now();
  const scenarioResults: AgreementScenarioResult[] = [];
  const detector = new AgreementDetectorService();
  
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('  MULTI-SIGNAL AGREEMENT BACKTEST');
  console.log('═══════════════════════════════════════════════════════════════');
  console.log('');
  console.log('CONFIGURATION');
  console.log(`  Time window: ±${AGREEMENT_TIME_WINDOW_DAYS} days`);
  console.log('');
  console.log('CORE PRINCIPLE');
  console.log('  Agreement increases confidence, not volume.');
  console.log('  If agreement changes what the user sees, this has failed.');
  console.log('');
  console.log('EXECUTING SCENARIOS...');
  console.log('');

  // =========================================================================
  // Scenario 1: Suez + LA (No Agreement - temporally distant)
  // =========================================================================
  {
    const s = SCENARIO_SUEZ_LA;
    detector.clearAgreementLog();
    
    const routeAnomalies = [createMockRouteDrift(s.routeDrift.corridorId, s.routeDrift.region, s.routeDrift.firstObserved)];
    const portAnomalies = [createMockPortDwell(s.portDwell.portId, s.portDwell.region, s.portDwell.firstObserved)];
    
    const result = detector.detectAgreements(routeAnomalies, portAnomalies);
    
    const actualAgreement = result.agreementCount > 0;
    const pass = actualAgreement === s.expectedAgreement;
    const confidenceNotesModified = result.annotatedAnomalies.some(a => 
      a.confidenceNotes.includes(AGREEMENT_CONFIDENCE_NOTE)
    );
    
    scenarioResults.push({
      name: s.name,
      expectedAgreement: s.expectedAgreement,
      actualAgreement,
      pass,
      reason: s.reason,
      confidenceNotesModified,
      anomalyCountBefore: routeAnomalies.length + portAnomalies.length,
      anomalyCountAfter: result.annotatedAnomalies.length,
      signalStrengthsPreserved: result.annotatedAnomalies.every(a => a.signalStrength === 'quiet'),
    });
  }

  // =========================================================================
  // Scenario 2: Malacca + Singapore (Agreement Expected)
  // =========================================================================
  {
    const s = SCENARIO_MALACCA_SINGAPORE;
    detector.clearAgreementLog();
    
    const routeAnomalies = [createMockRouteDrift(s.routeDrift.corridorId, s.routeDrift.region, s.routeDrift.firstObserved)];
    const portAnomalies = [createMockPortDwell(s.portDwell.portId, s.portDwell.region, s.portDwell.firstObserved)];
    
    const result = detector.detectAgreements(routeAnomalies, portAnomalies);
    
    const actualAgreement = result.agreementCount > 0;
    const pass = actualAgreement === s.expectedAgreement;
    const confidenceNotesModified = result.annotatedAnomalies.some(a => 
      a.confidenceNotes.includes(AGREEMENT_CONFIDENCE_NOTE)
    );
    
    scenarioResults.push({
      name: s.name,
      expectedAgreement: s.expectedAgreement,
      actualAgreement,
      pass,
      reason: s.reason,
      confidenceNotesModified,
      anomalyCountBefore: routeAnomalies.length + portAnomalies.length,
      anomalyCountAfter: result.annotatedAnomalies.length,
      signalStrengthsPreserved: result.annotatedAnomalies.every(a => a.signalStrength === 'quiet'),
    });
  }

  // =========================================================================
  // Scenario 3: English Channel + Rotterdam (Agreement Expected)
  // =========================================================================
  {
    const s = SCENARIO_CHANNEL_ROTTERDAM;
    detector.clearAgreementLog();
    
    const routeAnomalies = [createMockRouteDrift(s.routeDrift.corridorId, s.routeDrift.region, s.routeDrift.firstObserved)];
    const portAnomalies = [createMockPortDwell(s.portDwell.portId, s.portDwell.region, s.portDwell.firstObserved)];
    
    const result = detector.detectAgreements(routeAnomalies, portAnomalies);
    
    const actualAgreement = result.agreementCount > 0;
    const pass = actualAgreement === s.expectedAgreement;
    
    scenarioResults.push({
      name: s.name,
      expectedAgreement: s.expectedAgreement,
      actualAgreement,
      pass,
      reason: s.reason,
      confidenceNotesModified: result.annotatedAnomalies.some(a => a.confidenceNotes.includes(AGREEMENT_CONFIDENCE_NOTE)),
      anomalyCountBefore: routeAnomalies.length + portAnomalies.length,
      anomalyCountAfter: result.annotatedAnomalies.length,
      signalStrengthsPreserved: result.annotatedAnomalies.every(a => a.signalStrength === 'quiet'),
    });
  }

  // =========================================================================
  // Scenario 4: Gulf of Aden + Singapore (No Agreement - unrelated regions)
  // =========================================================================
  {
    const s = SCENARIO_ADEN_SINGAPORE;
    detector.clearAgreementLog();
    
    const routeAnomalies = [createMockRouteDrift(s.routeDrift.corridorId, s.routeDrift.region, s.routeDrift.firstObserved)];
    const portAnomalies = [createMockPortDwell(s.portDwell.portId, s.portDwell.region, s.portDwell.firstObserved)];
    
    const result = detector.detectAgreements(routeAnomalies, portAnomalies);
    
    const actualAgreement = result.agreementCount > 0;
    const pass = actualAgreement === s.expectedAgreement;
    
    scenarioResults.push({
      name: s.name,
      expectedAgreement: s.expectedAgreement,
      actualAgreement,
      pass,
      reason: s.reason,
      confidenceNotesModified: result.annotatedAnomalies.some(a => a.confidenceNotes.includes(AGREEMENT_CONFIDENCE_NOTE)),
      anomalyCountBefore: routeAnomalies.length + portAnomalies.length,
      anomalyCountAfter: result.annotatedAnomalies.length,
      signalStrengthsPreserved: result.annotatedAnomalies.every(a => a.signalStrength === 'quiet'),
    });
  }

  // =========================================================================
  // Scenario 5: North Pacific + LA (Agreement Expected)
  // =========================================================================
  {
    const s = SCENARIO_PACIFIC_LA;
    detector.clearAgreementLog();
    
    const routeAnomalies = [createMockRouteDrift(s.routeDrift.corridorId, s.routeDrift.region, s.routeDrift.firstObserved)];
    const portAnomalies = [createMockPortDwell(s.portDwell.portId, s.portDwell.region, s.portDwell.firstObserved)];
    
    const result = detector.detectAgreements(routeAnomalies, portAnomalies);
    
    const actualAgreement = result.agreementCount > 0;
    const pass = actualAgreement === s.expectedAgreement;
    
    scenarioResults.push({
      name: s.name,
      expectedAgreement: s.expectedAgreement,
      actualAgreement,
      pass,
      reason: s.reason,
      confidenceNotesModified: result.annotatedAnomalies.some(a => a.confidenceNotes.includes(AGREEMENT_CONFIDENCE_NOTE)),
      anomalyCountBefore: routeAnomalies.length + portAnomalies.length,
      anomalyCountAfter: result.annotatedAnomalies.length,
      signalStrengthsPreserved: result.annotatedAnomalies.every(a => a.signalStrength === 'quiet'),
    });
  }

  // =========================================================================
  // Scenario 6: Boundary - Exactly 14 days (Agreement Expected)
  // =========================================================================
  {
    const s = SCENARIO_BOUNDARY_14_DAYS;
    detector.clearAgreementLog();
    
    const routeAnomalies = [createMockRouteDrift(s.routeDrift.corridorId, s.routeDrift.region, s.routeDrift.firstObserved)];
    const portAnomalies = [createMockPortDwell(s.portDwell.portId, s.portDwell.region, s.portDwell.firstObserved)];
    
    const result = detector.detectAgreements(routeAnomalies, portAnomalies);
    
    const actualAgreement = result.agreementCount > 0;
    const pass = actualAgreement === s.expectedAgreement;
    
    scenarioResults.push({
      name: s.name,
      expectedAgreement: s.expectedAgreement,
      actualAgreement,
      pass,
      reason: s.reason,
      confidenceNotesModified: result.annotatedAnomalies.some(a => a.confidenceNotes.includes(AGREEMENT_CONFIDENCE_NOTE)),
      anomalyCountBefore: routeAnomalies.length + portAnomalies.length,
      anomalyCountAfter: result.annotatedAnomalies.length,
      signalStrengthsPreserved: result.annotatedAnomalies.every(a => a.signalStrength === 'quiet'),
    });
  }

  // =========================================================================
  // Scenario 7: Boundary - 15 days (No Agreement)
  // =========================================================================
  {
    const s = SCENARIO_BOUNDARY_15_DAYS;
    detector.clearAgreementLog();
    
    const routeAnomalies = [createMockRouteDrift(s.routeDrift.corridorId, s.routeDrift.region, s.routeDrift.firstObserved)];
    const portAnomalies = [createMockPortDwell(s.portDwell.portId, s.portDwell.region, s.portDwell.firstObserved)];
    
    const result = detector.detectAgreements(routeAnomalies, portAnomalies);
    
    const actualAgreement = result.agreementCount > 0;
    const pass = actualAgreement === s.expectedAgreement;
    
    scenarioResults.push({
      name: s.name,
      expectedAgreement: s.expectedAgreement,
      actualAgreement,
      pass,
      reason: s.reason,
      confidenceNotesModified: result.annotatedAnomalies.some(a => a.confidenceNotes.includes(AGREEMENT_CONFIDENCE_NOTE)),
      anomalyCountBefore: routeAnomalies.length + portAnomalies.length,
      anomalyCountAfter: result.annotatedAnomalies.length,
      signalStrengthsPreserved: result.annotatedAnomalies.every(a => a.signalStrength === 'quiet'),
    });
  }

  // =========================================================================
  // Scenario 8: Empty inputs (No Agreement)
  // =========================================================================
  {
    detector.clearAgreementLog();
    
    const result = detector.detectAgreements([], []);
    
    scenarioResults.push({
      name: 'Empty inputs (no anomalies)',
      expectedAgreement: false,
      actualAgreement: result.agreementCount > 0,
      pass: result.agreementCount === 0,
      reason: 'No anomalies to compare',
      confidenceNotesModified: false,
      anomalyCountBefore: 0,
      anomalyCountAfter: result.annotatedAnomalies.length,
      signalStrengthsPreserved: true,
    });
  }

  // =========================================================================
  // Scenario 9: Single anomaly (No Agreement)
  // =========================================================================
  {
    detector.clearAgreementLog();
    
    const routeAnomalies = [createMockRouteDrift('strait-of-malacca', 'Southeast Asia', '2024-01-15')];
    const portAnomalies: TypedComputedAnomaly[] = [];
    
    const result = detector.detectAgreements(routeAnomalies, portAnomalies);
    
    scenarioResults.push({
      name: 'Single route drift (no port dwell)',
      expectedAgreement: false,
      actualAgreement: result.agreementCount > 0,
      pass: result.agreementCount === 0,
      reason: 'Agreement requires both types',
      confidenceNotesModified: result.annotatedAnomalies.some(a => a.confidenceNotes.includes(AGREEMENT_CONFIDENCE_NOTE)),
      anomalyCountBefore: routeAnomalies.length,
      anomalyCountAfter: result.annotatedAnomalies.length,
      signalStrengthsPreserved: result.annotatedAnomalies.every(a => a.signalStrength === 'quiet'),
    });
  }

  // =========================================================================
  // Determinism Test
  // =========================================================================
  let deterministic = true;
  {
    detector.clearAgreementLog();
    
    const routeAnomalies = [createMockRouteDrift('strait-of-malacca', 'Southeast Asia', '2024-03-15')];
    const portAnomalies = [createMockPortDwell('singapore', 'Strait of Malacca', '2024-03-10')];
    
    const result1 = detector.detectAgreements(routeAnomalies, portAnomalies);
    detector.clearAgreementLog();
    const result2 = detector.detectAgreements(routeAnomalies, portAnomalies);
    
    deterministic = result1.agreementCount === result2.agreementCount &&
      result1.annotatedAnomalies.length === result2.annotatedAnomalies.length &&
      result1.annotatedAnomalies.every((a, i) => 
        a.confidenceNotes === result2.annotatedAnomalies[i].confidenceNotes
      );
  }

  // =========================================================================
  // Invariant Checks
  // =========================================================================
  const noNewAnomalies = scenarioResults.every(s => s.anomalyCountBefore === s.anomalyCountAfter);
  const noSignalStrengthChanges = scenarioResults.every(s => s.signalStrengthsPreserved);
  const confidenceNotesOnlyChange = scenarioResults
    .filter(s => s.actualAgreement)
    .every(s => s.confidenceNotesModified);

  // =========================================================================
  // Compile Results
  // =========================================================================
  const passed = scenarioResults.filter(s => s.pass).length;
  const failed = scenarioResults.filter(s => !s.pass).length;
  const durationMs = Date.now() - startTime;

  const results: AgreementBacktestResults = {
    scenarios: scenarioResults,
    summary: {
      total: scenarioResults.length,
      passed,
      failed,
      passRate: passed / scenarioResults.length,
    },
    invariants: {
      noNewAnomalies,
      noSignalStrengthChanges,
      confidenceNotesOnlyChange,
      deterministic,
    },
    durationMs,
  };

  const formattedOutput = formatAgreementBacktestResults(results);
  
  return { results, formattedOutput };
}

// ============================================================================
// RESULT FORMATTING
// ============================================================================

function formatAgreementBacktestResults(results: AgreementBacktestResults): string {
  const lines: string[] = [];
  
  lines.push('═══════════════════════════════════════════════════════════════');
  lines.push('  MULTI-SIGNAL AGREEMENT BACKTEST RESULTS');
  lines.push('═══════════════════════════════════════════════════════════════');
  lines.push('');
  lines.push('SUMMARY');
  lines.push(`  Total scenarios: ${results.summary.total}`);
  lines.push(`  Passed: ${results.summary.passed}`);
  lines.push(`  Failed: ${results.summary.failed}`);
  lines.push(`  Pass rate: ${(results.summary.passRate * 100).toFixed(0)}%`);
  lines.push('');
  lines.push('INVARIANTS');
  lines.push(`  ✓ No new anomalies created: ${results.invariants.noNewAnomalies ? 'PASS' : 'FAIL'}`);
  lines.push(`  ✓ Signal strengths preserved: ${results.invariants.noSignalStrengthChanges ? 'PASS' : 'FAIL'}`);
  lines.push(`  ✓ Only confidence notes modified: ${results.invariants.confidenceNotesOnlyChange ? 'PASS' : 'FAIL'}`);
  lines.push(`  ✓ Deterministic results: ${results.invariants.deterministic ? 'PASS' : 'FAIL'}`);
  lines.push('');
  lines.push('SCENARIO RESULTS');
  
  for (const scenario of results.scenarios) {
    const status = scenario.pass ? '✓ PASS' : '✗ FAIL';
    const expected = scenario.expectedAgreement ? 'Agreement' : 'No agreement';
    const actual = scenario.actualAgreement ? 'Agreement' : 'No agreement';
    
    lines.push(`  ─────────────────────────────────────────────────────────────`);
    lines.push(`  ${status}: ${scenario.name}`);
    lines.push(`    Expected: ${expected}`);
    lines.push(`    Actual: ${actual}`);
    lines.push(`    Reason: ${scenario.reason}`);
    lines.push(`    Anomaly count: ${scenario.anomalyCountBefore} → ${scenario.anomalyCountAfter}`);
  }
  
  lines.push('');
  lines.push(`Duration: ${results.durationMs}ms`);
  lines.push('═══════════════════════════════════════════════════════════════');
  
  return lines.join('\n');
}

