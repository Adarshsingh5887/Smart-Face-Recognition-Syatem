const LAST_RECOGNITION_KEY = 'fra_last_recognition_v1';

function formatDateTime(ts) {
  const d = new Date(ts);
  return d.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
}

function updateHeaderAuthOnResult() {
  const authButtons = document.getElementById('auth-buttons');
  const userInfo = document.getElementById('user-info');
  const userNameDisplay = document.getElementById('user-name-display');
  const headerLogoutBtn = document.getElementById('header-logout-btn');
  const session = window.Auth.getSession();

  if (session) {
    if (authButtons) authButtons.style.display = 'none';
    if (userInfo) userInfo.style.display = 'flex';
    if (userNameDisplay) userNameDisplay.textContent = session.name || session.email;
  } else {
    if (authButtons) authButtons.style.display = 'flex';
    if (userInfo) userInfo.style.display = 'none';
  }

  if (headerLogoutBtn) {
    headerLogoutBtn.onclick = () => {
      window.Auth.logout();
      window.location.href = './login.html';
    };
  }
}

document.addEventListener('DOMContentLoaded', () => {
  // Header auth state
  updateHeaderAuthOnResult();

  // Clock
  const clockTimeEl = document.getElementById('clock-time');
  if (clockTimeEl) {
    const updateClock = () => {
      const now = new Date();
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      const ss = String(now.getSeconds()).padStart(2, '0');
      clockTimeEl.textContent = `${hh}:${mm}:${ss}`;
    };
    updateClock();
    setInterval(updateClock, 1000);
  }

  const statusEl = document.getElementById('result-status');
  const confEl = document.getElementById('result-confidence');
  const attemptsEl = document.getElementById('result-attempts');
  const timeEl = document.getElementById('result-time');
  const subtitleEl = document.getElementById('result-subtitle');

  let payload = null;
  try {
    payload = JSON.parse(sessionStorage.getItem(LAST_RECOGNITION_KEY) || 'null');
  } catch {
    payload = null;
  }

  if (!payload) {
    if (statusEl) statusEl.textContent = 'No Data';
    if (confEl) confEl.textContent = '--';
    if (attemptsEl) attemptsEl.textContent = '0';
    if (timeEl) timeEl.textContent = '--';
    if (subtitleEl) {
      subtitleEl.textContent = 'We could not find a recent face recognition attempt. Please run recognition again.';
    }
  } else {
    const isSuccess = payload.status === 'success';
    if (statusEl) statusEl.textContent = isSuccess ? 'Access Granted' : 'Access Denied';
    if (confEl) {
      confEl.textContent =
        typeof payload.confidence === 'number'
          ? `${Math.round(payload.confidence * 100)}%`
          : '--';
    }
    if (attemptsEl) attemptsEl.textContent = String(payload.attempts || 0);
    if (timeEl) timeEl.textContent = payload.at ? formatDateTime(payload.at) : '--';
    if (subtitleEl) {
      subtitleEl.textContent = isSuccess
        ? 'Your identity has been verified. You can now safely move to the secure vault.'
        : 'Your face did not match the registered profile. Review the details below and try again.';
    }
  }

  const goToVaultBtn = document.getElementById('go-to-vault');
  const tryAgainBtn = document.getElementById('try-again');

  if (goToVaultBtn) {
    goToVaultBtn.addEventListener('click', () => {
      const session = window.Auth.getSession();
      if (!session) {
        window.location.href = './login.html';
        return;
      }
      // Only allow vault navigation on successful recognition
      if (payload && payload.status === 'success') {
        window.location.href = './vault.html';
      } else {
        alert('Vault access is only available after a successful face recognition. Please try again.');
      }
    });
  }

  if (tryAgainBtn) {
    tryAgainBtn.addEventListener('click', () => {
      window.location.href = './index.html#recognition';
    });
  }
});

