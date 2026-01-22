/**
 * Port Definitions
 * 
 * LAYER: 1 (Spatial Context)
 * 
 * Static geographic definitions for major ports.
 * Port assignment is deterministic: a vessel is "in port" when:
 * - Position falls within bounding polygon
 * - Speed is below threshold
 * 
 * This file does NOT:
 * - Know about AIS data
 * - Know about dwell time calculation
 * - Know about anomalies
 * 
 * CONTRACT: Ports are stable geographic definitions.
 */

import { Port, GeoPoint } from './ais-contracts';

/**
 * All defined ports for dwell-time analysis.
 * 
 * Each port has:
 * - Unique ID for reference
 * - Bounding polygon for spatial assignment
 * - Speed threshold for "in port" determination
 */
export const PORTS: Port[] = [
  {
    id: 'rotterdam',
    name: 'Port of Rotterdam',
    region: 'North Sea',
    centroid: { lat: 51.9, lon: 4.5 },
    speedThreshold: 1.0, // knots
    boundingPolygon: [
      { lat: 51.85, lon: 3.9 },
      { lat: 51.85, lon: 4.7 },
      { lat: 52.0, lon: 4.7 },
      { lat: 52.0, lon: 3.9 },
      { lat: 51.85, lon: 3.9 }, // Close polygon
    ],
  },
  {
    id: 'singapore',
    name: 'Port of Singapore',
    region: 'Strait of Malacca',
    centroid: { lat: 1.26, lon: 103.85 },
    speedThreshold: 1.0,
    boundingPolygon: [
      { lat: 1.15, lon: 103.6 },
      { lat: 1.15, lon: 104.1 },
      { lat: 1.45, lon: 104.1 },
      { lat: 1.45, lon: 103.6 },
      { lat: 1.15, lon: 103.6 },
    ],
  },
  {
    id: 'shanghai',
    name: 'Port of Shanghai',
    region: 'East China Sea',
    centroid: { lat: 31.2, lon: 121.5 },
    speedThreshold: 1.0,
    boundingPolygon: [
      { lat: 30.8, lon: 121.2 },
      { lat: 30.8, lon: 122.2 },
      { lat: 31.6, lon: 122.2 },
      { lat: 31.6, lon: 121.2 },
      { lat: 30.8, lon: 121.2 },
    ],
  },
  {
    id: 'los-angeles',
    name: 'Port of Los Angeles',
    region: 'Pacific Coast',
    centroid: { lat: 33.74, lon: -118.27 },
    speedThreshold: 1.0,
    boundingPolygon: [
      { lat: 33.65, lon: -118.35 },
      { lat: 33.65, lon: -118.15 },
      { lat: 33.85, lon: -118.15 },
      { lat: 33.85, lon: -118.35 },
      { lat: 33.65, lon: -118.35 },
    ],
  },
  {
    id: 'busan',
    name: 'Port of Busan',
    region: 'Korean Strait',
    centroid: { lat: 35.1, lon: 129.05 },
    speedThreshold: 1.0,
    boundingPolygon: [
      { lat: 35.0, lon: 128.9 },
      { lat: 35.0, lon: 129.2 },
      { lat: 35.25, lon: 129.2 },
      { lat: 35.25, lon: 128.9 },
      { lat: 35.0, lon: 128.9 },
    ],
  },
  {
    id: 'jebel-ali',
    name: 'Jebel Ali Port',
    region: 'Persian Gulf',
    centroid: { lat: 25.0, lon: 55.06 },
    speedThreshold: 1.0,
    boundingPolygon: [
      { lat: 24.9, lon: 54.9 },
      { lat: 24.9, lon: 55.2 },
      { lat: 25.15, lon: 55.2 },
      { lat: 25.15, lon: 54.9 },
      { lat: 24.9, lon: 54.9 },
    ],
  },
  {
    id: 'hong-kong',
    name: 'Port of Hong Kong',
    region: 'South China Sea',
    centroid: { lat: 22.3, lon: 114.15 },
    speedThreshold: 1.0,
    boundingPolygon: [
      { lat: 22.15, lon: 114.0 },
      { lat: 22.15, lon: 114.35 },
      { lat: 22.45, lon: 114.35 },
      { lat: 22.45, lon: 114.0 },
      { lat: 22.15, lon: 114.0 },
    ],
  },
  {
    id: 'antwerp',
    name: 'Port of Antwerp',
    region: 'North Sea',
    centroid: { lat: 51.25, lon: 4.35 },
    speedThreshold: 1.0,
    boundingPolygon: [
      { lat: 51.15, lon: 4.2 },
      { lat: 51.15, lon: 4.5 },
      { lat: 51.4, lon: 4.5 },
      { lat: 51.4, lon: 4.2 },
      { lat: 51.15, lon: 4.2 },
    ],
  },
];

/**
 * Get port by ID.
 */
export function getPortById(id: string): Port | null {
  return PORTS.find(p => p.id === id) ?? null;
}

/**
 * Get all port IDs.
 */
export function getAllPortIds(): string[] {
  return PORTS.map(p => p.id);
}

/**
 * Check if a point falls within a polygon using ray casting algorithm.
 */
function isPointInPolygon(point: GeoPoint, polygon: GeoPoint[]): boolean {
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
 * Assign a geographic point to a port.
 * Returns null if point doesn't fall within any port.
 * 
 * CONTRACT: Assignment is deterministic. Same point always returns same port.
 */
export function assignToPort(point: GeoPoint, speed: number): Port | null {
  for (const port of PORTS) {
    if (speed <= port.speedThreshold && isPointInPolygon(point, port.boundingPolygon)) {
      return port;
    }
  }
  return null;
}

/**
 * Check if a vessel is "in port" based on position and speed.
 */
export function isVesselInPort(point: GeoPoint, speed: number, port: Port): boolean {
  return speed <= port.speedThreshold && isPointInPolygon(point, port.boundingPolygon);
}

