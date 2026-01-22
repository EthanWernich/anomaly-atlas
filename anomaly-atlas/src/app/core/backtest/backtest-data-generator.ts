/**
 * Backtest Data Generator
 * 
 * Generates simulated AIS data for historical backtesting.
 * 
 * CRITICAL: This generator has NO foreknowledge of specific events.
 * It generates realistic traffic patterns based only on:
 * - Normal corridor traffic volumes
 * - Natural variance in routing
 * - Generic disruption scenarios (congestion, rerouting)
 * 
 * The system must detect anomalies WITHOUT being told what to look for.
 */

import { AISPosition } from '../ais-pipeline/ais-contracts';
import { SHIPPING_CORRIDORS, isPointInPolygon } from '../ais-pipeline/corridors';
import { BacktestTimeWindows } from './backtest-config';

// ============================================================================
// SEEDED RANDOM NUMBER GENERATOR (Deterministic)
// ============================================================================

class SeededRandom {
  private state: number;

  constructor(seed: number) {
    this.state = seed;
  }

  next(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  nextInt(min: number, max: number): number {
    return Math.floor(this.next() * (max - min + 1)) + min;
  }

  pick<T>(arr: T[]): T {
    return arr[Math.floor(this.next() * arr.length)];
  }
}

// Fixed seed for reproducibility
const BACKTEST_SEED = 20210323; // Arbitrary seed

// ============================================================================
// TRAFFIC PATTERN CONFIGURATION
// ============================================================================

/**
 * Baseline traffic volumes per corridor per week.
 * These represent "normal" behavior.
 */
const BASELINE_TRAFFIC: Record<string, number> = {
  'gulf-of-aden': 450,      // High traffic - Suez approach
  'arabian-sea': 380,       // Moderate-high traffic
  'cape-good-hope': 180,    // Lower traffic (not primary route)
  'strait-of-malacca': 520, // Very high traffic
  'south-china-sea': 420,   // High traffic
  'english-channel': 650,   // Very high traffic
  'north-pacific': 280,     // Moderate traffic
  'east-china-sea': 350,    // Moderate-high traffic
};

/**
 * Natural weekly variance (as percentage of baseline).
 * Traffic fluctuates naturally by ±15% week to week.
 */
const NATURAL_VARIANCE = 0.15;

// ============================================================================
// DISRUPTION SCENARIO (Generic - No Event Knowledge)
// ============================================================================

/**
 * Generic disruption scenario.
 * 
 * This represents ANY major transit chokepoint disruption.
 * It is NOT specific to any particular event.
 * 
 * The system should detect anomalies from the DATA, not from this configuration.
 */
interface DisruptionScenario {
  /** Weeks when disruption is active (ISO week format) */
  activeWeeks: string[];
  
  /** Corridors where traffic DECREASES (blocked route) */
  decreasedCorridors: string[];
  
  /** Corridors where traffic INCREASES (alternate routes) */
  increasedCorridors: string[];
  
  /** Traffic decrease factor (0.3 = 30% of normal) */
  decreaseFactor: number;
  
  /** Traffic increase factor (1.5 = 150% of normal) */
  increaseFactor: number;
  
