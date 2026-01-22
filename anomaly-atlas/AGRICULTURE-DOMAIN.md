# Agriculture Domain: Crop Stress Drift

## Summary

Anomaly Atlas now supports a second domain: **Agriculture**.

The new anomaly type, `crop-stress-drift`, detects persistent deviations in vegetation health patterns relative to historical seasonal norms.

**Core Question:** "Is vegetation in this region behaving unlike itself?"

---

## Design Principles

### Preserved from Shipping Domain

| Principle | Implementation |
|-----------|----------------|
| Silence is preferred | Most regions show nothing |
| Persistence required | 3 consecutive windows for quiet, 5 for elevated |
| Structured narratives | Same 4-part format (change, unchanged, notable, unknown) |
| No prediction | System observes, does not forecast |
| No causality | Correlation not implied |
| Language-based signals | `quiet` and `elevated` only |

### Agriculture-Specific

| Principle | Implementation |
|-----------|----------------|
| Seasonal baselines | Baselines built per-week-of-year, not global |
| Growing season filter | Anomalies only detected during growing season |
| NDVI-based detection | Uses satellite-derived vegetation indices |
| Regional variance normalization | Deviation normalized by IQR |

---

## Data Model

### VegetationSnapshot

Aggregated vegetation statistics for a region over a time window:

```typescript
interface VegetationSnapshot {
  regionId: string;
  timeWindow: string;        // e.g., "2024-W18"
  weekOfYear: number;        // For seasonal alignment
  medianNDVI: number;
  iqrNDVI: number;
  observationCount: number;
  dataStatus: 'simulated' | 'observed';
}
```

### SeasonalVegetationBaseline

Week-of-year specific baseline:

```typescript
interface SeasonalVegetationBaseline {
  regionId: string;
  weekOfYear: number;         // 1-52
  baselineMedianNDVI: number;
  baselineIQRNDVI: number;
  yearCount: number;          // Years contributing to baseline
  isStable: boolean;          // Stability assessment
}
```

### CropStressAnomaly

Output model:

```typescript
interface CropStressAnomaly {
  domain: 'agriculture';
  type: 'crop-stress-drift';
  regionId: string;
  regionName: string;
  area: string;
  centroid: { lat: number; lon: number };
  signalStrength: 'quiet' | 'elevated';
  firstObserved: string;
  baselineWindow: string;
  observationWindow: string;
  narrative: string;
  confidenceNotes: string;
  previouslyNotes: string;
  dataStatus: 'simulated' | 'observed';
}
```

---

## Anomaly Metric

**Metric:** Median/IQR shift normalized by historical variance

**Formula:**
```
deviation = (observedMedian - baselineMedian) / baselineIQR
```

**Why this over Jensen-Shannon Divergence:**

1. NDVI is a bounded continuous value (-1 to 1), not a discrete distribution
2. Seasonal patterns are better captured by median shifts
3. IQR normalization accounts for regional and seasonal variance
4. More interpretable (negative = decline, positive = increase)
5. Consistent with port dwell detection approach

**Threshold:** 1.5 IQRs (roughly equivalent to boxplot outlier detection)

---

## Regions Monitored

| Region | Area | Primary Crop | Growing Season |
|--------|------|--------------|----------------|
| US Corn Belt | Midwest USA | Corn/Maize | Apr-Oct |
| US Wheat Belt | Great Plains USA | Wheat | Mar-Aug |
| California Central Valley | California USA | Fruits/Vegetables | Feb-Nov |
| Mato Grosso | Brazil | Soybeans | Oct-Apr |
| Argentine Pampas | Argentina | Wheat/Soybeans | Sep-Mar |
| Ukrainian Breadbasket | Ukraine | Wheat/Sunflowers | Apr-Sep |
| Beauce Plain | France | Wheat | Mar-Aug |
| Punjab Region | India | Wheat/Rice | Year-round |
| North China Plain | China | Wheat/Maize | Mar-Oct |
| Australian Wheat Belt | Australia | Wheat | May-Nov |

---

## Suppression Rules

