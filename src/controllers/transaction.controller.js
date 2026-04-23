const { pool, redis } = require('../config/db');

// 3. Nghiệp vụ: Chuyển khoản nội bộ (Internal Transfer)
exports.internalTransfer = async (req, res) => {
    const { from_stk, to_stk, amount, description } = req.body;
    
    // 1. Kiểm tra Idempotency (Chống bấm 2 lần do lag mạng)
    const lockKey = `bank:v1:tx:lock:${from_stk}`;
    const acquiredLock = await redis.set(lockKey, "processing", "NX", "EX", 10);
    if (!acquiredLock) return res.status(429).send("Giao dịch đang được xử lý, vui lòng đợi...");

    const client = await pool.connect();

    try {
        // 2. Kiểm tra nhanh trạng thái Locked trên Redis
        const senderStatus = await redis.hget(`bank:v1:acc:info:${from_stk}`, "status");
        const receiverStatus = await redis.hget(`bank:v1:acc:info:${to_stk}`, "status");
        if (senderStatus === 'locked' || receiverStatus === 'locked') {
            throw new Error("Một trong hai tài khoản đang bị khóa!");
        }

        // 3. Thực thi Giao dịch phân tán (CockroachDB ACID)
        await client.query('BEGIN');

        // Kiểm tra số dư & Trừ tiền tài khoản A
        const deductRes = await client.query(
            "UPDATE accounts SET balance = balance - $1 WHERE account_number = $2 AND balance >= $1 AND status = 'active' RETURNING balance",
            [amount, from_stk]
        );
        if (deductRes.rowCount === 0) throw new Error("Số dư không đủ hoặc tài khoản bị khóa");

        // Cộng tiền tài khoản B
        await client.query(
            "UPDATE accounts SET balance = balance + $1 WHERE account_number = $2 AND status = 'active'",
            [amount, to_stk]
        );

        // Ghi log giao dịch vào bảng transactions
        await client.query(
            "INSERT INTO transactions (from_account_id, to_account_id, amount, description, status) VALUES ((SELECT account_id FROM accounts WHERE account_number=$1), (SELECT account_id FROM accounts WHERE account_number=$2), $3, $4, 'success')",
            [from_stk, to_stk, amount, description]
        );

        await client.query('COMMIT');

        // 4. Cập nhật Cache (Chiến lược Write-through / Invalidation)
        // Xóa cache cũ để lần sau khách xem số dư sẽ load số mới từ DB
        await redis.del(`bank:v1:acc:info:${from_stk}`);
        await redis.del(`bank:v1:acc:info:${to_stk}`);

        // Lưu 5 giao dịch gần nhất vào Redis List (Tùy chọn nâng cao)
        const historyKey = `bank:v1:acc:tx:${from_stk}`;
        await redis.lpush(historyKey, JSON.stringify({ to: to_stk, amount, date: new Date() }));
        await redis.ltrim(historyKey, 0, 4); 

        res.json({ message: "Chuyển tiền thành công!" });
    } catch (error) {
        await client.query('ROLLBACK');
        res.status(500).json({ error: error.message });
    } finally {
        // Giải phóng khóa và kết nối
        await redis.del(lockKey);
        client.release();
    }
};

// 5. Nghiệp vụ: Xem lịch sử giao dịch (Transaction History)
exports.getTransactionHistory = async (req, res) => {
    const { stk } = req.params;

    try {
        // Ưu tiên lấy nhanh 5 giao dịch từ Redis
        const quickHistory = await redis.lrange(`bank:v1:acc:tx:${stk}`, 0, 4);
        
        // Nếu muốn xem đầy đủ thì truy vấn CockroachDB
        const dbRes = await pool.query(
            `SELECT t.* FROM transactions t 
             JOIN accounts a ON t.from_account_id = a.account_id 
             WHERE a.account_number = $1 ORDER BY t.created_at DESC LIMIT 20`,
            [stk]
        );

        res.json({
            recent_redis: quickHistory.map(item => JSON.parse(item)),
            full_history_db: dbRes.rows
        });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};