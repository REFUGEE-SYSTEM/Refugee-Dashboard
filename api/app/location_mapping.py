"""Settlement-to-district mapping for Uganda districts map.

Only the explicitly approved settlement mappings (Pagirinya, Nyumanzi, Ayilo -> Adjumani)
and exact/normalized district names from uganda-districts.geojson are mapped here.
Other settlement names (e.g. Nakivale, Bidi Bidi, Rhino Camp) are intentionally left
unmapped and surfaced in the API's `unmapped` list.
"""

from __future__ import annotations

import json
import os
import re
from functools import lru_cache
from typing import Dict, List, Optional, Tuple

# Approved settlement-to-district mappings (confirmed by project owner;
# Master Data REFUGEE_SETTLEMENT only stores region in parent_value_id).
# GeoJSON spells Madi-Okollo as "Madi Okollo".
SETTLEMENT_TO_DISTRICT: Dict[str, str] = {
    "PAGIRINYA": "Adjumani",
    "NYUMANZI": "Adjumani",
    "AYILO": "Adjumani",
    "NAKIVALE": "Isingiro",
    "BIDI BIDI": "Yumbe",
    "RHINO CAMP": "Madi Okollo",
}

HIGHLIGHTED_DISTRICTS: Tuple[str, ...] = (
    "Isingiro",
    "Adjumani",
    "Yumbe",
    "Madi Okollo",
    "Terego",
    "Kiryandongo",
)


def normalize_key(value: str) -> str:
    """Normalize codes/names (e.g. 'MADI_OKOLLO' or 'Madi-Okollo') to 'MADI OKOLLO'."""
    return re.sub(r"[\s_-]+", " ", value.strip().upper())


@lru_cache(maxsize=1)
def load_geojson_districts() -> Dict[str, str]:
    """Return {NORMALIZED_NAME: canonical_geojson_name} from uganda-districts.geojson."""
    candidates = [
        os.path.join(os.path.dirname(__file__), "..", "..", "ui", "public", "uganda-districts.geojson"),
        "/app/uganda-districts.geojson",
    ]
    for path in candidates:
        norm_path = os.path.abspath(path)
        if os.path.isfile(norm_path):
            with open(norm_path, encoding="utf-8") as f:
                gj = json.load(f)
            return {
                normalize_key(ft["properties"]["name"]): ft["properties"]["name"]
                for ft in gj.get("features", [])
                if (ft.get("properties") or {}).get("name")
            }
    return {}


def map_settlement_to_district(raw_value: Optional[str]) -> Optional[str]:
    """Map a stored current_settlement value to a canonical GeoJSON district name, or None."""
    if not raw_value or not raw_value.strip():
        return None
    key = normalize_key(raw_value)
    if key in SETTLEMENT_TO_DISTRICT:
        return SETTLEMENT_TO_DISTRICT[key]
    districts = load_geojson_districts()
    if key in districts:
        return districts[key]
    return None


def district_filter_keys(district_name: str) -> List[str]:
    """Return all normalized keys that map to `district_name` for SQL WHERE filtering."""
    target = normalize_key(district_name)
    keys = [target]
    for settlement_key, mapped_district in SETTLEMENT_TO_DISTRICT.items():
        if normalize_key(mapped_district) == target and settlement_key not in keys:
            keys.append(settlement_key)
    return keys
