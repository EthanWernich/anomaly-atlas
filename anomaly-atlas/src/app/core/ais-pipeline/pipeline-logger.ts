/**
 * Pipeline Internal Logger
 * 
 * Provides structured logging for pipeline operations.
 * 
 * IMPORTANT: This is for internal debugging and audit only.
 * NEVER surface these logs in the UI.
 * 
 * The logs are stored in a circular buffer to prevent memory growth.
 */

// ============================================================================
// LOG ENTRY TYPES
// ============================================================================

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogEntry {
  timestamp: string;
  level: LogLevel;
  category: LogCategory;
  message: string;
  details?: Record<string, unknown>;
}

export type LogCategory = 
  | 'ingestion'
  | 'aggregation'
  | 'baseline'
  | 'detection'
  | 'suppression'
  | 'pipeline';

// ============================================================================
// PIPELINE LOGGER
// ============================================================================

/**
 * Pipeline Logger
 * 
 * Stores logs in a circular buffer for internal debugging.
 * Never surface to users.
 */
export class PipelineLogger {
  private logs: LogEntry[] = [];
  private readonly maxLogs: number;
  private enabled: boolean = true;

  constructor(maxLogs: number = 5000) {
    this.maxLogs = maxLogs;
  }

  /**
   * Enable/disable logging.
   */
  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  /**
   * Log a message.
   */
  log(
    level: LogLevel,
    category: LogCategory,
    message: string,
    details?: Record<string, unknown>
  ): void {
    if (!this.enabled) return;

    const entry: LogEntry = {
      timestamp: new Date().toISOString(),
      level,
      category,
      message,
      details,
    };

    this.logs.push(entry);

    // Circular buffer - remove oldest entries
    if (this.logs.length > this.maxLogs) {
      this.logs = this.logs.slice(-this.maxLogs);
    }
  }

  // Convenience methods

  debug(category: LogCategory, message: string, details?: Record<string, unknown>): void {
    this.log('debug', category, message, details);
  }

  info(category: LogCategory, message: string, details?: Record<string, unknown>): void {
    this.log('info', category, message, details);
  }

  warn(category: LogCategory, message: string, details?: Record<string, unknown>): void {
    this.log('warn', category, message, details);
  }

  error(category: LogCategory, message: string, details?: Record<string, unknown>): void {
    this.log('error', category, message, details);
  }

  // ============================================================================
  // INGESTION LOGGING
  // ============================================================================

  /**
   * Log ingestion batch summary.
   */
  logIngestionBatch(
    totalRecords: number,
    validRecords: number,
    invalidRecords: number,
    dataSource: 'mock' | 'real'
  ): void {
    this.info('ingestion', 'Ingestion batch processed', {
      totalRecords,
      validRecords,
      invalidRecords,
      validationRate: totalRecords > 0 ? (validRecords / totalRecords).toFixed(3) : 0,
      dataSource,
    });
  }

  /**
   * Log records discarded during ingestion.
   */
  logIngestionDiscards(
    count: number,
    sampleReasons?: string[]
  ): void {
    if (count > 0) {
      this.debug('ingestion', `Discarded ${count} invalid records`, {
        count,
        sampleReasons: sampleReasons?.slice(0, 5), // Only log first 5
      });
    }
  }

  // ============================================================================
  // AGGREGATION LOGGING
  // ============================================================================

  /**
   * Log aggregation summary.
   */
  logAggregation(
    snapshotsCreated: number,
    corridorsWithData: number,
    timeWindowsCovered: number,
    totalTransits: number
  ): void {
    this.info('aggregation', 'Aggregation complete', {
      snapshotsCreated,
      corridorsWithData,
      timeWindowsCovered,
      totalTransits,
    });
  }

  // ============================================================================
  // BASELINE LOGGING
  // ============================================================================

  /**
   * Log baseline building.
   */
  logBaselineBuilt(
    corridorId: string,
    windowCount: number,
    windowStart: string,
    windowEnd: string
  ): void {
    this.info('baseline', `Baseline built for ${corridorId}`, {
      corridorId,
      windowCount,
      windowStart,
      windowEnd,
    });
  }

