/**
 * Mock AIS-Derived Data Generator
 * 
 * Generates realistic route snapshots for testing the anomaly detector.
 * The data shapes mirror what real AIS aggregation would produce.
 * 
 * When real AIS data is available, this file is replaced but
 * the detector logic remains unchanged.
 */

import { RouteSnapshot, CorridorMetadata } from './models';

/**
 * Shipping corridor definitions with grid cells.
 * Each corridor has a centroid and expected spatial distribution pattern.
 */
export const CORRIDOR_METADATA: CorridorMetadata[] = [
  {
    corridorId: 'strait-of-malacca',
    name: 'Strait of Malacca',
    region: 'Southeast Asia',
    centroid: { lat: 2.5, lon: 101.5 },
    gridCells: [
      '1.5,100.5', '1.5,101.0', '1.5,101.5', '1.5,102.0',
      '2.0,100.5', '2.0,101.0', '2.0,101.5', '2.0,102.0',
      '2.5,100.5', '2.5,101.0', '2.5,101.5', '2.5,102.0',
      '3.0,100.5', '3.0,101.0', '3.0,101.5', '3.0,102.0',
      '3.5,101.0', '3.5,101.5',
    ],
  },
  {
    corridorId: 'south-china-sea',
    name: 'South China Sea Corridor',
    region: 'South China Sea',
    centroid: { lat: 12.0, lon: 114.0 },
    gridCells: [
      '10.0,112.0', '10.0,113.0', '10.0,114.0', '10.0,115.0',
      '11.0,112.0', '11.0,113.0', '11.0,114.0', '11.0,115.0',
      '12.0,113.0', '12.0,114.0', '12.0,115.0',
      '13.0,113.0', '13.0,114.0', '13.0,115.0',
      '14.0,114.0', '14.0,115.0',
    ],
  },
  {
    corridorId: 'gulf-of-aden',
    name: 'Gulf of Aden Transit',
    region: 'Gulf of Aden',
    centroid: { lat: 12.5, lon: 47.0 },
    gridCells: [
      '11.5,45.0', '11.5,46.0', '11.5,47.0', '11.5,48.0',
      '12.0,45.0', '12.0,46.0', '12.0,47.0', '12.0,48.0', '12.0,49.0',
      '12.5,46.0', '12.5,47.0', '12.5,48.0', '12.5,49.0',
      '13.0,47.0', '13.0,48.0', '13.0,49.0',
    ],
  },
  {
    corridorId: 'north-pacific',
    name: 'North Pacific Crossing',
    region: 'North Pacific',
    centroid: { lat: 42.0, lon: -160.0 },
    gridCells: [
      '40.0,-162.0', '40.0,-161.0', '40.0,-160.0', '40.0,-159.0', '40.0,-158.0',
      '41.0,-162.0', '41.0,-161.0', '41.0,-160.0', '41.0,-159.0', '41.0,-158.0',
      '42.0,-161.0', '42.0,-160.0', '42.0,-159.0',
      '43.0,-161.0', '43.0,-160.0', '43.0,-159.0',
      '44.0,-160.0', '44.0,-159.0',
    ],
  },
  {
    corridorId: 'english-channel',
    name: 'English Channel',
    region: 'English Channel',
    centroid: { lat: 50.5, lon: 0.5 },
    gridCells: [
      '50.0,-1.0', '50.0,0.0', '50.0,1.0', '50.0,2.0',
      '50.5,-1.0', '50.5,0.0', '50.5,1.0', '50.5,2.0',
      '51.0,0.0', '51.0,1.0', '51.0,2.0',
    ],
  },
  {
    corridorId: 'arabian-sea',
    name: 'Arabian Sea Lane',
    region: 'Arabian Sea',
    centroid: { lat: 18.0, lon: 63.0 },
    gridCells: [
      '16.0,61.0', '16.0,62.0', '16.0,63.0', '16.0,64.0',
      '17.0,61.0', '17.0,62.0', '17.0,63.0', '17.0,64.0', '17.0,65.0',
      '18.0,62.0', '18.0,63.0', '18.0,64.0', '18.0,65.0',
      '19.0,63.0', '19.0,64.0', '19.0,65.0',
      '20.0,64.0', '20.0,65.0',
    ],
  },
  {
    corridorId: 'cape-good-hope',
    name: 'Cape of Good Hope',
    region: 'Cape of Good Hope',
    centroid: { lat: -35.0, lon: 20.0 },
    gridCells: [
      '-36.0,18.0', '-36.0,19.0', '-36.0,20.0', '-36.0,21.0',
      '-35.0,18.0', '-35.0,19.0', '-35.0,20.0', '-35.0,21.0', '-35.0,22.0',
      '-34.0,19.0', '-34.0,20.0', '-34.0,21.0', '-34.0,22.0',
      '-33.0,20.0', '-33.0,21.0',
    ],
  },
  {
    corridorId: 'east-china-sea',
    name: 'East China Sea Route',
    region: 'East China Sea',
    centroid: { lat: 30.0, lon: 125.0 },
    gridCells: [
      '28.0,123.0', '28.0,124.0', '28.0,125.0', '28.0,126.0',
      '29.0,123.0', '29.0,124.0', '29.0,125.0', '29.0,126.0',
      '30.0,124.0', '30.0,125.0', '30.0,126.0',
      '31.0,124.0', '31.0,125.0', '31.0,126.0',
      '32.0,125.0', '32.0,126.0',
    ],
  },
];