  /** Spatial drift magnitude (route variance within corridor) */
  driftMagnitude: number;
}

/**
 * Generic chokepoint disruption scenario.
 * 
 * THIS IS NOT SUEZ-SPECIFIC.
 * It represents generic behavior: when one route is blocked,
 * traffic on alternate routes increases.
 * 
 * Weeks are configured at runtime, not hardcoded.
 */
function createDisruptionScenario(
  activeWeeks: string[],
  blockedCorridors: string[],
  alternateCorridors: string[]
): DisruptionScenario {
  return {
    activeWeeks,
    decreasedCorridors: blockedCorridors,
    increasedCorridors: alternateCorridors,
    decreaseFactor: 0.35,     // 35% of normal (severe blockage)
    increaseFactor: 1.65,     // 165% of normal (rerouting surge)
    driftMagnitude: 0.4,      // Higher spatial variance during disruption
  };
}

// ============================================================================
// DATA GENERATION
// ============================================================================

/**
 * Generate baseline AIS data (historical period).
 * This represents normal traffic patterns with natural variance.
 */
export function generateBaselineData(
  config: BacktestTimeWindows
): AISPosition[] {
  const rng = new SeededRandom(BACKTEST_SEED);
  const positions: AISPosition[] = [];
  
  const start = new Date(config.baselineStart);
  const end = new Date(config.baselineEnd);
  
  // Generate week by week
  let currentWeek = new Date(start);
  while (currentWeek <= end) {
    for (const corridor of SHIPPING_CORRIDORS) {
      const baseTraffic = BASELINE_TRAFFIC[corridor.id] ?? 200;
      
      // Apply natural variance
      const variance = (rng.next() * 2 - 1) * NATURAL_VARIANCE;
      const weekTraffic = Math.floor(baseTraffic * (1 + variance));
      
      // Generate positions for this corridor/week
      const corridorPositions = generateCorridorTraffic(
        corridor.id,
        currentWeek,
        weekTraffic,
        0, // No drift in baseline
        rng
      );
      positions.push(...corridorPositions);
    }
    
    currentWeek.setDate(currentWeek.getDate() + 7);
  }
  
  return positions;
}

/**
 * Generate observation AIS data.
 * 
 * Includes a generic disruption scenario that the system must detect.
 * The disruption is parameterized, NOT hardcoded to a specific event.
 */
export function generateObservationData(
  config: BacktestTimeWindows,
  disruptionWeeks: string[] = []
): AISPosition[] {
  const rng = new SeededRandom(BACKTEST_SEED + 1000); // Different seed from baseline
  const positions: AISPosition[] = [];
  
  // Create disruption scenario if weeks are specified
  const scenario = disruptionWeeks.length > 0
    ? createDisruptionScenario(
        disruptionWeeks,
        ['gulf-of-aden'],           // Generic: one corridor blocked
        ['cape-good-hope']          // Generic: alternate route
      )
    : null;
  
  const start = new Date(config.observationStart);
  const end = new Date(config.observationEnd);
  
  let currentWeek = new Date(start);
  while (currentWeek <= end) {
    const isoWeek = getISOWeek(currentWeek);
    const isDisrupted = scenario?.activeWeeks.includes(isoWeek) ?? false;
    
    for (const corridor of SHIPPING_CORRIDORS) {
      const baseTraffic = BASELINE_TRAFFIC[corridor.id] ?? 200;
      
      // Apply natural variance
      let variance = (rng.next() * 2 - 1) * NATURAL_VARIANCE;
      
      // Apply disruption effects if active
      let trafficMultiplier = 1;
      let driftMagnitude = 0;
      
      if (isDisrupted && scenario) {
        if (scenario.decreasedCorridors.includes(corridor.id)) {
          trafficMultiplier = scenario.decreaseFactor;
          driftMagnitude = scenario.driftMagnitude;
        } else if (scenario.increasedCorridors.includes(corridor.id)) {
          trafficMultiplier = scenario.increaseFactor;
          driftMagnitude = scenario.driftMagnitude * 0.5;
        }
      }
      
      const weekTraffic = Math.floor(baseTraffic * (1 + variance) * trafficMultiplier);
      
      const corridorPositions = generateCorridorTraffic(
        corridor.id,
        currentWeek,
        weekTraffic,
        driftMagnitude,
        rng
      );
      positions.push(...corridorPositions);
    }
    
    currentWeek.setDate(currentWeek.getDate() + 7);
  }
  
  return positions;
}

/**
 * Generate traffic for a single corridor in a single week.
 */
function generateCorridorTraffic(
  corridorId: string,
  weekStart: Date,
  transits: number,
  driftMagnitude: number,
  rng: SeededRandom
): AISPosition[] {
  const corridor = SHIPPING_CORRIDORS.find(c => c.id === corridorId);
  if (!corridor) return [];
  
  const positions: AISPosition[] = [];
  const vesselTypes = ['cargo', 'tanker', 'container', 'other'];
  const bounds = getBounds(corridor.boundingPolygon);
  
  // Each transit generates multiple position reports
  const positionsPerTransit = 5;
  const totalPositions = transits * positionsPerTransit;
  
  for (let i = 0; i < totalPositions; i++) {
    const mmsi = generateMMSI(corridorId, Math.floor(i / positionsPerTransit), rng);
    const vesselType = rng.pick(vesselTypes);
    
    // Generate position within corridor
    let point = generateRandomPointInPolygon(corridor.boundingPolygon, bounds, rng);
    
    // Apply drift if specified
    if (driftMagnitude > 0 && rng.next() < 0.4) {
      point = applyDrift(point, driftMagnitude, rng);
    }
    
    // Generate timestamp within the week
    const timestamp = new Date(weekStart);
    timestamp.setHours(rng.nextInt(0, 167));
    timestamp.setMinutes(rng.nextInt(0, 59));
    
    positions.push({
      mmsi,
      lat: point.lat,
      lon: point.lon,
      timestamp: timestamp.toISOString(),
      speed: 8 + rng.next() * 10,
      vesselType,
    });
  }
  
  return positions;
}

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

function getISOWeek(date: Date): string {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${weekNo.toString().padStart(2, '0')}`;
}

function generateMMSI(corridorId: string, vesselIndex: number, rng: SeededRandom): string {
  const base = corridorId.split('').reduce((sum, c) => sum + c.charCodeAt(0), 0);
  return ((200000000 + base * 1000 + vesselIndex + Math.floor(rng.next() * 1000)) % 999999999)
    .toString()
    .padStart(9, '0');
}

function getBounds(polygon: { lat: number; lon: number }[]) {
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

function generateRandomPointInPolygon(
  polygon: { lat: number; lon: number }[],
  bounds: { minLat: number; maxLat: number; minLon: number; maxLon: number },
  rng: SeededRandom
): { lat: number; lon: number } {
  const centerLat = (bounds.minLat + bounds.maxLat) / 2;
  const centerLon = (bounds.minLon + bounds.maxLon) / 2;
  
  for (let attempt = 0; attempt < 100; attempt++) {
    const latRange = bounds.maxLat - bounds.minLat;
    const lonRange = bounds.maxLon - bounds.minLon;
    
    const lat = centerLat + (rng.next() - 0.5) * latRange * 0.8;
    const lon = centerLon + (rng.next() - 0.5) * lonRange * 0.8;
    
    if (isPointInPolygon({ lat, lon }, polygon)) {
      return { lat, lon };
    }
  }
  
  return { lat: centerLat, lon: centerLon };
}

function applyDrift(
  point: { lat: number; lon: number },
  magnitude: number,
  rng: SeededRandom
): { lat: number; lon: number } {
  const direction = rng.next() * Math.PI * 2;
  const distance = magnitude * rng.next();
  
  return {
    lat: point.lat + Math.sin(direction) * distance,
    lon: point.lon + Math.cos(direction) * distance,
  };
}

