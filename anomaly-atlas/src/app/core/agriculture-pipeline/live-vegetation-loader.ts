/**
 * Live Vegetation Data Loader
 * 
 * Fetches real satellite NDVI data from NASA MODIS.
 * 
 * DATA SOURCE: MODIS MOD13Q1
 * - Product: Terra MODIS Vegetation Indices 16-Day L3 Global 250m
 * - Band: NDVI (_250m_16_days_NDVI)
 * - Temporal resolution: 16-day composites
 * - Spatial resolution: 250 meters
 * - Coverage: Global land areas
 * - Historical availability: 2000-present
 * - API: NASA AppEEARS
 * 
 * RESPONSIBILITIES (ONLY):
 * - Fetch NDVI rasters for a given date range
 * - Clip rasters to predefined agricultural regions
 * - Extract NDVI pixel values
 * - Return aggregated snapshots
 * 
 * THIS LAYER DOES NOT:
 * - Compute baselines
 * - Detect anomalies
 * - Apply thresholds
 * - Apply suppression
 * - Generate narratives
 * 
 * CONTRACT: Returns VegetationSnapshot in EXACT same shape as mock data.
 */

import { Injectable } from '@angular/core';
import { VegetationSnapshot } from './agriculture-contracts';
import { DataStatus } from '../ais-pipeline/ais-contracts';
import { AGRICULTURE_REGIONS, getRegionById } from './regions';
import { LIVE_DATA_SOURCE, getLiveDataCredentials } from './agriculture-config';

// ============================================================================
// LIVE VEGETATION LOADER
// ============================================================================

@Injectable({
  providedIn: 'root'
})
export class LiveVegetationLoader {
  
  /**
   * Load a single vegetation snapshot for a region and time window.
   * 
   * This is the primary interface. It returns EXACTLY the same shape
   * as mock data. Downstream services cannot tell the difference.
   * 
   * @param regionId Region identifier
   * @param timeWindow ISO week string (e.g., "2024-W18")
   * @returns VegetationSnapshot or null if data unavailable
   */
  async loadSnapshot(
    regionId: string,
    timeWindow: string
  ): Promise<VegetationSnapshot | null> {
    const region = getRegionById(regionId);
    if (!region) {
      console.warn(`[LiveVegetationLoader] Unknown region: ${regionId}`);
      return null;
    }
    
    const credentials = getLiveDataCredentials();
    if (!credentials.earthdataToken) {
      console.warn('[LiveVegetationLoader] No Earthdata token configured');
      return null;
    }
    
    try {
      // Parse time window to date range
      const { startDate, endDate } = this.parseTimeWindow(timeWindow);
      
      // Fetch NDVI pixels from MODIS
      const pixelValues = await this.fetchMODISPixels(
        region.boundingPolygon,
        startDate,
        endDate,
        credentials.earthdataToken
      );
      
      if (pixelValues.length === 0) {
        console.warn(`[LiveVegetationLoader] No valid pixels for ${regionId} in ${timeWindow}`);
        return null;
      }
      
      // Aggregate to snapshot
      return this.aggregatePixelsToSnapshot(
        pixelValues,
        regionId,
        timeWindow
      );
      
    } catch (error) {
      console.error(`[LiveVegetationLoader] Failed to load ${regionId} ${timeWindow}:`, error);
      return null;
    }
  }
  
  /**
   * Load multiple snapshots for a region across a date range.
   * 
   * Used for baseline warm-up (historical replay).
   * 
   * @param regionId Region identifier
   * @param startYear Start year
   * @param endYear End year
   * @returns Array of VegetationSnapshots
   */
  async loadHistoricalSnapshots(
    regionId: string,
    startYear: number,
    endYear: number
  ): Promise<VegetationSnapshot[]> {
    const snapshots: VegetationSnapshot[] = [];
    
    for (let year = startYear; year <= endYear; year++) {
      for (let week = 1; week <= 52; week++) {
        const timeWindow = `${year}-W${week.toString().padStart(2, '0')}`;
        const snapshot = await this.loadSnapshot(regionId, timeWindow);
        
        if (snapshot) {
          snapshots.push(snapshot);
        }
        
        // Rate limiting: AppEEARS has request limits
        await this.sleep(100);
      }
    }
    
    return snapshots;
  }
  
