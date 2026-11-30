"""Drafts: move all-Dhivehi texts into their Dhivehi part

0.9.0 left a text that is all Dhivehi (no English block) in the primary ("English") part with
its Dhivehi part empty. Since 0.9.1 such a text belongs in the Dhivehi part
(``app.schemas.bilingual.settle_pair``). Drafts saved as schemaVersion 3 are settled once
here, not on every read, so a draft being edited never changes between two saves; older
drafts are settled by the upgrade on read. The draft revision is bumped so a builder still
open on the old revision reloads instead of patching the changed draft. Published versions
stay byte-for-byte as hashed at publish (they show the same either way).

Revision ID: 0027
Revises: 0026
Create Date: 2026-11-30 12:00:00
"""

import json
from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0027"
down_revision: str | None = "0026"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    from app.schemas.bilingual import needs_split, split_document

    bind = op.get_bind()
    rows = bind.execute(
        sa.text("SELECT id, draft_schema FROM forms WHERE draft_schema->>'schemaVersion' = '3'")
    ).all()
    for form_id, doc in rows:
        if not needs_split(doc):
            continue
        bind.execute(
            sa.text(
                "UPDATE forms SET draft_schema = CAST(:doc AS jsonb), "
                "draft_revision = draft_revision + 1 WHERE id = :id"
            ),
            {"doc": json.dumps(split_document(doc), ensure_ascii=False), "id": form_id},
        )


def downgrade() -> None:
    # The moved texts are valid either way; nothing to undo.
    pass
