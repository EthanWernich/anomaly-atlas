# Anomaly Atlas — System Scope & Boundaries

> **Internal Documentation**  
> This document defines what Anomaly Atlas does and explicitly what it does NOT do.  
> Read this before extending the system or making operational decisions based on its output.

---

## What Anomaly Atlas Does

Anomaly Atlas **detects spatial deviations** in global shipping traffic patterns.

Specifically, the system:

1. **Compares observation periods to historical baselines**
   - Measures how current vessel spatial distributions differ from historical norms
   - Uses Jensen–Shannon Divergence to quantify distribution shape differences

2. **Tracks deviation persistence**
   - Requires anomalies to persist across multiple observation windows
   - Single-window spikes are suppressed as noise

3. **Describes observations in structured narratives**
   - Every anomaly includes: what changed, what didn't, why it's notable, what is unknown
   - Language is carefully controlled to avoid implying certainty

4. **Maintains silence when uncertain**
   - Zero anomalies is a valid and expected system state
   - Suppression rules prevent noisy, redundant, or under-supported signals from surfacing

---

## What Anomaly Atlas Does NOT Do

### ❌ Predict Future Events
The system does not forecast what will happen. It only describes what has already been observed.

### ❌ Assign Causation
The system does not explain why deviations occur. All anomalies explicitly state that no causal factor has been identified.

### ❌ Assess Risk
The system does not evaluate whether a deviation is dangerous, significant, or actionable. It only notes that deviation exists.

### ❌ Make Recommendations
The system does not suggest actions. It provides observations only.

### ❌ Interpret External Factors
The system does not correlate deviations with weather, geopolitics, economics, or any external events.

### ❌ Provide Alerts or Notifications
The system does not push information. Users must actively view the globe and click anomalies.

### ❌ Guarantee Completeness
Absence of an anomaly does not mean a corridor is behaving normally. It means the system has not detected a deviation that meets all surfacing criteria.

---

## Appropriate Uses

✅ **Situational awareness** — "Where are spatial patterns currently deviating from historical norms?"

✅ **Anomaly monitoring** — "Has this corridor shown any deviations recently?"

✅ **Historical comparison** — "How does this region compare to its baseline?"

---

## Inappropriate Uses

❌ **Decision-making without human analysis** — Never use Anomaly Atlas output as the sole input to operational, financial, or security decisions.

❌ **Risk assessment** — The system cannot evaluate whether deviations represent threats, opportunities, or neutral changes.

❌ **Cause investigation** — The system cannot explain why patterns changed. That requires external analysis.

❌ **Prediction** — Past deviations do not predict future behavior.

---

## Data Status

All anomaly data includes a `dataStatus` field:

| Value | Meaning |
|-------|---------|
| `simulated` | Data is generated from mock sources for testing |
| `observed` | Data is derived from real AIS observations |

**Current Status:** All data is `simulated` until real AIS feeds are connected.

---

## Language Standards

Anomaly Atlas uses specific language to avoid overclaiming:

### Allowed
- "Observed"
- "Detected"
- "Deviates"
- "Within historical norms"
- "No causal factor identified"
- "Correlation has not been established"
- "Pattern persistence not yet established"

### Forbidden
- "Likely"
- "Will"
- "Because"
- "Suggests that"
- "Risk"
- "Impact"
- "Confidence is high/moderate/low"

Any language implying prediction, causation, or certainty is a bug.

---

## Suppression Philosophy

Anomaly Atlas **biases toward silence**.

An anomaly is suppressed (not shown) if:
- Baseline data is insufficient
- Deviation does not persist across multiple windows
- The corridor is newly defined or poorly trafficked
- A nearby stronger anomaly already exists
- The narrative cannot be properly structured
- Data quality issues may explain the deviation

**A suppressed anomaly is not shown. There is no "potential anomalies" or "watchlist" category.**

If it's not ready, it does not exist.

---

## Determinism

Given the same input data, Anomaly Atlas produces:
- The same anomalies
- In the same locations
- With the same narratives
- In the same order

Mock data generation uses a seeded pseudo-random number generator to ensure reproducible results.

---

## Anomaly Types

Anomaly Atlas supports two validated anomaly types:

### Route Drift
- **Detection**: Spatial distribution of vessel traffic deviates from historical patterns
- **Metric**: Jensen-Shannon Divergence on grid cell distributions
- **Condition**: Volume must remain stable (shape change, not volume change)

### Port Dwell Drift
- **Detection**: Median dwell time at a port deviates from historical patterns
- **Metric**: Normalized deviation = (obsMedian - baselineMedian) / baselineIQR
- **Condition**: Event count must remain stable (temporal change, not throughput change)

Both types require persistence across multiple observation windows before surfacing.

---

## Multi-Signal Agreement

When both route drift and port dwell drift anomalies are detected:

### What Agreement Does
- Identifies when independent signals align in time (±14 days) and region
- Adds a confidence note: "This deviation coincides with a contemporaneous shipping anomaly of a different type in a related region."

### What Agreement Does NOT Do
- ❌ Create new anomalies
- ❌ Change signal strength or severity
- ❌ Add visual markers or UI elements
- ❌ Merge or amplify anomalies
- ❌ Imply causality or correlation

### Core Principle
**Agreement increases confidence, not volume.**

If agreement changes what the user sees, the implementation has failed.

### Silence Rules
- One anomaly alone → no agreement
- Two anomalies far apart in time → no agreement
- Two anomalies in unrelated regions → no agreement
- Same anomaly type twice → no agreement
- Suppressed anomalies → never participate in agreement

---

## Real AIS Data Integration

The system supports real AIS data via batch ingestion:

### Supported Sources
- AIS Hub (CSV format)
- Marine Traffic (CSV/JSON)
- Generic JSON feeds

### Integration Process
1. **Historical Data First**: Ingest historical AIS data to build baselines
2. **Warmup Period**: No anomalies surface until minimum baseline windows are met (default: 26 weeks)
3. **Observation Data**: Ingest recent AIS data for anomaly detection
4. **Data Status**: Automatically tagged as `observed` when using real data

### Key Constraints
- Downstream logic is UNCHANGED when switching from mock to real data
- If anomaly logic or UI behavior changes, the integration has failed
- Early silence during warmup is expected and correct
- Real data should produce few or zero anomalies initially

### Integration Code Example
```typescript
// Historical backfill (build baseline)
realPipeline.ingestHistoricalCSV(historicalCsvContent);

// Observation ingestion (detect anomalies)
realPipeline.ingestObservationCSV(recentCsvContent);

// Check warmup status
if (!realPipeline.isWarmupCompleted()) {
  // Silence is expected - baselines still warming up
}
```

### Field Mapping
Different AIS sources use different column names. The loader supports configurable field mapping:

```typescript
realPipeline.setFieldMapping({
  mmsi: 'MMSI',
  lat: 'LAT',
  lon: 'LON',
  timestamp: 'TIMESTAMP',
  speed: 'SPEED',
  vesselType: 'TYPE',
});
```

---

## Failure Modes

When data is missing, incomplete, or questionable:

| Condition | System Behavior |
|-----------|-----------------|
| Missing baseline | No anomaly detection for that corridor |
| Sparse observations | No anomaly surfaced |
| Data quality issues | Anomaly suppressed |
| Incomplete corridors | Silent — no errors, no placeholders |

**The correct response to uncertainty is silence, not warning messages.**

---

## Contact

This system is maintained with a philosophy of restraint. Before adding features, expanding scope, or changing language, consult this document.

When in doubt, err toward showing less.

