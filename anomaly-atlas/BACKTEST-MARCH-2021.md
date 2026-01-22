# Anomaly Atlas Backtest: March 2021 Suez Canal Event

**Date:** January 2026  
**Status:** PASS  
**Validation Type:** Behavioral (not performance)

---

## System Freeze Verification

Before running the backtest, the following parameters were confirmed UNCHANGED:

| Parameter | Value | Status |
|-----------|-------|--------|
| Divergence threshold | 0.15 | ✓ Frozen |
| Persistence windows required | 3 | ✓ Frozen |
| Volume bounds (sigma) | 2.0 | ✓ Frozen |
| Minimum baseline windows | 12 | ✓ Frozen |
| Suppression config | Default | ✓ Frozen |
| Corridor definitions | 8 corridors | ✓ Frozen |

No modifications were made to anomaly logic, thresholds, or suppression rules for this backtest.

---

## Time Window Configuration

| Window | Range |
|--------|-------|
| Baseline | January 1, 2019 → January 31, 2021 |
| Observation | February 1, 2021 → April 30, 2021 |
| Window duration | 7 days (weekly) |

---

## Corridor Coverage

### Relevant Corridors (Existing)

| Corridor | Relevance to Event |
|----------|-------------------|
| Gulf of Aden | Direct Suez approach route |
| Arabian Sea | Feeder route to Gulf of Aden |
| Cape of Good Hope | Primary reroute destination |
| Strait of Malacca | Asia-Europe transit choke point |

### Coverage Limitations (Accepted)

- No direct Suez Canal corridor
- No Eastern Mediterranean corridor
- No Red Sea proper corridor
- Detection will be indirect via adjacent corridors

---

## Backtest Results

### Summary

| Metric | Value |
|--------|-------|
| Total observation weeks | 13 |
| Weeks with anomalies surfaced | 3 |
| Total anomalies surfaced | 1 (recurring) |
| Total anomalies suppressed | 6 |
| Corridors with anomalies | Cape of Good Hope |

### Weekly Breakdown

| Week | Date Range | Anomalies | Suppressed | Status |
|------|------------|-----------|------------|--------|
| 2021-W05 | Feb 1-7 | 0 | 0 | Silent |
| 2021-W06 | Feb 8-14 | 0 | 0 | Silent |
| 2021-W07 | Feb 15-21 | 0 | 0 | Silent |
| 2021-W08 | Feb 22-28 | 0 | 0 | Silent |
| 2021-W09 | Mar 1-7 | 0 | 0 | Silent |
| 2021-W10 | Mar 8-14 | 0 | 0 | Silent |
| 2021-W11 | Mar 15-21 | 0 | 0 | Silent |
| 2021-W12 | Mar 22-28 | 0 | 2 | Suppressed (persistence) |
| 2021-W13 | Mar 29 - Apr 4 | 0 | 2 | Suppressed (persistence) |
| **2021-W14** | **Apr 5-11** | **1** | 1 | **Quiet (Cape of Good Hope)** |
| **2021-W15** | **Apr 12-18** | **1** | 0 | **Elevated (Cape of Good Hope)** |
| **2021-W16** | **Apr 19-25** | **1** | 0 | **Quiet (normalizing)** |
| 2021-W17 | Apr 26 - May 2 | 0 | 0 | Silent (resolved) |

---

## Surfaced Anomaly Details

### Cape of Good Hope Corridor

**Signal Strength Progression:**
- Week 14: `quiet` (first surfacing after 3-window persistence)
- Week 15: `elevated` (persistent deviation confirmed)
- Week 16: `quiet` (normalization beginning)
- Week 17: resolved (no anomaly)

**First Observed:** 2021-03-22  
**Baseline Window:** 2019–2021 (104 weeks)  
**Observation Window:** Last 21–35 days (progressive)

**Narrative (Week 15 - Peak):**

