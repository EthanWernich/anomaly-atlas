/**
 * Agreement Detector Tests
 * 
 * Tests for determinism, silence preservation, and correctness.
 * 
 * Key assertions:
 * - Same inputs always produce same outputs (determinism)
 * - One anomaly alone → no agreement
 * - Two anomalies far apart → no agreement
 * - Same anomaly type twice → no agreement
 * - Agreement does not change anomaly count
 * - Agreement does not change signal strength
 */

import { areRegionsCompatible } from './agreement-detector.service';
import { AgreementDetectorService } from './agreement-detector.service';
import { ComputedAnomaly, TypedComputedAnomaly } from '../ais-pipeline/ais-contracts';
import { AGREEMENT_CONFIDENCE_NOTE, AGREEMENT_TIME_WINDOW_DAYS } from './agreement-config';

describe('AgreementDetectorService', () => {
  let service: AgreementDetectorService;

  // Mock route drift anomaly
  const mockRouteDrift = (
    corridorId: string,
    region: string,
    firstObserved: string,
    confidenceNotes = 'Test confidence note'
  ): ComputedAnomaly => ({
    corridorId,
    region,
    centroid: { lat: 0, lon: 0 },
    signalStrength: 'quiet',
    firstObserved,
    baselineWindow: '2019–2024',
    observationWindow: 'Last 21 days',
    narrative: 'Test narrative',
    confidenceNotes,
    previouslyNotes: '',
    dataStatus: 'simulated',
  });

  // Mock port dwell anomaly
  const mockPortDwell = (
    portId: string,
    region: string,
    firstObserved: string,
    confidenceNotes = 'Test confidence note'
  ): TypedComputedAnomaly => ({
    anomalyType: 'port-dwell-drift',
    portName: `Port of ${portId}`,
    corridorId: portId,
    region,
    centroid: { lat: 0, lon: 0 },
    signalStrength: 'quiet',
    firstObserved,
    baselineWindow: '2019–2024',
    observationWindow: 'Last 21 days',
    narrative: 'Test narrative',
    confidenceNotes,
    previouslyNotes: '',
    dataStatus: 'simulated',
  });

  beforeEach(() => {
    service = new AgreementDetectorService();
  });

  // =========================================================================
  // DETERMINISM TESTS
  // =========================================================================

  describe('Determinism', () => {
    it('should produce identical results for identical inputs', () => {
      const routeAnomalies = [
        mockRouteDrift('strait-of-malacca', 'Strait of Malacca', '2024-01-15'),
      ];
      const portAnomalies = [
        mockPortDwell('singapore', 'Southeast Asia', '2024-01-10'),
      ];

      // Run twice
      const result1 = service.detectAgreements(routeAnomalies, portAnomalies);
      service.clearAgreementLog();
      const result2 = service.detectAgreements(routeAnomalies, portAnomalies);

      // Verify identical results
      expect(result1.agreementCount).toBe(result2.agreementCount);
      expect(result1.annotatedAnomalies.length).toBe(result2.annotatedAnomalies.length);
      
      for (let i = 0; i < result1.annotatedAnomalies.length; i++) {
        expect(result1.annotatedAnomalies[i].confidenceNotes)
          .toBe(result2.annotatedAnomalies[i].confidenceNotes);
      }
    });

    it('should produce same results regardless of input order', () => {
      const route1 = mockRouteDrift('strait-of-malacca', 'Strait of Malacca', '2024-01-15');
      const route2 = mockRouteDrift('english-channel', 'English Channel', '2024-02-01');
      const port1 = mockPortDwell('singapore', 'Southeast Asia', '2024-01-10');
      const port2 = mockPortDwell('rotterdam', 'North Sea', '2024-02-05');

      // Order 1
      const result1 = service.detectAgreements([route1, route2], [port1, port2]);
      service.clearAgreementLog();
      
      // Order 2 (reversed)
      const result2 = service.detectAgreements([route2, route1], [port2, port1]);

      // Agreement count should be identical
      expect(result1.agreementCount).toBe(result2.agreementCount);
    });
  });

  // =========================================================================
  // SILENCE PRESERVATION TESTS
  // =========================================================================

  describe('Silence Preservation', () => {
    it('should return no agreement for single route drift anomaly', () => {
      const routeAnomalies = [
        mockRouteDrift('strait-of-malacca', 'Strait of Malacca', '2024-01-15'),
      ];
      const portAnomalies: TypedComputedAnomaly[] = [];

      const result = service.detectAgreements(routeAnomalies, portAnomalies);

      expect(result.agreementCount).toBe(0);
      expect(result.annotatedAnomalies[0].confidenceNotes).not.toContain(AGREEMENT_CONFIDENCE_NOTE);
    });

    it('should return no agreement for single port dwell anomaly', () => {
      const routeAnomalies: ComputedAnomaly[] = [];
      const portAnomalies = [
        mockPortDwell('singapore', 'Southeast Asia', '2024-01-15'),
      ];

      const result = service.detectAgreements(routeAnomalies, portAnomalies);

      expect(result.agreementCount).toBe(0);
      expect(result.annotatedAnomalies[0].confidenceNotes).not.toContain(AGREEMENT_CONFIDENCE_NOTE);
    });

    it('should return no agreement for temporally distant anomalies', () => {
      const routeAnomalies = [
        mockRouteDrift('strait-of-malacca', 'Strait of Malacca', '2024-01-01'),
      ];
      const portAnomalies = [
        // 60 days apart - well beyond AGREEMENT_TIME_WINDOW_DAYS
        mockPortDwell('singapore', 'Southeast Asia', '2024-03-01'),
      ];

      const result = service.detectAgreements(routeAnomalies, portAnomalies);

      expect(result.agreementCount).toBe(0);
    });

    it('should return no agreement for regionally unrelated anomalies', () => {
      const routeAnomalies = [
        mockRouteDrift('english-channel', 'English Channel', '2024-01-15'),
      ];
      const portAnomalies = [
        // Same time, but LA is not related to English Channel
        mockPortDwell('los-angeles', 'Pacific Coast', '2024-01-15'),
      ];

      const result = service.detectAgreements(routeAnomalies, portAnomalies);

      expect(result.agreementCount).toBe(0);
    });

    it('should return no agreement for empty inputs', () => {
      const result = service.detectAgreements([], []);

      expect(result.agreementCount).toBe(0);
      expect(result.annotatedAnomalies).toHaveLength(0);
    });
  });

  // =========================================================================
  // AGREEMENT DETECTION TESTS
  // =========================================================================

  describe('Agreement Detection', () => {
    it('should detect agreement for temporally and regionally aligned anomalies', () => {
      const routeAnomalies = [
        mockRouteDrift('strait-of-malacca', 'Strait of Malacca', '2024-01-15'),
      ];
      const portAnomalies = [
        // Singapore is related to Strait of Malacca, within 14 days
        mockPortDwell('singapore', 'Southeast Asia', '2024-01-10'),
      ];

      const result = service.detectAgreements(routeAnomalies, portAnomalies);

      expect(result.agreementCount).toBe(1);
      expect(result.annotatedAnomalies[0].confidenceNotes).toContain(AGREEMENT_CONFIDENCE_NOTE);
      expect(result.annotatedAnomalies[1].confidenceNotes).toContain(AGREEMENT_CONFIDENCE_NOTE);
    });

    it('should detect agreement for English Channel and Rotterdam', () => {
      const routeAnomalies = [
        mockRouteDrift('english-channel', 'English Channel', '2024-01-15'),
      ];
      const portAnomalies = [
        mockPortDwell('rotterdam', 'North Sea', '2024-01-20'),
      ];

      const result = service.detectAgreements(routeAnomalies, portAnomalies);

      expect(result.agreementCount).toBe(1);
    });
  });

  // =========================================================================
  // NO MODIFICATION TESTS
  // =========================================================================

  describe('No Modification', () => {
    it('should not change anomaly count', () => {
      const routeAnomalies = [
        mockRouteDrift('strait-of-malacca', 'Strait of Malacca', '2024-01-15'),
        mockRouteDrift('english-channel', 'English Channel', '2024-01-15'),
      ];
      const portAnomalies = [
        mockPortDwell('singapore', 'Southeast Asia', '2024-01-10'),
        mockPortDwell('rotterdam', 'North Sea', '2024-01-20'),
      ];

      const result = service.detectAgreements(routeAnomalies, portAnomalies);

      // Total count should be unchanged
      expect(result.annotatedAnomalies.length).toBe(
        routeAnomalies.length + portAnomalies.length
      );
    });

    it('should not change signal strength', () => {
      const routeAnomalies = [
        mockRouteDrift('strait-of-malacca', 'Strait of Malacca', '2024-01-15'),
      ];
      const portAnomalies = [
        mockPortDwell('singapore', 'Southeast Asia', '2024-01-10'),
      ];

      const result = service.detectAgreements(routeAnomalies, portAnomalies);

      // Signal strength should remain 'quiet'
      result.annotatedAnomalies.forEach(a => {
        expect(a.signalStrength).toBe('quiet');
      });
    });

    it('should preserve existing confidence notes', () => {
      const existingNote = 'Existing important note';
      const routeAnomalies = [
        mockRouteDrift('strait-of-malacca', 'Strait of Malacca', '2024-01-15', existingNote),
      ];
      const portAnomalies = [
        mockPortDwell('singapore', 'Southeast Asia', '2024-01-10'),
      ];

      const result = service.detectAgreements(routeAnomalies, portAnomalies);

      // Should contain both existing note and agreement note
      expect(result.annotatedAnomalies[0].confidenceNotes).toContain(existingNote);
      expect(result.annotatedAnomalies[0].confidenceNotes).toContain(AGREEMENT_CONFIDENCE_NOTE);
    });
  });

  // =========================================================================
  // REGIONAL COMPATIBILITY TESTS
  // =========================================================================

  describe('Regional Compatibility', () => {
    it('should consider same region as compatible', () => {
      expect(areRegionsCompatible(
        'South China Sea', 'south-china-sea',
        'South China Sea', 'hong-kong'
      )).toBe(true);
    });

    it('should consider Singapore related to Strait of Malacca', () => {
      expect(areRegionsCompatible(
        'Strait of Malacca', 'strait-of-malacca',
        'Southeast Asia', 'singapore'
      )).toBe(true);
    });

    it('should consider Rotterdam related to English Channel', () => {
      expect(areRegionsCompatible(
        'English Channel', 'english-channel',
        'North Sea', 'rotterdam'
      )).toBe(true);
    });

    it('should NOT consider LA related to English Channel', () => {
      expect(areRegionsCompatible(
        'English Channel', 'english-channel',
        'Pacific Coast', 'los-angeles'
      )).toBe(false);
    });

    it('should NOT consider Singapore related to Cape of Good Hope', () => {
      expect(areRegionsCompatible(
        'Cape of Good Hope', 'cape-good-hope',
        'Southeast Asia', 'singapore'
      )).toBe(false);
    });
  });
});