  /**
   * Log baseline skipped due to insufficient data.
   */
  logBaselineSkipped(
    corridorId: string,
    windowCount: number,
    requiredWindows: number
  ): void {
    this.debug('baseline', `Baseline skipped for ${corridorId}`, {
      corridorId,
      windowCount,
      requiredWindows,
      reason: 'Insufficient historical data',
    });
  }

  // ============================================================================
  // DETECTION LOGGING
  // ============================================================================

  /**
   * Log anomaly detection summary.
   */
  logDetectionSummary(
    candidatesGenerated: number,
    corridorsEvaluated: number,
    observationWindows: number
  ): void {
    this.info('detection', 'Detection pass complete', {
      candidatesGenerated,
      corridorsEvaluated,
      observationWindows,
    });
  }

  // ============================================================================
  // SUPPRESSION LOGGING
  // ============================================================================

  /**
   * Log suppression summary.
   */
  logSuppressionSummary(
    candidatesReceived: number,
    anomaliesSurfaced: number,
    anomaliesSuppressed: number,
    reasonCounts: Record<string, number>
  ): void {
    this.info('suppression', 'Suppression gate complete', {
      candidatesReceived,
      anomaliesSurfaced,
      anomaliesSuppressed,
      suppressionRate: candidatesReceived > 0 
        ? (anomaliesSuppressed / candidatesReceived).toFixed(3) 
        : 0,
      reasonCounts,
    });
  }

  /**
   * Log individual suppression (debug level).
   */
  logSuppression(corridorId: string, reasons: string[]): void {
    this.debug('suppression', `Anomaly suppressed for ${corridorId}`, {
      corridorId,
      reasons,
    });
  }

  // ============================================================================
  // PIPELINE LOGGING
  // ============================================================================

  /**
   * Log pipeline initialization.
   */
  logPipelineInit(dataSource: 'mock' | 'real'): void {
    this.info('pipeline', 'Pipeline initialized', {
      dataSource,
      timestamp: new Date().toISOString(),
    });
  }

  /**
   * Log pipeline run complete.
   */
  logPipelineComplete(
    anomaliesSurfaced: number,
    duration: number
  ): void {
    this.info('pipeline', 'Pipeline run complete', {
      anomaliesSurfaced,
      durationMs: duration,
    });
  }

  // ============================================================================
  // LOG RETRIEVAL (for debugging)
  // ============================================================================

  /**
   * Get recent logs.
   */
  getRecent(count: number = 100): LogEntry[] {
    return this.logs.slice(-count);
  }

  /**
   * Get logs by category.
   */
  getByCategory(category: LogCategory, count: number = 100): LogEntry[] {
    return this.logs
      .filter(l => l.category === category)
      .slice(-count);
  }

  /**
   * Get logs by level.
   */
  getByLevel(level: LogLevel, count: number = 100): LogEntry[] {
    return this.logs
      .filter(l => l.level === level)
      .slice(-count);
  }

  /**
   * Get all logs (for export/debugging).
   */
  getAll(): LogEntry[] {
    return [...this.logs];
  }

  /**
   * Get summary statistics.
   */
  getStats(): {
    totalLogs: number;
    byLevel: Record<LogLevel, number>;
    byCategory: Record<LogCategory, number>;
  } {
    const byLevel: Record<LogLevel, number> = {
      debug: 0,
      info: 0,
      warn: 0,
      error: 0,
    };
    const byCategory: Partial<Record<LogCategory, number>> = {};

    for (const log of this.logs) {
      byLevel[log.level]++;
      byCategory[log.category] = (byCategory[log.category] ?? 0) + 1;
    }

    return {
      totalLogs: this.logs.length,
      byLevel,
      byCategory: byCategory as Record<LogCategory, number>,
    };
  }

  /**
   * Clear all logs.
   */
  clear(): void {
    this.logs = [];
  }
}

// ============================================================================
// SINGLETON INSTANCE
// ============================================================================

/**
 * Global pipeline logger instance.
 * Use this throughout the pipeline for consistent logging.
 */
export const pipelineLogger = new PipelineLogger();

