import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, of, shareReplay } from 'rxjs';
import { Anomaly, ShippingRoute } from '../anomalies/anomaly.model';
import { AISPipelineService, ComputedAnomaly, TypedComputedAnomaly } from './ais-pipeline';
import { PortDwellPipelineService } from './ais-pipeline/port-dwell-pipeline.service';
import { AgreementDetectorService } from './agreement/agreement-detector.service';
import { AgriculturePipelineService, CropStressAnomaly } from './agriculture-pipeline';

/**
 * Data Service
 * 
 * LAYER: 5 (Presentation Data Provider)
 * 
 * This service is the boundary between all data pipelines and the UI.
 * 
 * Responsibilities:
 * - Provide anomalies to UI components (shipping AND agriculture)
 * - Convert pipeline output to UI model (Anomaly)
 * - Provide shipping routes for visualization
 * - Detect multi-signal agreement (INTERNAL ONLY - no UI impact)
 * 
 * MULTI-DOMAIN SUPPORT:
 * - Shipping domain: route drift, port dwell drift
 * - Agriculture domain: crop stress drift
 * - Domains coexist quietly without amplification
 * - Cross-domain agreement NOT implemented (future-safe)
 * 
 * MULTI-SIGNAL AGREEMENT (within shipping only):
 * - Agreement is context, not a signal
 * - Agreement increases confidence, not volume
 * - Agreement only adds confidence notes - NO visual changes
 * - If agreement changes what the user sees, the implementation has failed
 * 
 * This service does NOT:
 * - Know about raw AIS or satellite data
 * - Know about aggregation or baselines
 * - Know about detection logic
 * 
 * CONTRACT: UI components only call this service for data.
 * All pipelines are completely hidden from the UI layer.
 */
@Injectable({
  providedIn: 'root'
})
export class DataService {
  private anomalies$: Observable<Anomaly[]> | null = null;
  private routes$: Observable<ShippingRoute[]> | null = null;
  
  // Shipping domain pipelines
  private routeDriftPipeline = inject(AISPipelineService);
  private portDwellPipeline = inject(PortDwellPipelineService);
  private agreementDetector = inject(AgreementDetectorService);
  
  // Agriculture domain pipeline
  private agriculturePipeline = inject(AgriculturePipelineService);

  constructor(private http: HttpClient) {}

  /**
   * Get detected anomalies.
   * 
   * Combines anomalies from all domains:
   * - Shipping: route drift, port dwell drift
   * - Agriculture: crop stress drift
   * 
   * All domains coexist quietly without amplification.
   * 
   * MULTI-SIGNAL AGREEMENT (shipping only):
   * After retrieving shipping anomalies, agreement detection runs to identify
   * when signals align in time and region. Agreement ONLY adds a
   * confidence note - it does NOT:
   * - Create new anomalies
   * - Change signal strength
   * - Modify any visual aspect
   * 
   * CROSS-DOMAIN AGREEMENT: Not implemented (future-safe).
   * Agriculture anomalies are independent.
   */
  getAnomalies(): Observable<Anomaly[]> {
    if (!this.anomalies$) {
      // =========================================
      // SHIPPING DOMAIN
      // =========================================
      
      // Get route drift anomalies (surfaced only)
      const routeDriftAnomalies = this.routeDriftPipeline.getAnomalies();
      
      // Get port dwell anomalies (surfaced only)
      const portDwellAnomalies = this.portDwellPipeline.getAnomalies();
      
      // Detect agreement between shipping signal types (INTERNAL ONLY)
      // Agreement only modifies confidence notes - NO visual impact
      const agreementResult = this.agreementDetector.detectAgreements(
        routeDriftAnomalies,
        portDwellAnomalies
      );
      
      // Extract annotated anomalies (confidence notes may be updated)
      const annotatedRouteDrift = agreementResult.annotatedAnomalies.filter(
        a => !('anomalyType' in a) || (a as TypedComputedAnomaly).anomalyType !== 'port-dwell-drift'
      ) as ComputedAnomaly[];
      
      const annotatedPortDwell = agreementResult.annotatedAnomalies.filter(
        a => 'anomalyType' in a && (a as TypedComputedAnomaly).anomalyType === 'port-dwell-drift'
      ) as TypedComputedAnomaly[];
      
      // =========================================
      // AGRICULTURE DOMAIN
      // =========================================
      
      // Get crop stress anomalies (surfaced only)
      const cropStressAnomalies = this.agriculturePipeline.getAnomalies();
      
      // =========================================
      // COMBINE ALL DOMAINS
      // =========================================
      
      // Convert and combine (shipping first, then agriculture)
      // GUARANTEE: Same marker count, same appearance, same layout
      let indexOffset = 0;
      
      const shippingAnomalies: Anomaly[] = [
        ...annotatedRouteDrift.map((ca, index) => this.routeDriftToAnomaly(ca, index)),
        ...annotatedPortDwell.map((ca, index) => this.portDwellToAnomaly(ca, annotatedRouteDrift.length + index)),
      ];
      
      indexOffset = shippingAnomalies.length;
      
      const agricultureAnomalies: Anomaly[] = cropStressAnomalies.map((ca, index) => 
        this.cropStressToAnomaly(ca, indexOffset + index)
      );
      
      const allAnomalies: Anomaly[] = [
        ...shippingAnomalies,
        ...agricultureAnomalies,
      ];
      
      this.anomalies$ = of(allAnomalies).pipe(shareReplay(1));
    }
    return this.anomalies$;
  }

