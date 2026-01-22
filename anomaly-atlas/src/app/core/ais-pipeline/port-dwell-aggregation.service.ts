/**
 * Port Dwell Aggregation Service
 * 
 * LAYER: 2 (Aggregation)
 * 
 * Transforms raw AIS positions into port dwell events and snapshots.
 * 
 * This service does NOT:
 * - Know about baselines
 * - Know about anomalies
 * - Make any decisions
 * 
 * CONTRACT: Produces PortDwellSnapshots from AIS positions.
 */

import { Injectable } from '@angular/core';
import { 
  AISPosition, 
  PortDwellEvent, 
  PortDwellSnapshot, 
  DataStatus 
} from './ais-contracts';
import { PORTS, isVesselInPort } from './ports';

@Injectable({
  providedIn: 'root'
})
export class PortDwellAggregationService {
  
  /**
   * Extract dwell events from AIS positions.
   * 
   * A dwell event is defined as:
   * - Vessel enters port area at low speed
   * - Vessel remains in port
   * - Vessel exits port area
   * 
   * @param positions Sorted AIS positions (by timestamp)
   */
  extractDwellEvents(positions: AISPosition[]): PortDwellEvent[] {
    const events: PortDwellEvent[] = [];
    
    // Group positions by vessel
    const byVessel = new Map<string, AISPosition[]>();
    for (const pos of positions) {
      const existing = byVessel.get(pos.mmsi) ?? [];
      existing.push(pos);
      byVessel.set(pos.mmsi, existing);
    }
    
    // Process each vessel's positions
    for (const [mmsi, vesselPositions] of byVessel) {
      // Sort by timestamp
      const sorted = [...vesselPositions].sort(
        (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
      );
      
      // Track state for each port
      const portStates = new Map<string, { arrivalTime: string; vesselType: string } | null>();
      
      for (const pos of sorted) {
        for (const port of PORTS) {
          const inPort = isVesselInPort({ lat: pos.lat, lon: pos.lon }, pos.speed, port);
          const currentState = portStates.get(port.id);
          
          if (inPort && !currentState) {
            // Vessel arrived
            portStates.set(port.id, { 
              arrivalTime: pos.timestamp, 
              vesselType: pos.vesselType 
            });
          } else if (!inPort && currentState) {
            // Vessel departed
            const arrival = new Date(currentState.arrivalTime);
            const departure = new Date(pos.timestamp);
            const dwellHours = (departure.getTime() - arrival.getTime()) / (1000 * 60 * 60);
            
            // Only record meaningful dwell events (> 1 hour, < 30 days)
            if (dwellHours > 1 && dwellHours < 720) {
              events.push({
                portId: port.id,
                mmsi,
                arrivalTime: currentState.arrivalTime,
                departureTime: pos.timestamp,
                dwellHours,
                vesselType: currentState.vesselType,
              });
            }
            
            portStates.set(port.id, null);
          }
        }
      }
    }
    
    return events;
  }
  
  /**
   * Aggregate dwell events into snapshots by time window.
   * 
   * Uses median and IQR, NOT averages.
   */
  aggregateToSnapshots(
    events: PortDwellEvent[],
    timeUnit: 'daily' | 'weekly',
    dataStatus: DataStatus
  ): PortDwellSnapshot[] {
    const snapshots: PortDwellSnapshot[] = [];
    
    // Group events by port and time window
    const grouped = new Map<string, PortDwellEvent[]>();
    
    for (const event of events) {
      const timeWindow = this.getTimeWindow(event.arrivalTime, timeUnit);
      const key = `${event.portId}|${timeWindow}`;
      
      const existing = grouped.get(key) ?? [];
      existing.push(event);
      grouped.set(key, existing);
    }
    
    // Create snapshot for each group
    for (const [key, groupEvents] of grouped) {
      const [portId, timeWindow] = key.split('|');
      
      if (groupEvents.length < 3) {
        // Not enough events for meaningful statistics
        continue;
      }
      
      const dwellTimes = groupEvents.map(e => e.dwellHours).sort((a, b) => a - b);
      const stats = this.computeQuartileStats(dwellTimes);
      
      snapshots.push({
        portId,
        timeWindow,
        eventCount: groupEvents.length,
        medianDwellHours: stats.median,
        q1DwellHours: stats.q1,
        q3DwellHours: stats.q3,
        iqrDwellHours: stats.iqr,
        capturedAt: new Date().toISOString(),
        dataStatus,
      });
    }
    
    return snapshots;
  }
  
  /**
   * Compute quartile statistics (median, Q1, Q3, IQR).
   * Does NOT use averages.
   */
  private computeQuartileStats(sortedValues: number[]): {
    median: number;
    q1: number;
    q3: number;
    iqr: number;
  } {
    const n = sortedValues.length;
    
    const median = this.percentile(sortedValues, 0.5);
    const q1 = this.percentile(sortedValues, 0.25);
    const q3 = this.percentile(sortedValues, 0.75);
    const iqr = q3 - q1;
    
    return { median, q1, q3, iqr };
  }
  
  /**
   * Calculate percentile value from sorted array.
   */
  private percentile(sortedValues: number[], p: number): number {
    const n = sortedValues.length;
    const index = p * (n - 1);
    const lower = Math.floor(index);
    const upper = Math.ceil(index);
    
    if (lower === upper) {
      return sortedValues[lower];
    }
    
    const fraction = index - lower;
    return sortedValues[lower] * (1 - fraction) + sortedValues[upper] * fraction;
  }
  
  /**
   * Get time window identifier for a timestamp.
   */
  private getTimeWindow(timestamp: string, unit: 'daily' | 'weekly'): string {
    const date = new Date(timestamp);
    
    if (unit === 'daily') {
      return date.toISOString().split('T')[0];
    }
    
    // Weekly: ISO week format
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    const weekNo = Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
    return `${d.getUTCFullYear()}-W${weekNo.toString().padStart(2, '0')}`;
  }
}

