import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    ro_user: str = os.environ.get("DASHBOARD_RO_USER", "dashboard_ro")
    ro_password: str = os.environ.get("DASHBOARD_RO_PASSWORD", "")
    db_host: str = os.environ.get("DASHBOARD_DB_HOST", "host.docker.internal")
    registry_port: int = int(os.environ.get("REGISTRY_DB_PORT", "5535"))
    registry_db: str = os.environ.get("REGISTRY_DB_NAME", "refugee_registry_db")
    pbms_port: int = int(os.environ.get("PBMS_DB_PORT", "5635"))
    pbms_db: str = os.environ.get("PBMS_DB_NAME", "pbmsdb")
    bgtask_db: str = os.environ.get("BGTASK_DB_NAME", "bgtaskdb")
    spar_port: int = int(os.environ.get("SPAR_DB_PORT", "5735"))
    spar_db: str = os.environ.get("SPAR_DB_NAME", "spardb")
    bridge_port: int = int(os.environ.get("BRIDGE_DB_PORT", "5736"))
    bridge_db: str = os.environ.get("BRIDGE_DB_NAME", "g2pbridgedb")
    examplebank_db: str = os.environ.get("EXAMPLEBANK_DB_NAME", "examplebankdb")
    cache_ttl_seconds: int = int(os.environ.get("CACHE_TTL_SECONDS", "45"))
    small_count_threshold: int = int(
        os.environ.get("SMALL_COUNT_THRESHOLD", os.environ.get("MIN_CELL_SIZE", "0"))
    )
    beneficiary_list_enabled: bool = (
        os.environ.get("BENEFICIARY_LIST_ENABLED", "true").strip().lower()
        not in ("false", "0", "no")
    )

    @property
    def min_cell_size(self) -> int:
        return self.small_count_threshold


def get_settings() -> Settings:
    return Settings()