  /**
   * Convert route drift ComputedAnomaly to UI Anomaly.
   */
  private routeDriftToAnomaly(computed: ComputedAnomaly, index: number): Anomaly {
    return {
      id: `drift-${(index + 1).toString().padStart(3, '0')}`,
      type: 'Shipping Drift',
      domain: 'shipping',
      region: computed.region,
      lat: computed.centroid.lat,
      lon: computed.centroid.lon,
      firstObserved: computed.firstObserved,
      severity: computed.signalStrength,
      baselineWindow: computed.baselineWindow,
      observationWindow: computed.observationWindow,
      narrative: computed.narrative,
      confidenceNotes: computed.confidenceNotes,
      previouslyNotes: computed.previouslyNotes,
    };
  }

  /**
   * Convert port dwell TypedComputedAnomaly to UI Anomaly.
   */
  private portDwellToAnomaly(computed: TypedComputedAnomaly, index: number): Anomaly {
    return {
      id: `dwell-${(index + 1).toString().padStart(3, '0')}`,
      type: 'Port Dwell Drift',
      domain: 'shipping',
      region: computed.region,
      lat: computed.centroid.lat,
      lon: computed.centroid.lon,
      firstObserved: computed.firstObserved,
      severity: computed.signalStrength,
      baselineWindow: computed.baselineWindow,
      observationWindow: computed.observationWindow,
      narrative: computed.narrative,
      confidenceNotes: computed.confidenceNotes,
      previouslyNotes: computed.previouslyNotes,
      portName: computed.portName,
    };
  }

  /**
   * Convert CropStressAnomaly to UI Anomaly.
   */
  private cropStressToAnomaly(computed: CropStressAnomaly, index: number): Anomaly {
    return {
      id: `crop-${(index + 1).toString().padStart(3, '0')}`,
      type: 'Crop Stress Drift',
      domain: 'agriculture',
      region: computed.area, // Use 'area' as region for consistency
      lat: computed.centroid.lat,
      lon: computed.centroid.lon,
      firstObserved: computed.firstObserved,
      severity: computed.signalStrength,
      baselineWindow: computed.baselineWindow,
      observationWindow: computed.observationWindow,
      narrative: computed.narrative,
      confidenceNotes: computed.confidenceNotes,
      previouslyNotes: computed.previouslyNotes,
      regionName: computed.regionName,
      area: computed.area,
    };
  }

  /**
   * Get shipping routes for visualization.
   */
  getShippingRoutes(): Observable<ShippingRoute[]> {
    if (!this.routes$) {
      this.routes$ = this.http
        .get<ShippingRoute[]>('assets/data/shipping-routes.json')
        .pipe(shareReplay(1));
    }
    return this.routes$;
  }

  /**
   * Get pipeline status for debugging/monitoring.
   * Not exposed to UI - used for development only.
   */
  getPipelineStatus() {
    return {
      routeDrift: this.routeDriftPipeline.getPipelineStatus(),
      portDwell: this.portDwellPipeline.getPipelineStatus(),
      agriculture: this.agriculturePipeline.getPipelineStatus(),
    };
  }

  /**
   * Check if data is simulated or observed.
   * Can be used to show indicator in UI if needed.
   */
  getDataStatus(): 'simulated' | 'observed' {
    // Return 'observed' only if ALL pipelines have observed data
    const routeStatus = this.routeDriftPipeline.getPipelineStatus().dataStatus;
    const portStatus = this.portDwellPipeline.getPipelineStatus().dataStatus;
    const agStatus = this.agriculturePipeline.getPipelineStatus().dataStatus;
    
    if (routeStatus === 'observed' && portStatus === 'observed' && agStatus === 'observed') {
      return 'observed';
    }
    return 'simulated';
  }

  /**
   * Get agreement statistics (internal debugging only).
   * Never expose in UI.
   */
  getAgreementStats(): { count: number; log: ReadonlyArray<{ anomalyIds: string[]; detectedAt: string }> } {
    return {
      count: this.agreementDetector.getAgreementCount(),
      log: this.agreementDetector.getAgreementLog(),
    };
  }

  /**
   * Get suppression statistics across all domains (internal debugging only).
   */
  getSuppressionStats() {
    return {
      agriculture: this.agriculturePipeline.getSuppressionStats(),
    };
  }
}
