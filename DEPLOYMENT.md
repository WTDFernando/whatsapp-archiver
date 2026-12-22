# WhatsApp Archiver — Deployment Guide

This is the guide for installing the archiver on a **new client PC**. The
deployment package is fully self-contained — the client PC needs **nothing
pre-installed**, not even Node.js.

Total hands-on time: **under 5 minutes**, plus scanning a QR code with the
client's phone. Everything else runs on its own.

---

## What the client PC needs

- Windows 10 (version 1809+) or Windows 11, **64-bit (x64)**.
- An internet connection (used once, during install, to download npm packages
  and a bundled Chromium — roughly 200–300MB total).
- WhatsApp on a phone with internet access, ready to scan a QR code.

That's it — **Node.js is bundled in the package and needs no separate install,
and no Administrator/UAC prompt is needed** (the one exception: if a PC was
previously set up with a much older version of this installer that registered
its scheduled task as SYSTEM, a single one-time permission prompt appears
only to replace that old task — every fresh install skips this entirely).

---

## One-click install

1. Copy the deployment `.zip` to the client PC and **extract it** to a
   permanent location, e.g. `C:\WhatsAppArchiver\`.
   (Avoid `Desktop`/`Downloads` if the PC has folder-sync policies — a plain
   folder directly under `C:\` is safest.)

2. **Double-click `INSTALL.bat`.** No permission prompt should appear — just
   a console window doing the work (this takes a few minutes the first time,
   downloading dependencies and Chromium).

3. A browser window opens automatically, showing a QR code. On the client's
   phone: **WhatsApp → Settings → Linked Devices → Link a Device**, and scan
   it. The page switches to the live dashboard once linked.

4. That's it. The installer detects the successful scan, registers auto-start,
   and finishes on its own. Read the final summary, then press Enter to close
   the window.

### What the installer actually does, step by step

For transparency — this is exactly what runs, in order:
1. Uses the Node.js bundled in `vendor\node\` — installs nothing system-wide.
2. Installs npm packages, downloads a bundled Chromium for whatsapp-web.js,
   and applies a required WhatsApp Web compatibility patch — as three explicit
   steps rather than relying on npm's own automatic install scripts (current
   npm versions try to compile one dependency from source in a way that fails
   without Visual Studio's C++ tools, even though it ships a working prebuilt
   binary; running the steps explicitly sidesteps that entirely — nothing to
   install to work around it).
3. Runs a pre-flight check of every module.
4. Starts the bot in the foreground, opens the dashboard in the client's
   browser so the QR code can be scanned there; waits for the "ready" state,
   then stops that foreground copy (fully, including its Chrome process, so
   nothing is left holding a lock on the session folder for the next step).
5. Registers a Windows Scheduled Task that starts a fresh background copy
   (reusing the session just created — no second QR scan), set to launch when
   you log in to Windows and restart itself automatically if it ever crashes.
   It runs as your own account (not SYSTEM, and needs no admin rights to
   register) specifically so the dashboard's "Open Downloads Folder" /
   "Open Excel Sheet" buttons can show a File Explorer window on your
   desktop — a SYSTEM-level background service runs in an isolated Windows
   session that can never display a window to a logged-in user. Chromium's
   cache location is still pinned to a folder inside the project itself (not
   the default, under your user profile) so it resolves consistently whether
   launched by the installer or the task.

If you re-run `INSTALL.bat` later (e.g. after a PC restart or to reinstall),
it detects the existing WhatsApp session and skips straight past the QR step.

---

## The dashboard

Open **http://localhost:3939** any time in a browser on the client PC to:
- See message/chat/document counts for today (or any date range), live,
  updating in real time as new messages arrive — no page refresh needed.
- Search past messages by sender, date range, media type, or text.
- View and check off **Action Items** per chat (flagged messages containing
  request-like keywords or ending in "?").
- Change the Downloads folder and Excel file location — takes effect
  immediately, no restart needed, and never moves previously-saved files.
- Open the Downloads folder or the Excel file directly with one click.

If the WhatsApp session is ever disconnected or unlinked (e.g. the device is
removed from the phone's Linked Devices list), the same dashboard page
automatically shows a fresh QR code within a few seconds — the app recovers
in place without needing a restart or a visit from IT.

---

## Verifying it's working

Run this any time:
```powershell
.\check-status.ps1
```
It reports: whether the scheduled task is registered and its last run result,
whether `node.exe` is actually running, whether `MessageLog.xlsx` is locked
(e.g. left open in Excel), how many messages are in the database, and the
tail of today's log file.

---

## Day-to-day operation notes for the client

- **Don't delete** the `.wwebjs_auth` folder — it's the logged-in WhatsApp
  session. Deleting it means scanning the QR code again.
- **Close `MessageLog.xlsx`** after viewing it in Excel — while it's open,
  Windows locks the file and the automatic export (every 5 minutes) can't
  write to it. No data is lost; it just catches up once the file is closed.
- The phone linked to the account must stay connected to the internet. If
  WhatsApp is force-closed on the phone for an extended period, the linked
  device session can drop and need re-linking.
- All settings (group name prefix, group messages on/off, action-item keywords,
  export interval) live in `config.js` and can be edited any time — restart the task afterward
  (see below) for changes to take effect.

---

## Common maintenance tasks

**Restart the bot** (e.g. after editing `config.js`):
```powershell
Restart-ScheduledTask -TaskName "WhatsAppArchiver"
```

**Stop it temporarily:**
```powershell
Stop-ScheduledTask -TaskName "WhatsAppArchiver"
Get-Process node | Stop-Process -Force
```

**Remove auto-start completely** (keeps all data — messages, files, session):
```powershell
.\uninstall-autostart.ps1
```

**Re-link a different WhatsApp account:**
```powershell
.\uninstall-autostart.ps1
Remove-Item .\.wwebjs_auth -Recurse -Force
.\INSTALL.bat   # will prompt for a fresh QR code this time
```

---

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Windows SmartScreen/Defender warns about `INSTALL.bat` or the `.ps1` scripts | They aren't code-signed | Click **"More info" → "Run anyway"**, or right-click the file → Properties → check **Unblock** → OK |
| Installer stops during "Installing dependencies" | No internet, or a proxy/firewall is blocking `registry.npmjs.org` or Chromium's download | Check the client's internet connection; corporate firewalls sometimes need `registry.npmjs.org` and Google's Chromium CDN allow-listed |
| `check-status.ps1` shows the task registered but `node.exe` not running | Task failed to start, or crash-looped past its retry budget | Check `logs\archiver-<today>.log` for the error; run `node index.js` manually (using the bundled `vendor\node\node.exe`) to see it live |
| Messages archived to the database but not appearing in Excel | `MessageLog.xlsx` is open in Excel/another program | Close the file; the next export cycle (within 5 minutes) will catch up |
| Group name shows as `Group_<numbers>` instead of the real name | WhatsApp Web hadn't finished syncing that chat's metadata yet when the message arrived | Harmless — resolves automatically on a later message from that group in most cases |
| QR code never confirms / times out after 3 minutes | Phone lost internet mid-scan, or the code expired | Re-run `INSTALL.bat` for a fresh QR code |
| Installer says "no bundled Node.js found" | The `vendor\node` folder is missing (package extracted incompletely, or a manual project copy without the vendor folder) | Re-extract the original `.zip`, or install Node.js LTS manually from nodejs.org and re-run |
| Bot can't launch WhatsApp Web / no browser starts, but ran fine right after install | Chromium's location is pinned to `vendor\puppeteer-cache` inside the project so both the installer and the scheduled task agree on where it is — if that folder was moved, deleted, or excluded by antivirus, the browser can't be found | Re-run `.\setup.ps1` to redownload it, and make sure antivirus isn't quarantining files under `vendor\` |

---

## Manual / advanced installation

If the one-click flow can't run in a given environment (e.g. `.bat`/`.ps1`
execution is blocked by policy), the same steps can be run by hand:

```powershell
.\setup.ps1              # installs dependencies + applies the compatibility patch
node index.js             # scan the QR code (in the browser dashboard), wait for "ready", then Ctrl+C
.\install-autostart.ps1   # no admin rights needed - registers the scheduled task
```

`setup.ps1` and `install-autostart.ps1` both prefer the bundled
`vendor\node\node.exe` automatically and fall back to a system-installed
Node.js if that folder isn't present, so they work standalone too.

---

## Moving to yet another PC later

Run `build-deployment-package.ps1` on a working installation to produce a
fresh, self-contained `.zip` (it re-downloads/bundles the current Node.js LTS
and deliberately excludes `node_modules`, the WhatsApp session, and all
archived data), then repeat the one-click install above on the new machine.
Each PC needs its own QR-code scan and its own `INSTALL.bat` run —
`node_modules` must never be copied between machines since it contains
native binaries; `npm install` (run automatically by the installer) rebuilds
them correctly for each target PC.
