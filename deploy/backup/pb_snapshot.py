#!/usr/bin/env python3
"""UniCircle PocketBase snapshot: ONE consistent backup, overwritten each time (Jean's rule).

PocketBase's backup API copies the SQLite databases safely while the server runs. This script
keeps exactly one archive, `uc-latest.zip`, in pb_data/backups: it deletes the previous one and
creates a new one, then checks it is listed with a non-zero size. Optionally it downloads the
archive (--download PATH, overwritten) so the existing LMS job `/opt/unicircle-crm/backup.sh`
can include it in the single age-encrypted backup it already pushes to DeploymentHub.
It does not create a second backup job and never keeps dated copies.

  PB_BASE=http://127.0.0.1:8090 PB_IDENTITY=<superuser> PB_PASSWORD=<pw> python3 pb_snapshot.py [--download /opt/unicircle/pb-latest.zip]
  (or PB_TOKEN=<superuser token>)   Exit 0 only when the archive exists with size > 0.
"""
import json, os, sys, time, urllib.request, urllib.error

BASE = os.environ.get("PB_BASE", "http://127.0.0.1:8090").rstrip("/")
NAME = os.environ.get("UC_BACKUP_NAME", "uc-latest.zip")


def call(method, path, token=None, body=None, raw=False):
    data = json.dumps(body).encode() if body is not None else None
    h = {"Content-Type": "application/json"}
    if token: h["Authorization"] = token
    r = urllib.request.Request(BASE + path, data=data, method=method, headers=h)
    try:
        with urllib.request.urlopen(r, timeout=600) as resp:
            b = resp.read()
            return resp.status, (b if raw else json.loads(b or b"null"))
    except urllib.error.HTTPError as e:
        return e.code, None


def token():
    if os.environ.get("PB_TOKEN"): return os.environ["PB_TOKEN"]
    st, r = call("POST", "/api/collections/_superusers/auth-with-password", body={
        "identity": os.environ.get("PB_IDENTITY"), "password": os.environ.get("PB_PASSWORD")})
    if st != 200: sys.exit(f"superuser login failed: HTTP {st}")
    return r["token"]


def listed(tok):
    st, items = call("GET", "/api/backups", tok)
    return {i["key"]: i for i in (items or [])} if st == 200 else {}


def main():
    tok = token()
    before = listed(tok)
    others = [k for k in before if k != NAME]
    if NAME in before:
        st, _ = call("DELETE", f"/api/backups/{NAME}", tok)
        print(f"previous {NAME} deleted: HTTP {st}")
    t0 = time.time()
    st, _ = call("POST", "/api/backups", tok, {"name": NAME})
    if st not in (200, 204): sys.exit(f"backup create failed: HTTP {st}")
    item = listed(tok).get(NAME)
    if not item or int(item.get("size", 0)) <= 0: sys.exit("backup not listed or empty")
    print(f"created {NAME}: {item['size']} bytes in {time.time() - t0:.1f}s")
    if others:
        print("note: other archives exist (not touched, decide by hand): " + ", ".join(sorted(others)))
    if "--download" in sys.argv:
        dest = sys.argv[sys.argv.index("--download") + 1]
        st, ft = call("POST", "/api/files/token", tok)
        st, blob = call("GET", f"/api/backups/{NAME}?token={ft['token']}", None, raw=True)
        if st != 200 or not blob: sys.exit(f"download failed: HTTP {st}")
        tmp = dest + ".part"
        with open(tmp, "wb") as f: f.write(blob)
        os.replace(tmp, dest)           # overwrite the one local copy atomically
        print(f"downloaded to {dest} ({len(blob)} bytes, overwritten)")


if __name__ == "__main__":
    main()
