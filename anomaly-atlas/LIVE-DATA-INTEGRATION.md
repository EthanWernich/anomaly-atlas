# Live Satellite Data Integration

## Status

| Property | Value |
|----------|-------|
| Mode | `MOCK` |
| Configuration | `agriculture-config.ts` |
| Data Source | MODIS MOD13Q1 (when live) |
| Warm-up | 104 weeks (2 seasonal cycles) |

## Switching Data Sources

To switch from mock to live:

```typescript
// In agriculture-config.ts
export const AGRICULTURE_DATA_MODE: AgricultureDataMode = 'LIVE';
```

No other code changes required. The pipeline is source-agnostic.

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                    agriculture-config.ts                        │
│                                                                 │
│  AGRICULTURE_DATA_MODE = "MOCK" | "LIVE"                       │
│                                                                 │
│  Single point of configuration. Change here only.              │
└──────────────────────────────┬──────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────┐
│                    VegetationDataSource                         │
│                                                                 │
│  ┌─────────────┐         ┌─────────────────────┐                │
│  │  Mock Data  │   OR    │  LiveVegetationLoader│               │
│  │  Generator  │         │  (MODIS MOD13Q1)    │                │
│  └──────┬──────┘         └──────────┬──────────┘                │
│         │                           │                           │
│         └───────────┬───────────────┘                           │
│                     │                                           │
│           VegetationSnapshot                                    │
│           (identical shape)                                     │
└──────────────────────────────┬──────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────┐
│              AgriculturePipelineService                         │
│              (SOURCE-AGNOSTIC)                                  │
│                                                                 │
│  Cannot tell if data is mock or live                           │
│  No logic branching based on source                            │
│  Same thresholds, persistence, suppression                     │
└─────────────────────────────────────────────────────────────────┘
```

## Data Source: MODIS MOD13Q1

```typescript
// From agriculture-config.ts
export const LIVE_DATA_SOURCE = {
  product: 'MOD13Q1.061',
  layer: '_250m_16_days_NDVI',
  resolution: 250,              // meters
  temporalResolution: 16,       // days
  scaleFactor: 0.0001,
  validRange: { min: -2000, max: 10000 },
  noDataValue: -3000,
  apiEndpoint: 'https://appeears.earthdatacloud.nasa.gov/api',
};
```

**Why MODIS?**
- 16-day composites reduce noise
- Global coverage
- 20+ years of historical data
- Stable, well-documented
- Single source (no sensor mixing)

**DO NOT** add Sentinel-2 or other sensors until MODIS is proven stable.

## Warm-Up Period

**Rule:** No agriculture anomalies may surface until warm-up is complete.

| Configuration | Value |
|--------------|-------|
| Minimum cycles | 2 seasonal cycles |
| Weeks per cycle | 52 |
| Total weeks required | 104 |

During warm-up:
- All anomalies are suppressed
- No "warming up" indicator in UI
- Complete silence

```typescript
// From agriculture-config.ts
export const WARMUP_CONFIG = {
  minSeasonalCycles: 2,
  weeksPerCycle: 52,
  useHistoricalReplay: true,
  replayYears: [2019, 2020, 2021, 2022, 2023],
};
```

## Data Status Promotion

| Mode | `dataStatus` |
|------|--------------|
| Mock | `simulated` |
| Live | `observed` |

This distinction flows end-to-end but remains invisible in UI.

## Contract Compatibility

The `VegetationSnapshot` interface is identical for mock and live:

```typescript
interface VegetationSnapshot {
  regionId: string;
  timeWindow: string;      // e.g., "2024-W18"
  weekOfYear: number;
  meanNDVI: number;
  medianNDVI: number;
  q1NDVI: number;
  q3NDVI: number;
  iqrNDVI: number;
  stdNDVI: number;
  observationCount: number;
  avgCloudCover: number;
  capturedAt: string;
  dataStatus: DataStatus;  // Only difference: "simulated" vs "observed"
}
```

No downstream code changes required.

## Enabling Live Data

### Prerequisites

1. NASA Earthdata account: https://urs.earthdata.nasa.gov/
2. AppEEARS API access: https://appeears.earthdatacloud.nasa.gov/
3. Bearer token generated

### Configuration

```typescript
// agriculture-config.ts
export const AGRICULTURE_DATA_MODE: AgricultureDataMode = 'LIVE';

// Credentials loaded from environment (not committed to source)
export function getLiveDataCredentials(): LiveDataCredentials {
  return {
    earthdataToken: process.env.EARTHDATA_TOKEN,
  };
}
```

## Validation Checklist

Before going live:

- [ ] Mock backtest passes (2012 drought, 2019 normal)
- [ ] Earthdata credentials configured
- [ ] Historical NDVI loads successfully
- [ ] Warm-up completes (104 weeks)
- [ ] First observations match expected format

After switching to live:

- [ ] Normal weeks produce zero anomalies
- [ ] Shipping behavior unchanged
- [ ] Agriculture not louder than shipping
- [ ] Seasonal transitions remain suppressed
- [ ] No regions chatter due to sensor noise

## No Tuning Rule

If live data produces unexpected anomalies:

1. **DO NOT** tune thresholds
2. **DO NOT** relax suppression
3. **DO NOT** change persistence windows

**DO** investigate:
- Ingestion layer (API errors, malformed data)
- Aggregation layer (pixel statistics)
- Baseline alignment (week-of-year matching)

## Success Criteria

This integration is complete when:

| Criterion | Status |
|-----------|--------|
| Live NDVI flows end-to-end | ○ |
| Silence remains dominant | ○ |
| Stress surfaces only after persistence | ○ |
| Agriculture feels as calm as shipping | ○ |
| No UI changes required | ✓ |
| No downstream code changes required | ✓ |

## Files Modified

| File | Purpose |
|------|---------|
| `agriculture-config.ts` | Data mode configuration |
| `live-vegetation-loader.ts` | MODIS API client |
| `vegetation-data-source.ts` | Unified data abstraction |
| `agriculture-pipeline.service.ts` | Source-agnostic orchestration |
| `index.ts` | Module exports |
