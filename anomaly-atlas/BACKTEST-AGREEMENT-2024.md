# Multi-Signal Agreement Backtest

## Summary

**Backtest Status: PASS** ✓

This backtest validates that the multi-signal agreement detection feature behaves correctly—detecting agreements where appropriate while preserving core invariants.

---

## System Freeze Verification ✓

Before running this backtest, the following were confirmed unchanged:

| Component | Status |
|-----------|--------|
| Anomaly thresholds | FROZEN |
| Suppression rules | FROZEN |
| Persistence rules | FROZEN |
| Agreement time window (14 days) | FROZEN |
| Regional compatibility mappings | FROZEN |
| UI behavior | FROZEN |

---

## Core Principle

**Agreement increases confidence, not volume.**

If agreement changes what the user sees, this implementation has failed.

Agreement is:
- **Context**, not a signal
- Applied **after** detection and suppression
- **Never** creates new anomalies
- **Never** elevates severity
- **Only** adds confidence notes

---

## Scenario Results

### ✓ PASS: Suez (Mar 2021) + LA Port (Sep 2021)

| Field | Value |
|-------|-------|
| Expected | No agreement |
| Actual | No agreement |
| Reason | Temporally distant (~6 months apart) |
| Anomaly count | 2 → 2 |
| Signal strength preserved | ✓ |

The Suez Canal blockage (March 2021) and LA port congestion (September 2021) are unrelated events separated by ~6 months. The system correctly identified that these should not be in agreement.

---

### ✓ PASS: Strait of Malacca + Singapore Port

| Field | Value |
|-------|-------|
| Expected | Agreement |
| Actual | Agreement |
| Reason | Temporally aligned (5 days) and regionally related |
| Anomaly count | 2 → 2 |
| Confidence notes modified | ✓ |
| Signal strength preserved | ✓ |

Route drift in the Strait of Malacca corridor and port dwell anomaly in Singapore occurred within 5 days and are geographically proximate. The system correctly detected agreement and added confidence notes.

**Confidence note added:**
> "This deviation coincides with a contemporaneous shipping anomaly of a different type in a related region."

---

### ✓ PASS: English Channel + Rotterdam Port

| Field | Value |
|-------|-------|
| Expected | Agreement |
| Actual | Agreement |
| Reason | Temporally aligned (7 days) and regionally related |
| Anomaly count | 2 → 2 |
| Confidence notes modified | ✓ |
| Signal strength preserved | ✓ |

English Channel corridor and Port of Rotterdam are in related regions (North Sea). The system correctly detected agreement.

---

### ✓ PASS: Gulf of Aden + Singapore Port (same time)

| Field | Value |
|-------|-------|
| Expected | No agreement |
| Actual | No agreement |
| Reason | Same time but geographically unrelated |
| Anomaly count | 2 → 2 |
| Signal strength preserved | ✓ |

Even though both anomalies appeared at the same time, the Gulf of Aden and Singapore are geographically unrelated. The system correctly remained silent.

---

### ✓ PASS: North Pacific + Los Angeles Port

| Field | Value |
|-------|-------|
| Expected | Agreement |
| Actual | Agreement |
| Reason | Temporally aligned (5 days) and regionally related |
| Anomaly count | 2 → 2 |
| Confidence notes modified | ✓ |
| Signal strength preserved | ✓ |

North Pacific corridor and Port of Los Angeles are in related regions (Pacific Coast). The system correctly detected agreement.

---

### ✓ PASS: Boundary - Exactly 14 days apart

| Field | Value |
|-------|-------|
| Expected | Agreement |
| Actual | Agreement |
| Reason | Exactly 14 days - within window |
| Anomaly count | 2 → 2 |
| Confidence notes modified | ✓ |
| Signal strength preserved | ✓ |

Anomalies separated by exactly 14 days (the configured window) are correctly detected as agreement.

---

### ✓ PASS: Boundary - 15 days apart

| Field | Value |
|-------|-------|
| Expected | No agreement |
| Actual | No agreement |
| Reason | 15 days - outside 14 day window |
| Anomaly count | 2 → 2 |
| Signal strength preserved | ✓ |

Anomalies separated by 15 days (just outside the configured window) are correctly not detected as agreement.

---

### ✓ PASS: Empty inputs (no anomalies)

| Field | Value |
|-------|-------|
| Expected | No agreement |
| Actual | No agreement |
| Reason | No anomalies to compare |
| Anomaly count | 0 → 0 |

The system correctly handles empty inputs with no errors.

---

### ✓ PASS: Single route drift (no port dwell)

| Field | Value |
|-------|-------|
| Expected | No agreement |
| Actual | No agreement |
| Reason | Agreement requires both types |
| Anomaly count | 1 → 1 |
| Signal strength preserved | ✓ |

A single route drift anomaly with no port dwell anomaly correctly produces no agreement.

---

## Invariant Checks

| Invariant | Status |
|-----------|--------|
| No new anomalies created | ✓ PASS |
| Signal strengths preserved | ✓ PASS |
| Only confidence notes modified | ✓ PASS |
| Deterministic results | ✓ PASS |

All core invariants hold:

1. **No new anomalies created**: Agreement detection never creates new markers on the map.
2. **Signal strengths preserved**: `quiet` stays `quiet`, `elevated` stays `elevated`.
3. **Only confidence notes modified**: No other fields are changed.
4. **Deterministic**: Same inputs always produce same outputs.

---

## Pass/Fail Summary

| Metric | Value |
|--------|-------|
| Total scenarios | 9 |
| Passed | 9 |
| Failed | 0 |
| Pass rate | 100% |

---

## Behavior Description

During all test scenarios, the multi-signal agreement detection system operated as designed:

> When route drift and port dwell anomalies appeared in related regions within a 14-day window, the system annotated both with confidence notes indicating contemporaneous deviation. No new anomalies were created. No signal strengths were modified. The agreement note simply stated factual co-occurrence without implying causality.

This behavior demonstrates that:

1. **Agreement is context, not amplification** — The system notes when signals coincide but does not escalate or merge them.

2. **False negatives are acceptable** — The system remained silent for geographically unrelated anomalies even when temporally aligned.

3. **Boundaries are strict** — The 14-day window is enforced exactly, with day 15 falling outside.

4. **Silence is a valid output** — Empty inputs and single-type inputs produce no agreement.

---

## Files Created

| File | Purpose |
|------|---------|
| `src/app/core/backtest/agreement-backtest-config.ts` | Test scenario definitions |
| `src/app/core/backtest/execute-agreement-backtest.ts` | Backtest execution logic |
| `BACKTEST-AGREEMENT-2024.md` | This results document |

---

## Key Validation

The multi-signal agreement feature successfully:

- ✓ Detects temporally and regionally aligned anomalies
- ✓ Remains silent when signals don't align
- ✓ Never creates new anomalies
- ✓ Never changes signal strength
- ✓ Only modifies confidence notes
- ✓ Produces deterministic results
- ✓ Uses neutral language without causality claims

**Final Assessment**: The system is ready for operational use.

