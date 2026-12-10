"""Unified cash and in-kind disbursement metric definitions matching PBMS Monitoring & Final Report."""

import re
from datetime import datetime
from typing import Any, Dict, Iterable, List, Optional, Set

from .queries import suppress_count

_MONTHS_SHORT = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")


def humanize_code(val: Optional[str], fallback: str = "Not recorded") -> str:
    """Replace underscores with spaces cleanly without returning raw technical tokens."""
    s = re.sub(r"_+", " ", (val or "").strip()).strip()
    return s if s else fallback


def format_ist_datetime(dt_val: Any) -> str:
    """Format a UTC datetime or ISO string in IST (D MMM YYYY, HH:MM IST)."""
    if not dt_val:
        return "Not available"
    if isinstance(dt_val, str):
        try:
            dt_val = datetime.fromisoformat(dt_val.replace("Z", "+00:00"))
        except ValueError:
            return dt_val
    if isinstance(dt_val, datetime):
        from datetime import timedelta, timezone

        if dt_val.tzinfo is None:
            dt_val = dt_val.replace(tzinfo=timezone.utc)
        ist = dt_val.astimezone(timezone(timedelta(hours=5, minutes=30)))
        return f"{ist.day} {_MONTHS_SHORT[ist.month - 1]} {ist.year}, {ist.strftime('%H:%M')} IST"
    return str(dt_val)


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


def compute_cash_cycles_and_attention(
    disb_rows: Iterable[Dict[str, Any]],
    env_rows: Optional[Iterable[Dict[str, Any]]] = None,
    min_cell_size: int = 0,
) -> Dict[str, Any]:
    """Compute per-cycle cash summary rows and plain-English Needs attention items."""
    by_cycle: Dict[tuple, List[Dict[str, Any]]] = {}
    for r in disb_rows:
        prog = r.get("programme") or "Cash programme"
        cyc = r.get("cycle_name") or "Cycle"
        by_cycle.setdefault((prog, cyc), []).append(r)

    cycles: List[Dict[str, Any]] = []
    tot_no_acct = 0
    tot_sent_waiting = 0
    tot_ready = 0
    tot_rev = 0

    for (prog, cyc), c_rows in sorted(by_cycle.items(), key=lambda x: (x[0][0], x[0][1])):
        m = compute_cash_bridge_metrics(c_rows, min_cell_size=min_cell_size)
        ent = int(m["entitled"]["value"] or 0)
        paid = int(m["paid_confirmed"]["value"] or 0)
        not_paid = int(m["not_paid"]["value"] or 0)
        no_acct = int(m["no_account"]["value"] or 0)
        rev = int(m["reversed_or_failed"]["value"] or 0)
        stage_map = {s["key"]: int(s["value"] or 0) for s in m["stages"]}
        sent_w = stage_map.get("sent_waiting", 0)
        ready = stage_map.get("ready_to_send", 0)

        tot_no_acct += no_acct
        tot_sent_waiting += sent_w
        tot_ready += ready
        tot_rev += rev

        if ent == 0:
            status_text = "No one entitled"
        elif paid == ent:
            status_text = "All paid"
        else:
            parts = []
            if paid > 0:
                parts.append(f"{paid} paid")
            if no_acct > 0:
                parts.append(f"{no_acct} no bank account")
            if sent_w > 0:
                parts.append(f"{sent_w} waiting for bank")
            if ready > 0:
                parts.append(f"{ready} not yet sent")
            if rev > 0:
                parts.append(f"{rev} reversed or failed")
            status_text = " · ".join(parts) if parts else f"{not_paid} not paid"

        not_paid_ugx = round(
            sum(
                float(r.get("disbursement_quantity") or 0)
                for r in c_rows
                if is_entitled_row(r) and classify_cash_entitled_row(r) != "PAID_CONFIRMED"
            ),
            2,
        )

        cycles.append(
            {
                "programme": prog,
                "cycle_name": cyc,
                "on_list": m["on_list"],
                "entitled": m["entitled"],
                "paid": m["paid_confirmed"],
                "not_paid": m["not_paid"],
                "paid_ugx": m["total_paid_ugx"]["value"],
                "unpaid_ugx": not_paid_ugx,
                "status": status_text,
            }
        )

    attention: List[Dict[str, str]] = []
    if tot_no_acct > 0:
        attention.append(
            {
                "severity": "warn",
                "text": f"{tot_no_acct} entitled people not paid: no registered bank account",
            }
        )
    if tot_sent_waiting > 0:
        attention.append(
            {
                "severity": "info",
                "text": f"{tot_sent_waiting} payments sent and waiting for bank statement",
            }
        )
    if tot_ready > 0:
        attention.append(
            {
                "severity": "warn",
                "text": f"{tot_ready} entitled people have a bank account but payment is not yet sent",
            }
        )
    if tot_rev > 0:
        attention.append(
            {
                "severity": "danger",
                "text": f"{tot_rev} payments reversed or cancelled",
            }
        )

    for e in env_rows or []:
        fa = (e.get("funds_available") or "").upper()
        fb = (e.get("funds_blocked") or "").upper()
        cyc_lbl = e.get("cycle_name") or "Cycle"
        if fa and fa != "FUNDS_AVAILABLE":
            attention.append({"severity": "warn", "text": f"Funds check pending or failed for {cyc_lbl}"})
        elif fb and fb != "FUNDS_BLOCK_SUCCESS":
            attention.append({"severity": "warn", "text": f"Funds reservation pending for {cyc_lbl}"})

    return {
        "cycles": cycles,
        "attention_items": attention,
    }


