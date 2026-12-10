
const { app, BrowserWindow, dialog } = require('electron');
const { autoUpdater } = require('electron-updater');
const express = require('express');
const path = require('path');

// Không tự tải bản cập nhật khi chưa được người dùng đồng ý
autoUpdater.autoDownload = false;
autoUpdater.autoInstallOnAppQuit = true;

let server = null;
let serverUrl = null;

function startStaticServer() {
  if (server && serverUrl) {
    return Promise.resolve(serverUrl);
  }

  const distDir = path.join(__dirname, '../dist');
  const modelsDir = path.join(distDir, 'models');
  const webApp = express();
  webApp.use('/models', express.static(modelsDir));
  webApp.use('/models', (_req, res) => {
    res.status(404).end();
  });
  webApp.use(express.static(distDir));
  webApp.use((_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });

  return new Promise((resolve, reject) => {
    const httpServer = webApp.listen(0, '127.0.0.1', () => {
      const address = httpServer.address();
      if (!address || typeof address === 'string') {
        reject(new Error('Không thể xác định cổng máy chủ HTTP nội bộ.'));
        return;
      }
      server = httpServer;
      serverUrl = `http://localhost:${address.port}`;
      resolve(serverUrl);
    });

    httpServer.on('error', (error) => {
      reject(error);
    });
  });
}

function closeStaticServer() {
  if (server) {
    server.close();
    server = null;
    serverUrl = null;
  }
}

function createWindow(url) {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    title: 'BLOX RPG',
    backgroundColor: '#020617',
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  win.loadURL(url);
}

// Khi tìm thấy phiên bản mới
autoUpdater.on('update-available', async (info) => {
  const result = await dialog.showMessageBox({
    type: 'info',
    title: 'BLOX RPG - Có bản cập nhật mới',
    message: `Đã có phiên bản ${info.version}.`,
    detail: 'Bạn có muốn tải bản cập nhật ngay bây giờ không?',
    buttons: ['Tải cập nhật', 'Để sau'],
    defaultId: 0,
    cancelId: 1,
  });

  if (result.response === 0) {
    autoUpdater.downloadUpdate();
  }
});

// Khi không có phiên bản mới
autoUpdater.on('update-not-available', () => {
  console.log('BLOX RPG đang ở phiên bản mới nhất.');
});

// Khi tải xong bản cập nhật
autoUpdater.on('update-downloaded', async () => {
  const result = await dialog.showMessageBox({
    type: 'info',
    title: 'BLOX RPG - Cập nhật hoàn tất',
    message: 'Bản cập nhật đã tải xuống thành công.',
    detail: 'Khởi động lại trò chơi để cài đặt phiên bản mới?',
    buttons: ['Khởi động lại ngay', 'Để sau'],
    defaultId: 0,
    cancelId: 1,
  });

  if (result.response === 0) {
    autoUpdater.quitAndInstall();
  }
});

// Xử lý lỗi cập nhật
autoUpdater.on('error', (error) => {
  console.error('Lỗi Auto Update:', error);
});

app.whenReady().then(async () => {
  try {
    const url = await startStaticServer();
    createWindow(url);
  } catch (error) {
    console.error('Không thể khởi động máy chủ HTTP nội bộ:', error);
    app.quit();
    return;
  }

  // Chỉ kiểm tra cập nhật khi chạy ứng dụng đã đóng gói
  if (app.isPackaged) {
    autoUpdater.checkForUpdates().catch((error) => {
      console.error('Không thể kiểm tra cập nhật:', error);
    });
  }

  app.on('activate', async () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      try {
        const url = await startStaticServer();
        createWindow(url);
      } catch (error) {
        console.error('Không thể khởi động lại máy chủ HTTP nội bộ:', error);
      }
    }
  });
});

app.on('will-quit', () => {
  closeStaticServer();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
