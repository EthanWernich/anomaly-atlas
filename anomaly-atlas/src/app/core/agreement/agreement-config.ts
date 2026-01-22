/**
 * Multi-Signal Agreement Configuration
 * 
 * Agreement is context, not a signal.
 * Agreement increases confidence, not volume.
 * 
 * If agreement changes what the user sees, this implementation has failed.
 */

// ============================================================================
// TIME WINDOW CONFIGURATION
// ============================================================================

/**
 * Maximum days between firstObserved dates for two anomalies
 * to be considered temporally aligned.
 * 
 * Conservative default: 14 days
 */
export const AGREEMENT_TIME_WINDOW_DAYS = 14;

// ============================================================================
// REGIONAL COMPATIBILITY
// ============================================================================

/**
 * Known related region pairs.
 * 
 * These represent geographic proximity or operational relationship
 * between corridors and ports.
 * 
 * CONSERVATIVE: Only include relationships that are unambiguous.
 * False negatives are acceptable. False positives are not.
 */
export const RELATED_REGIONS: ReadonlyArray<[string, string]> = [
  // Strait of Malacca corridor ↔ Singapore port
  ['Strait of Malacca', 'Southeast Asia'],
  ['Southeast Asia', 'Strait of Malacca'],
  
  // South China Sea corridor ↔ Hong Kong port
  ['South China Sea', 'South China Sea'],
  
  // East China Sea corridor ↔ Shanghai port
  ['East China Sea', 'East China Sea'],
  
  // English Channel corridor ↔ Rotterdam/Antwerp ports
  ['English Channel', 'North Sea'],
  ['North Sea', 'English Channel'],
  
  // Gulf of Aden corridor ↔ Jebel Ali port (via Arabian Sea)
  ['Gulf of Aden', 'Persian Gulf'],
  ['Arabian Sea', 'Persian Gulf'],
  
  // Pacific corridors ↔ LA/Busan ports
  ['North Pacific', 'Pacific Coast'],
  ['Pacific Coast', 'North Pacific'],
  ['Korean Strait', 'East China Sea'],
];

/**
 * Port to corridor region mapping.
 * Used to determine if a port anomaly is geographically related to a corridor anomaly.
 */
export const PORT_CORRIDOR_RELATIONSHIPS: ReadonlyMap<string, string[]> = new Map([
  // Port of Singapore is related to Strait of Malacca corridor
  ['singapore', ['strait-of-malacca', 'south-china-sea']],
  
  // Port of Hong Kong is related to South China Sea corridor
  ['hong-kong', ['south-china-sea']],
  
  // Port of Shanghai is related to East China Sea corridor
  ['shanghai', ['east-china-sea']],
  
  // Ports of Rotterdam and Antwerp are related to English Channel corridor
  ['rotterdam', ['english-channel']],
  ['antwerp', ['english-channel']],
  
  // Jebel Ali is related to Gulf of Aden and Arabian Sea corridors
  ['jebel-ali', ['gulf-of-aden', 'arabian-sea']],
  
  // Port of LA is related to North Pacific corridor
  ['los-angeles', ['north-pacific']],
  
  // Port of Busan is related to East China Sea corridor
  ['busan', ['east-china-sea']],
]);

// ============================================================================
// CONFIDENCE LANGUAGE
// ============================================================================

/**
 * Standard confidence note when agreement is detected.
 * 
 * RULES:
 * - No "because"
 * - No "therefore"
 * - No implication of causality
 * - No escalation language
 */
export const AGREEMENT_CONFIDENCE_NOTE = 
  'This deviation coincides with a contemporaneous shipping anomaly of a different type in a related region.';

/**
 * Separator used when appending agreement note to existing confidence notes.
 */
export const CONFIDENCE_NOTE_SEPARATOR = ' ';

