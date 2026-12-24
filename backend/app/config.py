import os
from pathlib import Path
from urllib.parse import urlparse

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parents[1] / ".env")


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
