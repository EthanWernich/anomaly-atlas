/**
 * Mock Vegetation Data Generator
 * 
 * Generates realistic mock satellite vegetation data for testing.
 * 
 * DESIGN PRINCIPLES:
 * - Deterministic (seeded PRNG) for reproducible tests
 * - Realistic seasonal patterns (NDVI varies by season)
 * - Sparse anomalies (most regions show nothing)
 * - Configurable stress injection for backtesting
 * 
 * NDVI BEHAVIOR:
 * - NDVI ranges from -1 to 1 (typically 0.2-0.8 for healthy vegetation)
 * - Higher in growing season, lower in dormant season
 * - Varies by region and crop type
 */

import { SatelliteObservation, VegetationSnapshot } from './agriculture-contracts';
import { AGRICULTURE_REGIONS, getWeekOfYear } from './regions';

// ============================================================================
// SEEDED RANDOM NUMBER GENERATOR
// ============================================================================

/**
 * Simple seeded PRNG (Mulberry32).
 */
class SeededRandom {
  private state: number;
  
  constructor(seed: number) {
    this.state = seed;
  }
  
  next(): number {
    let t = this.state += 0x6D2B79F5;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  }
  
  nextGaussian(mean: number, stdDev: number): number {
    // Box-Muller transform
    const u1 = this.next();
    const u2 = this.next();
    const z0 = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    return z0 * stdDev + mean;
  }
}

// ============================================================================
// SEASONAL NDVI PROFILES
// ============================================================================

/**
 * Typical NDVI profile by week of year for Northern Hemisphere crops.
 * Peaks in summer (weeks 24-32), lowest in winter.
 */
function getNorthernHemisphereNDVI(weekOfYear: number, baseNDVI: number, amplitude: number): number {
  // Sine wave with peak at week 28 (mid-July)
  const phase = ((weekOfYear - 28) / 52) * 2 * Math.PI;
  return baseNDVI + amplitude * Math.cos(phase);
}

/**
 * Southern Hemisphere - peak in January (week 2-4).
 */
function getSouthernHemisphereNDVI(weekOfYear: number, baseNDVI: number, amplitude: number): number {
  // Sine wave with peak at week 2 (early January)
  const phase = ((weekOfYear - 2) / 52) * 2 * Math.PI;
  return baseNDVI + amplitude * Math.cos(phase);
}

/**
 * Get regional NDVI parameters.
 */
function getRegionalParams(regionId: string): { baseNDVI: number; amplitude: number; stdDev: number; isSouthern: boolean } {
  const params: Record<string, { baseNDVI: number; amplitude: number; stdDev: number; isSouthern: boolean }> = {
    'us-corn-belt': { baseNDVI: 0.5, amplitude: 0.25, stdDev: 0.08, isSouthern: false },
    'us-wheat-belt': { baseNDVI: 0.45, amplitude: 0.2, stdDev: 0.1, isSouthern: false },
    'california-central-valley': { baseNDVI: 0.55, amplitude: 0.15, stdDev: 0.12, isSouthern: false },
    'brazil-mato-grosso': { baseNDVI: 0.6, amplitude: 0.2, stdDev: 0.08, isSouthern: true },
    'argentina-pampas': { baseNDVI: 0.5, amplitude: 0.22, stdDev: 0.09, isSouthern: true },
    'ukraine-breadbasket': { baseNDVI: 0.48, amplitude: 0.25, stdDev: 0.1, isSouthern: false },
    'france-beauce': { baseNDVI: 0.52, amplitude: 0.2, stdDev: 0.07, isSouthern: false },
    'india-punjab': { baseNDVI: 0.55, amplitude: 0.18, stdDev: 0.11, isSouthern: false },
    'china-north-plain': { baseNDVI: 0.5, amplitude: 0.22, stdDev: 0.09, isSouthern: false },
    'australia-wheat-belt': { baseNDVI: 0.4, amplitude: 0.18, stdDev: 0.12, isSouthern: true },
  };
  
  return params[regionId] || { baseNDVI: 0.5, amplitude: 0.2, stdDev: 0.1, isSouthern: false };
}

// ============================================================================
// DATA GENERATION
// ============================================================================

/**
 * Generate historical vegetation data for baseline construction.
 * 
 * @param startYear First year of historical data
 * @param endYear Last year of historical data
 * @param seed Random seed for determinism
 * @returns Array of satellite observations
 */
