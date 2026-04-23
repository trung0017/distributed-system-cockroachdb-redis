const { Pool } = require('pg');
const Redis = require('ioredis');
require('dotenv').config();

// 1. Kết nối CockroachDB (Local)
const pool = new Pool({
  connectionString: process.env.DATABASE_URL
});

// 2. Kết nối Redis (Chế độ Single Node để chạy thử một mình)
const redis = new Redis({
  host: process.env.REDIS_HOST,
  port: process.env.REDIS_PORT,
  // Nếu sau này muốn dùng Sentinel lại thì cấu hình ở đây
});

// Kiểm tra kết nối
pool.on('connect', () => console.log('✅ Đã kết nối CockroachDB'));
redis.on('connect', () => console.log('✅ Đã kết nối Redis'));

module.exports = { pool, redis };