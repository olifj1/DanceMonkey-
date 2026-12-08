# Saved data and backups

Every storage key, and whether a backup will carry it. There is no Project Backup yet (see `TASKS.md`);
when it is built it must cover every key marked **yes**.

| Key | Store | Scope | In a backup? | Notes |
|---|---|---|---|---|
| `dancemonkey.avatar.v1` | localStorage | content | yes | The avatar's parts. Missing parts are filled from the defaults on load. |
| `dancemonkey.editor.tab` | sessionStorage | transient | no | Which Make tab was open. |