1. **Insufficient seasonal baseline** — Less than 3 years of data for week-of-year
2. **High baseline variance** — Coefficient of variation > 0.3
3. **Outside growing season** — No detection during dormant period
4. **Incomplete narrative** — Cannot form 4-part structure
5. **Sparse observations** — Fewer than 3 observations per week

---

## Narrative Structure

Same 4-part format as shipping:

```
Part 1: What changed
"Vegetation index values in US Corn Belt have subtly declined relative to seasonal historical norms."

Part 2: What didn't change
"Observation density remains within expected ranges for this time of year."

Part 3: Why notable
"The deviation represents a departure from 5-year seasonal vegetation patterns, persisting across 3 consecutive observation windows."

Part 4: What is unknown
"No causal factor has been identified. The persistence and underlying cause of the deviation remain unclear."
```

---

## UI Integration

- Reuses existing globe markers
- Labels as "Crop Stress Drift"
- Shows in side panel with:
  - Monitoring Region (specific name)
  - Area (geographic region)
  - Same metadata layout
  - Same narrative display
- No new visual components
- No amplification with shipping anomalies

---

## Multi-Domain Coexistence

- Shipping and agriculture anomalies coexist quietly
- No automatic merging or amplification
- No cross-domain agreement (future-safe)
- Each domain runs its own pipeline independently

---

## Backtest Scenarios

### 2012 US Midwest Drought

| Field | Value |
|-------|-------|
| Target Region | US Corn Belt |
| Event | Severe drought, peak July 2012 |
| Expected | Quiet signal by week 24-26, elevated by week 28-30 |
| NDVI decline | ~15% below seasonal normal |

### 2019 Normal Year

| Field | Value |
|-------|-------|
| Target Region | US Corn Belt |
| Event | Normal growing season |
| Expected | Silence (no anomalies) |

---

## Files Created

### Pipeline

| File | Purpose |
|------|---------|
| `agriculture-contracts.ts` | Data types and interfaces |
| `regions.ts` | Region definitions |
| `vegetation-aggregation.service.ts` | Satellite data aggregation |
| `seasonal-baseline.service.ts` | Seasonal baseline construction |
| `crop-stress-detector.service.ts` | Anomaly detection |
| `mock-vegetation-data.ts` | Mock data generation |
| `agriculture-pipeline.service.ts` | Pipeline orchestration |
| `index.ts` | Public API exports |

### Backtest

| File | Purpose |
|------|---------|
| `agriculture-backtest-config.ts` | Backtest scenarios |
| `execute-agriculture-backtest.ts` | Backtest execution |

### UI Updates

| File | Change |
|------|--------|
| `anomaly.model.ts` | Added `domain` field, `Crop Stress Drift` type |
| `data.service.ts` | Integrated agriculture pipeline |
| `side-panel.component.ts` | Added region name display |

---

## Success Criteria

✓ **Most regions show nothing** — Silence is the norm

✓ **Agriculture anomalies are rare** — Only during persistent stress

✓ **Shipping behavior unchanged** — Complete domain isolation

✓ **Suppression eliminates noise** — Marginal signals suppressed

✓ **System feels calm** — Adding agriculture does not make system louder

---

## Metric Documentation

**Why Median/IQR over JSD:**

Jensen-Shannon Divergence is optimal for comparing discrete probability distributions (like spatial distributions of vessel traffic). For continuous bounded values like NDVI:

1. **Interpretability**: A median shift of -0.15 NDVI directly translates to "vegetation health declined"
2. **Seasonal Normalization**: Comparing week-18 median to historical week-18 median is meaningful
3. **Variance Handling**: Dividing by IQR normalizes for regional differences (arid vs. humid regions have different variance)
4. **Direction**: Negative deviation = stress, positive = unusual vigor
5. **Consistency**: Same approach as port dwell drift

---

## Future Considerations (Not Implemented)

- Cross-domain agreement (agriculture + shipping)
- Multiple crop types per region
- Precipitation/temperature integration
- Yield impact estimation

These are explicitly out of scope. The system observes vegetation patterns, nothing more.

