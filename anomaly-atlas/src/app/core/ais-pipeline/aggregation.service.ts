import { Injectable, inject } from '@angular/core';
import { AISPosition, RouteSnapshot, DataStatus } from './ais-contracts';
import { AISIngestionService } from './ingestion.service';
import { 
  assignToCorridor, 
  getGridCellKey, 
  getAllCorridorIds,
  getCorridorById,
} from './corridors';

/**
 * AIS Aggregation Service
 * 
 * LAYER: 2 (Spatial Summaries)
 * 
 * Responsibilities:
 * - Transform raw AIS positions into spatial summaries
 * - Assign positions to corridors
 * - Group by time window
 * - Produce RouteSnapshot objects
 * 
 * This service does NOT:
 * - Know about baselines
 * - Know about anomalies
 * - Know about UI presentation
 * 
 * CONTRACT: Anomaly detection only consumes RouteSnapshots from this layer.
 * Aggregation logic is independent of detection logic.
 */
@Injectable({
  providedIn: 'root'
})
export class AISAggregationService {
  private ingestionService = inject(AISIngestionService);

  /**
   * Aggregate AIS positions into RouteSnapshots by corridor and time window.
   * 
   * @param positions Validated AIS positions
   * @param windowType Time grouping ('daily' | 'weekly')
   * @returns RouteSnapshots grouped by corridor and time window
   */
  aggregate(
    positions: AISPosition[],
    windowType: 'daily' | 'weekly' = 'weekly'
  ): RouteSnapshot[] {
    const dataStatus = this.ingestionService.getDataStatus();
    
    // Group positions by corridor and time window
    const groups = this.groupPositions(positions, windowType);
    
    // Convert groups to RouteSnapshots
    const snapshots: RouteSnapshot[] = [];
    
    for (const [key, group] of groups.entries()) {
      const [corridorId, timeWindow] = key.split('|');
      const corridor = getCorridorById(corridorId);
      
      if (!corridor) continue;
      
      // Count grid cell transits
      const gridCellCounts: Record<string, number> = {};
      
      for (const position of group) {
        const cellKey = getGridCellKey(
          { lat: position.lat, lon: position.lon },
          corridor.gridCellSize
        );
        gridCellCounts[cellKey] = (gridCellCounts[cellKey] ?? 0) + 1;
      }
      
      const totalTransits = Object.values(gridCellCounts).reduce((a, b) => a + b, 0);
      
      snapshots.push({
        corridorId,
        timeWindow,
        gridCellCounts,
        totalTransits,
        capturedAt: new Date().toISOString(),
        dataStatus,
      });
    }
    
    return snapshots;
  }

  /**
   * Group positions by corridor and time window.
   */
  private groupPositions(
    positions: AISPosition[],
    windowType: 'daily' | 'weekly'
  ): Map<string, AISPosition[]> {
    const groups = new Map<string, AISPosition[]>();
    
    for (const position of positions) {
      // Assign to corridor
      const corridor = assignToCorridor({ lat: position.lat, lon: position.lon });
      if (!corridor) continue; // Position outside all corridors
      
      // Determine time window
      const timeWindow = this.getTimeWindow(position.timestamp, windowType);
      
      // Create group key
      const key = `${corridor.id}|${timeWindow}`;
      
      if (!groups.has(key)) {
        groups.set(key, []);
      }
      groups.get(key)!.push(position);
    }
    
    return groups;
  }

  /**
   * Get time window identifier for a timestamp.
   */
  private getTimeWindow(timestamp: string, windowType: 'daily' | 'weekly'): string {
    const date = new Date(timestamp);
    
    if (windowType === 'daily') {
      return date.toISOString().split('T')[0]; // "2026-01-10"
    }
    
    // ISO week format: "2026-W02"
    return this.getISOWeek(date);
  }

  /**
   * Get ISO week string for a date.
   */
  private getISOWeek(date: Date): string {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    const weekNo = Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
    return `${d.getUTCFullYear()}-W${weekNo.toString().padStart(2, '0')}`;
  }

  /**
   * Get all unique corridors from a set of snapshots.
   */
  getCorridorsFromSnapshots(snapshots: RouteSnapshot[]): string[] {
    return [...new Set(snapshots.map(s => s.corridorId))];
  }

  /**
   * Get all unique time windows from a set of snapshots.
   */
  getTimeWindowsFromSnapshots(snapshots: RouteSnapshot[]): string[] {
    return [...new Set(snapshots.map(s => s.timeWindow))].sort();
  }

  /**
   * Filter snapshots by corridor.
   */
  filterByCorrridor(snapshots: RouteSnapshot[], corridorId: string): RouteSnapshot[] {
    return snapshots.filter(s => s.corridorId === corridorId);
  }

  /**
   * Filter snapshots by time window range.
   */
  filterByTimeRange(
    snapshots: RouteSnapshot[],
    startWindow: string,
    endWindow: string
  ): RouteSnapshot[] {
    return snapshots.filter(s => 
      s.timeWindow >= startWindow && s.timeWindow <= endWindow
    );
  }

  /**
   * Check if a corridor has sufficient data for a time window.
   * Returns false if data is too sparse.
   */
  hasAdequateData(
    snapshots: RouteSnapshot[],
    corridorId: string,
    minTransits: number = 10
  ): boolean {
    const corridorSnapshots = this.filterByCorrridor(snapshots, corridorId);
    
    if (corridorSnapshots.length === 0) {
      return false;
    }
    
    // Check if any snapshot has enough transits
    return corridorSnapshots.some(s => s.totalTransits >= minTransits);
  }

  /**
   * Get aggregation statistics for monitoring.
   */
  getAggregationStats(snapshots: RouteSnapshot[]): {
    totalSnapshots: number;
    corridorCount: number;
    windowCount: number;
    totalTransits: number;
    avgTransitsPerSnapshot: number;
  } {
    const corridors = this.getCorridorsFromSnapshots(snapshots);
    const windows = this.getTimeWindowsFromSnapshots(snapshots);
    const totalTransits = snapshots.reduce((sum, s) => sum + s.totalTransits, 0);
    
    return {
      totalSnapshots: snapshots.length,
      corridorCount: corridors.length,
      windowCount: windows.length,
      totalTransits,
      avgTransitsPerSnapshot: snapshots.length > 0 ? totalTransits / snapshots.length : 0,
    };
  }
}

