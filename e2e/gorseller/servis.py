"""The interface and the API on the demo's data folder, on the demo's own day, for the README's pictures:
servis.py HOME PORT. No job, no channel and no provider runs beside it, so nothing leaves the computer. The demo's
documents all came at the moment it was made; here each came the day after the days it covers, as a bank's would."""

import os
import sys
from pathlib import Path

import uvicorn

from iplikci.api.app import create_app
from iplikci.api.context import Context
from iplikci.app.workspace import Workspace
from iplikci.demo import AS_OF


def arrive_in_turn(ws: Workspace) -> None:
    """Each document's arrival put on the day after the last one it covers, or on the demo's day."""
    day = f"min(coalesce(date(nullif(period_end, ''), '+1 day'), '{AS_OF}'), '{AS_OF}')"
    with ws.db() as db, db.transaction():
        db.execute(f"UPDATE documents SET added_at = {day} || 'T06:00:00+00:00'")
        db.execute(
            "UPDATE document_sources SET received_at = "
            "(SELECT added_at FROM documents WHERE documents.sha256 = document_sources.sha256)"
        )


if __name__ == "__main__":
    home, port = Path(sys.argv[1]), int(sys.argv[2])
    ws = Workspace.load(home)
    arrive_in_turn(ws)
    context = Context(ws=ws, token=os.environ["IPLIKCI_API_TOKEN"], today=lambda: AS_OF)
    uvicorn.run(create_app(context), host="127.0.0.1", port=port, log_level="warning")
