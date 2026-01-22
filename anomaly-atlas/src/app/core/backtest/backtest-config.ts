/**
 * Backtest Configuration
 * 
 * Time window and corridor configuration for historical validation.
 * 
 * IMPORTANT: This is configuration ONLY.
 * No anomaly logic, thresholds, or suppression rules are changed.
 * The system runs exactly as it would in production.
 */

// ============================================================================
// TIME WINDOW CONFIGURATION
// ============================================================================

/**
 * Backtest time window configuration.
 */
export interface BacktestTimeWindows {
  /** Start of baseline period (ISO date string) */
  baselineStart: string;
  
  /** End of baseline period (ISO date string) */
  baselineEnd: string;
  
  /** Start of observation period (ISO date string) */
  observationStart: string;
  
  /** End of observation period (ISO date string) */
  observationEnd: string;
  
  /** Observation window duration in days */
  windowDurationDays: number;
}

/**
 * March 2021 Suez Canal Backtest Configuration
 * 
 * Baseline: 2+ years of historical data (Jan 2019 - Jan 2021)
 * Observation: Rolling weekly windows (Feb 2021 - Apr 2021)
 * 
 * NOTE: The system has NO foreknowledge of the event.
 * This configuration only defines time boundaries.
 */
export const SUEZ_BACKTEST_CONFIG: BacktestTimeWindows = {
  // Baseline: 2+ years of historical behavior
  baselineStart: '2019-01-01',
  baselineEnd: '2021-01-31',
  
  // Observation: Feb 2021 through April 2021
  // Rolling weekly windows allow anomalies to build naturally
  observationStart: '2021-02-01',
  observationEnd: '2021-04-30',
  
  // Weekly windows match pipeline configuration
  windowDurationDays: 7,
};

// ============================================================================
// CORRIDOR COVERAGE ANALYSIS
// ============================================================================

/**
 * Corridors relevant to Suez transit patterns.
 * 
 * These are EXISTING corridors - no new corridors added.
 * Coverage is what it is; limitations are accepted.
 */
export const SUEZ_RELEVANT_CORRIDORS = {
  /** Gulf of Aden - Suez approach from Indian Ocean */
  'gulf-of-aden': {
    relevance: 'Direct Suez approach route',
    expectedImpact: 'Congestion buildup, then sudden drop during blockage',
  },
  
  /** Arabian Sea - Indian Ocean routing */
  'arabian-sea': {
    relevance: 'Feeder route to Gulf of Aden',
    expectedImpact: 'Traffic backup during blockage',
  },
  
  /** Cape of Good Hope - Alternate routing around Africa */
  'cape-good-hope': {
    relevance: 'Primary reroute destination',
    expectedImpact: 'Traffic increase during rerouting',
  },
  
  /** Strait of Malacca - Asia-bound traffic */
  'strait-of-malacca': {
    relevance: 'Asia-Europe transit choke point',
    expectedImpact: 'Possible congestion from delayed vessels',
  },
} as const;

/**
 * Coverage limitations (accepted as-is).
 * 
 * The system does NOT have corridors for:
 * - Eastern Mediterranean (direct Suez exit)
 * - Suez Canal itself
 * - Red Sea proper
 * 
 * This means any detected anomaly would be an INDIRECT signal
 * from adjacent corridors, not a direct Suez observation.
 */
export const COVERAGE_LIMITATIONS = [
  'No direct Suez Canal corridor',
  'No Eastern Mediterranean corridor',
  'No Red Sea proper corridor',
  'Detection will be indirect via adjacent corridors',
];

// ============================================================================
// OBSERVATION WEEK GENERATION
// ============================================================================

/**
 * Generate ISO week identifiers for the observation period.
 */
export function getObservationWeeks(config: BacktestTimeWindows): string[] {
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

/**
 * Get ISO week string for a date.
 */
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
export const REFERENCE_DATES = {
  observationStart: '2021-02-01',
  eventStart: '2021-03-23',  // Blockage begins
  eventEnd: '2021-03-29',    // Blockage ends
  observationEnd: '2021-04-30',
  
  // Expected detection windows (if any anomaly appears)
  // The system should NOT know these dates - they're for post-hoc analysis only
  expectedDetectionWindow: 'Week of 2021-03-22 through 2021-04-05',
};

// ============================================================================
// EXPECTED SYSTEM BEHAVIOR
// ============================================================================

/**
 * Expected behavior during backtest (for validation, not for coding into system).
 * 
 * These are expectations, NOT guarantees.
 * Silence is a valid outcome.
 */
export const EXPECTED_BEHAVIORS = {
  beforeEvent: {
    weeks: '2021-W05 through 2021-W11',
    expectedAnomalies: 'None (normal baseline behavior)',
  },
  
  duringEvent: {
    weeks: '2021-W12 through 2021-W13',
    expectedAnomalies: 'Possible quiet signal in gulf-of-aden or cape-good-hope',
    rationale: 'Persistence rule (3 windows) means earliest detection would be W13 or later',
  },
  
  afterEvent: {
    weeks: '2021-W14 through 2021-W18',
    expectedAnomalies: 'Signal may elevate, then resolve as traffic normalizes',
    rationale: 'Backlog clearance takes 1-2 weeks',
  },
} as const;

