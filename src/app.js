require('dotenv').config();
const express = require('express');
const cors = require('cors');
const apiRoutes = require('./routes/api');

const app = express();

// Cho phép frontend gọi API từ domain khác (CORS)
app.use(cors({
  origin: process.env.CORS_ORIGIN || '*', // Đặt domain frontend vào .env khi deploy thực tế
  methods: ['GET', 'POST', 'PATCH', 'DELETE'],
}));

app.use(express.json());
app.use('/api/v1', apiRoutes);

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Banking Server đang chạy trên port ${PORT}`);
});