import pytest


@pytest.fixture(autouse=True)
def disable_hosted_telemetry(monkeypatch):
    """A local .env must never opt test processes into hosted collection."""
    monkeypatch.setenv("MONITORING_ENABLED", "false")
    monkeypatch.setenv("ANALYTICS_ENABLED", "false")
    monkeypatch.delenv("MONITORING_DATABASE_URL", raising=False)
    monkeypatch.delenv("ANALYTICS_INGEST_KEY", raising=False)
