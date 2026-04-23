-- setup.sql
DROP TABLE IF EXISTS transactions;
DROP TABLE IF EXISTS accounts;
DROP TABLE IF EXISTS customers;
DROP TABLE IF EXISTS banks;

CREATE TABLE banks (
    bank_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bank_code STRING UNIQUE NOT NULL,
    bank_name STRING NOT NULL,
    is_internal BOOLEAN DEFAULT false,
    INDEX (is_internal)
);

CREATE TABLE customers (
    customer_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    full_name STRING NOT NULL,
    gender STRING CHECK (gender IN ('Male', 'Female', 'Other')),
    identity_number STRING UNIQUE NOT NULL,
    phone STRING UNIQUE NOT NULL,
    created_at TIMESTAMP DEFAULT now(),
    INDEX (identity_number),
    INDEX (phone)
);

CREATE TABLE accounts (
    account_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id UUID REFERENCES customers(customer_id) ON DELETE CASCADE,
    bank_id UUID REFERENCES banks(bank_id),
    account_number STRING UNIQUE NOT NULL,
    balance DECIMAL(20,2) DEFAULT 0 CHECK (balance >= 0),
    status STRING DEFAULT 'active' CHECK (status IN ('active', 'locked')),
    updated_at TIMESTAMP DEFAULT now(),
    INDEX (account_number)
);

CREATE TABLE transactions (
    transaction_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    from_account_id UUID REFERENCES accounts(account_id),
    to_account_id UUID REFERENCES accounts(account_id),
    amount DECIMAL(20,2) NOT NULL CHECK (amount > 0),
    description STRING,
    status STRING DEFAULT 'success',
    created_at TIMESTAMP DEFAULT now()
);

-- 1. Thêm một số ngân hàng khác để làm phong phú dữ liệu
INSERT INTO banks (bank_code, bank_name, is_internal) VALUES
('VCB', 'Vietcombank', false),
('TCB', 'Techcombank', false),
('ACB', 'Asia Commercial Bank', false),
('MBB', 'MB Bank', false);

-- 2. Tạo 1000 khách hàng (Customers)
-- Sử dụng mảng tên để ngẫu nhiên hóa dữ liệu
INSERT INTO customers (full_name, gender, identity_number, phone)
SELECT 
    (ARRAY['Nguyễn Văn ', 'Trần Thị ', 'Lê Hoàng ', 'Phạm Minh ', 'Hoàng Anh '])[1 + mod(i, 5)] || 
    (ARRAY['An', 'Bình', 'Chi', 'Dũng', 'Em', 'Giang', 'Hương', 'Khánh', 'Linh', 'Nam'])[1 + mod(i, 10)] as full_name,
    (ARRAY['Male', 'Female', 'Other'])[1 + mod(i, 3)] as gender,
    (100000000 + i)::STRING as identity_number, -- Đảm bảo Unique
    ('090' || lpad(i::STRING, 7, '0')) as phone     -- Đảm bảo Unique
FROM generate_series(1, 1000) AS i;

-- 3. Tạo 1000 tài khoản (Accounts)
-- Mỗi khách hàng sẽ có 1 tài khoản, gán ngẫu nhiên vào ngân hàng nội bộ hoặc liên ngân hàng
INSERT INTO accounts (customer_id, bank_id, account_number, balance, status)
SELECT 
    customer_id,
    (SELECT bank_id FROM banks ORDER BY random() LIMIT 1),
    (1000000000 + row_number() OVER ())::STRING, -- Số tài khoản duy nhất
    (random() * 10000000)::DECIMAL(20,2),        -- Số dư ngẫu nhiên từ 0 đến 10 triệu
    'active'
FROM customers;

-- 4. Tạo 1000 giao dịch mẫu (Transactions)
-- Lấy ngẫu nhiên từ_tài_khoản và đến_tài_khoản
INSERT INTO transactions (from_account_id, to_account_id, amount, description, status)
SELECT 
    a1.account_id as from_account_id,
    a2.account_id as to_account_id,
    (random() * 500000)::DECIMAL(20,2) + 1000, -- Số tiền từ 1000 đến 500k
    'Chuyen khoan demo noi dung ' || i as description,
    'success'
FROM 
    (SELECT account_id, row_number() OVER () as rn FROM accounts) a1
JOIN 
    (SELECT account_id, row_number() OVER () as rn FROM accounts) a2
ON a1.rn = i AND a2.rn = (1001 - i) -- Đảm bảo không chuyển cho chính mình trong demo đơn giản này
CROSS JOIN generate_series(1, 1000) AS i
WHERE i <= 1000;