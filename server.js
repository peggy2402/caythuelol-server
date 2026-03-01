const { Server } = require("socket.io");
const http = require("http");

const server = http.createServer((req, res) => {
  // Cấu hình CORS để Next.js API có thể gọi sang
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(200);
    res.end();
    return;
  }

  // --- ĐÂY LÀ ENDPOINT /trigger-payment ---
  // Next.js API (Webhook) sẽ gọi vào đây khi có nạp tiền thành công
  if (req.method === 'POST' && req.url === '/trigger-payment') {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try {
        const { userId, balance, message } = JSON.parse(body);
        console.log(`📢 Notification for User ${userId}: ${message}`);
        
        // Gửi sự kiện socket đến đúng User đó (Realtime)
        io.to(userId).emit("wallet_update", { balance, message });
        
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true }));
      } catch (e) {
        console.error(e);
        res.writeHead(400);
        res.end(JSON.stringify({ error: 'Invalid JSON' }));
      }
    });
  } else {
    res.writeHead(404);
    res.end();
  }
});

const io = new Server(server, {
  cors: {
    origin: "*", // Trong production nên set domain cụ thể của frontend
    methods: ["GET", "POST"]
  }
});

io.on("connection", (socket) => {
  console.log("Client connected:", socket.id);

  // Khi Client login, họ sẽ join vào room theo User ID của họ
  socket.on("join_user_room", (userId) => {
    if (userId) {
      socket.join(userId);
      console.log(`User ${userId} joined room`);
    }
  });

  socket.on("disconnect", () => {
    console.log("Client disconnected:", socket.id);
  });
});

const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`🚀 Socket Server running on port ${PORT}`);
});