/**
 * Multi-Signal Agreement Detection Service
 * 
 * Detects when independent anomaly signals align in time and region.
 * 
 * CORE PRINCIPLE: Agreement increases confidence, not volume.
 * 
 * This service:
 * - Runs AFTER anomaly detection and suppression
 * - Only processes SURFACED anomalies
 * - Never creates new anomalies
 * - Never elevates severity
 * - Only adds confidence notes
 * 
 * If agreement changes what the user sees, this implementation has failed.
 */

import { Injectable } from '@angular/core';
import { ComputedAnomaly, TypedComputedAnomaly, ShippingAnomalyType } from '../ais-pipeline/ais-contracts';
import {
  AGREEMENT_TIME_WINDOW_DAYS,
  RELATED_REGIONS,
  PORT_CORRIDOR_RELATIONSHIPS,
  AGREEMENT_CONFIDENCE_NOTE,
  CONFIDENCE_NOTE_SEPARATOR,
} from './agreement-config';

// ============================================================================
// AGREEMENT TYPES
// ============================================================================

/**
 * Internal agreement log entry.
 * For auditing only - never exposed in UI.
 */
export interface AgreementLog {
  /** IDs of anomalies in agreement */
  anomalyIds: string[];
  
  /** Timestamp of detection */
  detectedAt: string;
  
  /** Types involved */
  types: ShippingAnomalyType[];
  
  /** Regions involved */
  regions: string[];
}

/**
 * Result of agreement detection.
 */
export interface AgreementResult {
  /** Anomalies with updated confidence notes */
  annotatedAnomalies: (ComputedAnomaly | TypedComputedAnomaly)[];
  
  /** Agreement pairs detected (internal logging) */
  agreements: AgreementLog[];
  
  /** Count of agreements detected */
  agreementCount: number;
}

// ============================================================================
// AGREEMENT DETECTOR SERVICE
// ============================================================================

@Injectable({
  providedIn: 'root'
})
export class AgreementDetectorService {
  
  /**
   * Internal agreement log (for auditing only).
   * Never exposed in UI.
   */
  private agreementLog: AgreementLog[] = [];
  
  /**
   * Detect agreements and annotate anomalies with confidence notes.
   * 
   * GUARANTEES:
   * - Deterministic: same inputs always produce same outputs
   * - No new anomalies created
   * - No severity changes
   * - Only confidence notes modified
   * 
   * @param routeDriftAnomalies Surfaced route drift anomalies
   * @param portDwellAnomalies Surfaced port dwell anomalies
   * @returns Annotated anomalies and agreement log
   */
  detectAgreements(
    routeDriftAnomalies: ComputedAnomaly[],
    portDwellAnomalies: TypedComputedAnomaly[]
  ): AgreementResult {
    const agreements: AgreementLog[] = [];
    
    // Create copies to avoid mutating originals
    const annotatedRouteDrift = routeDriftAnomalies.map(a => ({ ...a }));
    const annotatedPortDwell = portDwellAnomalies.map(a => ({ ...a }));
    
    // Track which anomalies have agreements
    const routeDriftWithAgreement = new Set<number>();
    const portDwellWithAgreement = new Set<number>();
    
    // Check each route drift against each port dwell
    // Order-independent: we check all pairs
    for (let i = 0; i < annotatedRouteDrift.length; i++) {
      const routeAnomaly = annotatedRouteDrift[i];
      
      for (let j = 0; j < annotatedPortDwell.length; j++) {
        const portAnomaly = annotatedPortDwell[j];
        
        // Check if anomalies are in agreement
        if (this.areInAgreement(routeAnomaly, portAnomaly)) {
          routeDriftWithAgreement.add(i);
          portDwellWithAgreement.add(j);
          
          // Log agreement (internal only)
          agreements.push({
            anomalyIds: [routeAnomaly.corridorId, portAnomaly.corridorId],
            detectedAt: new Date().toISOString(),
            types: ['route-drift', 'port-dwell-drift'],
            regions: [routeAnomaly.region, portAnomaly.region],
          });
        }
      }
    }
    
    // Annotate anomalies with agreement confidence notes
    for (const i of routeDriftWithAgreement) {
      annotatedRouteDrift[i] = this.addAgreementNote(annotatedRouteDrift[i]);
    }
    
    for (const j of portDwellWithAgreement) {
      annotatedPortDwell[j] = this.addAgreementNote(annotatedPortDwell[j]);
    }
    
    // Store agreement log
    this.agreementLog.push(...agreements);
    
    return {
      annotatedAnomalies: [...annotatedRouteDrift, ...annotatedPortDwell],
      agreements,
      agreementCount: agreements.length,
    };
  }
  
