/**
 * Mock AIS Data Source
 * 
 * Generates simulated AIS position reports for testing.
 * 
 * DETERMINISM: This module uses a seeded pseudo-random number generator.
 * Given the same seed, identical data is produced every time.
 * This is critical for testing and audit compliance.
 * 
 * CONTRACT: This is the ONLY file that changes when real AIS data is available.
 * All other pipeline layers remain untouched.
 * 
 * When replacing with real data:
 * 1. Create a new service that fetches from AIS API
 * 2. Transform API response to AISPosition[]
 * 3. Pass to ingestion service
 * 4. Delete this file
 */

import { AISPosition, DataStatus } from './ais-contracts';
import { SHIPPING_CORRIDORS, isPointInPolygon } from './corridors';

// ============================================================================
// SEEDED PSEUDO-RANDOM NUMBER GENERATOR
// ============================================================================

/**
 * Mulberry32 - A simple seeded PRNG.
 * 
 * DETERMINISM GUARANTEE: Same seed always produces same sequence.
 * This ensures:
 * - Same anomalies appear in same locations
 * - Same narratives are generated
 * - Test results are reproducible
 */
class SeededRandom {
  private state: number;

  constructor(seed: number) {
    this.state = seed;
  }

  /**
   * Get next random number in [0, 1).
   * Deterministic based on initial seed.
   */
  next(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /**
   * Get random integer in [min, max].
   */
  nextInt(min: number, max: number): number {
    return Math.floor(this.next() * (max - min + 1)) + min;
  }

  /**
   * Pick random element from array.
   */
  pick<T>(arr: T[]): T {
    return arr[Math.floor(this.next() * arr.length)];
  }

  /**
   * Reset to initial seed state.
   */
  reset(seed: number): void {
    this.state = seed;
  }
}

/**
 * Global seeded random instance.
 * 
 * SEED VALUE: 42 (arbitrary but fixed)
 * This seed produces the canonical test data set.
 * Changing this seed changes all generated data.
 */
const GLOBAL_SEED = 42;
let rng = new SeededRandom(GLOBAL_SEED);

/**
 * Reset the RNG to produce deterministic output.
 * Call this before each data generation to ensure reproducibility.
 */
function resetRNG(): void {
  rng = new SeededRandom(GLOBAL_SEED);
}

/**
 * Configuration for mock data generation.
 */
interface MockGeneratorConfig {
  /** Number of vessels per corridor per week */
  vesselsPerCorridorPerWeek: number;
  
  /** Positions per vessel per week */
  positionsPerVessel: number;
  
