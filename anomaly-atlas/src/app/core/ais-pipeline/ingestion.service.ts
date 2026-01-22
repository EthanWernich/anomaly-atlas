import { Injectable } from '@angular/core';
import { AISPosition, AISValidationResult, DataStatus } from './ais-contracts';

/**
 * AIS Ingestion Service
 * 
 * LAYER: 0 (Raw Data Input)
 * 
 * Responsibilities:
 * - Accept raw AIS position records
 * - Validate all required fields
 * - Normalize timestamps to UTC ISO format
 * - Discard invalid points
 * - Tag data with provenance status
 * 
 * This service does NOT:
 * - Know about corridors
 * - Know about aggregation
 * - Know about anomalies
 * 
 * CONTRACT: When real AIS data is available, ONLY this service changes.
 * Downstream layers remain untouched.
 */
@Injectable({
  providedIn: 'root'
})
export class AISIngestionService {
  
  /**
   * Current data status.
   * When connected to real AIS feeds, this becomes 'observed'.
   */
  private dataStatus: DataStatus = 'simulated';

  /**
   * Ingest a batch of AIS position records.
   * Returns only valid, normalized records.
   * 
   * @param records Raw AIS positions (possibly from external API)
   * @returns Clean, validated AIS positions
   */
  ingest(records: unknown[]): AISPosition[] {
    const validPositions: AISPosition[] = [];

    for (const record of records) {
      const result = this.validateAndNormalize(record);
      if (result.valid && result.position) {
        validPositions.push(result.position);
      }
      // Invalid records are silently discarded.
      // This is intentional - noise should not propagate.
    }

    return validPositions;
  }

  /**
   * Validate a single record and normalize if valid.
   * Returns detailed validation result for debugging if needed.
   */
  validateAndNormalize(record: unknown): AISValidationResult {
    const errors: string[] = [];

    if (!record || typeof record !== 'object') {
      return { valid: false, position: null, errors: ['Record is not an object'] };
    }

    const r = record as Record<string, unknown>;

    // Validate MMSI
    const mmsi = this.validateMMSI(r['mmsi']);
    if (!mmsi) {
      errors.push('Invalid or missing MMSI');
    }

    // Validate latitude
    const lat = this.validateLatitude(r['lat']);
    if (lat === null) {
      errors.push('Invalid or missing latitude');
    }

    // Validate longitude
    const lon = this.validateLongitude(r['lon']);
    if (lon === null) {
      errors.push('Invalid or missing longitude');
    }

    // Validate and normalize timestamp
    const timestamp = this.normalizeTimestamp(r['timestamp']);
    if (!timestamp) {
      errors.push('Invalid or missing timestamp');
    }

    // Validate speed
    const speed = this.validateSpeed(r['speed']);
    if (speed === null) {
      errors.push('Invalid or missing speed');
    }

    // Validate vessel type
    const vesselType = this.normalizeVesselType(r['vesselType']);
    if (!vesselType) {
      errors.push('Invalid or missing vessel type');
    }

    // All fields must be valid
    if (errors.length > 0) {
      return { valid: false, position: null, errors };
    }

    const position: AISPosition = {
      mmsi: mmsi!,
      lat: lat!,
      lon: lon!,
      timestamp: timestamp!,
      speed: speed!,
      vesselType: vesselType!,
    };

    return { valid: true, position, errors: [] };
  }

  /**
   * Validate MMSI (Maritime Mobile Service Identity).
   * Must be a 9-digit string.
   */
  private validateMMSI(value: unknown): string | null {
    if (typeof value === 'string' && /^\d{9}$/.test(value)) {
      return value;
    }
    if (typeof value === 'number') {
      const str = value.toString();
      if (/^\d{9}$/.test(str)) {
        return str;
      }
    }
    return null;
  }

  /**
   * Validate latitude.
   * Must be a number between -90 and 90.
   */
  private validateLatitude(value: unknown): number | null {
    if (typeof value !== 'number' || isNaN(value)) {
      return null;
    }
    if (value < -90 || value > 90) {
      return null;
    }
    return value;
  }

  /**
   * Validate longitude.
   * Must be a number between -180 and 180.
   */
  private validateLongitude(value: unknown): number | null {
    if (typeof value !== 'number' || isNaN(value)) {
      return null;
    }
    if (value < -180 || value > 180) {
      return null;
    }
    return value;
  }

  /**
   * Normalize timestamp to ISO 8601 UTC format.
   */
  private normalizeTimestamp(value: unknown): string | null {
    if (!value) return null;

    let date: Date;

    if (typeof value === 'string') {
      date = new Date(value);
    } else if (typeof value === 'number') {
      // Assume Unix timestamp in seconds or milliseconds
      date = new Date(value > 1e12 ? value : value * 1000);
    } else {
      return null;
    }

    if (isNaN(date.getTime())) {
      return null;
    }

    return date.toISOString();
  }

  /**
   * Validate speed over ground in knots.
   * Must be a non-negative number, capped at reasonable maximum.
   */
  private validateSpeed(value: unknown): number | null {
    if (typeof value !== 'number' || isNaN(value)) {
      return null;
    }
    if (value < 0 || value > 50) {
      // 50 knots is reasonable max for commercial vessels
      return null;
    }
    return value;
  }

  /**
   * Normalize vessel type to standard categories.
   */
  private normalizeVesselType(value: unknown): string | null {
    if (typeof value !== 'string' || value.trim().length === 0) {
      return null;
    }

    const normalized = value.toLowerCase().trim();
    
    // Map common vessel type variations to standard categories
    const typeMap: Record<string, string> = {
      'cargo': 'cargo',
      'general cargo': 'cargo',
      'bulk carrier': 'cargo',
      'tanker': 'tanker',
      'oil tanker': 'tanker',
      'chemical tanker': 'tanker',
      'container': 'container',
      'container ship': 'container',
      'passenger': 'passenger',
      'cruise': 'passenger',
      'ferry': 'passenger',
      'fishing': 'fishing',
      'trawler': 'fishing',
      'tug': 'other',
      'yacht': 'other',
      'other': 'other',
    };

    return typeMap[normalized] ?? 'other';
  }

  /**
   * Get current data status.
   */
  getDataStatus(): DataStatus {
    return this.dataStatus;
  }

  /**
   * Set data status.
   * Called when switching between simulated and real data sources.
   */
  setDataStatus(status: DataStatus): void {
    this.dataStatus = status;
  }

  /**
   * Batch validation statistics (for monitoring/debugging).
   */
  getIngestionStats(records: unknown[]): {
    total: number;
    valid: number;
    invalid: number;
    validationRate: number;
  } {
    let valid = 0;
    let invalid = 0;

    for (const record of records) {
      const result = this.validateAndNormalize(record);
      if (result.valid) {
        valid++;
      } else {
        invalid++;
      }
    }

    return {
      total: records.length,
      valid,
      invalid,
      validationRate: records.length > 0 ? valid / records.length : 0,
    };
  }
}

