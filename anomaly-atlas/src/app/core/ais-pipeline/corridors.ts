/**
 * Shipping Corridor Definitions
 * 
 * LAYER: 1 (Spatial Context)
 * 
 * Static geographic definitions for shipping corridors.
 * Corridor assignment is deterministic: a point either falls within
 * a corridor's bounding polygon or it doesn't.
 * 
 * This file does NOT:
 * - Know about AIS data
 * - Know about aggregation
 * - Know about anomalies
 * 
 * CONTRACT: Corridors are stable geographic definitions.
 * Adding new corridors does not require changes to other layers.
 */

import { ShippingCorridor, GeoPoint } from './ais-contracts';

/**
 * All defined shipping corridors.
 * 
 * Each corridor has:
 * - Unique ID for reference
 * - Bounding polygon for spatial assignment
 * - Grid cell size for aggregation granularity
 */
export const SHIPPING_CORRIDORS: ShippingCorridor[] = [
  {
    id: 'strait-of-malacca',
    name: 'Strait of Malacca',
    region: 'Southeast Asia',
    centroid: { lat: 2.5, lon: 101.5 },
    gridCellSize: 0.5,
    boundingPolygon: [
      { lat: 0.5, lon: 99.5 },
      { lat: 0.5, lon: 104.0 },
      { lat: 4.5, lon: 104.0 },
      { lat: 4.5, lon: 99.5 },
      { lat: 0.5, lon: 99.5 }, // Close polygon
    ],
  },
  {
    id: 'south-china-sea',
    name: 'South China Sea Corridor',
    region: 'South China Sea',
    centroid: { lat: 12.0, lon: 114.0 },
    gridCellSize: 0.5,
    boundingPolygon: [
      { lat: 8.0, lon: 110.0 },
      { lat: 8.0, lon: 118.0 },
      { lat: 16.0, lon: 118.0 },
      { lat: 16.0, lon: 110.0 },
      { lat: 8.0, lon: 110.0 },
    ],
  },
  {
    id: 'gulf-of-aden',
    name: 'Gulf of Aden Transit',
    region: 'Gulf of Aden',
    centroid: { lat: 12.5, lon: 47.0 },
    gridCellSize: 0.5,
    boundingPolygon: [
      { lat: 10.5, lon: 43.0 },
      { lat: 10.5, lon: 51.0 },
      { lat: 14.5, lon: 51.0 },
      { lat: 14.5, lon: 43.0 },
      { lat: 10.5, lon: 43.0 },
    ],
  },
  {
    id: 'north-pacific',
    name: 'North Pacific Crossing',
    region: 'North Pacific',
    centroid: { lat: 42.0, lon: -160.0 },
    gridCellSize: 1.0, // Larger cells for open ocean
    boundingPolygon: [
      { lat: 38.0, lon: -165.0 },
      { lat: 38.0, lon: -155.0 },
      { lat: 46.0, lon: -155.0 },
      { lat: 46.0, lon: -165.0 },
      { lat: 38.0, lon: -165.0 },
    ],
  },
  {
    id: 'english-channel',
    name: 'English Channel',
    region: 'English Channel',
    centroid: { lat: 50.5, lon: 0.5 },
    gridCellSize: 0.25, // Smaller cells for dense traffic
    boundingPolygon: [
      { lat: 49.5, lon: -2.0 },
      { lat: 49.5, lon: 3.0 },
      { lat: 51.5, lon: 3.0 },
      { lat: 51.5, lon: -2.0 },
      { lat: 49.5, lon: -2.0 },
    ],
  },
  {
    id: 'arabian-sea',
    name: 'Arabian Sea Lane',
    region: 'Arabian Sea',
    centroid: { lat: 18.0, lon: 63.0 },
    gridCellSize: 0.5,
    boundingPolygon: [
      { lat: 14.0, lon: 59.0 },
      { lat: 14.0, lon: 68.0 },
      { lat: 22.0, lon: 68.0 },
      { lat: 22.0, lon: 59.0 },
      { lat: 14.0, lon: 59.0 },
    ],
  },
  {
    id: 'cape-good-hope',
    name: 'Cape of Good Hope',
    region: 'Cape of Good Hope',
    centroid: { lat: -35.0, lon: 20.0 },
    gridCellSize: 0.5,
    boundingPolygon: [
      { lat: -37.0, lon: 16.0 },
      { lat: -37.0, lon: 24.0 },
      { lat: -32.0, lon: 24.0 },
      { lat: -32.0, lon: 16.0 },
      { lat: -37.0, lon: 16.0 },
    ],
  },
  {
    id: 'east-china-sea',
    name: 'East China Sea Route',
    region: 'East China Sea',
    centroid: { lat: 30.0, lon: 125.0 },
    gridCellSize: 0.5,
    boundingPolygon: [
      { lat: 26.0, lon: 121.0 },
      { lat: 26.0, lon: 128.0 },
      { lat: 34.0, lon: 128.0 },
      { lat: 34.0, lon: 121.0 },
      { lat: 26.0, lon: 121.0 },
    ],
  },
];

