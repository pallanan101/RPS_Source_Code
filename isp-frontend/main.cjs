const { app, BrowserWindow, Tray, Menu, nativeImage, ipcMain } = require('electron');
const os = require('os');
const path = require('path');

let mainWindow;
let tray;

// Electron's built-in checker is 100% reliable compared to the npm package
const isDev = !app.isPackaged;

// Set a unique ID for Windows Notifications
app.setAppUserModelId("com.rps.network.admin");

function createWindow() {
  const iconPath = path.join(__dirname, isDev ? 'public' : 'dist', 'tsg.png');

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 720,
    icon: nativeImage.createFromPath(iconPath),
    title: "RPS Traffic Center - ISP NOC by Arta",
   autoHideMenuBar: true,
    backgroundColor: '#111827', 
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false,
      // IMPORTANT: Vite uses ES modules, which are blocked by CORS on local files.
      // We must disable webSecurity to allow the dashboard to load!
      webSecurity: false,
      webviewTag: true,
    }
  });

  // Completely remove the default top menu (File, Edit, View, etc.)
  mainWindow.setMenu(null);

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173');
  } else {
    // loadFile safely handles Windows backslashes compared to loadURL
    mainWindow.loadFile(path.join(__dirname, 'dist', 'index.html'));
  }
  
  // Open DevTools immediately on creation
 // mainWindow.webContents.openDevTools();

  // Set ratio, but allow slight flexibility for OS frames to prevent fighting
  mainWindow.setAspectRatio(16/9);

  mainWindow.on('close', (event) => {
    if (!app.isQuiting) {
      event.preventDefault();
      mainWindow.hide();
    }
    return false;
  });
}
// Add this near the top of your main.cjs file
app.commandLine.appendSwitch('ignore-certificate-errors', 'true');

function createTray() {
  // In production, Vite copies your public files directly into the dist folder!
  const iconPath = path.join(__dirname, isDev ? 'public' : 'dist', 'tsg.png');
  
  try {
    // 32x32 is the native size for Windows High-DPI system trays (prevents invisibility)
    const trayIcon = nativeImage.createFromPath(iconPath).resize({ width: 32, height: 32 });
    tray = new Tray(trayIcon);
  } catch (e) {
    console.warn("Custom icon not found, using fallback for tray.");
    tray = new Tray(nativeImage.createEmpty());
  }

  const contextMenu = Menu.buildFromTemplate([
    { label: 'Open NOC Dashboard', click: () => mainWindow.show() },
    { type: 'separator' },
    { label: 'Force Exit', click: () => {
        app.isQuiting = true;
        app.quit();
    }}
  ]);

  tray.setToolTip('RPS Traffic Center - by Arta');
  tray.setContextMenu(contextMenu);
  tray.on('double-click', () => mainWindow.show());
}

// --- PREVENT MULTIPLE INSTANCES (STACKING) ---
const gotTheLock = app.requestSingleInstanceLock();

if (!gotTheLock) {
  // If another instance is already running, quit this new one immediately
  app.quit();
} else {
  // If we are the primary instance, listen for attempts to open a second one
  app.on('second-instance', () => {
    // Someone tried to run a second instance, we should focus our existing window.
    if (mainWindow) {
      if (!mainWindow.isVisible()) mainWindow.show();
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    createWindow();
    createTray();
  });
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

