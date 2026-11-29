import threading
import time
from typing import Any, Callable, Dict, Tuple


class TTLCache:
    """Thread-safe in-memory TTL cache for aggregate dashboard responses."""

    def __init__(self, ttl_seconds: int = 45):
        self.ttl_seconds = max(0, int(ttl_seconds))
        self._store: Dict[str, Tuple[float, Any]] = {}
        self._lock = threading.Lock()

    def get_or_set(self, key: str, loader: Callable[[], Any]) -> Any:
        if self.ttl_seconds <= 0:
            return loader()
        now = time.monotonic()
        with self._lock:
            entry = self._store.get(key)
            if entry is not None and entry[0] > now:
                return entry[1]
        val = loader()
        with self._lock:
            self._store[key] = (time.monotonic() + self.ttl_seconds, val)
        return val
