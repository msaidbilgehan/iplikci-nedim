"""The interface and the API on the demo's data folder, on the demo's own day, for the README's pictures:
servis.py HOME PORT. No job, no channel and no provider runs beside it, so nothing leaves the computer."""

import os
import sys
from pathlib import Path

import uvicorn

from iplikci.api.app import create_app
from iplikci.api.context import Context
from iplikci.app.workspace import Workspace
from iplikci.demo import AS_OF

if __name__ == "__main__":
    home, port = Path(sys.argv[1]), int(sys.argv[2])
    context = Context(ws=Workspace.load(home), token=os.environ["IPLIKCI_API_TOKEN"], today=lambda: AS_OF)
    uvicorn.run(create_app(context), host="127.0.0.1", port=port, log_level="warning")
