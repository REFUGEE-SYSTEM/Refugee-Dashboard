"""Unified cash disbursement metric definitions matching PBMS Monitoring & Final Report."""

from typing import Any, Dict, Iterable, List, Optional, Set

from .queries import suppress_count


def is_entitled_row(row: Dict[str, Any]) -> bool:
    """Return True if the disbursement row has a positive cash amount (> 0)."""
    return float(row.get("disbursement_quantity") or 0) > 0


def has_registered_account(row: Dict[str, Any]) -> bool:
    """Return True if a financial address was resolved for this disbursement row."""
    return bool(
        (row.get("bank_account_number") or "").strip()
        or (row.get("mobile_number") or "").strip()
        or (row.get("mapper_resolved_fa") or "").strip()
    )


def classify_cash_entitled_row(row: Dict[str, Any]) -> str:
    """Classify an entitled cash disbursement row into a mutually exclusive stage.

    Zero-amount rows return 'NOT_ENTITLED' and must never count as sent,
    pending, reconciled, or successful.
    """
    if not is_entitled_row(row):
        return "NOT_ENTITLED"

    cancel_status = (row.get("cancellation_status") or "").strip().upper()
    has_recon = bool(row.get("has_recon"))
    reversal_found = bool(row.get("reversal_found"))

    if cancel_status == "CANCELLED" or (has_recon and reversal_found):
        return "REVERSED_OR_FAILED"
    if has_recon and not reversal_found:
        return "PAID_CONFIRMED"
    if has_registered_account(row):
        dispatch_status = (row.get("sponsor_bank_dispatch_status") or "").strip().upper()
        if dispatch_status == "PROCESSED":
            return "SENT_WAITING"
        return "READY_TO_SEND"
    return "NO_ACCOUNT"


def compute_cash_bridge_metrics(
    disb_rows: Iterable[Dict[str, Any]],
    spar_active_ids: Optional[Set[str]] = None,
    min_cell_size: int = 0,
) -> Dict[str, Any]:
    """Compute Stage 1 cash KPIs, stage breakdown, and SPAR metrics from disbursement rows."""
    rows = list(disb_rows)
    on_list = len(rows)
    entitled_rows = [r for r in rows if is_entitled_row(r)]
    entitled = len(entitled_rows)

    counts = {
        "PAID_CONFIRMED": 0,
        "SENT_WAITING": 0,
        "READY_TO_SEND": 0,
        "NO_ACCOUNT": 0,
        "REVERSED_OR_FAILED": 0,
    }
    amounts = {k: 0.0 for k in counts}
    with_account = 0
    payments_sent = 0
    entitled_beneficiaries: Set[str] = set()

    for r in entitled_rows:
        stage = classify_cash_entitled_row(r)
        qty = float(r.get("disbursement_quantity") or 0)
        counts[stage] += 1
        amounts[stage] += qty
        if has_registered_account(r):
            with_account += 1
        if stage in ("PAID_CONFIRMED", "SENT_WAITING") or (
            stage == "REVERSED_OR_FAILED" and bool(r.get("has_recon"))
        ):
            payments_sent += 1
        rid = (r.get("beneficiary_id") or "").strip()
        if rid:
            entitled_beneficiaries.add(rid)

    paid_confirmed = counts["PAID_CONFIRMED"]
    total_paid_ugx = round(amounts["PAID_CONFIRMED"], 2)
    not_paid = max(0, entitled - paid_confirmed)
    no_account = counts["NO_ACCOUNT"]
    reversed_or_failed = counts["REVERSED_OR_FAILED"]
    rev_rate = round(100.0 * reversed_or_failed / entitled, 1) if entitled > 0 else 0.0
    res_pct = round(100.0 * with_account / entitled, 1) if entitled > 0 else 0.0

    active_set = spar_active_ids or set()
    mapped_beneficiaries = len(entitled_beneficiaries & active_set)
    cov_pct = (
        round(100.0 * mapped_beneficiaries / len(entitled_beneficiaries), 1)
        if entitled_beneficiaries
        else 0.0
    )

    stages_summary = [
        {
            "key": "paid_confirmed",
            "label": "Paid and confirmed by bank",
            "count": paid_confirmed,
            "amount_ugx": round(amounts["PAID_CONFIRMED"], 2),
        },
        {
            "key": "sent_waiting",
            "label": "Sent, waiting for bank statement",
            "count": counts["SENT_WAITING"],
            "amount_ugx": round(amounts["SENT_WAITING"], 2),
        },
        {
            "key": "ready_to_send",
            "label": "Pending (has bank account)",
            "count": counts["READY_TO_SEND"],
            "amount_ugx": round(amounts["READY_TO_SEND"], 2),
        },
        {
            "key": "no_account",
            "label": "Not paid: no registered bank account",
            "count": no_account,
            "amount_ugx": round(amounts["NO_ACCOUNT"], 2),
        },
        {
            "key": "reversed_or_failed",
            "label": "Reversed or failed",
            "count": reversed_or_failed,
            "amount_ugx": round(amounts["REVERSED_OR_FAILED"], 2),
        },
    ]

    return {
        "on_list": suppress_count(on_list, min_cell_size),
        "entitled": suppress_count(entitled, min_cell_size),
        "with_account": suppress_count(with_account, min_cell_size),
        "payments_sent": suppress_count(payments_sent, min_cell_size),
        "paid_confirmed": suppress_count(paid_confirmed, min_cell_size),
        "total_paid_ugx": {"value": total_paid_ugx, "suppressed": False},
        "not_paid": suppress_count(not_paid, min_cell_size),
        "no_account": suppress_count(no_account, min_cell_size),
        "reversed_or_failed": suppress_count(reversed_or_failed, min_cell_size),
        "reversal_or_failure_rate": {"value": rev_rate, "suppressed": False},
        "resolution_success_pct": {"value": res_pct, "suppressed": False},
        "entitled_beneficiaries": suppress_count(len(entitled_beneficiaries), min_cell_size),
        "mapped_beneficiaries": suppress_count(mapped_beneficiaries, min_cell_size),
        "mapping_coverage_pct": {"value": cov_pct, "suppressed": False},
        "stages": [
            {
                "key": s["key"],
                "label": s["label"],
                **suppress_count(s["count"], min_cell_size),
                "total_amount": s["amount_ugx"],
            }
            for s in stages_summary
        ],
    }
