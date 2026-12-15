"""Files a sync service keeps in the cloud only (ADR-0025). Google Drive, iCloud Drive, Dropbox and OneDrive on macOS
leave a file nobody used for a while as a placeholder ("dataless") and bring its bytes down when a program reads it.
A program launchd starts may bring nothing down: macOS turns that off for it, and reading such a file fails with
EDEADLK ("Resource deadlock avoided"). The service turns it on for itself as it starts, so a round's reads bring the
sync folder's files down as a program the user opened would."""

import ctypes
import errno
import logging
import sys

log = logging.getLogger("iplikci.sync")

_POLICY = 3  # IOPOL_TYPE_VFS_MATERIALIZE_DATALESS_FILES (sys/resource.h)
_PROCESS = 0  # IOPOL_SCOPE_PROCESS
_ON = 2  # IOPOL_MATERIALIZE_DATALESS_FILES_ON

IN_CLOUD_ONLY = "dosya yalnızca bulutta duruyor ve bu bilgisayara indirilemedi"


def allow_downloads() -> bool:
    """Let this process bring down the files a sync service keeps in the cloud only (macOS; elsewhere a read brings
    them down already). Whether it may now."""
    if sys.platform != "darwin":
        return True
    try:
        libc = ctypes.CDLL(None, use_errno=True)
        setiopolicy = libc.setiopolicy_np
    except (OSError, AttributeError):
        log.warning("the files a sync service keeps in the cloud only cannot be brought down: no setiopolicy_np")
        return False
    setiopolicy.argtypes = (ctypes.c_int, ctypes.c_int, ctypes.c_int)
    setiopolicy.restype = ctypes.c_int
    if setiopolicy(_POLICY, _PROCESS, _ON) != 0:
        log.warning(
            "the files a sync service keeps in the cloud only cannot be brought down (errno %d)", ctypes.get_errno()
        )
        return False
    return True


def reason(exc: OSError) -> str:
    """Why a file in the sync folder could not be read or written, in Turkish where the system's words would not
    tell the user what happened (EDEADLK comes from a file lock elsewhere, which the program never takes there)."""
    if exc.errno == errno.EDEADLK:
        return IN_CLOUD_ONLY
    return exc.strerror or str(exc)
