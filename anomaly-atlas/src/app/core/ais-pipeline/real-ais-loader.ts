/**
 * Real AIS Data Loader
 * 
 * RESPONSIBILITY: Parse raw AIS CSV/JSON files into AISPosition records.
 * 
 * This class is intentionally "dumb":
 * - It reads files
 * - It parses rows
 * - It maps fields
 * - It returns raw AISPosition objects
 * 
 * This class does NOT:
 * - Filter anomalies
 * - Aggregate data
 * - Assign corridors
 * - Validate coordinates (that's the ingestion layer's job)
 * 
 * CONTRACT: When switching to a different AIS source, only field mapping changes.
 * Downstream layers remain untouched.
 */

import { AISPosition } from './ais-contracts';

// ============================================================================
// FIELD MAPPING CONFIGURATION
// ============================================================================

/**
 * Field mapping for AIS CSV columns.
 * 
 * Different AIS sources use different column names.
 * This configuration allows the loader to adapt without code changes.
 */
export interface AISFieldMapping {
  /** Column name for MMSI (Maritime Mobile Service Identity) */
  mmsi: string;
  
  /** Column name for latitude */
  lat: string;
  
  /** Column name for longitude */
  lon: string;
  
  /** Column name for timestamp */
  timestamp: string;
  
  /** Column name for speed over ground */
  speed: string;
  
  /** Column name for vessel type (optional - defaults to 'other' if missing) */
  vesselType?: string;
}

/**
 * Default field mapping for AIS Hub CSV format.
 * 
 * AIS Hub provides daily CSV dumps with these column headers.
 * Reference: https://www.aishub.net/
 */
export const AIS_HUB_FIELD_MAPPING: AISFieldMapping = {
  mmsi: 'MMSI',
  lat: 'LAT',
  lon: 'LON',
  timestamp: 'TIMESTAMP',
  speed: 'SPEED',
  vesselType: 'TYPE',
};

/**
 * Alternative field mapping for Marine Traffic format.
 */
export const MARINE_TRAFFIC_FIELD_MAPPING: AISFieldMapping = {
  mmsi: 'mmsi',
  lat: 'latitude',
  lon: 'longitude',
  timestamp: 'timestamp_utc',
  speed: 'speed',
  vesselType: 'ship_type',
};

/**
 * Generic field mapping for JSON format (lowercase).
 */
export const GENERIC_JSON_FIELD_MAPPING: AISFieldMapping = {
  mmsi: 'mmsi',
  lat: 'lat',
  lon: 'lon',
  timestamp: 'timestamp',
  speed: 'speed',
  vesselType: 'vesselType',
};

// ============================================================================
// LOADER RESULT TYPES
// ============================================================================

/**
 * Statistics from a load operation.
 * For internal logging only - never surface to UI.
 */
export interface LoadResult {
  /** Total rows processed */
  totalRows: number;
  
  /** Rows successfully parsed */
  parsedRows: number;
  
  /** Rows that failed parsing */
  failedRows: number;
  
  /** Parsed AIS positions */
  positions: AISPosition[];
  
  /** Parse errors (for debugging) */
  errors: string[];
}

// ============================================================================
// REAL AIS LOADER
// ============================================================================

/**
 * Real AIS Data Loader.
 * 
 * Reads raw AIS data from CSV or JSON format and produces AISPosition[].
 * Does not validate or filter - that's the ingestion layer's job.
 */
export class RealAISLoader {
  private fieldMapping: AISFieldMapping;
  
  constructor(fieldMapping: AISFieldMapping = AIS_HUB_FIELD_MAPPING) {
    this.fieldMapping = fieldMapping;
  }

  /**
   * Set field mapping configuration.
   */
  setFieldMapping(mapping: AISFieldMapping): void {
    this.fieldMapping = mapping;
  }

  /**
   * Parse CSV content into AIS positions.
   * 
   * @param csvContent Raw CSV string content
   * @param delimiter Column delimiter (default: comma)
   * @returns Load result with parsed positions
   */
  parseCSV(csvContent: string, delimiter: string = ','): LoadResult {
    const errors: string[] = [];
    const positions: AISPosition[] = [];
    
    const lines = csvContent.trim().split('\n');
    
    if (lines.length === 0) {
      return {
        totalRows: 0,
        parsedRows: 0,
        failedRows: 0,
        positions: [],
        errors: ['Empty CSV content'],
      };
    }

    // Parse header row
    const headers = this.parseCSVRow(lines[0], delimiter);
    const columnIndexes = this.buildColumnIndexes(headers);
    
    if (!columnIndexes) {
      return {
        totalRows: lines.length - 1,
        parsedRows: 0,
        failedRows: lines.length - 1,
        positions: [],
        errors: [`Missing required columns. Found: ${headers.join(', ')}`],
      };
    }

    // Parse data rows
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (line.length === 0) continue;
      
      try {
        const values = this.parseCSVRow(line, delimiter);
        const position = this.mapRowToPosition(values, columnIndexes);
        
        if (position) {
          positions.push(position);
        } else {
          errors.push(`Row ${i + 1}: Unable to parse values`);
        }
      } catch (err) {
        errors.push(`Row ${i + 1}: ${err instanceof Error ? err.message : 'Unknown error'}`);
      }
    }