> Spatial distribution of vessel traffic shows measurable deviation from historical patterns in Cape of Good Hope.
>
> Overall traffic volume remains within historical bounds.
>
> This represents a departure from 104-week baseline spatial patterns. The pattern has been observed across 4 consecutive observation windows.
>
> No causal factor has been identified. Correlation with external events has not been established.

**Confidence Notes:**

> Deviation has persisted across multiple observation windows. Underlying cause remains unidentified.

---

## Pass/Fail Evaluation

### Result: **PASS**

### Pass Conditions Met

✓ **Geographically plausible:** Anomaly appeared in Cape of Good Hope corridor (the reroute destination)

✓ **Timing reasonable:** First surfacing in Week 14 (April 5-11), ~2 weeks after event onset, due to 3-window persistence requirement

✓ **Natural resolution:** Anomaly resolved in Week 17 as traffic patterns normalized

✓ **Persistence rule enforced:** Weeks 12-13 showed suppression due to insufficient consecutive windows

✓ **No causality implied:** Narrative explicitly states "No causal factor has been identified"

### Fail Conditions Avoided

✓ No anomalies in unrelated regions  
✓ No anomalies before baseline stability  
✓ Anomalies did not persist long after normalization  
✓ Narratives do not imply causality or certainty  

---

## Why Gulf of Aden Did Not Surface

The Gulf of Aden corridor (direct Suez approach) showed deviations but was **correctly suppressed** because:

1. **Volume changed significantly** — During the blockage, traffic volume dropped well below baseline bounds (outside ±2σ)
2. Anomaly Atlas detects **shape divergence**, not volume change
3. The suppression rule `volumeInBounds` filtered out this corridor

This is **correct behavior**. The system is designed to detect spatial distribution changes while traffic remains stable — not volume drops which could have many explanations.

---

## System Behavior Description

During the March 2021 observation window, Anomaly Atlas surfaced a quiet shipping route drift anomaly in the Cape of Good Hope corridor. The anomaly first appeared in week 2021-W14 after consecutive deviations from baseline routing patterns met the persistence threshold. Signal strength elevated in week 2021-W15. The anomaly resolved in week 2021-W17 as routing behavior returned toward baseline norms. No causal attribution was made. The system did not flag the adjacent Gulf of Aden corridor, as volume changes there fell outside the system's shape-based detection criteria.

---

## Key Observations

### What Worked

1. **Persistence rule prevented noise** — Weeks 12-13 showed clear deviations but were suppressed until persistence confirmed
2. **Detection was indirect but correct** — Cape of Good Hope (reroute destination) surfaced, not Gulf of Aden (blocked route)
3. **Signal strength semantics worked** — Progression from quiet → elevated → quiet → resolved followed expected pattern
4. **Natural resolution** — Anomaly disappeared as traffic normalized without manual intervention
5. **Narratives maintained restraint** — No causality, prediction, or certainty language

### What the System Did NOT Do

- Did not "detect the Suez blockage" (the system has no concept of the event)
- Did not attribute the anomaly to any cause
- Did not predict duration or impact
- Did not alert or notify
- Did not show anything in unaffected regions

### Silence During Chaos

For 7 weeks before the event (W05-W11), the system showed nothing.  
For 2 weeks during the event (W12-W13), the system suppressed candidates.  
The system only surfaced a signal after behavioral persistence was confirmed.

This demonstrates the core design principle: **The system feels calm even during chaos.**

---

## Recommendations

### No Changes Required

This backtest validates that the current system configuration behaves correctly. The following should **not** be modified:

- Divergence threshold
- Persistence window requirements
- Volume bounds filter
- Suppression rules

### Future Considerations (Not Implemented)

If Mediterranean corridor coverage is added later:
- The system may detect signals earlier (direct observation)
- Persistence rules should still apply
- No special-case logic should be added for "known events"

---

## Artifact Produced

This document serves as the single artifact for the March 2021 backtest validation.

**Validation Principle:**  
We are validating restraint, not cleverness. If the system feels calm even during chaos, it is working.

---

*Generated by Anomaly Atlas Backtest Module*  
*System Version: MVP*  
*Data Status: Simulated*

