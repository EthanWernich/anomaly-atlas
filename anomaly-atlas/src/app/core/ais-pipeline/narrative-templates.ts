/**
 * Narrative and Confidence Note Templates
 * 
 * CONSISTENCY: All user-facing text related to anomalies MUST use these templates.
 * This ensures consistent language across the entire system.
 * 
 * LANGUAGE RULES (enforced by these templates):
 * 
 * ALLOWED:
 * - "Observed"
 * - "Detected"
 * - "Deviates"
 * - "Within historical norms"
 * - "No causal factor identified"
 * - "Pattern persistence not yet established"
 * - "Correlation has not been established"
 * 
 * DISALLOWED:
 * - "Likely"
 * - "Will"
 * - "Because"
 * - "Suggests that"
 * - "Risk"
 * - "Impact"
 * - "Confidence is high/moderate/low" (implies certainty)
 * 
 * PRINCIPLE: Anomaly Atlas does not interpret reality — it notices deviation.
 */

import { SignalStrength } from './ais-contracts';

// ============================================================================
// NARRATIVE STRUCTURE
// ============================================================================

/**
 * All narratives MUST have exactly 4 parts:
 * 1. What changed
 * 2. What did not change
 * 3. Why it is notable
 * 4. What is unknown
 */
export interface NarrativeComponents {
  /** Part 1: What changed - describe the deviation */
  whatChanged: string;
  
  /** Part 2: What did not change - anchor to stability */
  whatUnchanged: string;
  
  /** Part 3: Why notable - why this deviation matters */
  whyNotable: string;
  
  /** Part 4: What is unknown - explicit uncertainty */
  whatUnknown: string;
}

/**
 * Build a structured 4-part narrative.
 * 
 * FORMAT: Each part is on a separate line.
 * This format is expected by UI components.
 */
export function buildNarrative(components: NarrativeComponents): string {
  return [
    components.whatChanged,
    components.whatUnchanged,
    components.whyNotable,
    components.whatUnknown,
  ].join('\n');
}

// ============================================================================
// NARRATIVE TEMPLATES BY DEVIATION TYPE
// ============================================================================

/**
 * Generate spatial drift narrative.
 * 
 * @param corridorName Human-readable corridor name
 * @param intensity "subtle" or "measurable" (never "significant")
 * @param baselineWeeks Number of weeks in baseline
 * @param observationWindows Number of observation windows
 */
export function buildSpatialDriftNarrative(
  corridorName: string,
  intensity: 'subtle' | 'measurable',
  baselineWeeks: number,
  observationWindows: number
): string {
  const persistence = observationWindows > 1
    ? `The pattern has been observed across ${observationWindows} consecutive observation windows.`
    : 'The deviation has been observed recently; pattern persistence not yet established.';

  return buildNarrative({
    whatChanged: `Spatial distribution of vessel traffic shows ${intensity} deviation from historical patterns in ${corridorName}.`,
    whatUnchanged: 'Overall traffic volume remains within historical bounds.',
    whyNotable: `This represents a departure from ${baselineWeeks}-week baseline spatial patterns. ${persistence}`,
    whatUnknown: 'No causal factor has been identified. Correlation with external events has not been established.',
  });
}

// ============================================================================
// CONFIDENCE NOTE TEMPLATES
// ============================================================================

/**
 * Standard confidence note templates.
 * 
 * These describe observation status, NOT confidence levels.
 * Never use language implying certainty (high/moderate/low confidence).
 */
export const CONFIDENCE_NOTES = {
  /** Signal observed in single window */
  SINGLE_WINDOW: 'Observed in a single window. Pattern persistence not yet established.',
  
  /** Signal observed in limited windows (2-3) */
  LIMITED_WINDOWS: 'Observed in limited windows. Pattern persistence not yet established.',
  
  /** Signal is developing but not yet elevated */
  DEVELOPING: 'Pattern is developing. Additional observation windows required.',
  
  /** Signal has persisted across multiple windows */
  PERSISTENT: 'Deviation has persisted across multiple observation windows. Underlying cause remains unidentified.',
  
  /** Pattern is consistent but cause unknown */
  CONSISTENT_UNKNOWN_CAUSE: 'Pattern is consistent but underlying cause is unknown.',
  
  /** Brief observation window */
  BRIEF_OBSERVATION: 'Observation window is brief. Pattern stability not yet determined.',
} as const;

