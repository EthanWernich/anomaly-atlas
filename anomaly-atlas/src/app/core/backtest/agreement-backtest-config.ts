/**
 * Multi-Signal Agreement Backtest Configuration
 * 
 * Validates that agreement detection:
 * - Correctly identifies temporally and regionally aligned signals
 * - Remains silent when signals don't align
 * - Never creates new anomalies
 * - Never changes signal strength
 * - Only modifies confidence notes
 * 
 * CORE PRINCIPLE: Agreement increases confidence, not volume.
 */

import { AGREEMENT_TIME_WINDOW_DAYS } from '../agreement/agreement-config';

// ============================================================================
// TEST SCENARIOS
// ============================================================================

/**
 * Scenario 1: Suez + LA Port (No Agreement Expected)
 * 
 * The March 2021 Suez blockage and September 2021 LA port congestion
 * are temporally distant (~6 months apart).
 * 
 * Expected: NO agreement detected
 */
export const SCENARIO_SUEZ_LA = {
  name: 'Suez (Mar 2021) + LA Port (Sep 2021)',
  routeDrift: {
    corridorId: 'cape-good-hope',
    region: 'Cape of Good Hope',
    firstObserved: '2021-03-22',
  },
  portDwell: {
    portId: 'los-angeles',
    region: 'Pacific Coast',
    firstObserved: '2021-09-20',
  },
  expectedAgreement: false,
  reason: 'Temporally distant (~6 months apart)',
};

/**
 * Scenario 2: Strait of Malacca + Singapore (Agreement Expected)
 * 
 * If both the Strait of Malacca corridor and Port of Singapore
 * show anomalies within the same time window, they are regionally
 * related and temporally aligned.
 * 
 * Expected: Agreement detected
 */
export const SCENARIO_MALACCA_SINGAPORE = {
  name: 'Strait of Malacca + Singapore Port',
  routeDrift: {
    corridorId: 'strait-of-malacca',
    region: 'Southeast Asia',
    firstObserved: '2024-03-15',
  },
  portDwell: {
    portId: 'singapore',
    region: 'Strait of Malacca',
    firstObserved: '2024-03-10',
  },
  expectedAgreement: true,
  reason: 'Temporally aligned (5 days) and regionally related',
};

/**
 * Scenario 3: English Channel + Rotterdam (Agreement Expected)
 * 
 * English Channel corridor and Rotterdam port are geographically
 * related (North Sea region).
 * 
 * Expected: Agreement detected
 */
export const SCENARIO_CHANNEL_ROTTERDAM = {
  name: 'English Channel + Rotterdam Port',
  routeDrift: {
    corridorId: 'english-channel',
    region: 'English Channel',
    firstObserved: '2024-06-01',
  },
  portDwell: {
    portId: 'rotterdam',
    region: 'North Sea',
    firstObserved: '2024-06-08',
  },
  expectedAgreement: true,
  reason: 'Temporally aligned (7 days) and regionally related',
};

/**
 * Scenario 4: Gulf of Aden + Singapore (No Agreement Expected)
 * 
 * Gulf of Aden and Singapore are geographically distant.
 * Even if temporally aligned, no agreement should occur.
 * 
 * Expected: NO agreement detected
 */
export const SCENARIO_ADEN_SINGAPORE = {
  name: 'Gulf of Aden + Singapore Port (same time)',
  routeDrift: {
    corridorId: 'gulf-of-aden',
    region: 'Gulf of Aden',
    firstObserved: '2024-04-15',
  },
  portDwell: {
    portId: 'singapore',
    region: 'Strait of Malacca',
    firstObserved: '2024-04-15',
  },
  expectedAgreement: false,
  reason: 'Same time but geographically unrelated',
};

/**
 * Scenario 5: Cape of Good Hope + Jebel Ali (No Agreement Expected)
 * 
 * While both are on the Asia-Europe route, they are not in the
 * defined related regions list.
 * 
 * Expected: NO agreement detected (conservative)
 */
export const SCENARIO_CAPE_JEBEL = {
  name: 'Cape of Good Hope + Jebel Ali Port',
  routeDrift: {
    corridorId: 'cape-good-hope',
    region: 'Cape of Good Hope',
    firstObserved: '2024-05-01',
  },
  portDwell: {
    portId: 'jebel-ali',
    region: 'Persian Gulf',
    firstObserved: '2024-05-05',
  },
  expectedAgreement: false,
  reason: 'Not in defined related regions (conservative)',
};

/**
 * Scenario 6: North Pacific + LA Port (Agreement Expected)
 * 
 * North Pacific corridor and Port of Los Angeles are related
 * (Pacific Coast region).
 * 
 * Expected: Agreement detected
 */
export const SCENARIO_PACIFIC_LA = {
  name: 'North Pacific + Los Angeles Port',
  routeDrift: {
    corridorId: 'north-pacific',
    region: 'North Pacific',
    firstObserved: '2024-07-10',
  },
  portDwell: {
    portId: 'los-angeles',
    region: 'Pacific Coast',
    firstObserved: '2024-07-15',
  },
  expectedAgreement: true,
  reason: 'Temporally aligned (5 days) and regionally related',
};

/**
 * Scenario 7: Same type twice (No Agreement Expected)
 * 
 * Two route drift anomalies should NOT trigger agreement.
 * Agreement requires different types.
 */
export const SCENARIO_SAME_TYPE = {
  name: 'Two Route Drift Anomalies (same type)',
  note: 'Agreement requires different anomaly types',
  expectedAgreement: false,
  reason: 'Same anomaly type - agreement requires route + port dwell',
};

/**
 * Scenario 8: Boundary Case - Exactly 14 days (Agreement Expected)
 * 
 * Tests the boundary of AGREEMENT_TIME_WINDOW_DAYS.
 */
export const SCENARIO_BOUNDARY_14_DAYS = {
  name: 'Boundary: Exactly 14 days apart',
  routeDrift: {
    corridorId: 'strait-of-malacca',
    region: 'Southeast Asia',
    firstObserved: '2024-08-01',
  },
  portDwell: {
    portId: 'singapore',
    region: 'Strait of Malacca',
    firstObserved: '2024-08-15', // Exactly 14 days later
  },
  expectedAgreement: true,
  reason: `Exactly ${AGREEMENT_TIME_WINDOW_DAYS} days - within window`,
};

/**
 * Scenario 9: Boundary Case - 15 days (No Agreement Expected)
 * 
 * Tests just outside AGREEMENT_TIME_WINDOW_DAYS.
 */
export const SCENARIO_BOUNDARY_15_DAYS = {
  name: 'Boundary: 15 days apart',
  routeDrift: {
    corridorId: 'strait-of-malacca',
    region: 'Southeast Asia',
    firstObserved: '2024-08-01',
  },
  portDwell: {
    portId: 'singapore',
    region: 'Strait of Malacca',
    firstObserved: '2024-08-16', // 15 days later
  },
  expectedAgreement: false,
  reason: `15 days - outside ${AGREEMENT_TIME_WINDOW_DAYS} day window`,
};

// ============================================================================
// ALL SCENARIOS
// ============================================================================

export const ALL_AGREEMENT_SCENARIOS = [
  SCENARIO_SUEZ_LA,
  SCENARIO_MALACCA_SINGAPORE,
  SCENARIO_CHANNEL_ROTTERDAM,
  SCENARIO_ADEN_SINGAPORE,
  SCENARIO_CAPE_JEBEL,
  SCENARIO_PACIFIC_LA,
  SCENARIO_SAME_TYPE,
  SCENARIO_BOUNDARY_14_DAYS,
  SCENARIO_BOUNDARY_15_DAYS,
];

