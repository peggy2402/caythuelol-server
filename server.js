const { Server } = require("socket.io");
const http = require("http");
const fs = require("fs");
const path = require("path");

// ============================================
// 📊 SERVER STATE MANAGEMENT
// ============================================
const serverState = {
  totalConnections: 0,
  activeUsers: new Map(), // userId -> { socketId, connectedAt }
  logs: [],
  maxLogs: 100,
  startTime: new Date()
};

function addLog(level, message, data = null) {
  const timestamp = new Date().toLocaleString('vi-VN');
  const logEntry = {
    id: serverState.logs.length + 1,
    timestamp,
    level,
    message,
    data
  };
  serverState.logs.push(logEntry);
  if (serverState.logs.length > serverState.maxLogs) {
    serverState.logs.shift();
  }
  console.log(`[${level}] ${timestamp} - ${message}`, data || '');
  
  // Gửi log mới tới tất cả client dashboard
  io.emit("new_log", logEntry);
}

// ============================================
// 🌐 HTTP SERVER SETUP
// ============================================
const server = http.createServer((req, res) => {
  // Cấu hình CORS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(200);
    res.end();
    return;
  }

  try {
    // Redirect root to dashboard
    if (req.method === 'GET' && req.url === '/') {
      res.writeHead(302, { 'Location': '/dashboard' });
      res.end();
      return;
    }

    // Dashboard HTML
    if (req.method === 'GET' && req.url === '/dashboard') {
      const dashboardPath = path.join(__dirname, 'dashboard.html');
      fs.readFile(dashboardPath, 'utf8', (err, data) => {
        if (err) {
          res.writeHead(500, { 'Content-Type': 'text/plain' });
          res.end('Error loading dashboard');
          return;
        }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(data);
      });
      return;
    }

    // API: Get Server Stats
    if (req.method === 'GET' && req.url === '/api/stats') {
      const uptime = Math.floor((new Date() - serverState.startTime) / 1000);
      const stats = {
        activeConnections: serverState.totalConnections,
        activeUsers: Array.from(serverState.activeUsers.entries()).map(([userId, data]) => ({
          userId,
          connectedAt: data.connectedAt
        })),
        uptime,
        startTime: serverState.startTime,
        logs: serverState.logs.slice(-20)
      };
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(stats));
      return;
    }

    // ENDPOINT: POST /trigger-payment
    if (req.method === 'POST' && req.url === '/trigger-payment') {
      let body = '';
      req.on('data', chunk => body += chunk);
      req.on('end', () => {
        try {
          const { userId, balance, message } = JSON.parse(body);
          addLog('INFO', `💰 Payment triggered`, { userId, balance, message });
          
          // Gửi sự kiện socket đến User
          io.to(userId).emit("wallet_update", { balance, message });
          
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ success: true }));
        } catch (e) {
          addLog('ERROR', 'Invalid JSON in /trigger-payment', { error: e.message });
          res.writeHead(400);
          res.end(JSON.stringify({ error: 'Invalid JSON' }));
        }
      });
      return;
    }

    // 404
    res.writeHead(404);
    res.end(JSON.stringify({ error: 'Endpoint not found' }));
  } catch (error) {
    addLog('ERROR', 'Unexpected error', { error: error.message });
    res.writeHead(500);
    res.end(JSON.stringify({ error: 'Internal server error' }));
  }
});

// ============================================
// 🔄 SOCKET.IO SETUP
// ============================================
const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

io.on("connection", (socket) => {
  serverState.totalConnections++;
  addLog('CONNECT', '✅ Client connected', { socketId: socket.id });
  
  // Broadcast updated connection count to all dashboard clients
  io.emit("connection_update", {
    totalConnections: serverState.totalConnections,
    activeUsers: serverState.activeUsers.size
  });

  // Khi Client login, join vào room theo User ID
  socket.on("join_user_room", (userId) => {
    if (userId) {
      socket.join(userId);
      serverState.activeUsers.set(userId, {
        socketId: socket.id,
        connectedAt: new Date()
      });
      addLog('JOIN', `📍 User joined room`, { userId, socketId: socket.id });
      io.emit("connection_update", {
        totalConnections: serverState.totalConnections,
        activeUsers: serverState.activeUsers.size
      });
    }
  });

  socket.on("disconnect", () => {
    serverState.totalConnections--;
    // Remove user from activeUsers if this socket is theirs
    for (let [userId, data] of serverState.activeUsers.entries()) {
      if (data.socketId === socket.id) {
        serverState.activeUsers.delete(userId);
      }
    }
    addLog('DISCONNECT', '❌ Client disconnected', { socketId: socket.id });
    io.emit("connection_update", {
      totalConnections: serverState.totalConnections,
      activeUsers: serverState.activeUsers.size
    });
  });

  // Custom events logging
  socket.onAny((eventName, ...args) => {
    if (!['connection', 'disconnect'].includes(eventName)) {
      addLog('EVENT', `📨 Event: ${eventName}`, { socketId: socket.id });
    }
  });
});

// ============================================
// 🚀 START SERVER
// ============================================
const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  addLog('START', `🚀 Socket Server started on port http://localhost:${PORT}`);
  addLog('INFO', '📊 Dashboard available at http://localhost:' + PORT + '/dashboard');
});