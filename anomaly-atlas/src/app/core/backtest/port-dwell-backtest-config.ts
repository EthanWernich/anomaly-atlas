/**
 * Port Dwell Backtest Configuration
 * 
 * Time window and port configuration for historical validation.
 * 
 * IMPORTANT: This is configuration ONLY.
 * No anomaly logic, thresholds, or suppression rules are changed.
 * The system runs exactly as it would in production.
 */

import { BacktestTimeWindows } from './backtest-config';

// ============================================================================
// LA PORT CONGESTION BACKTEST (2021)
// ============================================================================

/**
 * LA Port Congestion Backtest Configuration
 * 
 * Event Context (Reference Only - NOT encoded into system):
 * - Event: LA/Long Beach port congestion crisis
 * - Date range: September 2021 onwards (peak Oct-Dec 2021)
 * - Impact: Record vessel wait times, extended dwell times
 * - Known after the fact, unknown to the system
 * 
 * Baseline: 2+ years of historical data (Jan 2019 - Aug 2021)
 * Observation: Rolling weekly windows (Sep 2021 - Jan 2022)
 */
export const LA_PORT_BACKTEST_CONFIG: BacktestTimeWindows = {
  // Baseline: 2+ years of historical behavior (before congestion)
  baselineStart: '2019-01-01',
  baselineEnd: '2021-08-31',
  
  // Observation: Sep 2021 through January 2022
  // Covers buildup, peak, and early resolution
  observationStart: '2021-09-01',
  observationEnd: '2022-01-31',
  
  // Weekly windows match pipeline configuration
  windowDurationDays: 7,
};

// ============================================================================
// PORT COVERAGE ANALYSIS
// ============================================================================

/**
 * Ports relevant to the LA congestion event.
 * These are EXISTING ports - no new ports added.
 */
export const LA_RELEVANT_PORTS = {
  'los-angeles': {
    relevance: 'Primary event location',
    expectedImpact: 'Extended dwell times, elevated signal expected',
  },
  
  'singapore': {
    relevance: 'Alternative Asia-Pacific hub',
    expectedImpact: 'Possible slight increase from rerouted cargo',
  },
  
  'hong-kong': {
    relevance: 'Asia export origin',
    expectedImpact: 'Possible departure delays',
  },
  
  'busan': {
    relevance: 'Transhipment hub',
    expectedImpact: 'Minor impact possible',
  },
} as const;

/**
 * Coverage limitations (accepted as-is).
 */
export const PORT_COVERAGE_LIMITATIONS = [
  'Long Beach port not separately defined (combined with LA region)',
  'Oakland port not defined',
  'No inland logistics tracking',
  'Detection limited to defined port boundaries',
];

// ============================================================================
// OBSERVATION WEEK GENERATION
// ============================================================================

/**
 * Generate ISO week identifiers for the observation period.
 */
export function getPortObservationWeeks(config: BacktestTimeWindows): string[] {
  const weeks: string[] = [];
  const start = new Date(config.observationStart);
  const end = new Date(config.observationEnd);
  
  let current = new Date(start);
  
  while (current <= end) {
    weeks.push(getISOWeek(current));
    current.setDate(current.getDate() + 7);
  }
  
  return weeks;
}

function getISOWeek(date: Date): string {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${weekNo.toString().padStart(2, '0')}`;
}

/**
 * Key dates in the observation period (for reference only - not used by system).
 */
export const LA_REFERENCE_DATES = {
  observationStart: '2021-09-01',
  congestionBuildupStart: '2021-09-15',  // Vessel queue starts forming
  peakCongestionStart: '2021-10-01',     // Peak congestion period
  peakCongestionEnd: '2021-12-15',       // Congestion begins easing
  observationEnd: '2022-01-31',
  
  // Expected detection windows (for post-hoc analysis)
  expectedDetectionWindow: 'Week of 2021-09-27 through 2022-01-10',
};

// ============================================================================
// EXPECTED SYSTEM BEHAVIOR
// ============================================================================

/**
 * Expected behavior during backtest (for validation, not for coding into system).
 */
export const EXPECTED_PORT_BEHAVIORS = {
  beforeEvent: {
    weeks: '2021-W35 through 2021-W37',
    expectedAnomalies: 'None (normal baseline behavior)',
  },
  
  buildup: {
    weeks: '2021-W38 through 2021-W40',
    expectedAnomalies: 'Possible quiet signal in los-angeles',
    rationale: 'Persistence rule (3 windows) means earliest detection around W40',
  },
  
  peakCongestion: {
    weeks: '2021-W41 through 2021-W50',
    expectedAnomalies: 'Elevated signal in los-angeles',
    rationale: 'Sustained dwell time increase should trigger elevated status',
  },
  
  resolution: {
    weeks: '2021-W51 through 2022-W04',
    expectedAnomalies: 'Signal may persist then resolve',
    rationale: 'Backlog clearance gradual',
  },
} as const;

