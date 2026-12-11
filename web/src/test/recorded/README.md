# Recorded API responses (test fixtures only)

These JSON files are responses from the real Revora backend, running against its
**labelled local fixture data source** (`REVORA_DATA_SOURCE=fixture`). They are
synthetic, not Snowflake data, and they are used only by Vitest. Application code
never imports them.

Regenerate after API changes:

    cd backend && uv run python -m revora_api.record_fixtures ../web/src/test/recorded