/**
 * Get corridor by ID.
 */
export function getCorridorById(id: string): ShippingCorridor | null {
  return SHIPPING_CORRIDORS.find(c => c.id === id) ?? null;
}

/**
 * Get all corridor IDs.
 */
export function getAllCorridorIds(): string[] {
  return SHIPPING_CORRIDORS.map(c => c.id);
}

/**
 * Check if a point falls within a polygon using ray casting algorithm.
 * This is the core spatial assignment logic.
 * 
 * @param point The point to test
 * @param polygon Array of vertices (must be closed - first == last)
 * @returns true if point is inside polygon
 */
export function isPointInPolygon(point: GeoPoint, polygon: GeoPoint[]): boolean {
  const { lat, lon } = point;
  let inside = false;
  
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].lon;
    const yi = polygon[i].lat;
    const xj = polygon[j].lon;
    const yj = polygon[j].lat;
    
    const intersect = ((yi > lat) !== (yj > lat)) &&
      (lon < (xj - xi) * (lat - yi) / (yj - yi) + xi);
    
    if (intersect) {
      inside = !inside;
    }
  }
  
  return inside;
}

/**
 * Assign a geographic point to a corridor.
 * Returns null if point doesn't fall within any corridor.
 * 
 * CONTRACT: Assignment is deterministic. Same point always returns same corridor.
 */
export function assignToCorridor(point: GeoPoint): ShippingCorridor | null {
  for (const corridor of SHIPPING_CORRIDORS) {
    if (isPointInPolygon(point, corridor.boundingPolygon)) {
      return corridor;
    }
  }
  return null;
}

/**
 * Calculate grid cell key for a point within a corridor.
 * Returns the cell center coordinates as a string key.
 * 
 * @param point The geographic point
 * @param cellSize Grid cell size in degrees
 * @returns Cell key in "lat,lon" format
 */
export function getGridCellKey(point: GeoPoint, cellSize: number): string {
  // Round to cell center
  const cellLat = Math.round(point.lat / cellSize) * cellSize;
  const cellLon = Math.round(point.lon / cellSize) * cellSize;
  return `${cellLat},${cellLon}`;
}

/**
 * Get all expected grid cells for a corridor.
 * Used for baseline construction to ensure consistent cell coverage.
 */
export function getCorridorGridCells(corridor: ShippingCorridor): string[] {
  const cells: Set<string> = new Set();
  const { boundingPolygon, gridCellSize } = corridor;
  
  // Find bounds
  let minLat = Infinity, maxLat = -Infinity;
  let minLon = Infinity, maxLon = -Infinity;
  
  for (const point of boundingPolygon) {
    minLat = Math.min(minLat, point.lat);
    maxLat = Math.max(maxLat, point.lat);
    minLon = Math.min(minLon, point.lon);
    maxLon = Math.max(maxLon, point.lon);
  }
  
  // Generate all cells within bounds
  for (let lat = minLat; lat <= maxLat; lat += gridCellSize) {
    for (let lon = minLon; lon <= maxLon; lon += gridCellSize) {
      const point: GeoPoint = { lat, lon };
      if (isPointInPolygon(point, boundingPolygon)) {
        cells.add(getGridCellKey(point, gridCellSize));
      }
    }
  }
  
  return Array.from(cells).sort();
}

