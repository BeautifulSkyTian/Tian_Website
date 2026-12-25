import os
from pathlib import Path
from urllib.parse import urlparse

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parents[1] / ".env")


def analytics_key():
    key = os.getenv("ANALYTICS_INGEST_KEY", "")
    if (
        os.getenv("ANALYTICS_ENABLED") == "true"
        and 43 <= len(key) <= 128
        and key.isascii()
        and all(c.isalnum() or c in "-_" for c in key)
    ):
        return key.encode("ascii")
    return None


def settings():
    url = os.getenv("SUPABASE_URL", "").rstrip("/")
    key = os.getenv("SUPABASE_PUBLISHABLE_KEY", "")
    bucket = os.getenv("SUPABASE_MEDIA_BUCKET", "portfolio-media")
    local = os.getenv("APP_ENV", "development") != "production" and urlparse(
        url
    ).hostname in ("localhost", "127.0.0.1")
    if not (url.startswith("https://") or (local and url.startswith("http://"))):
        return None
    if not key.startswith("sb_publishable_") or bucket != "portfolio-media":
        return None
    return url, key, bucket
