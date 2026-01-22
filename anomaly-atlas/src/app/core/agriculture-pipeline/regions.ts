/**
 * Agriculture Region Definitions
 * 
 * Static geographic definitions for major agricultural monitoring regions.
 * These define where vegetation anomaly detection is performed.
 * 
 * LAYER: 1 (Spatial Context)
 * 
 * CONTRACT: These regions are static and deterministic.
 * Region assignment is based on centroid location.
 * 
 * NOTE: These are representative agricultural regions for demonstration.
 * Real implementation would use official agricultural district boundaries.
 */

import { AgricultureRegion } from './agriculture-contracts';
import { GeoPoint } from '../ais-pipeline/ais-contracts';

// ============================================================================
// REGION DEFINITIONS
// ============================================================================

export const AGRICULTURE_REGIONS: AgricultureRegion[] = [
  // =========================================================================
  // NORTH AMERICA
  // =========================================================================
  {
    id: 'us-corn-belt',
    name: 'US Corn Belt',
    area: 'Midwest USA',
    primaryCrop: 'Corn/Maize',
    centroid: { lat: 41.5, lon: -93.0 },
    boundingPolygon: [
      { lat: 44.0, lon: -97.0 },
      { lat: 44.0, lon: -88.0 },
      { lat: 38.0, lon: -88.0 },
      { lat: 38.0, lon: -97.0 },
      { lat: 44.0, lon: -97.0 },
    ],
    growingSeasonMonths: [4, 5, 6, 7, 8, 9, 10], // April - October
  },
  {
    id: 'us-wheat-belt',
    name: 'US Wheat Belt',
    area: 'Great Plains USA',
    primaryCrop: 'Wheat',
    centroid: { lat: 38.5, lon: -99.0 },
    boundingPolygon: [
      { lat: 42.0, lon: -104.0 },
      { lat: 42.0, lon: -96.0 },
      { lat: 34.0, lon: -96.0 },
      { lat: 34.0, lon: -104.0 },
      { lat: 42.0, lon: -104.0 },
    ],
    growingSeasonMonths: [3, 4, 5, 6, 7, 8], // March - August (winter wheat)
  },
  {
    id: 'california-central-valley',
    name: 'California Central Valley',
    area: 'California USA',
    primaryCrop: 'Fruits/Vegetables',
    centroid: { lat: 36.5, lon: -119.5 },
    boundingPolygon: [
      { lat: 40.0, lon: -122.0 },
      { lat: 40.0, lon: -118.0 },
      { lat: 35.0, lon: -118.0 },
      { lat: 35.0, lon: -122.0 },
      { lat: 40.0, lon: -122.0 },
    ],
    growingSeasonMonths: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11], // Feb - Nov (long season)
  },
  
  // =========================================================================
  // SOUTH AMERICA
  // =========================================================================
  {
    id: 'brazil-mato-grosso',
    name: 'Mato Grosso',
    area: 'Brazil',
    primaryCrop: 'Soybeans',
    centroid: { lat: -12.5, lon: -55.0 },
    boundingPolygon: [
      { lat: -7.0, lon: -60.0 },
      { lat: -7.0, lon: -50.0 },
      { lat: -18.0, lon: -50.0 },
      { lat: -18.0, lon: -60.0 },
      { lat: -7.0, lon: -60.0 },
    ],
    growingSeasonMonths: [10, 11, 12, 1, 2, 3, 4], // Oct - Apr (Southern Hemisphere)
  },
  {
    id: 'argentina-pampas',
    name: 'Argentine Pampas',
    area: 'Argentina',
    primaryCrop: 'Wheat/Soybeans',
    centroid: { lat: -35.0, lon: -60.0 },
    boundingPolygon: [
      { lat: -31.0, lon: -65.0 },
      { lat: -31.0, lon: -57.0 },
      { lat: -40.0, lon: -57.0 },
      { lat: -40.0, lon: -65.0 },
      { lat: -31.0, lon: -65.0 },
    ],
    growingSeasonMonths: [9, 10, 11, 12, 1, 2, 3], // Sep - Mar (Southern Hemisphere)
  },
  
  // =========================================================================
  // EUROPE
  // =========================================================================
  {
    id: 'ukraine-breadbasket',
    name: 'Ukrainian Breadbasket',
    area: 'Ukraine',
    primaryCrop: 'Wheat/Sunflowers',
    centroid: { lat: 49.0, lon: 32.0 },
    boundingPolygon: [
      { lat: 52.0, lon: 24.0 },
      { lat: 52.0, lon: 40.0 },
      { lat: 46.0, lon: 40.0 },
      { lat: 46.0, lon: 24.0 },
      { lat: 52.0, lon: 24.0 },
    ],
    growingSeasonMonths: [4, 5, 6, 7, 8, 9], // April - September
  },
  {
    id: 'france-beauce',
    name: 'Beauce Plain',
    area: 'France',
    primaryCrop: 'Wheat',
    centroid: { lat: 48.0, lon: 1.5 },
    boundingPolygon: [
      { lat: 49.0, lon: 0.5 },
      { lat: 49.0, lon: 2.5 },
      { lat: 47.0, lon: 2.5 },
      { lat: 47.0, lon: 0.5 },
      { lat: 49.0, lon: 0.5 },
    ],
    growingSeasonMonths: [3, 4, 5, 6, 7, 8], // March - August
  },
  
  // =========================================================================
  // ASIA
  // =========================================================================
  {
    id: 'india-punjab',
    name: 'Punjab Region',
    area: 'India',
    primaryCrop: 'Wheat/Rice',
    centroid: { lat: 30.5, lon: 75.5 },
    boundingPolygon: [
      { lat: 33.0, lon: 73.0 },
      { lat: 33.0, lon: 78.0 },
      { lat: 28.0, lon: 78.0 },
      { lat: 28.0, lon: 73.0 },
      { lat: 33.0, lon: 73.0 },
    ],
    growingSeasonMonths: [6, 7, 8, 9, 10, 11, 12, 1, 2, 3, 4], // Dual cropping
  },
  {
    id: 'china-north-plain',
    name: 'North China Plain',
    area: 'China',
    primaryCrop: 'Wheat/Maize',
    centroid: { lat: 36.0, lon: 116.0 },
    boundingPolygon: [
      { lat: 40.0, lon: 113.0 },
      { lat: 40.0, lon: 120.0 },
      { lat: 32.0, lon: 120.0 },
      { lat: 32.0, lon: 113.0 },
      { lat: 40.0, lon: 113.0 },
    ],
    growingSeasonMonths: [3, 4, 5, 6, 7, 8, 9, 10], // March - October
  },
  
  // =========================================================================
  // AUSTRALIA
  // =========================================================================
  {
    id: 'australia-wheat-belt',
    name: 'Australian Wheat Belt',
    area: 'Australia',
    primaryCrop: 'Wheat',
    centroid: { lat: -32.0, lon: 140.0 },
    boundingPolygon: [
      { lat: -28.0, lon: 135.0 },
      { lat: -28.0, lon: 150.0 },
      { lat: -37.0, lon: 150.0 },
      { lat: -37.0, lon: 135.0 },
      { lat: -28.0, lon: 135.0 },
    ],
    growingSeasonMonths: [5, 6, 7, 8, 9, 10, 11], // May - Nov (Southern Hemisphere)
  },
];

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Get region by ID.
 */