def compute_inkind_bridge_metrics(
    env_rows: Iterable[Dict[str, Any]],
    disb_rows: Iterable[Dict[str, Any]],
    geo_rows: Iterable[Dict[str, Any]],
    notif_count: int = 0,
    min_cell_size: int = 0,
    delivery_rows: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    """Compute Stage 4 in-kind KPIs, funnel, warehouse/agency/location/cycle breakdowns, and attention items."""
    envs = list(env_rows)
    disbs = list(disb_rows)
    geos = list(geo_rows)

    on_list = len(disbs)
    entitled_disbs = [d for d in disbs if float(d.get("disbursement_quantity") or 0) > 0]
    entitled_people = len(entitled_disbs)
    kits_declared = int(round(sum(float(d.get("disbursement_quantity") or 0) for d in entitled_disbs)))
    if kits_declared == 0 and envs:
        kits_declared = int(round(sum(float(e.get("total_disbursement_quantity") or 0) for e in envs)))

    wh_agg: Dict[str, Dict[str, Any]] = {}
    ag_agg: Dict[str, Dict[str, Any]] = {}
    loc_agg: Dict[str, Dict[str, Any]] = {}
    geo_by_env: Dict[str, List[Dict[str, Any]]] = {}
    loc_wh_links: Dict[tuple, int] = {}
    wh_ag_links: Dict[tuple, int] = {}
    sankey_nodes_map: Dict[str, Dict[str, str]] = {}

    kits_assigned_wh = 0
    kits_assigned_ag = 0
    kits_loc_matched = 0
    missing_wh_geos = 0
    missing_ag_geos = 0

    for g in geos:
        eid = str(g.get("disbursement_envelope_id") or "")
        geo_by_env.setdefault(eid, []).append(g)
        qty = int(round(float(g.get("total_quantity") or 0)))
        loc_raw = g.get("administrative_zone_mnemonic_small") or g.get("administrative_zone_mnemonic_large") or ""
        loc_lbl = humanize_code(loc_raw, "Unknown location")
        if loc_raw:
            kits_loc_matched += qty
        l_cur = loc_agg.setdefault(loc_lbl, {"label": loc_lbl, "kits": 0})
        l_cur["kits"] += qty

        wh_raw = (g.get("warehouse_mnemonic") or "").strip()
        wh_lbl = humanize_code(wh_raw) if wh_raw else ""
        if wh_raw:
            kits_assigned_wh += qty
            w_cur = wh_agg.setdefault(wh_lbl, {"label": wh_lbl, "kits": 0})
            w_cur["kits"] += qty
        elif qty > 0:
            missing_wh_geos += 1

        ag_raw = (g.get("agency_mnemonic") or "").strip()
        ag_lbl = humanize_code(ag_raw) if ag_raw else ""
        if ag_raw:
            kits_assigned_ag += qty
            a_cur = ag_agg.setdefault(ag_lbl, {"label": ag_lbl, "kits": 0})
            a_cur["kits"] += qty
        elif qty > 0:
            missing_ag_geos += 1

        if qty > 0 and wh_lbl:
            loc_node = f"Location: {loc_lbl}"
            wh_node = f"Warehouse: {wh_lbl}"
            sankey_nodes_map.setdefault(loc_node, {"name": loc_node, "display": loc_lbl, "tier": "location"})
            sankey_nodes_map.setdefault(wh_node, {"name": wh_node, "display": wh_lbl, "tier": "warehouse"})
            loc_wh_links[(loc_node, wh_node)] = loc_wh_links.get((loc_node, wh_node), 0) + qty
            if ag_lbl:
                ag_node = f"Agency: {ag_lbl}"
                sankey_nodes_map.setdefault(ag_node, {"name": ag_node, "display": ag_lbl, "tier": "agency"})
                wh_ag_links[(wh_node, ag_node)] = wh_ag_links.get((wh_node, ag_node), 0) + qty

    not_assigned_yet = max(0, kits_declared - kits_assigned_wh)

    # Per-cycle aggregation
    disb_by_env: Dict[str, List[Dict[str, Any]]] = {}
    for d in disbs:
        disb_by_env.setdefault(str(d.get("disbursement_envelope_id") or ""), []).append(d)

    delivery_by_env: Optional[Dict[str, Dict[str, Any]]] = None
    if delivery_rows is not None:
        delivery_by_env = {str(r.get("disbursement_envelope_id") or ""): r for r in delivery_rows}

    cycle_agg: Dict[tuple, Dict[str, Any]] = {}
    no_loc_cycles: List[str] = []
    total_confirmed_kits = 0
    for e in envs:
        eid = str(e.get("id") or "")
        prog = e.get("benefit_program_mnemonic") or "In-kind programme"
        cyc = e.get("cycle_code_mnemonic") or "Cycle"
        e_disbs = disb_by_env.get(eid, [])
        e_entitled = [d for d in e_disbs if float(d.get("disbursement_quantity") or 0) > 0]
        e_kits = int(round(sum(float(d.get("disbursement_quantity") or 0) for d in e_entitled)))
        if e_kits == 0:
            e_kits = int(round(float(e.get("total_disbursement_quantity") or 0)))
        e_geos = geo_by_env.get(eid, [])
        e_assigned = int(round(sum(float(g.get("total_quantity") or 0) for g in e_geos if (g.get("warehouse_mnemonic") or "").strip())))
        if e_kits > 0 and not e_geos:
            no_loc_cycles.append(cyc)

        e_confirmed = 0
        e_pod_ts = None
        if delivery_by_env is not None:
            drow = delivery_by_env.get(eid) or {}
            e_confirmed = int(drow.get("kits_confirmed") or 0)
            e_pod_ts = drow.get("last_confirmed_at")
            total_confirmed_kits += e_confirmed

        cur = cycle_agg.setdefault(
            (prog, cyc),
            {
                "programme": prog,
                "cycle_name": cyc,
                "on_list": 0,
                "entitled": 0,
                "assigned": 0,
                "confirmed": 0,
                "last_ts": e.get("updated_at") or e.get("created_at"),
            },
        )
        cur["on_list"] += len(e_disbs) or int(e.get("number_of_disbursements") or 0)
        cur["entitled"] += len(e_entitled) or e_kits
        cur["assigned"] += e_assigned
        cur["confirmed"] += e_confirmed
        for cand_ts in (e.get("updated_at") or e.get("created_at"), e_pod_ts):
            if cand_ts and (not cur["last_ts"] or str(cand_ts) > str(cur["last_ts"])):
                cur["last_ts"] = cand_ts

    cycles: List[Dict[str, Any]] = []
    for (_prog, _cyc), c in sorted(cycle_agg.items(), key=lambda x: (x[0][0], x[0][1])):
        ent = c["entitled"]
        asg = c["assigned"]
        conf = c["confirmed"]
        if ent == 0:
            st = "No one entitled"
        elif delivery_by_env is not None and conf >= ent:
            st = "All deliveries confirmed"
        elif delivery_by_env is not None and conf > 0:
            st = f"{conf} of {ent} deliveries confirmed"
        elif asg >= ent:
            st = "Assigned to warehouses; awaiting delivery confirmation"
        elif asg > 0:
            st = f"{asg} of {ent} assigned"
        else:
            st = "Waiting for warehouse assignment"
        cycles.append(
            {
                "programme": c["programme"],
                "cycle_name": c["cycle_name"],
                "on_list": suppress_count(c["on_list"], min_cell_size),
                "entitled": suppress_count(ent, min_cell_size),
                "assigned": suppress_count(asg, min_cell_size),
                "delivered": f"{conf} of {ent}" if delivery_by_env is not None else "Not available",
                "last_update_ist": format_ist_datetime(c["last_ts"]),
                "status": st,
            }
        )

    attention: List[Dict[str, str]] = []
    if no_loc_cycles:
        attention.append({"severity": "warn", "text": f"No location match yet for {', '.join(no_loc_cycles)}"})
    if missing_wh_geos > 0:
        attention.append({"severity": "warn", "text": f"{missing_wh_geos} locations have no warehouse assigned"})
    if missing_ag_geos > 0:
        attention.append({"severity": "warn", "text": f"{missing_ag_geos} locations have no agency assigned"})

    not_assigned_reason = (
        "All entitled kits assigned to warehouses"
        if not_assigned_yet == 0
        else "Waiting for location or warehouse assignment"
    )

    if delivery_by_env is not None:
        pct_confirmed = round((total_confirmed_kits / kits_declared) * 100.0, 1) if kits_declared > 0 else 0.0
        deliveries_kpi = suppress_count(total_confirmed_kits, min_cell_size)
        deliveries_note = f"of {kits_declared} kits ({pct_confirmed:.1f}%)"
        funnel_delivered = {
            "key": "delivered",
            "label": "Delivered",
            "value": total_confirmed_kits,
            "note": f"{total_confirmed_kits} of {kits_declared} kits ({pct_confirmed:.1f}%)",
        }
    else:
        deliveries_kpi = None
        deliveries_note = "Not available: no delivery confirmation feed yet"
        funnel_delivered = {
            "key": "delivered",
            "label": "Delivered",
            "value": None,
            "note": "Not available: no delivery confirmation feed yet",
        }

    return {
        "kpis": {
            "kits_declared": suppress_count(kits_declared, min_cell_size),
            "entitled_people": suppress_count(entitled_people, min_cell_size),
            "on_list": suppress_count(on_list, min_cell_size),
            "kits_assigned_warehouse": suppress_count(kits_assigned_wh, min_cell_size),
            "locations_identified": suppress_count(len(loc_agg), min_cell_size),
            "warehouses_used": suppress_count(len(wh_agg), min_cell_size),
            "agencies_used": suppress_count(len(ag_agg), min_cell_size),
            "deliveries_confirmed": deliveries_kpi,
            "deliveries_note": deliveries_note,
            "not_assigned_yet": suppress_count(not_assigned_yet, min_cell_size),
            "not_assigned_reason": not_assigned_reason,
            "partner_messages_count": suppress_count(notif_count, min_cell_size),
            "partner_messages_note": "Switched off in this demo" if notif_count == 0 else f"{notif_count} messages sent",
        },
        "funnel": [
            {"key": "entitled", "label": "Entitled", "value": kits_declared},
            {"key": "location", "label": "Location identified", "value": kits_loc_matched},
            {"key": "warehouse", "label": "Warehouse assigned", "value": kits_assigned_wh},
            {"key": "agency", "label": "Agency assigned", "value": kits_assigned_ag},
            funnel_delivered,
        ],
        "by_warehouse": sorted(wh_agg.values(), key=lambda x: (-x["kits"], x["label"])),
        "by_agency": sorted(ag_agg.values(), key=lambda x: (-x["kits"], x["label"])),
        "by_location": sorted(loc_agg.values(), key=lambda x: (-x["kits"], x["label"])),
        "sankey_nodes": list(sankey_nodes_map.values()),
        "sankey_links": [
            {"source": s, "target": t, "value": v}
            for (s, t), v in sorted({**loc_wh_links, **wh_ag_links}.items())
        ],
        "cycles": cycles,
        "attention_items": attention,
    }
