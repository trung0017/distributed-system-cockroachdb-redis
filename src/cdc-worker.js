// src/cdc-worker.js
const { pool, redis } = require('./config/db');

async function watchChanges() {
    console.log("--------------------------------------------------");
    console.log("🚀 CDC Worker đang khởi động...");

    /**
     * FIX TIMEZONE: Lấy thời gian hiện tại trực tiếp từ DB thay vì dùng Date.now().
     * Điều này đảm bảo lastCheck luôn đúng timezone của CockroachDB (UTC),
     * tránh lỗi lệch múi giờ khi server chạy ở múi giờ khác.
     */
    let lastCheck;
    try {
        const timeRes = await pool.query('SELECT now() AS db_time');
        lastCheck = timeRes.rows[0].db_time;
        console.log(`📢 Đã đồng bộ giờ DB. Bắt đầu quét từ: ${lastCheck.toLocaleString()}`);
    } catch (err) {
        console.error("❌ Không thể lấy giờ từ DB, dùng giờ hệ thống:", err.message);
        lastCheck = new Date();
    }

    console.log("--------------------------------------------------");

    const poll = async () => {
        try {
            // 1. Truy vấn các bản ghi mới hơn mốc lastCheck
            const res = await pool.query(
                "SELECT account_number, balance, status, updated_at FROM accounts WHERE updated_at > $1 ORDER BY updated_at ASC",
                [lastCheck]
            );

            if (res.rows.length > 0) {
                for (let row of res.rows) {
                    const cacheKey = `bank:v1:acc:info:${row.account_number}`;

                    // 2. Cập nhật dữ liệu vào Redis
                    await redis.hmset(cacheKey, {
                        balance: row.balance,
                        status: row.status
                    });

                    console.log(`✅ [CDC Sync] ${new Date().toLocaleTimeString()} | STK: ${row.account_number} | Số dư: ${row.balance}`);

                    // 3. Cập nhật lastCheck = updated_at của DB (+ 1ms để tránh đọc lại bản ghi cũ)
                    lastCheck = new Date(row.updated_at.getTime() + 1);
                }
            }
        } catch (err) {
            console.error("❌ [CDC Error]:", err.message);
        }

        // Đợi 2 giây rồi quét tiếp
        setTimeout(poll, 2000);
    };

    // Bắt đầu vòng lặp
    poll();
}

// Xử lý lỗi kết nối
pool.on('error', (err) => console.error('Lỗi CockroachDB:', err));
redis.on('error', (err) => console.error('Lỗi Redis:', err));

watchChanges();