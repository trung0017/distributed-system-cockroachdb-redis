const express = require('express');
const router = express.Router();
const accountCtrl = require('../controllers/account.controller');
const transCtrl = require('../controllers/transaction.controller');

// Account Routes
router.post('/accounts/open', accountCtrl.openAccount);
router.patch('/accounts/lock', accountCtrl.toggleLock);
router.get('/accounts/balance/:stk', accountCtrl.getBalance);

// Transaction Routes
router.post('/transactions/transfer', transCtrl.internalTransfer);
router.get('/transactions/history/:stk', transCtrl.getTransactionHistory);

module.exports = router;