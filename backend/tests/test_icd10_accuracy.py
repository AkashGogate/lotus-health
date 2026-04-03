"""
ICD-10 Classification Accuracy Test Suite

Tests the deterministic regex-based condition detection pipeline
(detect_conditions) against a curated set of 25 symptom inputs.

Each test case maps a natural-language symptom description to:
  - expected condition key(s)   (the 46 internal keys)
  - expected ICD-10 code(s)     (via CONDITION_TO_ICD)

Run:  python -m tests.test_icd10_accuracy        (from backend/)
      pytest tests/test_icd10_accuracy.py -v
"""

import sys
from pathlib import Path

# Ensure the backend package is importable
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.services.voice_agent import detect_conditions
from app.data.comorbidity_loader import CONDITION_TO_ICD

# ── Test cases ──
# Each entry: (input_text, set_of_expected_condition_keys)
# Covers: clinical terms, colloquial descriptions, multi-condition inputs,
# abbreviations, symptom-only descriptions, and edge cases.

TEST_CASES: list[tuple[str, set[str]]] = [
    # --- 1. Direct clinical terms ---
    (
        "I have type 2 diabetes and hypertension",
        {"diabetes", "hypertension"},
    ),
    (
        "Diagnosed with COPD last year",
        {"asthma_copd"},
    ),
    (
        "I suffer from rheumatoid arthritis",
        {"arthritis"},
    ),
    (
        "My doctor says I have atrial fibrillation",
        {"arrhythmia"},
    ),
    (
        "I was told I have chronic kidney disease",
        {"ckd"},
    ),

    # --- 2. Colloquial / lay descriptions ---
    (
        "My back has been killing me for months",
        {"back_pain"},
    ),
    (
        "I can't breathe when I walk up stairs",
        {"asthma_copd"},
    ),
    (
        "My knees are shot, can barely walk",
        {"arthrosis"},
    ),
    (
        "I've been feeling really sad and hopeless lately",
        {"depression"},
    ),
    (
        "My sugar is through the roof",
        {"diabetes"},
    ),

    # --- 3. Abbreviations / medical shorthand ---
    (
        "Diagnosed with CHF and AFib",
        {"heart_failure", "arrhythmia"},
    ),
    (
        "High LDL and high BP",
        {"high_cholesterol", "hypertension"},
    ),
    (
        "BPH is causing me problems",
        {"prostatic_hyperplasia"},
    ),

    # --- 4. Multi-condition inputs ---
    (
        "I'm a 55 year old male smoker with high blood pressure, diabetes, and high cholesterol",
        {"tobacco_use", "hypertension", "diabetes", "high_cholesterol"},
    ),
    (
        "I have depression, anxiety, and insomnia",
        {"depression", "anxiety", "insomnia"},
    ),
    (
        "Dealing with acid reflux, gallstones, and hemorrhoids",
        {"gerd", "gallstones", "hemorrhoids"},
    ),

    # --- 5. Symptom-only descriptions (no disease name) ---
    (
        "Tingling and numbness in my feet",
        {"neuropathy"},
    ),
    (
        "My ears keep ringing and I'm losing my hearing",
        {"hearing_loss"},
    ),
    (
        "I've been having severe headaches with light sensitivity",
        {"migraine"},
    ),
    (
        "Heart is racing and skipping beats",
        {"arrhythmia"},
    ),

    # --- 6. Edge cases and tricky inputs ---
    (
        "I'm overweight with sleep apnea and my blood pressure is elevated",
        {"obesity", "insomnia", "hypertension"},
    ),
    (
        "Had a stroke two years ago, now on blood thinners",
        {"stroke"},
    ),
    (
        "Varicose veins in both legs and constant dizziness",
        {"varicosis", "dizziness"},
    ),
    (
        "Diagnosed with Parkinson's disease, hands won't stop shaking",
        {"parkinsons"},
    ),
    (
        "I have glaucoma and my vision is getting worse",
        {"vision_loss"},
    ),
]