  // ==========================================================================
  // MODIS API INTEGRATION
  // ==========================================================================
  
  /**
   * Fetch NDVI pixel values from MODIS MOD13Q1 via AppEEARS.
   * 
   * AppEEARS Workflow:
   * 1. Submit area extraction task
   * 2. Poll for task completion
   * 3. Download results
   * 4. Extract NDVI values
   */
  private async fetchMODISPixels(
    boundingPolygon: { lat: number; lon: number }[],
    startDate: Date,
    endDate: Date,
    token: string
  ): Promise<number[]> {
    // Convert polygon to GeoJSON
    const geoJson = {
      type: 'Polygon',
      coordinates: [boundingPolygon.map(p => [p.lon, p.lat])],
    };
    
    // Submit task
    const taskId = await this.submitAppEEARSTask(geoJson, startDate, endDate, token);
    
    if (!taskId) {
      return [];
    }
    
    // Poll for completion
    const completed = await this.pollTaskCompletion(taskId, token);
    
    if (!completed) {
      return [];
    }
    
    // Download and extract values
    const pixelValues = await this.downloadTaskResults(taskId, token);
    
    return pixelValues;
  }
  
  /**
   * Submit extraction task to AppEEARS.
   * 
   * API Reference: https://appeears.earthdatacloud.nasa.gov/api/
   */
  private async submitAppEEARSTask(
    geoJson: object,
    startDate: Date,
    endDate: Date,
    token: string
  ): Promise<string | null> {
    const taskPayload = {
      task_type: 'area',
      task_name: `ndvi_${Date.now()}`,
      params: {
        geo: geoJson,
        dates: [{
          startDate: this.formatDate(startDate),
          endDate: this.formatDate(endDate),
        }],
        layers: [{
          product: LIVE_DATA_SOURCE.product,
          layer: LIVE_DATA_SOURCE.layer,
        }],
        output: {
          format: { type: 'geotiff' },
          projection: 'geographic',
        },
      },
    };
    
    // PLACEHOLDER: Actual API call would go here
    // 
    // const response = await fetch(`${LIVE_DATA_SOURCE.apiEndpoint}/task`, {
    //   method: 'POST',
    //   headers: {
    //     'Authorization': `Bearer ${token}`,
    //     'Content-Type': 'application/json',
    //   },
    //   body: JSON.stringify(taskPayload),
    // });
    // 
    // if (!response.ok) {
    //   console.error(`[LiveVegetationLoader] Task submission failed: ${response.status}`);
    //   return null;
    // }
    // 
    // const result = await response.json();
    // return result.task_id;
    
    console.log('[LiveVegetationLoader] MODIS task would be submitted:', taskPayload.task_name);
    return null;
  }
  
  /**
   * Poll for task completion.
   */
  private async pollTaskCompletion(
    taskId: string,
    token: string,
    maxAttempts: number = 60,
    intervalMs: number = 5000
  ): Promise<boolean> {
    // PLACEHOLDER: Actual polling would go here
    // 
    // for (let attempt = 0; attempt < maxAttempts; attempt++) {
    //   const response = await fetch(`${LIVE_DATA_SOURCE.apiEndpoint}/task/${taskId}`, {
    //     headers: { 'Authorization': `Bearer ${token}` },
    //   });
    //   
    //   const status = await response.json();
    //   
    //   if (status.status === 'done') {
    //     return true;
    //   } else if (status.status === 'error') {
    //     console.error(`[LiveVegetationLoader] Task failed: ${status.message}`);
    //     return false;
    //   }
    //   
    //   await this.sleep(intervalMs);
    // }
    
    return false;
  }
  