    return {
      totalRows: lines.length - 1,
      parsedRows: positions.length,
      failedRows: lines.length - 1 - positions.length,
      positions,
      errors,
    };
  }

  /**
   * Parse JSON array content into AIS positions.
   * 
   * @param jsonContent Raw JSON string content (array of objects)
   * @returns Load result with parsed positions
   */
  parseJSON(jsonContent: string): LoadResult {
    const errors: string[] = [];
    const positions: AISPosition[] = [];

    let records: unknown[];
    
    try {
      records = JSON.parse(jsonContent);
    } catch (err) {
      return {
        totalRows: 0,
        parsedRows: 0,
        failedRows: 0,
        positions: [],
        errors: ['Invalid JSON content'],
      };
    }

    if (!Array.isArray(records)) {
      return {
        totalRows: 0,
        parsedRows: 0,
        failedRows: 0,
        positions: [],
        errors: ['JSON content is not an array'],
      };
    }

    for (let i = 0; i < records.length; i++) {
      const record = records[i];
      
      if (typeof record !== 'object' || record === null) {
        errors.push(`Record ${i + 1}: Not an object`);
        continue;
      }

      try {
        const position = this.mapObjectToPosition(record as Record<string, unknown>);
        
        if (position) {
          positions.push(position);
        } else {
          errors.push(`Record ${i + 1}: Unable to extract required fields`);
        }
      } catch (err) {
        errors.push(`Record ${i + 1}: ${err instanceof Error ? err.message : 'Unknown error'}`);
      }
    }

    return {
      totalRows: records.length,
      parsedRows: positions.length,
      failedRows: records.length - positions.length,
      positions,
      errors,
    };
  }

  /**
   * Parse raw records array (already parsed JSON) into AIS positions.
   * 
   * This is useful when data comes from an API response that's already parsed.
   */
  parseRecords(records: unknown[]): LoadResult {
    const errors: string[] = [];
    const positions: AISPosition[] = [];

    for (let i = 0; i < records.length; i++) {
      const record = records[i];
      
      if (typeof record !== 'object' || record === null) {
        errors.push(`Record ${i + 1}: Not an object`);
        continue;
      }

      try {
        const position = this.mapObjectToPosition(record as Record<string, unknown>);
        
        if (position) {
          positions.push(position);
        } else {
          errors.push(`Record ${i + 1}: Unable to extract required fields`);
        }
      } catch (err) {
        errors.push(`Record ${i + 1}: ${err instanceof Error ? err.message : 'Unknown error'}`);
      }
    }

    return {
      totalRows: records.length,
      parsedRows: positions.length,
      failedRows: records.length - positions.length,
      positions,
      errors,
    };
  }

  // ============================================================================
  // PRIVATE METHODS
  // ============================================================================

  /**
   * Parse a single CSV row, handling quoted values.
   */
  private parseCSVRow(row: string, delimiter: string): string[] {
    const values: string[] = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < row.length; i++) {
      const char = row[i];
      
      if (char === '"') {
        inQuotes = !inQuotes;
      } else if (char === delimiter && !inQuotes) {
        values.push(current.trim());
        current = '';
      } else {
        current += char;
      }
    }
    
    values.push(current.trim());
    return values;
  }

  /**
   * Build column index map from headers.
   */
  private buildColumnIndexes(headers: string[]): Record<string, number> | null {
    const indexes: Record<string, number> = {};
    const mapping = this.fieldMapping;

    // Find required columns
    const mmsiIndex = headers.findIndex(h => 
      h.toLowerCase() === mapping.mmsi.toLowerCase()
    );
    const latIndex = headers.findIndex(h => 
      h.toLowerCase() === mapping.lat.toLowerCase()
    );
    const lonIndex = headers.findIndex(h => 
      h.toLowerCase() === mapping.lon.toLowerCase()
    );
    const timestampIndex = headers.findIndex(h => 
      h.toLowerCase() === mapping.timestamp.toLowerCase()
    );
    const speedIndex = headers.findIndex(h => 
      h.toLowerCase() === mapping.speed.toLowerCase()
    );

    // All required columns must be present
    if (mmsiIndex === -1 || latIndex === -1 || lonIndex === -1 || 
        timestampIndex === -1 || speedIndex === -1) {
      return null;
    }

    indexes['mmsi'] = mmsiIndex;
    indexes['lat'] = latIndex;
    indexes['lon'] = lonIndex;
    indexes['timestamp'] = timestampIndex;
    indexes['speed'] = speedIndex;

    // Vessel type is optional
    if (mapping.vesselType) {
      const vesselTypeIndex = headers.findIndex(h => 
        h.toLowerCase() === mapping.vesselType!.toLowerCase()
      );
      if (vesselTypeIndex !== -1) {
        indexes['vesselType'] = vesselTypeIndex;
      }
    }

    return indexes;
  }

  /**
   * Map CSV row values to AISPosition.
   */
  private mapRowToPosition(
    values: string[],
    indexes: Record<string, number>
  ): AISPosition | null {
    const mmsi = values[indexes['mmsi']];
    const lat = parseFloat(values[indexes['lat']]);
    const lon = parseFloat(values[indexes['lon']]);
    const timestamp = values[indexes['timestamp']];
    const speed = parseFloat(values[indexes['speed']]);
    const vesselType = indexes['vesselType'] !== undefined 
      ? values[indexes['vesselType']] 
      : 'other';

    // Basic sanity check (validation is done in ingestion layer)
    if (!mmsi || isNaN(lat) || isNaN(lon) || !timestamp || isNaN(speed)) {
      return null;
    }

    return {
      mmsi,
      lat,
      lon,
      timestamp,
      speed,
      vesselType: vesselType || 'other',
    };
  }

  /**
   * Map JSON object to AISPosition using field mapping.
   */
  private mapObjectToPosition(obj: Record<string, unknown>): AISPosition | null {
    const mapping = this.fieldMapping;

    const mmsi = this.extractValue(obj, mapping.mmsi);
    const lat = this.extractNumericValue(obj, mapping.lat);
    const lon = this.extractNumericValue(obj, mapping.lon);
    const timestamp = this.extractValue(obj, mapping.timestamp);
    const speed = this.extractNumericValue(obj, mapping.speed);
    const rawVesselType = mapping.vesselType 
      ? this.extractValue(obj, mapping.vesselType) 
      : 'other';

    // Basic sanity check
    if (!mmsi || lat === null || lon === null || !timestamp || speed === null) {
      return null;
    }

    // Ensure vesselType is a string
    const vesselType = typeof rawVesselType === 'string' && rawVesselType.length > 0
      ? rawVesselType
      : 'other';

    return {
      mmsi: String(mmsi),
      lat,
      lon,
      timestamp: String(timestamp),
      speed,
      vesselType,
    };
  }

  /**
   * Extract a value from an object, trying multiple key formats.
   */
  private extractValue(obj: Record<string, unknown>, key: string): unknown {
    // Try exact match first
    if (obj[key] !== undefined) {
      return obj[key];
    }
    
    // Try case-insensitive match
    const lowerKey = key.toLowerCase();
    for (const k of Object.keys(obj)) {
      if (k.toLowerCase() === lowerKey) {
        return obj[k];
      }
    }
    
    return undefined;
  }

  /**
   * Extract a numeric value from an object.
   */
  private extractNumericValue(obj: Record<string, unknown>, key: string): number | null {
    const value = this.extractValue(obj, key);
    
    if (typeof value === 'number' && !isNaN(value)) {
      return value;
    }
    
    if (typeof value === 'string') {
      const parsed = parseFloat(value);
      if (!isNaN(parsed)) {
        return parsed;
      }
    }
    
    return null;
  }
}

// ============================================================================
// UTILITY FUNCTIONS
// ============================================================================

/**
 * Create a loader configured for AIS Hub format.
 */
export function createAISHubLoader(): RealAISLoader {
  return new RealAISLoader(AIS_HUB_FIELD_MAPPING);
}

/**
 * Create a loader configured for Marine Traffic format.
 */
export function createMarineTrafficLoader(): RealAISLoader {
  return new RealAISLoader(MARINE_TRAFFIC_FIELD_MAPPING);
}

/**
 * Create a loader configured for generic JSON format.
 */
export function createGenericJSONLoader(): RealAISLoader {
  return new RealAISLoader(GENERIC_JSON_FIELD_MAPPING);
}

