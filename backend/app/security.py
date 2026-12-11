"""Minimal access control for the Demo Control Panel's mutating endpoints.

This is explicitly a "simple approach suitable for a local MVP", not a
production auth system: a single shared token read from the
`SEAC_DEMO_TOKEN` environment variable (never committed to git — see
.env.example), checked against an `X-Demo-Token` request header.

If `SEAC_DEMO_TOKEN` is unset, the check is disabled (local dev default)
— set it to actually enforce anything. This is a deliberate choice, not
an oversight: it keeps every existing test and the default `uvicorn
--reload` workflow working with zero setup, while still giving a real,
server-enforced gate (not merely hiding a frontend button) the moment an
operator sets the variable.
"""
from __future__ import annotations

import os

from fastapi import Header, HTTPException


def require_demo_token(x_demo_token: str | None = Header(default=None)) -> None:
    expected = os.environ.get("SEAC_DEMO_TOKEN")
    if not expected:
        return  # disabled — see module docstring
    if x_demo_token != expected:
        raise HTTPException(401, "Missing or invalid X-Demo-Token header")
