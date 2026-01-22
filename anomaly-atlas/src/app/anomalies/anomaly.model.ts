/**
 * Supported anomaly domains.
 */
export type AnomalyDomain = 'shipping' | 'agriculture';

/**
 * Supported anomaly types for UI display.
 */
export type AnomalyType = 'Shipping Drift' | 'Port Dwell Drift' | 'Crop Stress Drift';

export interface Anomaly {
  id: string;
  type: AnomalyType;
  
  /** Domain discriminator for multi-domain support */
  domain: AnomalyDomain;
  
  region: string;
  lat: number;
  lon: number;
  firstObserved: string;
  severity: 'quiet' | 'elevated';
  
  // Time context
  baselineWindow: string;
  observationWindow: string;
  
  // Structured narrative (4-part: change, unchanged, notable, unknown)
  narrative: string;
  
  // Trust signals
  confidenceNotes?: string;
  previouslyNotes?: string;
  
  // Port-specific (only for Port Dwell Drift)
  portName?: string;
  
  // Agriculture-specific (only for Crop Stress Drift)
  regionName?: string;
  area?: string;
}

export interface ShippingRoute {
  id: string;
  name: string;
  region: string;
  path: Array<{ lat: number; lon: number }>;
}

