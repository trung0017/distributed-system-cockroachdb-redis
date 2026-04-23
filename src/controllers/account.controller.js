const { pool, redis } = require('../config/db');
const { randomBytes } = require('crypto');

// Helper: Tạo số tài khoản unique (10 ký tự hex ngẫu nhiên)
function generateAccountNumber() {
    return 'STK' + randomBytes(5).toString('hex').toUpperCase();
}

// 1. Nghiệp vụ: Mở tài khoản (Open Account)
exports.openAccount = async (req, res) => {
    const { full_name, gender, phone, identity_number, initial_balance = 0 } = req.body;
    const client = await pool.connect();
    
    try {
        await client.query('BEGIN');

        // Tạo thông tin khách hàng
        const customerRes = await client.query(
            `INSERT INTO customers (full_name, gender, phone, identity_number) 
             VALUES ($1, $2, $3, $4) RETURNING customer_id`,
            [full_name, gender, phone, identity_number]
        );
        const customerId = customerRes.rows[0].customer_id;

        // Tạo số tài khoản unique bằng crypto (tránh collision)
        const account_number = generateAccountNumber();

        // Tạo bảng accounts trong CockroachDB
        const accountRes = await client.query(
            `INSERT INTO accounts (customer_id, account_number, balance, status) 
             VALUES ($1, $2, $3, 'active') RETURNING *`,
            [customerId, account_number, initial_balance]
        );

        await client.query('COMMIT');

        // Khởi tạo Cache trên Redis (HMSET)
        const cacheKey = `bank:v1:acc:info:${account_number}`;
        await redis.hmset(cacheKey, {
            full_name,
            balance: initial_balance,
            status: 'active',
            account_number
        });

        res.status(201).json({ message: "Mở tài khoản thành công", data: accountRes.rows[0] });
    } catch (error) {
        await client.query('ROLLBACK');
        res.status(500).json({ error: error.message });
    } finally {
        client.release();
    }
};

// 2. Nghiệp vụ: Khóa/Mở khóa tài khoản
exports.toggleLock = async (req, res) => {
    const { account_number, new_status } = req.body;

    // Validate new_status chỉ nhận 2 giá trị hợp lệ
    if (!['locked', 'active'].includes(new_status)) {
        return res.status(400).json({ error: "new_status chỉ được là 'locked' hoặc 'active'" });
    }

    try {
        // Cập nhật CockroachDB
        const result = await pool.query(
            "UPDATE accounts SET status = $1 WHERE account_number = $2 RETURNING account_number",
            [new_status, account_number]
        );

        if (result.rowCount === 0) {
            return res.status(404).json({ error: "Không tìm thấy tài khoản" });
        }

        // Cập nhật Redis ngay lập tức (Bảo mật tức thì)
        const cacheKey = `bank:v1:acc:info:${account_number}`;
        await redis.hset(cacheKey, "status", new_status);

        res.json({ message: `Đã chuyển trạng thái tài khoản sang ${new_status}` });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};

// 4. Nghiệp vụ: Xem số dư (Balance Inquiry - Chiến lược Read-aside)
exports.getBalance = async (req, res) => {
    const { stk } = req.params;
    const cacheKey = `bank:v1:acc:info:${stk}`;

    try {
        // Bước 1: App truy vấn vào Redis
        const cachedData = await redis.hgetall(cacheKey);

        // Bước 2: Nếu thấy (Cache Hit)
        if (Object.keys(cachedData).length > 0) {
            console.log("Lấy dữ liệu từ Redis (Tốc độ < 1ms)");
            return res.json({ source: 'cache', data: cachedData });
        }

        // Bước 3: Nếu không thấy (Cache Miss) -> Truy vấn CockroachDB
        console.log("Cache Miss, đang truy vấn CockroachDB...");
        const dbRes = await pool.query(
            "SELECT a.*, c.full_name FROM accounts a JOIN customers c ON a.customer_id = c.customer_id WHERE a.account_number = $1",
            [stk]
        );

        if (dbRes.rows.length === 0) return res.status(404).send("Không tìm thấy STK");

        const account = dbRes.rows[0];

        // Ghi lại vào Redis để phục vụ lần sau
        await redis.hmset(cacheKey, {
            full_name: account.full_name,
            balance: account.balance,
            status: account.status
        });
        await redis.expire(cacheKey, 3600); // Hết hạn sau 1 giờ

        res.json({ source: 'database', data: account });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
};