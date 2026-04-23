# Banking System — CockroachDB + Redis

Hệ thống ngân hàng demo sử dụng **Node.js + Express**, **CockroachDB** (ACID distributed DB) và **Redis** (cache layer), minh họa các pattern caching quan trọng trong hệ thống phân tán.

---

## 📌 Tổng quan kiến trúc

```
┌─────────────┐        ┌──────────────────┐        ┌─────────────────┐
│  Frontend   │──HTTP──│  Express Server  │───────▶│   CockroachDB   │
│ (Vanilla JS)│        │   (Node.js :3000)│        │  (Primary DB)   │
└─────────────┘        └──────────────────┘        └────────┬────────┘
                                │                           │
                                ▼                           │
                        ┌──────────────┐                    │
                        │    Redis     │◀──── CDC Worker ───┘
                        │   (Cache)    │      (polling 2s)
                        └──────────────┘
```

### Redis Cache Strategies

| Strategy | Áp dụng cho |
|----------|-------------|
| **Cache-Aside (Read-aside)** | Xem số dư tài khoản |
| **Write Invalidation** | Sau mỗi lần chuyển khoản |
| **Redis List** | Lưu 5 giao dịch gần nhất |
| **Distributed Lock (NX)** | Chống duplicate request khi chuyển khoản |

---

## 📂 Cấu trúc dự án

```
├── src/
│   ├── app.js                       # Entry point — Express server
│   ├── cdc-worker.js                # Change Data Capture worker
│   ├── config/
│   │   └── db.js                    # Kết nối CockroachDB + Redis
│   ├── controllers/
│   │   ├── account.controller.js    # Mở TK, khóa TK, xem số dư
│   │   └── transaction.controller.js# Chuyển khoản, lịch sử GD
│   └── routes/
│       └── api.js                   # Định nghĩa API endpoints
├── frontend/
│   ├── index.html                   # Demo UI (5 tab)
│   ├── script.js                    # Fetch API calls
│   └── style.css
├── setup.sql                        # Schema + 1000 seed records
├── .env.example                     # Mẫu biến môi trường
└── package.json
```

---

## 🗄️ Database Schema

```sql
banks        -- Danh sách ngân hàng (VCB, TCB, ACB, MBB...)
customers    -- Thông tin khách hàng (1000 mẫu)
accounts     -- Tài khoản ngân hàng  (1000 mẫu, balance ≥ 0)
transactions -- Lịch sử giao dịch   (1000 mẫu)
```

> **Database**: CockroachDB (cú pháp tương thích PostgreSQL, dùng `pg` driver)

---

## 🚀 Hướng dẫn cài đặt & chạy

### 1. Yêu cầu hệ thống

- Node.js ≥ 18
- [CockroachDB](https://www.cockroachlabs.com/docs/stable/install-cockroachdb.html) (local hoặc Serverless)
- [Redis](https://redis.io/docs/install/) (local hoặc Redis Cloud)

### 2. Clone & cài dependencies

```bash
git clone <repo-url>
cd distributed-system-cockroachdb-redis
npm install
```

### 3. Cấu hình môi trường

```bash
cp .env.example .env
# Mở .env và điền DATABASE_URL, REDIS_HOST, REDIS_PORT
```

### 4. Tạo schema & seed data

```bash
# Khởi động CockroachDB local (nếu chưa chạy)
cockroach start-single-node --insecure --background

# Chạy setup SQL
cockroach sql --insecure < setup.sql
```

### 5. Chạy server

```bash
# Terminal 1 — API Server
npm start

# Terminal 2 — CDC Worker (đồng bộ DB → Redis)
npm run cdc
```

### 6. Mở frontend

Mở file `frontend/index.html` trong trình duyệt (hoặc dùng Live Server).

---

## 🔌 API Endpoints

Base URL: `http://localhost:3000/api/v1`

| Method | Endpoint | Mô tả |
|--------|----------|-------|
| `POST` | `/accounts/open` | Mở tài khoản mới |
| `PATCH` | `/accounts/lock` | Khóa / mở khóa tài khoản |
| `GET` | `/accounts/balance/:stk` | Xem số dư (Cache-Aside) |
| `POST` | `/transactions/transfer` | Chuyển khoản nội bộ |
| `GET` | `/transactions/history/:stk` | Lịch sử giao dịch |

### Ví dụ request

```bash
# Mở tài khoản
curl -X POST http://localhost:3000/api/v1/accounts/open \
  -H "Content-Type: application/json" \
  -d '{"full_name":"Nguyen Van A","gender":"Male","phone":"0901234567","identity_number":"012345678","initial_balance":500000}'

# Chuyển khoản
curl -X POST http://localhost:3000/api/v1/transactions/transfer \
  -H "Content-Type: application/json" \
  -d '{"from_stk":"STK3A9F2C1B4D","to_stk":"STK1B2C3D4E5F","amount":100000,"description":"Chuyen tien test"}'

# Xem số dư
curl http://localhost:3000/api/v1/accounts/balance/STK3A9F2C1B4D
```

---

## 💡 Chi tiết luồng Chuyển khoản

```
1. Acquire Distributed Lock (Redis SET NX EX 10s) → chống double-submit
2. Kiểm tra trạng thái tài khoản từ Redis                → phản hồi tức thì nếu bị khóa
3. BEGIN TRANSACTION (CockroachDB ACID)
4.   UPDATE balance -= amount  (kiểm tra balance ≥ amount)
5.   UPDATE balance += amount  (tài khoản đích)
6.   INSERT log vào bảng transactions
7. COMMIT
8. Xóa Redis cache cả 2 tài khoản (Cache Invalidation)
9. LPUSH + LTRIM lịch sử giao dịch vào Redis List
10. Release Lock
```

---

## 🔄 CDC Worker

`cdc-worker.js` là background process độc lập, polling CockroachDB mỗi 2 giây:

```
Khởi động → Lấy `now()` từ DB để đồng bộ timezone
Mỗi 2s   → SELECT accounts WHERE updated_at > lastCheck
           → Nếu có thay đổi: HMSET vào Redis
           → Cập nhật lastCheck
```

> **Dùng để**: Đồng bộ cache khi có cập nhật ngoài vòng API (batch job, admin SQL...).

---

## 🧰 Tech Stack

| Công nghệ | Vai trò |
|-----------|---------|
| Node.js + Express | REST API server |
| CockroachDB | Distributed ACID database (PostgreSQL-compatible) |
| Redis (ioredis) | Cache, Distributed Lock, History List |
| Vanilla JS | Frontend demo UI |

---

## 📄 License

MIT