/**
 * Get appropriate confidence note based on signal state.
 * 
 * @param signalStrength Current signal classification
 * @param consecutiveWindows Number of consecutive windows above threshold
 */
export function getConfidenceNote(
  signalStrength: SignalStrength,
  consecutiveWindows: number
): string {
  if (signalStrength === 'quiet') {
    if (consecutiveWindows === 1) {
      return CONFIDENCE_NOTES.SINGLE_WINDOW;
    }
    if (consecutiveWindows <= 2) {
      return CONFIDENCE_NOTES.LIMITED_WINDOWS;
    }
    return CONFIDENCE_NOTES.DEVELOPING;
  }
  
  // Elevated signal
  return CONFIDENCE_NOTES.PERSISTENT;
}

// ============================================================================
// HISTORICAL NOTES TEMPLATES
// ============================================================================

/**
 * Standard historical note templates.
 */
export const HISTORICAL_NOTES = {
  /** No prior deviations */
  NONE_RECORDED: 'No prior spatial deviations recorded in this corridor.',
  
  /** Build a "similar deviation" note */
  buildSimilarPrevious: (yearsAgo: number, durationWeeks: number): string =>
    `Similar deviation observed ${yearsAgo} year${yearsAgo !== 1 ? 's' : ''} ago; resolved within ${durationWeeks} weeks.`,
  
  /** Build a "minor previous" note */
  buildMinorPrevious: (year: number, resolution: string): string =>
    `Minor deviation noted in ${year}; ${resolution}.`,
} as const;

// ============================================================================
// TIME WINDOW FORMATTING
// ============================================================================

/**
 * Format observation window consistently.
 * 
 * STANDARD FORMAT: "Last N days"
 * This format is used everywhere in the system.
 */
export function formatObservationWindow(days: number): string {
  return `Last ${days} days`;
}

/**
 * Format baseline window consistently.
 * 
 * STANDARD FORMAT: "YYYY–YYYY" (using en-dash, not hyphen)
 */
export function formatBaselineWindow(startYear: number, endYear: number): string {
  return `${startYear}–${endYear}`;
}

// ============================================================================
// VALIDATION
// ============================================================================

/**
 * Validate that a narrative follows the required 4-part structure.
 * 
 * Used by suppression rules to ensure interpretability.
 */
export function isNarrativeValid(narrative: string): boolean {
  const lines = narrative.split('\n').filter(l => l.trim().length > 0);
  
  if (lines.length < 4) {
    return false;
  }
  
  // Check each line has substance
  if (!lines.every(line => line.length >= 20)) {
    return false;
  }
  
  // Check for required semantic markers
  const hasDeviation = /deviation|deviates|deviat/i.test(narrative);
  const hasStability = /remains|unchanged|stable|within.*bounds/i.test(narrative);
  const hasUnknown = /unknown|not identified|not established|not determined/i.test(narrative);
  
  return hasDeviation && hasStability && hasUnknown;
}

/**
 * Validate that confidence notes use allowed language only.
 */
export function isConfidenceNoteValid(note: string): boolean {
  const forbidden = [
    /\bhigh\s+confidence\b/i,
    /\bmoderate\s+confidence\b/i,
    /\blow\s+confidence\b/i,
    /\blikely\b/i,
    /\bwill\b/i,
    /\bbecause\b/i,
    /\bsuggests?\s+that\b/i,
    /\brisk\b/i,
    /\bimpact\b/i,
  ];
  
  return !forbidden.some(pattern => pattern.test(note));
}

