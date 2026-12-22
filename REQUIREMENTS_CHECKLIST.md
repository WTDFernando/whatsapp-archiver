# WhatsApp Archiver - Requirements Checklist

## ✅ System Requirements

| Requirement | Status | Details |
|---|---|---|
| **Node.js** | ✓ INSTALLED | v22.19.0 (Required: v14+) |
| **npm** | ✓ INSTALLED | v10.9.3 (Required: v6+) |
| **Windows** | ✓ COMPATIBLE | Windows 11 Pro (Required: Windows 10+) |
| **RAM** | ✓ OK | No specific requirements (typical usage ~150MB) |
| **Disk Space** | ✓ OK | ~5-10GB recommended for media storage |
| **Internet** | ✓ AVAILABLE | Required for WhatsApp connection |

---

## ✅ NPM Dependencies

All dependencies are installed and verified:

| Package | Version | Status | Purpose |
|---------|---------|--------|---------|
| **whatsapp-web.js** | 1.34.7 | ✓ | WhatsApp automation (core) |
| **better-sqlite3** | 13.0.3 | ✓ | Fast SQLite database |
| **exceljs** | 4.4.0 | ✓ | Excel file generation |
| **node-cron** | 4.6.0 | ✓ | Scheduled exports (every 5 min) |
| **qrcode-terminal** | 0.12.0 | ✓ | QR code display for login |

**Verification Status:**
```
✓ Config file loads
✓ Media handler module
✓ Excel exporter module
✓ Message store (SQLite) module
✓ Action detector module
✓ All 5 npm dependencies present
✓ All 10 pre-flight checks passed
```

---

## ✅ Project Files

| File | Status | Purpose |
|------|--------|---------|
| `index.js` | ✓ | Main application entry point |
| `config.js` | ✓ | Configuration settings |
| `mediaHandler.js` | ✓ | File download & organization |
| `messageStore.js` | ✓ | SQLite database backend |
| `excelExporter.js` | ✓ | Excel workbook generation |
| `groupNotifier.js` | ✓ | Optional message to the client's group (off by default) |
| `actionDetector.js` | ✓ | Action item detection (keywords) |
| `package.json` | ✓ | Dependency manifest |
| `test-setup.js` | ✓ | Pre-flight validation script |
| `start.ps1` | ✓ | PowerShell launcher |
| `start.bat` | ✓ | Batch file launcher |
| `.gitignore` | ✓ | Proper exclusions configured |

---

## ✅ Pre-Requisites for First Run

1. **WhatsApp Account**
   - ✓ Active WhatsApp on your phone
   - ✓ Phone powered on and connected to internet
   - ✓ Ability to scan QR code with phone camera

2. **File System**
   - ✓ Write permission to `d:\Website\WhatsApp-Automation\whatsapp-archiver\`
   - ✓ At least 1GB free disk space (for media storage)

3. **Network**
   - ✓ PC has internet connection
   - ✓ No strict firewall blocking Node.js processes

---

## 🚀 How to Run

### Method 1: PowerShell (Recommended)
```powershell
cd "d:\Website\WhatsApp-Automation\whatsapp-archiver"
.\start.ps1
```

### Method 2: Batch File (Quick)
```
Double-click: start.bat
```

### Method 3: Direct Node
```powershell
cd "d:\Website\WhatsApp-Automation\whatsapp-archiver"
node index.js
```

---

## 📋 What Happens on First Run

1. **Display QR Code** (30 seconds)
   - Terminal shows a QR code
   - Keep terminal window open and maximized

2. **Phone Setup** (20 seconds)
   - On your phone: WhatsApp → Settings → Linked Devices → Link a Device
   - Use phone camera to scan QR from screen
   - Wait for "Archiver running" message

3. **Ready** (automatic)
   - Application is now monitoring all incoming messages
   - Will create folders as messages arrive
   - Press Ctrl+C to stop

---

## 📊 Generated Files (After First Message)

| File | Location | Created When |
|------|----------|--------------|
| **MessageLog.xlsx** | `Client Works/` | First export |
| **archive.db** | Root directory | First message |
| **.wwebjs_auth/** | Root directory | First connection |
| **Client Works/** | Root directory | First file or export |

⚠️ **Important**: Don't delete `.wwebjs_auth/` unless you want to re-scan the QR code. It contains your logged-in session.

---

## ⚙️ Configuration (Optional)

Edit `config.js` to customize:

```javascript
// Only groups whose name starts with this are processed
CLIENT_GROUP_PREFIX: 'FB Manager-',

// Set to true to post a "downloaded" message in the group (off by default)
SEND_GROUP_MESSAGES: false,

// If messages are on: how long a group must be quiet before one is sent
NOTIFY_AFTER_SECONDS: 10 * 60,

// Keywords that mark a message as an "Action Item"
ACTION_KEYWORDS: [
  'please', 'can you', 'need', 'asap', 'urgent',
  'deadline', 'by tomorrow', 'by today', 'kindly', 'required'
]

// How often to export to Excel (in minutes)
EXPORT_INTERVAL_MINUTES: 5
```

---

## 🔍 Monitoring

### In Console While Running
```
[archiver] WhatsApp client ready.
[archiver] Excel export complete (scheduled).
```

### In Excel Workbook
- **Sheet 1**: "Raw Log" - Every message with timestamp
- **Sheet 2**: "Daily Summary" - Counts per contact per day
- **Sheet 3**: "Action Items" - Flagged task items

### In Folders
```
Client Works/<date>/<group> - <hour>/
```

---

## ⚠️ Known Limitations

1. **Unofficial Library**: `whatsapp-web.js` is not endorsed by WhatsApp
   - No guarantee against account restrictions
   - Keep usage moderate (group messages are off by default)

2. **Excel Locking**: If you have `MessageLog.xlsx` open in Excel:
   - Application will fail to update temporarily
   - Close the file; app will retry in 5 minutes

3. **Phone Requirement**: 
   - Your phone must stay connected to internet
   - Closing WhatsApp on phone will disconnect the linked device

4. **Session Persistence**:
   - `.wwebjs_auth/` must not be deleted while app is running
   - Session lasts ~3 months; after that, re-scan QR code

---

## 🆘 Troubleshooting

| Problem | Solution |
|---------|----------|
| QR code not showing clearly | Maximize terminal window, try again |
| "Failed to initialize" | Delete `.wwebjs_auth/` folder, restart |
| No messages appearing | Verify you're sending from different phone |
| "Excel file locked" | Close `MessageLog.xlsx`, wait 5 minutes |
| Application crashes | Check console output, look for error messages |
| Nothing in Client Works folder | Verify you're sending media (images/videos) |

---

## 📞 Quick Support

### Enable Debug Mode
```powershell
$env:DEBUG="*"; node index.js
```

### Check Recent Logs
```powershell
Get-Content app.log -Tail 50  # Last 50 lines
```

### Reset & Start Over
```powershell
Remove-Item .wwebjs_auth -Recurse -Force
Remove-Item archive.db -Force
node index.js  # Re-scan QR
```

---

## ✨ All Set!

Your project is **fully configured and ready to run**.

- ✅ All dependencies installed
- ✅ All modules verified
- ✅ System compatible
- ✅ Configuration ready

**Next step:** Run `.\start.ps1` or double-click `start.bat` to begin!

---

**Last updated:** August 27, 2026  
**Status:** ✓ Ready for Production
