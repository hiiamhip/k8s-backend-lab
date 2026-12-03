const express = require('express');
const { Pool } = require('pg');

const app = express();
app.use(express.json());

// ==========================================
// 1. CẤU HÌNH TỪ BIẾN MÔI TRƯỜNG (12-Factor App)
// Không bao giờ hardcode IP, Port hay Mật khẩu!
// ==========================================
const PORT = process.env.PORT || 3000;
const POD_NAME = process.env.POD_NAME || 'local-machine';
const NODE_NAME = process.env.NODE_NAME || 'local-node';
const APP_ENV = process.env.APP_ENV || 'development';

// Kết nối PostgreSQL (nếu có cấu hình)
const dbPool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432', 10),
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'postgres',
  database: process.env.DB_NAME || 'app_db',
  connectionTimeoutMillis: 2000,
});

let isShuttingDown = false;

// ==========================================
// 2. CÁC ENDPOINT SỨC KHOẺ CHO KUBERNETES (PROBES)
// ==========================================

/**
 * LIVENESS PROBE (/healthz)
 * Mục đích: K8s kiểm tra xem Process ứng dụng còn sống hay bị Deadlock/Treo hoàn toàn.
 * Quy tắc SA: Endpoint này phải CỰC KỲ NHẸ, không được kiểm tra Database bên ngoài ở đây!
 * Nếu endpoint này trả về lỗi (hoặc timeout), K8s sẽ KILL container và tạo container mới (Restart).
 */
app.get('/healthz', (req, res) => {
  if (isShuttingDown) {
    return res.status(503).json({ status: 'SHUTTING_DOWN' });
  }
  return res.status(200).json({ status: 'UP', pod: POD_NAME, timestamp: new Date() });
});

/**
 * READINESS PROBE (/ready)
 * Mục đích: K8s kiểm tra xem Ứng dụng đã sẵn sàng NHẬN TRAFFIC của người dùng hay chưa.
 * Quy tắc SA: Tại đây BẠN CÓ THỂ kiểm tra kết nối Database.
 * Nếu endpoint này trả về 503: K8s sẽ TẠM NGỪNG chuyển traffic đến Pod này (không kill pod).
 * Khi DB sống lại -> Endpoint này trả về 200 -> K8s tự động mở lại traffic vào Pod!
 */
app.get('/ready', async (req, res) => {
  if (isShuttingDown) {
    return res.status(503).json({ status: 'NOT_READY', reason: 'Server is shutting down' });
  }

  // Nếu trong môi trường demo không bật DB, ta vẫn cho pass để dễ test
  if (process.env.CHECK_DB === 'true') {
    try {
      await dbPool.query('SELECT 1');
      return res.status(200).json({ status: 'READY', db: 'CONNECTED', pod: POD_NAME });
    } catch (err) {
      return res.status(503).json({ status: 'NOT_READY', db: 'DISCONNECTED', error: err.message });
    }
  }

  return res.status(200).json({ status: 'READY', pod: POD_NAME });
});

// ==========================================
// 3. CÁC BUSINESS API THÔNG THƯỜNG
// ==========================================

app.get('/api/info', (req, res) => {
  res.json({
    message: 'Hello from Cloud-Native Backend!',
    pod: POD_NAME,
    node: NODE_NAME,
    environment: APP_ENV,
    time: new Date().toISOString()
  });
});

app.get('/api/orders', (req, res) => {
  res.json({
    data: [
      { id: 'ORD-001', item: 'MacBook Pro M3', amount: 2000, served_by_pod: POD_NAME },
      { id: 'ORD-002', item: 'Keychron K2', amount: 100, served_by_pod: POD_NAME }
    ]
  });
});

// Endpoint mô phỏng tải CPU để test Auto-Scaling (HPA)
app.get('/api/cpu-stress', (req, res) => {
  const duration = parseInt(req.query.seconds || '3', 10);
  const start = Date.now();
  while (Date.now() - start < duration * 1000) {
    Math.random() * Math.random();
  }
  res.json({ message: `Stress tested for ${duration}s`, pod: POD_NAME });
});

// ==========================================
// 4. KHỞI ĐỘNG SERVER & XỬ LÝ GRACEFUL SHUTDOWN
// Đảm bảo đóng kết nối an toàn trước khi Pod kết thúc
// ==========================================
const server = app.listen(PORT, () => {
  console.log(`[INFO] Server running on port ${PORT} | Pod: ${POD_NAME} | Node: ${NODE_NAME}`);
});

/**
 * Khi K8s muốn dừng một Pod (để scale down hoặc update code mới):
 * 1. K8s gửi tín hiệu SIGTERM tới process (PID 1).
 * 2. K8s đợi terminationGracePeriodSeconds (mặc định 30s).
 * 3. Nếu sau 30s process chưa tắt, K8s gửi SIGKILL để ép dừng.
 * 
 * LẬP TRÌNH VIÊN CẦN: Bắt tín hiệu SIGTERM -> Chờ các request đang dang dở hoàn tất -> Đóng DB -> Thoát êm đẹp.
 * Điều này đảm bảo ZERO-DOWNTIME (Không khách hàng nào bị lỗi 502/504 khi deploy code mới!).
 */
function gracefulShutdown(signal) {
  console.log(`[WARN] Nhận tín hiệu ${signal}. Bắt đầu quá trình Graceful Shutdown...`);
  isShuttingDown = true;

  // 1. Dừng tiếp nhận request mới
  server.close(async () => {
    console.log('[INFO] Đã đóng cổng HTTP. Không nhận thêm request mới.');

    // 2. Đóng kết nối Database
    try {
      await dbPool.end();
      console.log('[INFO] Đã đóng kết nối Database an toàn.');
    } catch (err) {
      console.error('[ERROR] Lỗi khi đóng DB pool:', err);
    }

    console.log('[INFO] Graceful Shutdown hoàn tất. Tạm biệt!');
    process.exit(0);
  });

  // 3. Fallback: Nếu sau 10 giây vẫn kẹt request thì buộc phải thoát
  setTimeout(() => {
    console.error('[FATAL] Quá thời gian chờ (10s), buộc phải thoát tiến trình.');
    process.exit(1);
  }, 10000);
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