/**
 * Generate a baseline spatial distribution for a corridor.
 * This represents "normal" traffic patterns.
 */
function generateBaselinePattern(corridorId: string): Record<string, number> {
  const metadata = CORRIDOR_METADATA.find(c => c.corridorId === corridorId);
  if (!metadata) return {};

  const pattern: Record<string, number> = {};
  const cells = metadata.gridCells;
  const centerCells = cells.slice(Math.floor(cells.length * 0.3), Math.floor(cells.length * 0.7));

  // Create realistic distribution: heavier in center, lighter on edges
  for (const cell of cells) {
    const isCenter = centerCells.includes(cell);
    const baseWeight = isCenter ? 100 : 40;
    // Add small random variation
    pattern[cell] = baseWeight + Math.floor(Math.random() * 20);
  }

  return pattern;
}

/**
 * Apply drift to a baseline pattern.
 * This simulates spatial deviation - traffic shifts to different cells.
 */
function applyDrift(
  baseline: Record<string, number>,
  driftMagnitude: number, // 0-1, how much to shift
  driftDirection: 'north' | 'south' | 'east' | 'west'
): Record<string, number> {
  const drifted: Record<string, number> = {};
  
  for (const [cell, count] of Object.entries(baseline)) {
    const [lat, lon] = cell.split(',').map(Number);
    
    // Calculate how much traffic to shift
    const shiftAmount = count * driftMagnitude;
    const remaining = count - shiftAmount;
    
    // Keep some in original cell
    drifted[cell] = (drifted[cell] ?? 0) + remaining;
    
    // Shift rest to adjacent cell
    let newLat = lat;
    let newLon = lon;
    
    switch (driftDirection) {
      case 'north': newLat += 0.5; break;
      case 'south': newLat -= 0.5; break;
      case 'east': newLon += 0.5; break;
      case 'west': newLon -= 0.5; break;
    }
    
    const newCell = `${newLat},${newLon}`;
    drifted[newCell] = (drifted[newCell] ?? 0) + shiftAmount;
  }

  return drifted;
}

/**
 * Add natural random noise to a distribution.
 */
function addNoise(distribution: Record<string, number>, noiseFactor: number): Record<string, number> {
  const noisy: Record<string, number> = {};
  
  for (const [cell, count] of Object.entries(distribution)) {
    const noise = (Math.random() - 0.5) * 2 * noiseFactor * count;
    noisy[cell] = Math.max(0, Math.round(count + noise));
  }

  return noisy;
}

/**
 * Generate ISO week string for a date.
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
 * Generate historical baseline snapshots for all corridors.
 * Creates 52 weeks of "normal" behavior per corridor.
 */
export function generateHistoricalSnapshots(): RouteSnapshot[] {
  const snapshots: RouteSnapshot[] = [];
  const baseDate = new Date('2025-01-01');
  
  for (const corridor of CORRIDOR_METADATA) {
    const baselinePattern = generateBaselinePattern(corridor.corridorId);
    
    // Generate 52 weeks of historical data
    for (let week = 0; week < 52; week++) {
      const snapshotDate = new Date(baseDate);
      snapshotDate.setDate(baseDate.getDate() + week * 7);
      
      // Add natural variation but keep overall shape
      const noisyPattern = addNoise(baselinePattern, 0.1);
      const totalTransits = Object.values(noisyPattern).reduce((a, b) => a + b, 0);
      
      snapshots.push({
        corridorId: corridor.corridorId,
        timeWindow: getISOWeek(snapshotDate),
        gridCellCounts: noisyPattern,
        totalTransits,
        capturedAt: snapshotDate.toISOString(),
      });
    }
  }

  return snapshots;
}

