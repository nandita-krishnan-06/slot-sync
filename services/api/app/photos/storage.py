"""A small client for the private profile photo bucket in Supabase Storage
(Task 033 decisions D1 and D4).

Only the API talks to the bucket. The bucket has no policies for `anon` or
`authenticated`, so browsers cannot list, read or write it; they only ever
receive a signed URL for one object, issued after the privacy check.

The secret key is sent in the `apikey` header, as Supabase asks for its new
`sb_secret_...` keys. A legacy service_role key is a JWT and is also sent as
a bearer token, which Storage needs for those keys.
"""

import threading
import time
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from urllib.parse import quote

import httpx

from app.core.config import Settings

SIGNED_URL_SECONDS = 3600
# A cached signed URL is reused while it has at least this long to live, so
# a URL handed to a browser always works for half an hour or more, and the
# browser can cache the image under one stable URL.
REUSE_MARGIN_SECONDS = 1800
TIMEOUT = httpx.Timeout(10.0)


class StorageUnavailable(RuntimeError):
    """Storage is not configured or did not answer as expected. The message
    never contains a key."""


def _quoted(path: str) -> str:
    return "/".join(quote(part, safe="") for part in path.split("/"))


class PhotoStorage:
    def __init__(
        self,
        base_url: str,
        secret_key: str,
        bucket: str,
        transport: httpx.BaseTransport | None = None,
        clock: Callable[[], float] = time.monotonic,
    ):
        self.base_url = base_url.rstrip("/")
        self.bucket = bucket
        headers = {"apikey": secret_key}
        if secret_key.startswith("eyJ"):  # a legacy service_role JWT
            headers["Authorization"] = f"Bearer {secret_key}"
        self._client = httpx.Client(
            base_url=f"{self.base_url}/storage/v1",
            headers=headers,
            timeout=TIMEOUT,
            transport=transport,
        )
        self._clock = clock
        self._signed: dict[str, tuple[str, float]] = {}
        self._lock = threading.Lock()

    def _check(self, response: httpx.Response, action: str) -> httpx.Response:
        if response.is_success:
            return response
        raise StorageUnavailable(f"storage {action} failed with {response.status_code}")

    def _send(self, action: str, method: str, url: str, **kwargs) -> httpx.Response:
        try:
            response = self._client.request(method, url, **kwargs)
        except httpx.HTTPError as exc:
            raise StorageUnavailable(
                f"storage {action} failed: {type(exc).__name__}"
            ) from None
        return self._check(response, action)

    # Bucket setup (scripts/ensure_photo_bucket.py) ------------------------

    def ensure_bucket(self) -> bool:
        """Create the private bucket if it is missing. True if created."""
        try:
            found = self._client.get(f"/bucket/{quote(self.bucket, safe='')}")
        except httpx.HTTPError as exc:
            raise StorageUnavailable(
                f"storage bucket check failed: {type(exc).__name__}"
            ) from None
        settings = {
            "public": False,
            "file_size_limit": 256 * 1024,
            "allowed_mime_types": ["image/webp"],
        }
        if found.is_success:
            self._send("bucket update", "PUT", f"/bucket/{quote(self.bucket, safe='')}",
                       json=settings)  # fmt: skip
            return False
        self._send("bucket create", "POST", "/bucket",
                   json={"id": self.bucket, "name": self.bucket, **settings})  # fmt: skip
        return True

    # Objects ----------------------------------------------------------------

    def upload(self, path: str, data: bytes) -> None:
        self._send(
            "upload",
            "POST",
            f"/object/{self.bucket}/{_quoted(path)}",
            content=data,
            headers={"Content-Type": "image/webp", "x-upsert": "false"},
        )

    def delete(self, paths: list[str]) -> None:
        if not paths:
            return
        self._send(
            "delete", "DELETE", f"/object/{self.bucket}", json={"prefixes": paths}
        )
        with self._lock:
            for path in paths:
                self._signed.pop(path, None)

    def list_paths(self, min_age_seconds: float = 0) -> list[str]:
        """Every object path in the bucket, as `<user_id>/<name>`, leaving
        out files created less than `min_age_seconds` ago."""
        cutoff = datetime.now(UTC) - timedelta(seconds=min_age_seconds)
        paths: list[str] = []
        for folder in self._list(""):
            if folder.get("id") is not None:
                continue  # files sit one level down, in per-person folders
            for item in self._list(folder["name"]):
                if item.get("id") is None:
                    continue
                created = item.get("created_at")
                if min_age_seconds and created:
                    when = datetime.fromisoformat(created)
                    if when > cutoff:
                        continue
                paths.append(f"{folder['name']}/{item['name']}")
        return paths

    def _list(self, prefix: str) -> list[dict]:
        items: list[dict] = []
        offset = 0
        while True:
            page = self._send(
                "list",
                "POST",
                f"/object/list/{self.bucket}",
                json={"prefix": prefix, "limit": 1000, "offset": offset},
            ).json()
            items.extend(page)
            if len(page) < 1000:
                return items
            offset += len(page)

    def signed_urls(self, paths: list[str]) -> dict[str, str]:
        """A browser-usable signed URL for each path, valid for at least
        REUSE_MARGIN_SECONDS. Paths Storage cannot sign are left out."""
        now = self._clock()
        result: dict[str, str] = {}
        missing: list[str] = []
        with self._lock:
            for path in dict.fromkeys(paths):
                cached = self._signed.get(path)
                if cached and cached[1] - now >= REUSE_MARGIN_SECONDS:
                    result[path] = cached[0]
                else:
                    missing.append(path)
        if not missing:
            return result
        answer = self._send(
            "sign",
            "POST",
            f"/object/sign/{self.bucket}",
            json={"expiresIn": SIGNED_URL_SECONDS, "paths": missing},
        ).json()
        expires = now + SIGNED_URL_SECONDS
        with self._lock:
            for item in answer:
                signed = item.get("signedURL")
                if not signed or item.get("error"):
                    continue
                url = f"{self.base_url}/storage/v1{signed}"
                self._signed[item["path"]] = (url, expires)
                result[item["path"]] = url
        return result

    def close(self) -> None:
        self._client.close()


_storage: PhotoStorage | None = None
_storage_lock = threading.Lock()


def get_storage(settings: Settings) -> PhotoStorage:
    """The process-wide client, or StorageUnavailable without a secret key."""
    global _storage
    if settings.supabase_secret_key is None:
        raise StorageUnavailable("SUPABASE_SECRET_KEY is not set")
    with _storage_lock:
        if _storage is None:
            _storage = PhotoStorage(
                settings.supabase_url,
                settings.supabase_secret_key.get_secret_value(),
                settings.photo_bucket,
            )
        return _storage
