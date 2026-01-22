/**
 * Jensen-Shannon Divergence Implementation
 * 
 * JSD is a symmetric measure of difference between two probability distributions.
 * It is bounded [0, 1] where:
 *   0 = distributions are identical
 *   1 = distributions have no overlap
 * 
 * JSD(P || Q) = 0.5 * KL(P || M) + 0.5 * KL(Q || M)
 * where M = 0.5 * (P + Q) is the mixture distribution
 * and KL is the Kullback-Leibler divergence
 */

/**
 * Compute Kullback-Leibler divergence KL(P || Q).
 * Returns the divergence in bits (log base 2).
 * 
 * Handles zero probabilities by adding small epsilon to avoid log(0).
 */
function klDivergence(p: number[], q: number[], epsilon = 1e-10): number {
  if (p.length !== q.length) {
    throw new Error('Distributions must have same length');
  }

  let divergence = 0;
  for (let i = 0; i < p.length; i++) {
    const pVal = Math.max(p[i], epsilon);
    const qVal = Math.max(q[i], epsilon);
    
    if (pVal > epsilon) {
      divergence += pVal * Math.log2(pVal / qVal);
    }
  }

  return divergence;
}

/**
 * Compute Jensen-Shannon Divergence between two distributions.
 * 
 * @param p First probability distribution (must sum to 1)
 * @param q Second probability distribution (must sum to 1)
 * @returns JSD value in range [0, 1]
 */
export function jensenShannonDivergence(p: number[], q: number[]): number {
  if (p.length !== q.length) {
    throw new Error('Distributions must have same length');
  }

  // Compute mixture distribution M = 0.5 * (P + Q)
  const m = p.map((pVal, i) => 0.5 * (pVal + q[i]));

  // JSD = 0.5 * KL(P || M) + 0.5 * KL(Q || M)
  const klPM = klDivergence(p, m);
  const klQM = klDivergence(q, m);

  return 0.5 * klPM + 0.5 * klQM;
}

/**
 * Normalize a distribution so it sums to 1.
 * This makes comparisons shape-based, not volume-based.
 */
export function normalizeDistribution(counts: Record<string, number>): Record<string, number> {
  const total = Object.values(counts).reduce((sum, c) => sum + c, 0);
  
  if (total === 0) {
    // Return uniform distribution if no data
    const keys = Object.keys(counts);
    const uniform = 1 / keys.length;
    return Object.fromEntries(keys.map(k => [k, uniform]));
  }

  const normalized: Record<string, number> = {};
  for (const [key, count] of Object.entries(counts)) {
    normalized[key] = count / total;
  }
  return normalized;
}

/**
 * Convert two distribution records to aligned arrays for JSD computation.
 * Ensures both distributions cover the same set of keys.
 */
export function alignDistributions(
  baseline: Record<string, number>,
  observation: Record<string, number>
): { baselineArr: number[]; observationArr: number[]; keys: string[] } {
  // Union of all keys from both distributions
  const allKeys = new Set([...Object.keys(baseline), ...Object.keys(observation)]);
  const keys = Array.from(allKeys).sort();

  const baselineArr = keys.map(k => baseline[k] ?? 0);
  const observationArr = keys.map(k => observation[k] ?? 0);

  // Re-normalize after alignment to ensure sums = 1
  const baselineSum = baselineArr.reduce((a, b) => a + b, 0);
  const observationSum = observationArr.reduce((a, b) => a + b, 0);

  return {
    baselineArr: baselineArr.map(v => v / (baselineSum || 1)),
    observationArr: observationArr.map(v => v / (observationSum || 1)),
    keys,
  };
}

/**
 * Compute JSD between two spatial distributions.
 * This is the main entry point for comparing baseline to observation.
 * 
 * @returns JSD value in range [0, 1]
 */
export function computeSpatialDivergence(
  baselineDistribution: Record<string, number>,
  observationDistribution: Record<string, number>
): number {
  const { baselineArr, observationArr } = alignDistributions(
    baselineDistribution,
    observationDistribution
  );

  return jensenShannonDivergence(baselineArr, observationArr);
}