  /**
   * Check if two anomalies are in agreement.
   * 
   * Conditions:
   * 1. Different types (route-drift vs port-dwell-drift) ✓ (enforced by method signature)
   * 2. Time windows overlap OR firstObserved within ±AGREEMENT_TIME_WINDOW_DAYS
   * 3. Regions are compatible
   */
  private areInAgreement(
    routeAnomaly: ComputedAnomaly,
    portAnomaly: TypedComputedAnomaly
  ): boolean {
    // Check temporal alignment
    if (!this.areTemporallyAligned(routeAnomaly, portAnomaly)) {
      return false;
    }
    
    // Check regional compatibility
    if (!this.areRegionsCompatible(routeAnomaly, portAnomaly)) {
      return false;
    }
    
    return true;
  }
  
  /**
   * Check if two anomalies are temporally aligned.
   * 
   * Aligned if firstObserved dates are within ±AGREEMENT_TIME_WINDOW_DAYS.
   */
  private areTemporallyAligned(
    a: ComputedAnomaly,
    b: ComputedAnomaly | TypedComputedAnomaly
  ): boolean {
    const dateA = new Date(a.firstObserved);
    const dateB = new Date(b.firstObserved);
    
    const diffMs = Math.abs(dateA.getTime() - dateB.getTime());
    const diffDays = diffMs / (1000 * 60 * 60 * 24);
    
    return diffDays <= AGREEMENT_TIME_WINDOW_DAYS;
  }
  
  /**
   * Check if two anomalies have compatible regions.
   * 
   * CONSERVATIVE: False negatives are acceptable. False positives are not.
   * 
   * Compatible if:
   * - Same region
   * - Regions in RELATED_REGIONS list
   * - Port is related to corridor via PORT_CORRIDOR_RELATIONSHIPS
   */
  areRegionsCompatible(
    routeAnomaly: ComputedAnomaly,
    portAnomaly: TypedComputedAnomaly
  ): boolean {
    const routeRegion = routeAnomaly.region;
    const portRegion = portAnomaly.region;
    const routeCorridorId = routeAnomaly.corridorId;
    const portId = portAnomaly.corridorId;
    
    // Same region is always compatible
    if (routeRegion === portRegion) {
      return true;
    }
    
    // Check RELATED_REGIONS list
    for (const [regionA, regionB] of RELATED_REGIONS) {
      if (
        (routeRegion === regionA && portRegion === regionB) ||
        (routeRegion === regionB && portRegion === regionA)
      ) {
        return true;
      }
    }
    
    // Check PORT_CORRIDOR_RELATIONSHIPS
    const relatedCorridors = PORT_CORRIDOR_RELATIONSHIPS.get(portId);
    if (relatedCorridors && relatedCorridors.includes(routeCorridorId)) {
      return true;
    }
    
    // No compatibility found - this is acceptable (conservative)
    return false;
  }
  
  /**
   * Add agreement confidence note to an anomaly.
   * 
   * Appends note to existing confidenceNotes if present.
   * Does not modify signal strength or any other field.
   */
  private addAgreementNote<T extends ComputedAnomaly | TypedComputedAnomaly>(
    anomaly: T
  ): T {
    const existingNotes = anomaly.confidenceNotes || '';
    const newNotes = existingNotes
      ? `${existingNotes}${CONFIDENCE_NOTE_SEPARATOR}${AGREEMENT_CONFIDENCE_NOTE}`
      : AGREEMENT_CONFIDENCE_NOTE;
    
    return {
      ...anomaly,
      confidenceNotes: newNotes,
    };
  }
  
  /**
   * Get agreement log (internal auditing only).
   * Never expose in UI.
   */
  getAgreementLog(): ReadonlyArray<AgreementLog> {
    return [...this.agreementLog];
  }
  
  /**
   * Clear agreement log.
   */
  clearAgreementLog(): void {
    this.agreementLog = [];
  }
  
  /**
   * Get agreement count.
   */
  getAgreementCount(): number {
    return this.agreementLog.length;
  }
}

// ============================================================================
// STANDALONE HELPER (for use outside Angular DI)
// ============================================================================

/**
 * Check if two regions are compatible.
 * Standalone function for use in tests or non-Angular contexts.
 * 
 * @param routeRegion Region of route drift anomaly
 * @param routeCorridorId Corridor ID of route drift anomaly
 * @param portRegion Region of port dwell anomaly
 * @param portId Port ID of port dwell anomaly
 * @returns true if regions are compatible
 */
export function areRegionsCompatible(
  routeRegion: string,
  routeCorridorId: string,
  portRegion: string,
  portId: string
): boolean {
  // Same region is always compatible
  if (routeRegion === portRegion) {
    return true;
  }
  
  // Check RELATED_REGIONS list
  for (const [regionA, regionB] of RELATED_REGIONS) {
    if (
      (routeRegion === regionA && portRegion === regionB) ||
      (routeRegion === regionB && portRegion === regionA)
    ) {
      return true;
    }
  }
  
  // Check PORT_CORRIDOR_RELATIONSHIPS
  const relatedCorridors = PORT_CORRIDOR_RELATIONSHIPS.get(portId);
  if (relatedCorridors && relatedCorridors.includes(routeCorridorId)) {
    return true;
  }
  
  return false;
}

