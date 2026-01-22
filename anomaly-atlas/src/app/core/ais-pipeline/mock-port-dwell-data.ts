/**
 * Mock Port Dwell Data Generator
 * 
 * Generates simulated port dwell events and snapshots for testing.
 * Uses seeded random for determinism.
 * 
 * IMPORTANT: This data has NO foreknowledge of specific events.
 * The system must detect anomalies from the data alone.
 */

import { PortDwellEvent, PortDwellSnapshot, DataStatus } from './ais-contracts';
import { PORTS } from './ports';
import { Port } from './ais-contracts';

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

  nextGaussian(): number {
    // Box-Muller transform for normal distribution
    const u1 = this.next();
    const u2 = this.next();
    return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  }
}

const DWELL_SEED = 54321; // Fixed seed for reproducibility

// ============================================================================
// PORT DWELL CHARACTERISTICS
// ============================================================================

/**
 * Baseline dwell characteristics per port (hours).
 * These represent "normal" behavior.
 */
const PORT_DWELL_PROFILES: Record<string, { 
  medianDwell: number; 
  iqrDwell: number;
  eventsPerWeek: number;
}> = {
  'rotterdam': { medianDwell: 36, iqrDwell: 18, eventsPerWeek: 45 },
  'singapore': { medianDwell: 28, iqrDwell: 14, eventsPerWeek: 65 },
  'shanghai': { medianDwell: 42, iqrDwell: 20, eventsPerWeek: 55 },
  'los-angeles': { medianDwell: 72, iqrDwell: 30, eventsPerWeek: 35 },
  'busan': { medianDwell: 32, iqrDwell: 15, eventsPerWeek: 50 },
  'jebel-ali': { medianDwell: 48, iqrDwell: 22, eventsPerWeek: 40 },
  'hong-kong': { medianDwell: 30, iqrDwell: 16, eventsPerWeek: 60 },
  'antwerp': { medianDwell: 40, iqrDwell: 19, eventsPerWeek: 42 },
};

// ============================================================================
// DATA GENERATION
// ============================================================================

/**
 * Generate historical dwell events for baseline construction.
 */
export function generateHistoricalDwellEvents(
  startDate: string,
  endDate: string
): PortDwellEvent[] {
  const rng = new SeededRandom(DWELL_SEED);
  const events: PortDwellEvent[] = [];
  
  const start = new Date(startDate);
  const end = new Date(endDate);
  
  // Generate week by week
  let currentWeek = new Date(start);
  while (currentWeek <= end) {
    for (const port of PORTS) {
      const profile = PORT_DWELL_PROFILES[port.id];
      if (!profile) continue;
      
      // Natural variance in event count
      const variance = 0.15;
      const eventCount = Math.floor(
        profile.eventsPerWeek * (1 + (rng.next() * 2 - 1) * variance)
      );
      
      for (let i = 0; i < eventCount; i++) {
        const dwellHours = generateDwellTime(
          profile.medianDwell,
          profile.iqrDwell,
          rng
        );
        
        const arrivalTime = new Date(currentWeek);
        arrivalTime.setHours(rng.nextInt(0, 167));
        arrivalTime.setMinutes(rng.nextInt(0, 59));
        
        const departureTime = new Date(arrivalTime);
        departureTime.setTime(departureTime.getTime() + dwellHours * 60 * 60 * 1000);
        
        events.push({
          portId: port.id,
          mmsi: generateMMSI(port.id, i, rng),
          arrivalTime: arrivalTime.toISOString(),
          departureTime: departureTime.toISOString(),
          dwellHours,
          vesselType: rng.next() > 0.5 ? 'container' : 'cargo',
        });
      }
    }
    
    currentWeek.setDate(currentWeek.getDate() + 7);
  }
  
  return events;
}

/**
 * Generate observation dwell events.
 * 
 * @param disruptedPorts Ports that should show dwell-time elevation
 * @param disruptionWeeks Weeks when disruption is active
 * @param dwellMultiplier Multiplier for dwell time during disruption
 */
export function generateObservationDwellEvents(
  startDate: string,
  endDate: string,
  disruptedPorts: string[] = [],
  disruptionWeeks: string[] = [],
  dwellMultiplier: number = 1.8
): PortDwellEvent[] {
  const rng = new SeededRandom(DWELL_SEED + 1000);
  const events: PortDwellEvent[] = [];
  
  const start = new Date(startDate);
  const end = new Date(endDate);
  
  let currentWeek = new Date(start);
  while (currentWeek <= end) {
    const isoWeek = getISOWeek(currentWeek);
    const isDisruptedWeek = disruptionWeeks.includes(isoWeek);
    
    for (const port of PORTS) {
      const profile = PORT_DWELL_PROFILES[port.id];
      if (!profile) continue;
      
      const isDisruptedPort = disruptedPorts.includes(port.id);
      const shouldApplyDisruption = isDisruptedWeek && isDisruptedPort;
      
      // Event count stays stable during disruption (per spec)
      const variance = 0.15;
      const eventCount = Math.floor(
        profile.eventsPerWeek * (1 + (rng.next() * 2 - 1) * variance)
      );
      
      for (let i = 0; i < eventCount; i++) {
        let dwellHours = generateDwellTime(
          profile.medianDwell,
          profile.iqrDwell,
          rng
        );
        
        // Apply disruption effect: increased dwell time
        if (shouldApplyDisruption) {
          dwellHours *= dwellMultiplier;
        }
        
        const arrivalTime = new Date(currentWeek);
        arrivalTime.setHours(rng.nextInt(0, 167));
        arrivalTime.setMinutes(rng.nextInt(0, 59));
        
        const departureTime = new Date(arrivalTime);
        departureTime.setTime(departureTime.getTime() + dwellHours * 60 * 60 * 1000);
        
        events.push({
          portId: port.id,
          mmsi: generateMMSI(port.id, i, rng),
          arrivalTime: arrivalTime.toISOString(),
          departureTime: departureTime.toISOString(),
          dwellHours,
          vesselType: rng.next() > 0.5 ? 'container' : 'cargo',
        });
      }
    }
    
    currentWeek.setDate(currentWeek.getDate() + 7);
  }
  
  return events;
}

