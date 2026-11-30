"""Who an MCP tool call is for (DESIGN 12.7).

The client names the person on every tool call in ``JUSTFORMS_MCP_USER_HEADER`` (their email
or sign-in name). It is matched to an existing JustForms account by email, case-insensitively.
Nobody, or a malformed value, is a refusal: a call never runs as a guess, and an account is
never created here.

The header is asserted by the client under the shared bearer token, not proven. Only give
the token to a client that authenticates its own users and names them truthfully, and keep
the endpoint reachable by that client alone (a network policy).
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import User

MAX_EMAIL_CHARS = 320


async def resolve_person(db: AsyncSession, raw: str | None) -> tuple[User | None, str | None]:
    """(the person, None) or (None, why nobody)."""
    value = (raw or "").strip()
    if not value:
        return None, "The call did not say who it is for, so nothing was done."
    if len(value) > MAX_EMAIL_CHARS or "@" not in value or any(c.isspace() for c in value):
        return None, "The person on this call is not an email address, so nothing was done."
    user = await db.scalar(select(User).where(User.email == value.lower()))
    if user is None:
        return None, (
            "This person has no account here. They need to sign in to the forms app once "
            "before an assistant can work for them."
        )
    return user, None
