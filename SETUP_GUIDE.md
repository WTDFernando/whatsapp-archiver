# WhatsApp Archiver — Setup & Run Guide

## ✅ System Requirements

- **Node.js**: v22.19.0 or later (✓ Already installed)
- **npm**: 10.9.3 or later (✓ Already installed)
- **Windows**: Windows 10/11 (tested on Windows 11 Pro)
- **Internet**: Required for initial WhatsApp connection
- **Phone**: Your WhatsApp account must be active on your phone

## 📦 Project Status

✅ **All dependencies installed:**
- better-sqlite3 (database)
- exceljs (Excel file generation)
- node-cron (scheduled exports)
- qrcode-terminal (QR code display)
- whatsapp-web.js (WhatsApp automation)

✅ **Project files ready:**
- `index.js` - Main application
- `config.js` - Configuration
- `mediaHandler.js` - File saving
- `messageStore.js` - SQLite database
- `excelExporter.js` - Excel export
- `groupNotifier.js` - Message sent back to the client's group
- `actionDetector.js` - Action item detection

---

## 🚀 Quick Start

### 1. **First Run (Initial Setup)**

Run this command in PowerShell:

```powershell
cd "d:\Website\WhatsApp-Automation\whatsapp-archiver"
node index.js
```

**What to expect:**
1. You'll see "Scan this QR code with WhatsApp (Linked Devices > Link a Device):"
2. A QR code will appear in your terminal
3. On your phone: Open WhatsApp → Settings → Linked Devices → Link a Device
4. Scan the QR code from your screen
5. You'll see "Archiver running" when connected

⏱️ **First connection takes 30-60 seconds**

---

### 2. **Test the Setup**

Once connected, have someone (or use a test account) send these to a group whose name starts with `FB Manager -` (for example `FB Manager - Saman`):
- ✉️ A text message
- 📷 An image
- 🎥 A video
- 📄 A file (PDF, document, etc.)

**Check results:**
- **Folders created**: `Client Works/<date>/<group> - <hour>/`
- **Files saved**: for example `16-14_photo1.jpg`
- **Excel file**: `Client Works/MessageLog.xlsx` (updated every 5 minutes)
- **Database**: `archive.db` (SQLite backend)

---

### 3. **Stop the Application**

Press `Ctrl+C` in PowerShell to gracefully shut down (exports Excel file before stopping).

---

## 📊 What Gets Created

### Folder Structure
```
whatsapp-archiver/
├── Client Works/
│   ├── 2026-12-03/
│   │   └── FB Manager - Saman - 4.00 - 5.00 pm/
│   │       └── 16-14_photo1.jpg
│   └── MessageLog.xlsx (Excel workbook with 3 sheets)
├── archive.db (SQLite database)
└── .wwebjs_auth/ (WhatsApp session, auto-created)
```

### Excel Workbook (`MessageLog.xlsx`)

**Sheet 1: "Raw Log"**
- Every message received in client groups
- Columns: Date, Time, Type, Name, Message, Media Type, File Name

**Sheet 2: "Daily Summary"**
- Aggregated per date/contact
- Columns: Date, Name, Type, Message Count, Media Count

**Sheet 3: "Action Items"**
- Messages flagged as tasks/requests
- Columns: Date, Name, Message, Status (Pending/Done)

---

## ⚙️ Configuration

Edit `config.js` to customize:

```javascript
// Only groups whose name starts with this are processed
CLIENT_GROUP_PREFIX: 'FB Manager-',

// Set to true to post a "downloaded" message in the group (off by default)
SEND_GROUP_MESSAGES: false,

// If messages are on: how long a group must be quiet before one is sent
NOTIFY_AFTER_SECONDS: 10 * 60,

// Keywords that trigger "Action Item" flag
ACTION_KEYWORDS: [
  'please', 'can you', 'need', 'asap', 'urgent',
  'deadline', 'by tomorrow', 'by today', 'kindly', 'required'
],

// How often (minutes) to export to Excel
EXPORT_INTERVAL_MINUTES: 5
```

---

## 🔄 Running 24/7 on Windows (Optional)

### Option A: Using NSSM (Recommended for Always-On)

1. **Download NSSM**: [Download link](https://nssm.cc/download)
2. Extract to a folder (e.g., `C:\nssm`)
3. **Install the service** (run PowerShell as Administrator):

```powershell
cd "C:\nssm\win64"
.\nssm.exe install WhatsAppArchiver "C:\Program Files\nodejs\node.exe" "d:\Website\WhatsApp-Automation\whatsapp-archiver\index.js"
.\nssm.exe set WhatsAppArchiver AppDirectory "d:\Website\WhatsApp-Automation\whatsapp-archiver"
.\nssm.exe set WhatsAppArchiver AppStdout "d:\Website\WhatsApp-Automation\whatsapp-archiver\app.log"
.\nssm.exe set WhatsAppArchiver AppStderr "d:\Website\WhatsApp-Automation\whatsapp-archiver\app.log"
.\nssm.exe start WhatsAppArchiver
```

4. **Verify it's running**: 
   - Open Services (Ctrl+R → `services.msc`)
   - Look for "WhatsAppArchiver" (should show "Running")

5. **Check logs**: `cat d:\Website\WhatsApp-Automation\whatsapp-archiver\app.log`

### Option B: Using PM2 (Alternative)

```powershell
npm install -g pm2
pm2 start index.js --name "whatsapp-archiver"
pm2 startup windows
pm2 save
```

---

## 🐛 Troubleshooting

| Issue | Solution |
|-------|----------|
| **QR code not appearing** | Make sure terminal window is wide enough (>100 chars); try maximizing it |
| **"Failed to initialize"** | Try deleting `.wwebjs_auth/` folder and run again |
| **Excel file locked error** | Close `MessageLog.xlsx` if open in Excel; the app will retry in 5 minutes |
| **No messages appearing** | Verify you're sending from a different account/device than the linked one |
| **Application crashes** | Check `app.log` (if running as service) for error details |

---

## 📝 Features

✅ **Automatic file archiving** — Images, videos, documents organized by date and contact  
✅ **Excel logging** — 3 sheets: Raw Log, Daily Summary, Action Items  
✅ **Group message** — One message to the client's group after each batch of files (private chats are never messaged)  
✅ **Action item detection** — Keywords + question marks  
✅ **Smart file naming** — Timestamps to prevent duplicates  
✅ **SQLite backend** — Reliable data storage with automatic indexing  
✅ **Graceful shutdown** — Exports all pending data before stopping  
✅ **Error recovery** — Handles WhatsApp disconnects and media download failures  

---

## 🔐 Security Notes

⚠️ **Important:**
- The `.wwebjs_auth/` folder contains your WhatsApp session — treat it like a password
- Don't share the project folder publicly without removing `.wwebjs_auth/`
- `whatsapp-web.js` is unofficial; keep usage moderate to avoid WhatsApp rate-limiting

---

## 📞 Support

- **For code issues**: Check `index.js` and console output for error messages
- **For WhatsApp issues**: Try reconnecting (delete `.wwebjs_auth/`, run again)
- **For Excel issues**: Make sure the file isn't open in Excel when the app tries to write

---

**Ready to go!** Run `node index.js` to start archiving your WhatsApp messages.