/**
 * Generate dwell time using log-normal distribution.
 * Dwell times are naturally right-skewed.
 */
function generateDwellTime(
  medianHours: number,
  iqrHours: number,
  rng: SeededRandom
): number {
  // Use log-normal to create right-skewed distribution
  const logMedian = Math.log(medianHours);
  const logStd = iqrHours / medianHours * 0.5; // Approximate
  
  const logDwell = logMedian + rng.nextGaussian() * logStd;
  const dwell = Math.exp(logDwell);
  
  // Clamp to reasonable bounds
  return Math.max(1, Math.min(dwell, 720)); // 1 hour to 30 days
}

/**
 * Generate MMSI from port and vessel index.
 */
function generateMMSI(portId: string, vesselIndex: number, rng: SeededRandom): string {
  const base = portId.split('').reduce((sum, c) => sum + c.charCodeAt(0), 0);
  return ((200000000 + base * 1000 + vesselIndex + Math.floor(rng.next() * 1000)) % 999999999)
    .toString()
    .padStart(9, '0');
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

// ============================================================================
// DIRECT SNAPSHOT GENERATION (For Testing)
// ============================================================================

/**
 * Generate historical snapshots directly (bypasses event extraction).
 */
export function generateHistoricalDwellSnapshots(
  startDate: string,
  endDate: string,
  dataStatus: DataStatus = 'simulated'
): PortDwellSnapshot[] {
  const rng = new SeededRandom(DWELL_SEED);
  const snapshots: PortDwellSnapshot[] = [];
  
  const start = new Date(startDate);
  const end = new Date(endDate);
  
  let currentWeek = new Date(start);
  while (currentWeek <= end) {
    const timeWindow = getISOWeek(currentWeek);
    
    for (const port of PORTS) {
      const profile = PORT_DWELL_PROFILES[port.id];
      if (!profile) continue;
      
      // Generate snapshot with natural variance
      const variance = 0.1;
      const medianDwell = profile.medianDwell * (1 + (rng.next() * 2 - 1) * variance);
      const iqr = profile.iqrDwell * (1 + (rng.next() * 2 - 1) * variance);
      const eventCount = Math.floor(
        profile.eventsPerWeek * (1 + (rng.next() * 2 - 1) * 0.15)
      );
      
      snapshots.push({
        portId: port.id,
        timeWindow,
        eventCount,
        medianDwellHours: medianDwell,
        q1DwellHours: medianDwell - iqr / 2,
        q3DwellHours: medianDwell + iqr / 2,
        iqrDwellHours: iqr,
        capturedAt: new Date().toISOString(),
        dataStatus,
      });
    }
    
    currentWeek.setDate(currentWeek.getDate() + 7);
  }
  
  return snapshots;
}

/**
 * Generate observation snapshots with optional disruption.
 */
export function generateObservationDwellSnapshots(
  startDate: string,
  endDate: string,
  disruptedPorts: string[] = [],
  disruptionWeeks: string[] = [],
  dwellMultiplier: number = 1.8,
  dataStatus: DataStatus = 'simulated'
): PortDwellSnapshot[] {
  const rng = new SeededRandom(DWELL_SEED + 1000);
  const snapshots: PortDwellSnapshot[] = [];
  
  const start = new Date(startDate);
  const end = new Date(endDate);
  
  let currentWeek = new Date(start);
  while (currentWeek <= end) {
    const timeWindow = getISOWeek(currentWeek);
    const isDisruptedWeek = disruptionWeeks.includes(timeWindow);
    
    for (const port of PORTS) {
      const profile = PORT_DWELL_PROFILES[port.id];
      if (!profile) continue;
      
      const isDisruptedPort = disruptedPorts.includes(port.id);
      const shouldApplyDisruption = isDisruptedWeek && isDisruptedPort;
      
      // Generate snapshot with natural variance
      const variance = 0.1;
      let medianDwell = profile.medianDwell * (1 + (rng.next() * 2 - 1) * variance);
      let iqr = profile.iqrDwell * (1 + (rng.next() * 2 - 1) * variance);
      
      // Apply disruption effect
      if (shouldApplyDisruption) {
        medianDwell *= dwellMultiplier;
        iqr *= 1.2; // Slight increase in variance
      }
      
      // Event count stays stable (per spec)
      const eventCount = Math.floor(
        profile.eventsPerWeek * (1 + (rng.next() * 2 - 1) * 0.15)
      );
      
      snapshots.push({
        portId: port.id,
        timeWindow,
        eventCount,
        medianDwellHours: medianDwell,
        q1DwellHours: medianDwell - iqr / 2,
        q3DwellHours: medianDwell + iqr / 2,
        iqrDwellHours: iqr,
        capturedAt: new Date().toISOString(),
        dataStatus,
      });
    }
    
    currentWeek.setDate(currentWeek.getDate() + 7);
  }
  
  return snapshots;
}

