// Tab switching
function showTab(tabId) {
  document.querySelectorAll('.tab-content').forEach(tab => tab.style.display = 'none');
  document.getElementById(tabId).style.display = 'block';
  document.querySelectorAll('.tabs button').forEach(btn => btn.classList.remove('active'));
  const idx = ['open','lock','balance','transfer','history'].indexOf(tabId);
  if(idx>=0) document.querySelectorAll('.tabs button')[idx].classList.add('active');
}
showTab('open');

// Helper: API base URL
const API_BASE = 'http://localhost:3000/api/v1';

// Mở tài khoản
const openForm = document.getElementById('openAccountForm');
openForm.onsubmit = async (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(openForm));
  const res = await fetch(`${API_BASE}/accounts/open`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  });
  const result = await res.json();
  document.getElementById('openAccountResult').innerText = result.message || result.error || JSON.stringify(result);
};

// Khóa/Mở khóa tài khoản
const lockForm = document.getElementById('lockAccountForm');
lockForm.onsubmit = async (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(lockForm));
  const res = await fetch(`${API_BASE}/accounts/lock`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  });
  const result = await res.json();
  document.getElementById('lockAccountResult').innerText = result.message || result.error || JSON.stringify(result);
};

// Xem số dư
const balanceForm = document.getElementById('balanceForm');
balanceForm.onsubmit = async (e) => {
  e.preventDefault();
  const stk = balanceForm.stk.value;
  const res = await fetch(`${API_BASE}/accounts/balance/${stk}`);
  const result = await res.json();
  document.getElementById('balanceResult').innerText = result.balance !== undefined ? `Số dư: ${result.balance}` : (result.error || JSON.stringify(result));
};

// Chuyển khoản
const transferForm = document.getElementById('transferForm');
transferForm.onsubmit = async (e) => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(transferForm));
  const res = await fetch(`${API_BASE}/transactions/transfer`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data)
  });
  const result = await res.json();
  document.getElementById('transferResult').innerText = result.message || result.error || JSON.stringify(result);
};

// Lịch sử giao dịch
const historyForm = document.getElementById('historyForm');
historyForm.onsubmit = async (e) => {
  e.preventDefault();
  const stk = historyForm.stk.value;
  const res = await fetch(`${API_BASE}/transactions/history/${stk}`);
  const result = await res.json();
  if(Array.isArray(result)) {
    document.getElementById('historyResult').innerHTML = '<ul>' + result.map(tx => `<li>${JSON.stringify(tx)}</li>`).join('') + '</ul>';
  } else {
    document.getElementById('historyResult').innerText = result.error || JSON.stringify(result);
  }
};
