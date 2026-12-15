"""One private SQLite fixture. No recursive deletion or access to game databases."""
import hashlib
import os
import sqlite3
import stat
from contextlib import closing

from darwin import check


def identity(path, directory=False):
    info = path.lstat()
    kind = stat.S_ISDIR if directory else stat.S_ISREG
    check(kind(info.st_mode) and path.resolve(strict=True) == path and info.st_uid == os.getuid()
          and not info.st_mode & 0o077 and (directory or info.st_nlink == 1), "unsafe stage")
    return [info.st_dev, info.st_ino]


def sync_dir(folder):
    fd = os.open(folder, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def stage_path(db, token):
    check(len(token) == 64 and set(token) <= set("0123456789abcdef"), "invalid staging token")
    return db.parent/("fixture-" + token)


def prepare(db, token):
    root = stage_path(db, token)
    root.mkdir(mode=0o700)
    path = root/"fixture.sqlite"
    os.close(os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600))
    with closing(sqlite3.connect(path.as_uri()+"?mode=rw", uri=True)) as conn:
        conn.execute("PRAGMA fullfsync=ON")
        conn.execute("CREATE TABLE ownership (attempt TEXT PRIMARY KEY)")
        conn.execute("INSERT INTO ownership VALUES (?)", (token,))
        conn.commit()
    sync_dir(root)
    sync_dir(root.parent)
    return dict(token=token, folder=identity(root, True), file=identity(path),
                sha256=hashlib.sha256(path.read_bytes()).hexdigest())


def validate_stage(stage, token):
    check(type(stage) is dict and set(stage) == {"token", "folder", "file", "sha256"}
          and stage["token"] == token, "staging registration")
    for key in ("folder", "file"):
        check(type(stage[key]) is list and len(stage[key]) == 2
              and all(type(i) is int and i > 0 for i in stage[key]), "staging identity")
    sha = stage["sha256"]
    check(type(sha) is str and len(sha) == 64 and set(sha) <= set("0123456789abcdef"), "staging digest")


def verify_owned(db, token, stage, interrupted_cleanup=False):
    root = stage_path(db, token)
    path = root/"fixture.sqlite"
    validate_stage(stage, token)
    if interrupted_cleanup and not os.path.lexists(root):
        return
    check(identity(root, True) == stage["folder"], "foreign staging directory")
    entries = list(root.iterdir())
    if interrupted_cleanup and not entries:
        return
    check(entries == [path] and identity(path) == stage["file"]
          and hashlib.sha256(path.read_bytes()).hexdigest() == stage["sha256"], "foreign staging")


def remove_owned(db, token, stage, interrupted_cleanup=False):
    # Recovery may accept absent owned entries only after durable cleanup intent.
    # Never remove a foreign directory, replacement file, or unrelated entry.
    verify_owned(db, token, stage, interrupted_cleanup)
    root = stage_path(db, token)
    path = root/"fixture.sqlite"
    if not os.path.lexists(root):
        sync_dir(root.parent)
        return
    if os.path.lexists(path):
        path.unlink()
    sync_dir(root)
    root.rmdir()
    sync_dir(root.parent)
    check(not os.path.lexists(root), "stage still exists")
