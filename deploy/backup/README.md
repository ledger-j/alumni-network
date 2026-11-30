# PocketBase backup management (one copy, overwritten)

Rule (Jean, 2026-10-06): ONE backup per target, overwritten, data only. There is already one backup job on
the LMS box: `/opt/unicircle-crm/backup.sh` (nightly 03:40, age-encrypted, pushed to DeploymentHub, which can
only overwrite `/srv/backups/unicircle/unicircle-data.tar.gz.age`). These scripts do **not** add a second job.
They give that job a consistent PocketBase snapshot and prove it can be restored.

| Script | What it does |
|---|---|
| `pb_snapshot.py` | Deletes the previous `uc-latest.zip` in `pb_data/backups`, asks PocketBase for a new one (safe while running), checks it is listed with size > 0. `--download PATH` overwrites one local copy. |
| `restore_test.py` | Unpacks the archive, starts a throwaway PocketBase without hooks on a free port, compares the record count of every collection with the source. `RESULT: PASS` only when all match. |

## Wiring into the existing job (Jean's step, on LMS)
Add before the `tar` line in `/opt/unicircle-crm/backup.sh`:
```
PB_BASE=http://127.0.0.1:8090 PB_TOKEN="$(cat /root/.uc-pb-backup-token)" \
  python3 /opt/unicircle/backend-deploy/deploy/backup/pb_snapshot.py --download /opt/unicircle/pb-latest.zip
```
and add `/opt/unicircle/pb-latest.zip` to the tar list. Check first whether `backup.sh` already copies
`pb_data` directly: copying a live SQLite file can catch it mid-write, the snapshot cannot.

## Restore drill (monthly, laptop)
```
bash tools/pull-unicircle-backup.sh --verify        # existing (lives in the CRM checkout): pulls and decrypts the one copy
python3 deploy/backup/restore_test.py --zip <decrypted>/pb-latest.zip --pocketbase <pocketbase binary>
```
(needs `PB_BASE` pointing at a server with the same superuser, or run it right after the snapshot on LMS)

Verified locally 2026-11-30 against PocketBase 0.39.4: two runs keep one archive; restore test PASS.