def run_accuracy_test() -> None:
    """Run all test cases and print a detailed accuracy report."""

    total_cases = len(TEST_CASES)
    exact_matches = 0          # all expected conditions detected, no extras
    all_expected_found = 0     # all expected found (may have extras)
    total_expected = 0
    total_detected = 0
    total_true_positives = 0

    results: list[dict] = []

    for i, (text, expected) in enumerate(TEST_CASES, 1):
        detected = set(detect_conditions(text))

        # Map to ICD-10
        detected_icd = set()
        for cond in detected:
            detected_icd.update(CONDITION_TO_ICD.get(cond, []))
        expected_icd = set()
        for cond in expected:
            expected_icd.update(CONDITION_TO_ICD.get(cond, []))

        true_positives = expected & detected
        false_negatives = expected - detected
        false_positives = detected - expected

        total_expected += len(expected)
        total_detected += len(detected)
        total_true_positives += len(true_positives)

        is_exact = detected == expected
        if is_exact:
            exact_matches += 1
        if not false_negatives:
            all_expected_found += 1

        status = "PASS" if is_exact else ("PARTIAL" if true_positives else "FAIL")

        results.append({
            "idx": i,
            "text": text,
            "expected": expected,
            "detected": detected,
            "expected_icd": sorted(expected_icd),
            "detected_icd": sorted(detected_icd),
            "status": status,
            "false_negatives": false_negatives,
            "false_positives": false_positives,
        })

    # ── Print report ──
    print("=" * 80)
    print("  ICD-10 CLASSIFICATION ACCURACY REPORT")
    print("  Deterministic Regex Pipeline (detect_conditions)")
    print("=" * 80)

    for r in results:
        icon = {"PASS": "+", "PARTIAL": "~", "FAIL": "x"}[r["status"]]
        print(f"\n[{icon}] Case {r['idx']}: {r['status']}")
        print(f"    Input:    \"{r['text'][:80]}{'...' if len(r['text']) > 80 else ''}\"")
        print(f"    Expected: {sorted(r['expected'])}")
        print(f"    Detected: {sorted(r['detected'])}")
        if r["false_negatives"]:
            print(f"    MISSED:   {sorted(r['false_negatives'])}")
        if r["false_positives"]:
            print(f"    EXTRA:    {sorted(r['false_positives'])}")
        print(f"    ICD-10 expected: {r['expected_icd']}")
        print(f"    ICD-10 detected: {r['detected_icd']}")

    # ── Summary metrics ──
    precision = total_true_positives / total_detected if total_detected else 0
    recall = total_true_positives / total_expected if total_expected else 0
    f1 = 2 * precision * recall / (precision + recall) if (precision + recall) else 0

    print("\n" + "=" * 80)
    print("  SUMMARY")
    print("=" * 80)
    print(f"  Total test cases:           {total_cases}")
    print(f"  Exact matches (P+R=100%):   {exact_matches}/{total_cases}  ({exact_matches/total_cases*100:.1f}%)")
    print(f"  All expected found (R=100%): {all_expected_found}/{total_cases}  ({all_expected_found/total_cases*100:.1f}%)")
    print()
    print(f"  Condition-level metrics:")
    print(f"    True positives:  {total_true_positives}")
    print(f"    False negatives: {total_expected - total_true_positives}")
    print(f"    False positives: {total_detected - total_true_positives}")
    print()
    print(f"    Precision:  {precision:.1%}")
    print(f"    Recall:     {recall:.1%}")
    print(f"    F1 Score:   {f1:.1%}")
    print("=" * 80)


# ── pytest-compatible individual tests ──

def test_exact_match_rate():
    """At least 80% of cases should be exact matches."""
    exact = 0
    for text, expected in TEST_CASES:
        if set(detect_conditions(text)) == expected:
            exact += 1
    rate = exact / len(TEST_CASES)
    assert rate >= 0.80, f"Exact match rate {rate:.1%} is below 80% threshold"


def test_recall_above_90():
    """Condition-level recall should be at least 90%."""
    tp = 0
    total = 0
    for text, expected in TEST_CASES:
        detected = set(detect_conditions(text))
        tp += len(expected & detected)
        total += len(expected)
    recall = tp / total if total else 0
    assert recall >= 0.90, f"Recall {recall:.1%} is below 90% threshold"


def test_precision_above_85():
    """Condition-level precision should be at least 85%."""
    tp = 0
    total_det = 0
    for text, expected in TEST_CASES:
        detected = set(detect_conditions(text))
        tp += len(expected & detected)
        total_det += len(detected)
    precision = tp / total_det if total_det else 0
    assert precision >= 0.85, f"Precision {precision:.1%} is below 85% threshold"


if __name__ == "__main__":
    run_accuracy_test()