  /**
   * Download and parse task results.
   */
  private async downloadTaskResults(
    taskId: string,
    token: string
  ): Promise<number[]> {
    // PLACEHOLDER: Actual download and parsing would go here
    // 
    // 1. Get bundle info: GET /bundle/{task_id}
    // 2. Download GeoTIFF files
    // 3. Parse raster data
    // 4. Extract NDVI values within polygon
    // 5. Apply scale factor (raw / 10000)
    // 6. Filter out nodata values
    // 
    // const pixelValues: number[] = [];
    // for (const file of bundle.files) {
    //   const raster = await this.downloadRaster(file.url, token);
    //   const values = this.extractNDVIFromRaster(raster);
    //   pixelValues.push(...values);
    // }
    // 
    // return pixelValues.filter(v => v !== LIVE_DATA_SOURCE.noDataValue)
    //   .map(v => v * LIVE_DATA_SOURCE.scaleFactor);
    
    return [];
  }
  
  // ==========================================================================
  // AGGREGATION (MUST MATCH MOCK DATA EXACTLY)
  // ==========================================================================
  
  /**
   * Aggregate raw NDVI pixel values into VegetationSnapshot.
   * 
   * CRITICAL: This produces EXACTLY the same shape as mock data.
   * Downstream services cannot distinguish between mock and live.
   */
  private aggregatePixelsToSnapshot(
    pixelValues: number[],
    regionId: string,
    timeWindow: string
  ): VegetationSnapshot {
    // Sort for percentile calculations
    const sorted = [...pixelValues].sort((a, b) => a - b);
    const n = sorted.length;
    
    // Calculate statistics
    const mean = sorted.reduce((a, b) => a + b, 0) / n;
    
    const medianIndex = Math.floor(n / 2);
    const median = n % 2 === 0
      ? (sorted[medianIndex - 1] + sorted[medianIndex]) / 2
      : sorted[medianIndex];
    
    const q1Index = Math.floor(n * 0.25);
    const q3Index = Math.floor(n * 0.75);
    const q1 = sorted[q1Index];
    const q3 = sorted[q3Index];
    const iqr = q3 - q1;
    
    const variance = sorted.reduce((sum, v) => sum + Math.pow(v - mean, 2), 0) / (n - 1);
    const std = Math.sqrt(variance);
    
    // Extract week of year
    const weekMatch = timeWindow.match(/\d{4}-W(\d{2})/);
    const weekOfYear = weekMatch ? parseInt(weekMatch[1], 10) : 1;
    
    // Return EXACT same shape as mock data
    return {
      regionId,
      timeWindow,
      weekOfYear,
      meanNDVI: mean,
      medianNDVI: median,
      q1NDVI: q1,
      q3NDVI: q3,
      iqrNDVI: iqr,
      stdNDVI: std,
      observationCount: n,
      avgCloudCover: 0, // Would be calculated from QA band
      capturedAt: new Date().toISOString(),
      dataStatus: 'observed' as DataStatus,
    };
  }
  
  // ==========================================================================
  // UTILITIES
  // ==========================================================================
  
  private parseTimeWindow(timeWindow: string): { startDate: Date; endDate: Date } {
    const match = timeWindow.match(/(\d{4})-W(\d{2})/);
    if (!match) {
      throw new Error(`Invalid time window format: ${timeWindow}`);
    }
    
    const year = parseInt(match[1], 10);
    const week = parseInt(match[2], 10);
    
    // ISO week to date
    const jan4 = new Date(year, 0, 4);
    const dayOfWeek = jan4.getDay() || 7;
    const startDate = new Date(jan4);
    startDate.setDate(jan4.getDate() - dayOfWeek + 1 + (week - 1) * 7);
    
    const endDate = new Date(startDate);
    endDate.setDate(startDate.getDate() + 6);
    
    return { startDate, endDate };
  }
  
  private formatDate(date: Date): string {
    return date.toISOString().split('T')[0];
  }
  
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}
