# Restoring a backup

Backups come in two parts: the data file (Reports > Backup, JSON) and the uploaded files (`node scripts/backup-files.mjs`).

1. Create a new (or empty) Supabase project and run `database/00_setup_all.sql` in its SQL Editor.
2. Create the staff accounts again (`npm run create-user`). `profiles` rows depend on login accounts; if the new accounts have different ids, restore with `SKIP_TABLES=profiles` and note that "created by" fields will point to the old ids.
3. Set `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` for the NEW project, then run `node scripts/restore.mjs path/to/backup.json`.
4. Upload the files from the backup `documents` folder into the `documents` storage bucket, keeping the same folder names.
5. Test: open a few profiles and a document before relying on the restored system.

Test this on a spare project once, before you ever need it.