export function generateHistoricalVegetationData(
  startYear: number = 2018,
  endYear: number = 2023,
  seed: number = 42
): SatelliteObservation[] {
  const rng = new SeededRandom(seed);
  const observations: SatelliteObservation[] = [];
  
  for (const region of AGRICULTURE_REGIONS) {
    const params = getRegionalParams(region.id);
    
    for (let year = startYear; year <= endYear; year++) {
      for (let week = 1; week <= 52; week++) {
        // Generate 3-7 observations per week
        const obsCount = 3 + Math.floor(rng.next() * 5);
        
        for (let i = 0; i < obsCount; i++) {
          // Calculate expected NDVI for this week
          const expectedNDVI = params.isSouthern
            ? getSouthernHemisphereNDVI(week, params.baseNDVI, params.amplitude)
            : getNorthernHemisphereNDVI(week, params.baseNDVI, params.amplitude);
          
          // Add noise
          const ndvi = Math.max(-1, Math.min(1, 
            rng.nextGaussian(expectedNDVI, params.stdDev)
          ));
          
          // Generate timestamp (distribute through the week)
          const dayOffset = Math.floor(rng.next() * 7);
          const date = new Date(year, 0, 1 + (week - 1) * 7 + dayOffset);
          
          observations.push({
            regionId: region.id,
            timestamp: date.toISOString(),
            ndvi,
            cloudCover: rng.next() * 40, // 0-40% cloud cover
            pixelCount: 1000 + Math.floor(rng.next() * 500),
          });
        }
      }
    }
  }
  
  return observations;
}

/**
 * Generate observation data with optional stress injection.
 * 
 * @param year Observation year
 * @param startWeek First week of observation
 * @param numWeeks Number of weeks to generate
 * @param stressConfig Optional stress event configuration
 * @param seed Random seed for determinism
 * @returns Array of satellite observations
 */
export function generateObservationVegetationData(
  year: number = 2024,
  startWeek: number = 1,
  numWeeks: number = 26,
  stressConfig?: {
    regionId: string;
    startWeek: number;
    magnitude: number; // Negative = decline, positive = increase
    duration: number; // weeks
  },
  seed: number = 12345
): SatelliteObservation[] {
  const rng = new SeededRandom(seed);
  const observations: SatelliteObservation[] = [];
  
  for (const region of AGRICULTURE_REGIONS) {
    const params = getRegionalParams(region.id);
    
    for (let week = startWeek; week < startWeek + numWeeks; week++) {
      const actualWeek = ((week - 1) % 52) + 1;
      
      // Generate 3-7 observations per week
      const obsCount = 3 + Math.floor(rng.next() * 5);
      
      for (let i = 0; i < obsCount; i++) {
        // Calculate expected NDVI for this week
        let expectedNDVI = params.isSouthern
          ? getSouthernHemisphereNDVI(actualWeek, params.baseNDVI, params.amplitude)
          : getNorthernHemisphereNDVI(actualWeek, params.baseNDVI, params.amplitude);
        
        // Apply stress if configured
        if (stressConfig && region.id === stressConfig.regionId) {
          const stressStart = stressConfig.startWeek;
          const stressEnd = stressStart + stressConfig.duration;
          
          if (week >= stressStart && week < stressEnd) {
            // Apply stress magnitude (ramps up over first 2 weeks)
            const weeksIntoStress = week - stressStart;
            const rampFactor = Math.min(1, weeksIntoStress / 2);
            expectedNDVI += stressConfig.magnitude * rampFactor;
          }
        }
        
        // Add noise
        const ndvi = Math.max(-1, Math.min(1, 
          rng.nextGaussian(expectedNDVI, params.stdDev)
        ));
        
        // Generate timestamp
        const dayOffset = Math.floor(rng.next() * 7);
        const date = new Date(year, 0, 1 + (week - 1) * 7 + dayOffset);
        
        observations.push({
          regionId: region.id,
          timestamp: date.toISOString(),
          ndvi,
          cloudCover: rng.next() * 40,
          pixelCount: 1000 + Math.floor(rng.next() * 500),
        });
      }
    }
  }
  
  return observations;
}

/**
 * Generate pre-aggregated snapshots directly (for testing).
 */
export function generateMockSnapshots(
  regionId: string,
  year: number,
  weeks: number[],
  meanNDVI: number,
  variance: number = 0.05,
  seed: number = 42
): VegetationSnapshot[] {
  const rng = new SeededRandom(seed);
  const snapshots: VegetationSnapshot[] = [];
  
  for (const week of weeks) {
    const medianNDVI = meanNDVI + rng.nextGaussian(0, variance);
    const iqr = 0.1 + rng.next() * 0.05;
    
    snapshots.push({
      regionId,
      timeWindow: `${year}-W${week.toString().padStart(2, '0')}`,
      weekOfYear: week,
      meanNDVI: medianNDVI,
      medianNDVI,
      q1NDVI: medianNDVI - iqr / 2,
      q3NDVI: medianNDVI + iqr / 2,
      iqrNDVI: iqr,
      stdNDVI: variance,
      observationCount: 5,
      avgCloudCover: 15,
      capturedAt: new Date().toISOString(),
      dataStatus: 'simulated',
    });
  }
  
  return snapshots;
}

