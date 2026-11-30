#!/usr/bin/env python3
"""Restore test for the one PocketBase snapshot (deploy/backup/pb_snapshot.py).

Unpacks the archive into a throwaway pb_data folder, starts a second PocketBase on a free local
port WITHOUT hooks (data only, no mail, no cron), logs in with the same superuser and compares
the record count of every collection with the source server. Exit 0 only when every count
matches (a backup that cannot be restored is not a backup). The throwaway folder is removed.

  PB_BASE=<source> PB_IDENTITY=<superuser> PB_PASSWORD=<pw> \
    python3 restore_test.py --zip pb-latest.zip --pocketbase /path/to/pocketbase
"""
import json, os, shutil, socket, subprocess, sys, tempfile, time, urllib.request, urllib.error, zipfile


def arg(k, d=None):
    return sys.argv[sys.argv.index(k) + 1] if k in sys.argv else d


def call(base, method, path, token=None, body=None):
    h = {"Content-Type": "application/json"}
    if token: h["Authorization"] = token
    r = urllib.request.Request(base + path, data=json.dumps(body).encode() if body else None, method=method, headers=h)
    try:
        with urllib.request.urlopen(r, timeout=30) as resp:
            return resp.status, json.loads(resp.read() or b"null")
    except urllib.error.HTTPError as e:
        return e.code, None


def login(base):
    st, r = call(base, "POST", "/api/collections/_superusers/auth-with-password",
                 body={"identity": os.environ["PB_IDENTITY"], "password": os.environ["PB_PASSWORD"]})
    if st != 200: sys.exit(f"login failed on {base}: HTTP {st}")
    return r["token"]


def counts(base, tok):
    st, cols = call(base, "GET", "/api/collections?perPage=200", tok)
    out = {}
    for c in (cols or {}).get("items", []):
        if c["type"] == "view": continue
        st, r = call(base, "GET", f"/api/collections/{c['name']}/records?perPage=1&skipTotal=0", tok)
        out[c["name"]] = r.get("totalItems") if st == 200 and r else f"HTTP {st}"
    return out


def main():
    src = os.environ.get("PB_BASE", "http://127.0.0.1:8090").rstrip("/")
    zpath, pb = arg("--zip"), arg("--pocketbase", "pocketbase")
    if not zpath or not os.path.isfile(zpath): sys.exit("--zip <archive> required")
    with zipfile.ZipFile(zpath) as z:
        bad = z.testzip()
        if bad: sys.exit(f"archive corrupt at {bad}")
        tmp = tempfile.mkdtemp(prefix="uc-restore-")
        z.extractall(tmp)
    s = socket.socket(); s.bind(("127.0.0.1", 0)); port = s.getsockname()[1]; s.close()
    dst = f"http://127.0.0.1:{port}"
    empty_hooks = tempfile.mkdtemp(prefix="uc-nohooks-")
    proc = subprocess.Popen([pb, "serve", f"--http=127.0.0.1:{port}", f"--dir={tmp}", f"--hooksDir={empty_hooks}"],
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        for _ in range(60):
            try:
                urllib.request.urlopen(dst + "/api/health", timeout=1); break
            except Exception:
                time.sleep(0.5)
        a, b = counts(src, login(src)), counts(dst, login(dst))
        diff = {k: (a.get(k), b.get(k)) for k in sorted(set(a) | set(b)) if a.get(k) != b.get(k)}
        print(json.dumps({"collections": len(a), "records_source": sum(v for v in a.values() if isinstance(v, int)),
                          "records_restored": sum(v for v in b.values() if isinstance(v, int)), "mismatch": diff}, indent=2))
        print("RESULT: PASS" if not diff and a else "RESULT: FAIL")
        sys.exit(0 if not diff and a else 1)
    finally:
        proc.terminate(); proc.wait(timeout=10)
        shutil.rmtree(tmp, ignore_errors=True); shutil.rmtree(empty_hooks, ignore_errors=True)


if __name__ == "__main__":
    main()
