# Changelog

## 1.1.0 (Beta candidate, not released)
- Same-day records now show newest first; new sort options on Entries.
- "Update now" notice, app version in Settings, fresh files on each release.
- Backups are validated before restore, and restore is all-or-nothing.
- Saving no longer redraws an open form when the message disappears.
- Separate Beta build (`python3 build-beta.py`).

Rollback: revert the release commit and raise the cache name in `sw.js` (never reuse an old one). The database version is unchanged.