export function getRegionById(id: string): AgricultureRegion | null {
  return AGRICULTURE_REGIONS.find(r => r.id === id) || null;
}

/**
 * Get all region IDs.
 */
export function getAllRegionIds(): string[] {
  return AGRICULTURE_REGIONS.map(r => r.id);
}

/**
 * Check if a point is within a region's bounding polygon.
 * Uses ray casting algorithm.
 */
export function isPointInRegion(point: GeoPoint, region: AgricultureRegion): boolean {
  const polygon = region.boundingPolygon;
  let inside = false;
  
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].lon, yi = polygon[i].lat;
    const xj = polygon[j].lon, yj = polygon[j].lat;
    
    const intersect = ((yi > point.lat) !== (yj > point.lat)) &&
      (point.lon < (xj - xi) * (point.lat - yi) / (yj - yi) + xi);
    
    if (intersect) inside = !inside;
  }
  
  return inside;
}

/**
 * Check if a given month is within a region's growing season.
 */
export function isGrowingSeason(regionId: string, month: number): boolean {
  const region = getRegionById(regionId);
  if (!region) return false;
  return region.growingSeasonMonths.includes(month);
}

/**
 * Get week of year from ISO date string.
 */
export function getWeekOfYear(dateStr: string): number {
  const date = new Date(dateStr);
  const startOfYear = new Date(date.getFullYear(), 0, 1);
  const days = Math.floor((date.getTime() - startOfYear.getTime()) / (24 * 60 * 60 * 1000));
  return Math.ceil((days + startOfYear.getDay() + 1) / 7);
}

/**
 * Get month from ISO date string (1-12).
 */
export function getMonth(dateStr: string): number {
  return new Date(dateStr).getMonth() + 1;
}