  /** Fraction of traffic to drift (for anomaly simulation) */
  driftFraction: number;
}

const DEFAULT_CONFIG: MockGeneratorConfig = {
  vesselsPerCorridorPerWeek: 50,
  positionsPerVessel: 10,
  driftFraction: 0,
};

/**
 * Generate mock AIS positions for historical baseline period.
 * These represent "normal" traffic patterns.
 * 
 * DETERMINISM: Resets RNG before generation to ensure reproducibility.
 */
export function generateHistoricalAISData(
  weeksBack: number = 52,
  config: Partial<MockGeneratorConfig> = {}
): AISPosition[] {
  // Reset RNG for deterministic output
  resetRNG();
  
  const cfg = { ...DEFAULT_CONFIG, ...config };
  const positions: AISPosition[] = [];
  const baseDate = new Date('2025-01-01');
  
  for (let week = 0; week < weeksBack; week++) {
    const weekStart = new Date(baseDate);
    weekStart.setDate(baseDate.getDate() + week * 7);
    
    for (const corridor of SHIPPING_CORRIDORS) {
      const corridorPositions = generateCorridorTraffic(
        corridor.id,
        weekStart,
        cfg.vesselsPerCorridorPerWeek,
        cfg.positionsPerVessel,
        0 // No drift in historical data
      );
      positions.push(...corridorPositions);
    }
  }
  
  return positions;
}

/**
 * Anomaly scenario for observation data.
 */
interface AnomalyScenario {
  corridorId: string;
  startWeeksAgo: number;
  durationWeeks: number;
  driftMagnitude: number; // 0-1
  driftDirection: 'north' | 'south' | 'east' | 'west';
}

/**
 * Predefined anomaly scenarios for testing.
 */
const ANOMALY_SCENARIOS: AnomalyScenario[] = [
  {
    corridorId: 'strait-of-malacca',
    startWeeksAgo: 6,
    durationWeeks: 6,
    driftMagnitude: 0.35,
    driftDirection: 'east',
  },
  {
    corridorId: 'south-china-sea',
    startWeeksAgo: 2,
    durationWeeks: 2,
    driftMagnitude: 0.25,
    driftDirection: 'west',
  },
  {
    corridorId: 'gulf-of-aden',
    startWeeksAgo: 8,
    durationWeeks: 8,
    driftMagnitude: 0.2,
    driftDirection: 'west',
  },
  {
    corridorId: 'north-pacific',
    startWeeksAgo: 2,
    durationWeeks: 2,
    driftMagnitude: 0.4,
    driftDirection: 'south',
  },
  {
    corridorId: 'cape-good-hope',
    startWeeksAgo: 10,
    durationWeeks: 10,
    driftMagnitude: 0.3,
    driftDirection: 'south',
  },
  {
    corridorId: 'east-china-sea',
    startWeeksAgo: 1,
    durationWeeks: 1,
    driftMagnitude: 0.2,
    driftDirection: 'north',
  },
];

/**
 * Generate mock AIS positions for observation period.
 * These may include anomaly scenarios (drift patterns).
 * 
 * DETERMINISM: Does NOT reset RNG - continues from historical generation.
 * This ensures the combined (historical + observation) data is deterministic
 * when both functions are called in sequence.
 * 
 * ORDERING: Must be called AFTER generateHistoricalAISData to ensure
 * the correct RNG state for reproducible results.
 */
export function generateObservationAISData(
  weeksBack: number = 10,
  config: Partial<MockGeneratorConfig> = {}
): AISPosition[] {
  // NOTE: Do NOT reset RNG here - continue from historical data generation
  const cfg = { ...DEFAULT_CONFIG, ...config };
  const positions: AISPosition[] = [];
  const now = new Date('2026-01-10');
  
  for (let weeksAgo = weeksBack; weeksAgo >= 1; weeksAgo--) {
    const weekStart = new Date(now);
    weekStart.setDate(now.getDate() - weeksAgo * 7);
    
    for (const corridor of SHIPPING_CORRIDORS) {
      // Check if this corridor has an active anomaly scenario
      const scenario = ANOMALY_SCENARIOS.find(s => 
        s.corridorId === corridor.id &&
        weeksAgo >= s.startWeeksAgo &&
        weeksAgo < s.startWeeksAgo + s.durationWeeks
      );
      
      const driftFraction = scenario ? scenario.driftMagnitude : 0;
      const driftDir = scenario?.driftDirection;
      
      const corridorPositions = generateCorridorTraffic(
        corridor.id,
        weekStart,
        cfg.vesselsPerCorridorPerWeek,
        cfg.positionsPerVessel,
        driftFraction,
        driftDir
      );
      positions.push(...corridorPositions);
    }
  }
  
  return positions;
}

/**
 * Generate traffic for a single corridor in a single week.
 * 
 * DETERMINISM: Uses seeded RNG for all random choices.
 */
function generateCorridorTraffic(
  corridorId: string,
  weekStart: Date,
  vesselCount: number,
  positionsPerVessel: number,
  driftFraction: number,
  driftDirection?: 'north' | 'south' | 'east' | 'west'
): AISPosition[] {
  const corridor = SHIPPING_CORRIDORS.find(c => c.id === corridorId);
  if (!corridor) return [];
  
  const positions: AISPosition[] = [];
  const vesselTypes = ['cargo', 'tanker', 'container', 'other'];
  
  // Get corridor bounds for random point generation
  const bounds = getBounds(corridor.boundingPolygon);
  
  for (let v = 0; v < vesselCount; v++) {
    const mmsi = generateMMSI(corridorId, v);
    const vesselType = rng.pick(vesselTypes);
    
    for (let p = 0; p < positionsPerVessel; p++) {
      // Generate random point within corridor (using seeded RNG)
      let point = generateRandomPointInPolygon(corridor.boundingPolygon, bounds);
      
      // Apply drift if this is an anomaly scenario (using seeded RNG)
      if (driftFraction > 0 && rng.next() < driftFraction && driftDirection) {
        point = applyDrift(point, driftDirection, corridor.gridCellSize);
      }
      
      // Generate timestamp within the week (using seeded RNG)
      const timestamp = new Date(weekStart);
      timestamp.setHours(rng.nextInt(0, 167)); // Random hour in week
      timestamp.setMinutes(rng.nextInt(0, 59));
      
      positions.push({
        mmsi,
        lat: point.lat,
        lon: point.lon,
        timestamp: timestamp.toISOString(),
        speed: 8 + rng.next() * 10, // 8-18 knots
        vesselType,
      });
    }
  }
  
  return positions;
}

/**
 * Generate a consistent MMSI for a vessel.
 */
function generateMMSI(corridorId: string, vesselIndex: number): string {
  // Create deterministic but realistic-looking MMSI
  const base = corridorId.split('').reduce((sum, c) => sum + c.charCodeAt(0), 0);
  return ((200000000 + base * 1000 + vesselIndex) % 999999999)
    .toString()
    .padStart(9, '0');
}

/**
 * Get bounding box of a polygon.
 */
function getBounds(polygon: { lat: number; lon: number }[]): {
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
} {
  let minLat = Infinity, maxLat = -Infinity;
  let minLon = Infinity, maxLon = -Infinity;
  
  for (const point of polygon) {
    minLat = Math.min(minLat, point.lat);
    maxLat = Math.max(maxLat, point.lat);
    minLon = Math.min(minLon, point.lon);
    maxLon = Math.max(maxLon, point.lon);
  }
  
  return { minLat, maxLat, minLon, maxLon };
}

/**
 * Generate random point inside a polygon using rejection sampling.
 * 
 * DETERMINISM: Uses seeded RNG for point generation.
 */
function generateRandomPointInPolygon(
  polygon: { lat: number; lon: number }[],
  bounds: { minLat: number; maxLat: number; minLon: number; maxLon: number }
): { lat: number; lon: number } {
  // Bias toward center for realistic traffic patterns
  const centerLat = (bounds.minLat + bounds.maxLat) / 2;
  const centerLon = (bounds.minLon + bounds.maxLon) / 2;
  
  for (let attempt = 0; attempt < 100; attempt++) {
    // Generate point with distribution around center (using seeded RNG)
    const latRange = bounds.maxLat - bounds.minLat;
    const lonRange = bounds.maxLon - bounds.minLon;
    
    const lat = centerLat + (rng.next() - 0.5) * latRange * 0.8;
    const lon = centerLon + (rng.next() - 0.5) * lonRange * 0.8;
    
    if (isPointInPolygon({ lat, lon }, polygon)) {
      return { lat, lon };
    }
  }
  
  // Fallback to center
  return { lat: centerLat, lon: centerLon };
}

/**
 * Apply drift to a point (shift in specified direction).
 */
function applyDrift(
  point: { lat: number; lon: number },
  direction: 'north' | 'south' | 'east' | 'west',
  magnitude: number
): { lat: number; lon: number } {
  const shift = magnitude * 2; // Drift by roughly 2 grid cells
  
  switch (direction) {
    case 'north': return { lat: point.lat + shift, lon: point.lon };
    case 'south': return { lat: point.lat - shift, lon: point.lon };
    case 'east': return { lat: point.lat, lon: point.lon + shift };
    case 'west': return { lat: point.lat, lon: point.lon - shift };
  }
}

/**
 * Get data status for mock data.
 * Always returns 'simulated' since this is mock data.
 */
export function getMockDataStatus(): DataStatus {
  return 'simulated';
}