/**
 * Anomaly scenario definitions.
 * Each scenario describes how a corridor should deviate.
 */
interface AnomalyScenario {
  corridorId: string;
  startWeek: number; // Weeks from now
  durationWeeks: number;
  driftMagnitude: number; // 0-1
  driftDirection: 'north' | 'south' | 'east' | 'west';
}

const ANOMALY_SCENARIOS: AnomalyScenario[] = [
  // Strait of Malacca: Strong persistent drift
  {
    corridorId: 'strait-of-malacca',
    startWeek: 4,
    durationWeeks: 6,
    driftMagnitude: 0.35,
    driftDirection: 'east',
  },
  // South China Sea: Mild recent drift
  {
    corridorId: 'south-china-sea',
    startWeek: 2,
    durationWeeks: 2,
    driftMagnitude: 0.25,
    driftDirection: 'west',
  },
  // Gulf of Aden: Long-standing subtle drift
  {
    corridorId: 'gulf-of-aden',
    startWeek: 6,
    durationWeeks: 8,
    driftMagnitude: 0.2,
    driftDirection: 'west',
  },
  // North Pacific: Recent strong drift
  {
    corridorId: 'north-pacific',
    startWeek: 1,
    durationWeeks: 2,
    driftMagnitude: 0.4,
    driftDirection: 'south',
  },
  // Cape of Good Hope: Persistent elevated drift
  {
    corridorId: 'cape-good-hope',
    startWeek: 8,
    durationWeeks: 10,
    driftMagnitude: 0.3,
    driftDirection: 'south',
  },
  // East China Sea: Very recent, mild
  {
    corridorId: 'east-china-sea',
    startWeek: 1,
    durationWeeks: 1,
    driftMagnitude: 0.2,
    driftDirection: 'north',
  },
];

/**
 * Generate recent observation snapshots including anomalies.
 * Creates the last 10 weeks of data with some corridors showing drift.
 */
export function generateObservationSnapshots(): RouteSnapshot[] {
  const snapshots: RouteSnapshot[] = [];
  const now = new Date('2026-01-10');
  
  for (const corridor of CORRIDOR_METADATA) {
    const baselinePattern = generateBaselinePattern(corridor.corridorId);
    const scenario = ANOMALY_SCENARIOS.find(s => s.corridorId === corridor.corridorId);
    
    // Generate 10 weeks of recent observations
    for (let week = 10; week >= 1; week--) {
      const snapshotDate = new Date(now);
      snapshotDate.setDate(now.getDate() - week * 7);
      
      let pattern = { ...baselinePattern };
      
      // Apply drift if scenario is active for this week
      if (scenario) {
        const weeksAgo = week;
        const scenarioStart = scenario.startWeek;
        const scenarioEnd = scenario.startWeek + scenario.durationWeeks;
        
        if (weeksAgo >= scenarioStart && weeksAgo < scenarioEnd) {
          pattern = applyDrift(pattern, scenario.driftMagnitude, scenario.driftDirection);
        }
      }
      
      // Add natural noise
      pattern = addNoise(pattern, 0.1);
      const totalTransits = Object.values(pattern).reduce((a, b) => a + b, 0);
      
      snapshots.push({
        corridorId: corridor.corridorId,
        timeWindow: getISOWeek(snapshotDate),
        gridCellCounts: pattern,
        totalTransits,
        capturedAt: snapshotDate.toISOString(),
      });
    }
  }

  return snapshots;
}

/**
 * Get historical anomaly records for "Previously" notes.
 */
export function getHistoricalAnomalyRecords(): Map<string, string[]> {
  const records = new Map<string, string[]>();
  
  // Some corridors have historical anomaly records
  records.set('strait-of-malacca', ['in Q2 2022 (6 weeks)']);
  records.set('arabian-sea', ['3 years ago (8 weeks)']);
  
  return records;
}

