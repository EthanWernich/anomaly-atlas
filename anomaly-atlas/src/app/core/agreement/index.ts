/**
 * Multi-Signal Agreement Module
 * 
 * Detects when independent anomaly signals align in time and region.
 * 
 * CORE PRINCIPLE: Agreement increases confidence, not volume.
 * 
 * This module:
 * - Runs AFTER anomaly detection and suppression
 * - Only processes SURFACED anomalies
 * - Never creates new anomalies
 * - Never elevates severity
 * - Only adds confidence notes
 * 
 * If agreement changes what the user sees, this implementation has failed.
 */

export * from './agreement-config';
export * from './agreement-detector.service';

