// Vault data management
const VAULT_ENTRIES_KEY = 'fra_vault_entries_v1';
const VAULT_PHOTOS_KEY = 'fra_vault_photos_v1';
const VAULT_ACCESS_LOGS_KEY = 'fra_vault_logs_v1';
const VAULT_PRIVACY_SETTINGS_KEY = 'fra_vault_privacy_v1';
const MODEL_URL = 'https://justadudewhohacks.github.io/face-api.js/models';

// Face matching threshold - lower = stricter (0.5 is very strict)
const FACE_MATCH_THRESHOLD = 0.5;

// Warning system state
let vaultWarningCount = 0;
let vaultIsBlocked = false;
let vaultBlockEndTime = 0;
let vaultFailedAttempts = 0;

function getVaultKey(userId, key) {
  return `${key}_${userId}`;
}

function readEntries(userId) {
  try {
    return JSON.parse(localStorage.getItem(getVaultKey(userId, VAULT_ENTRIES_KEY)) || '[]');
  } catch {
    return [];
  }
}

function writeEntries(userId, entries) {
  localStorage.setItem(getVaultKey(userId, VAULT_ENTRIES_KEY), JSON.stringify(entries));
}

function readPhotos(userId) {
  try {
    return JSON.parse(localStorage.getItem(getVaultKey(userId, VAULT_PHOTOS_KEY)) || '[]');
  } catch {
    return [];
  }
}

function writePhotos(userId, photos) {
  localStorage.setItem(getVaultKey(userId, VAULT_PHOTOS_KEY), JSON.stringify(photos));
}

function readAccessLogs(userId) {
  try {
    return JSON.parse(localStorage.getItem(getVaultKey(userId, VAULT_ACCESS_LOGS_KEY)) || '[]');
  } catch {
    return [];
  }
}

function writeAccessLog(userId, success, reason = '') {
  const logs = readAccessLogs(userId);
  logs.unshift({
    timestamp: Date.now(),
    success,
    reason
  });
  // Keep only last 50 logs
  if (logs.length > 50) logs.pop();
  localStorage.setItem(getVaultKey(userId, VAULT_ACCESS_LOGS_KEY), JSON.stringify(logs));
}

function readPrivacySettings(userId) {
  try {
    const settings = JSON.parse(localStorage.getItem(getVaultKey(userId, VAULT_PRIVACY_SETTINGS_KEY)) || '{}');
    return {
      autoLogout: settings.autoLogout !== false,
      sessionTimeout: settings.sessionTimeout || 15,
      requireFaceEachTime: settings.requireFaceEachTime || false,
      showAccessLogs: settings.showAccessLogs !== false
    };
  } catch {
    return {
      autoLogout: true,
      sessionTimeout: 15,
      requireFaceEachTime: false,
      showAccessLogs: true
    };
  }
}

function writePrivacySettings(userId, settings) {
  localStorage.setItem(getVaultKey(userId, VAULT_PRIVACY_SETTINGS_KEY), JSON.stringify(settings));
}

function checkVaultBlockStatus(statusEl, startBtn) {
  if (vaultIsBlocked && Date.now() < vaultBlockEndTime) {
    const remainingSeconds = Math.ceil((vaultBlockEndTime - Date.now()) / 1000);
    if (statusEl) {
      statusEl.textContent = `⏱️ Blocked for ${remainingSeconds} seconds. Please wait...`;
      statusEl.style.color = '#dc2626';
    }
    if (startBtn) startBtn.disabled = true;
    return true;
  } else if (vaultIsBlocked && Date.now() >= vaultBlockEndTime) {
    // Block period ended
    vaultIsBlocked = false;
    vaultBlockEndTime = 0;
    if (statusEl) {
      statusEl.textContent = 'Block period ended. You can try again.';
      statusEl.style.color = '#3b82f6';
    }
    if (startBtn) startBtn.disabled = false;
    return false;
  }
  return false;
}

function handleVaultFaceMismatch(statusEl, errorEl, startBtn, retryBtn) {
  vaultFailedAttempts++;
  vaultWarningCount++;
  
  if (vaultWarningCount <= 3) {
    // Show warning
    if (statusEl) {
      statusEl.textContent = `⚠️ Warning ${vaultWarningCount}/3: Face does not match. Please try again.`;
      statusEl.style.color = '#f59e0b';
    }
    if (errorEl) {
      errorEl.textContent = `Warning ${vaultWarningCount}/3: Face verification failed. Please ensure you are using the same face as registered.`;
      errorEl.style.display = 'block';
      errorEl.style.color = '#f59e0b';
    }
    if (retryBtn) retryBtn.style.display = 'block';
    if (startBtn) startBtn.style.display = 'none';
  } else if (vaultWarningCount === 4) {
    // First block: 30 seconds
    vaultIsBlocked = true;
    vaultBlockEndTime = Date.now() + 30000; // 30 seconds
    if (statusEl) {
      statusEl.textContent = '⏱️ Too many failed attempts. Blocked for 30 seconds.';
      statusEl.style.color = '#dc2626';
    }
    if (errorEl) {
      errorEl.textContent = 'Too many failed attempts. You have been blocked for 30 seconds.';
      errorEl.style.display = 'block';
      errorEl.style.color = '#dc2626';
    }
    if (startBtn) startBtn.disabled = true;
    if (retryBtn) retryBtn.style.display = 'none';
    
    // Update countdown
    const blockInterval = setInterval(() => {
      if (!checkVaultBlockStatus(statusEl, startBtn)) {
        clearInterval(blockInterval);
        if (statusEl) {
          statusEl.textContent = 'Block period ended. You can try again.';
          statusEl.style.color = '#3b82f6';
        }
        if (errorEl) errorEl.style.display = 'none';
        if (retryBtn) retryBtn.style.display = 'block';
      }
    }, 1000);
  } else if (vaultWarningCount === 5) {
    // Second block: 60 seconds
    vaultIsBlocked = true;
    vaultBlockEndTime = Date.now() + 60000; // 60 seconds
    if (statusEl) {
      statusEl.textContent = '⏱️ Still not matching. Blocked for 60 seconds.';
      statusEl.style.color = '#dc2626';
    }
    if (errorEl) {
      errorEl.textContent = 'Still not matching. You have been blocked for 60 seconds.';
      errorEl.style.display = 'block';
      errorEl.style.color = '#dc2626';
    }
    if (startBtn) startBtn.disabled = true;
    if (retryBtn) retryBtn.style.display = 'none';
    
    // Update countdown
    const blockInterval = setInterval(() => {
      if (!checkVaultBlockStatus(statusEl, startBtn)) {
        clearInterval(blockInterval);
        if (statusEl) {
          statusEl.textContent = 'Block period ended. You can try again.';
          statusEl.style.color = '#3b82f6';
        }
        if (errorEl) errorEl.style.display = 'none';
        if (retryBtn) retryBtn.style.display = 'block';
      }
    }, 1000);
  } else {
    // Final block: Contact owner
    vaultIsBlocked = true;
    if (statusEl) {
      statusEl.textContent = '🚫 Access denied. Please contact the owner for assistance.';
      statusEl.style.color = '#dc2626';
    }
    if (errorEl) {
      errorEl.textContent = 'Access has been permanently blocked. Please contact the owner: 8005067042 / 7607180471';
      errorEl.style.display = 'block';
      errorEl.style.color = '#dc2626';
    }
    if (startBtn) startBtn.disabled = true;
    if (retryBtn) retryBtn.style.display = 'none';
    
    // Show alert
    alert('Access has been permanently blocked due to multiple failed face recognition attempts. Please contact the owner for assistance.\n\nContact: 8005067042 / 7607180471');
  }
}

// Face verification function with warning system
async function verifyFace(userId) {
  // Check if blocked
  const statusEl = document.getElementById('verify-status');
  const startBtn = document.getElementById('start-verify-camera');
  if (checkVaultBlockStatus(statusEl, startBtn)) {
    return { success: false, reason: 'Currently blocked. Please wait.' };
  }

  const registeredDescriptor = window.Auth.getUserFaceDescriptor(userId);
  if (!registeredDescriptor) {
    return { success: false, reason: 'No registered face found' };
  }

  const videoEl = document.getElementById('verify-video');
  const canvasEl = document.getElementById('verify-canvas');
  const errorEl = document.getElementById('verify-error');
  const retryBtn = document.getElementById('retry-verification');

  try {
    // Start camera
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user' },
      audio: false
    });
    videoEl.srcObject = stream;
    await videoEl.play();

    // Wait for video to be ready
    await new Promise((resolve) => {
      if (videoEl.readyState >= 1) return resolve();
      videoEl.onloadedmetadata = () => resolve();
    });

    canvasEl.width = videoEl.videoWidth;
    canvasEl.height = videoEl.videoHeight;

    statusEl.textContent = 'Scanning your face... Please look at the camera.';
    statusEl.style.color = '#3b82f6';
    if (errorEl) errorEl.style.display = 'none';

    // Try to detect and match face (up to 10 attempts)
    let matchFound = false;
    for (let attempt = 0; attempt < 10; attempt++) {
      const detections = await faceapi
        .detectAllFaces(videoEl, new faceapi.TinyFaceDetectorOptions())
        .withFaceLandmarks()
        .withFaceDescriptors();

      if (detections.length === 0) {
        statusEl.textContent = `No face detected. Attempt ${attempt + 1}/10...`;
        statusEl.style.color = '#f59e0b';
        await new Promise(resolve => setTimeout(resolve, 500));
        continue;
      }

      if (detections.length > 1) {
        statusEl.textContent = 'Multiple faces detected. Please ensure only your face is visible.';
        statusEl.style.color = '#f59e0b';
        await new Promise(resolve => setTimeout(resolve, 500));
        continue;
      }

      const detectedDescriptor = detections[0].descriptor;
      const faceMatcher = new faceapi.FaceMatcher([new faceapi.LabeledFaceDescriptors('user', [registeredDescriptor])]);
      const bestMatch = faceMatcher.findBestMatch(detectedDescriptor);

      if (bestMatch.distance < FACE_MATCH_THRESHOLD) {
        matchFound = true;
        statusEl.textContent = '✓ Face verified! Granting access...';
        statusEl.style.color = '#16a34a';
        
        // Reset warning count on successful match
        vaultWarningCount = 0;
        vaultFailedAttempts = 0;
        break;
      } else {
        statusEl.textContent = `Face doesn't match. Attempt ${attempt + 1}/10... (Confidence: ${(1 - bestMatch.distance).toFixed(2)})`;
        statusEl.style.color = '#f59e0b';
        await new Promise(resolve => setTimeout(resolve, 500));
      }
    }

    // Stop camera
    stream.getTracks().forEach(track => track.stop());
    videoEl.srcObject = null;

    if (matchFound) {
      return { success: true };
    } else {
      // Handle mismatch with warning system
      handleVaultFaceMismatch(statusEl, errorEl, startBtn, retryBtn);
      return { success: false, reason: 'Face verification failed. Your face does not match the registered face.' };
    }
  } catch (err) {
    console.error('Face verification error:', err);
    return { success: false, reason: 'Camera access error. Please check permissions.' };
  }
}

// Initialize vault page
document.addEventListener('DOMContentLoaded', async () => {
  // Load face-api models first
  await faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL);
  await faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL);
  await faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL);

  // Check authentication
  const session = window.Auth.getSession();
  if (!session) {
    window.location.href = './login.html';
    return;
  }

  // Check if face verification is required
  const privacySettings = readPrivacySettings(session.userId);
  const verificationModal = document.getElementById('face-verification-modal');
  const vaultContent = document.getElementById('vault-content');
  const startVerifyBtn = document.getElementById('start-verify-camera');
  const retryVerifyBtn = document.getElementById('retry-verification');
  const verifyErrorEl = document.getElementById('verify-error');
  const verifyPlaceholder = document.getElementById('verify-placeholder');
  const verifyVideo = document.getElementById('verify-video');

  let verificationPassed = false;

  // Check if verification was already passed in this session
  const sessionVerification = sessionStorage.getItem(`vault_verified_${session.userId}`);
  if (sessionVerification === 'true' && !privacySettings.requireFaceEachTime) {
    verificationPassed = true;
    verificationModal.style.display = 'none';
    vaultContent.style.display = 'block';
    writeAccessLog(session.userId, true, 'Session verification');
  } else {
    // Require face verification
    verificationModal.style.display = 'flex';
    vaultContent.style.display = 'none';
  }

  async function performVerification() {
    // Check if blocked before starting
    if (checkVaultBlockStatus(verifyStatusEl, startVerifyBtn)) {
      return;
    }

    verifyErrorEl.style.display = 'none';
    verifyPlaceholder.style.display = 'none';
    verifyVideo.style.display = 'block';
    startVerifyBtn.style.display = 'none';
    retryVerifyBtn.style.display = 'none';

    const result = await verifyFace(session.userId);
    
    if (result.success) {
      verificationPassed = true;
      sessionStorage.setItem(`vault_verified_${session.userId}`, 'true');
      writeAccessLog(session.userId, true, 'Face verification successful');
      
      // Reset warning count on success
      vaultWarningCount = 0;
      vaultFailedAttempts = 0;
      
      setTimeout(() => {
        verificationModal.style.display = 'none';
        vaultContent.style.display = 'block';
        initializeVault();
      }, 1000);
    } else {
      writeAccessLog(session.userId, false, result.reason);
      // Error display is handled in handleVaultFaceMismatch
      verifyPlaceholder.style.display = 'flex';
      verifyVideo.style.display = 'none';
      if (!vaultIsBlocked) {
        startVerifyBtn.style.display = 'block';
      }
    }
  }

  const verifyStatusEl = document.getElementById('verify-status');
  
  startVerifyBtn?.addEventListener('click', performVerification);
  retryVerifyBtn?.addEventListener('click', () => {
    retryVerifyBtn.style.display = 'none';
    verifyErrorEl.style.display = 'none';
    performVerification();
  });

  // If verification already passed, initialize vault immediately
  if (verificationPassed) {
    initializeVault();
  }

  function initializeVault() {
    const session = window.Auth.getSession();
    if (!session) return;

    const privacySettings = readPrivacySettings(session.userId);
    let sessionStartTime = Date.now();
    let lastActivityTime = Date.now();
    let inactivityTimer = null;
    let sessionTimer = null;

    // Update user info
    const userNameVault = document.getElementById('user-name-vault');
    if (userNameVault) {
      userNameVault.textContent = session.name || session.email;
    }

    // Update last access time
    const lastAccessEl = document.getElementById('last-access');
    if (lastAccessEl) {
      const logs = readAccessLogs(session.userId);
      const lastSuccess = logs.find(log => log.success);
      if (lastSuccess) {
        lastAccessEl.textContent = formatTimeAgo(lastSuccess.timestamp);
      } else {
        lastAccessEl.textContent = 'Now';
      }
    }

    // Session timer
    const sessionTimeEl = document.getElementById('session-time');
    function updateSessionTime() {
      if (sessionTimeEl) {
        const elapsed = Math.floor((Date.now() - sessionStartTime) / 1000);
        const minutes = Math.floor(elapsed / 60);
        const seconds = elapsed % 60;
        sessionTimeEl.textContent = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
      }
    }
    setInterval(updateSessionTime, 1000);
    updateSessionTime();

    // Auto-logout on inactivity
    function resetInactivityTimer() {
      lastActivityTime = Date.now();
      if (inactivityTimer) clearTimeout(inactivityTimer);
      
      if (privacySettings.autoLogout) {
        inactivityTimer = setTimeout(() => {
          alert('Session expired due to inactivity. Please verify your face again.');
          sessionStorage.removeItem(`vault_verified_${session.userId}`);
          window.location.reload();
        }, privacySettings.sessionTimeout * 60 * 1000);
      }
    }

    // Session timeout
    if (privacySettings.sessionTimeout) {
      sessionTimer = setTimeout(() => {
        alert('Session timeout. Please verify your face again.');
        sessionStorage.removeItem(`vault_verified_${session.userId}`);
        window.location.reload();
      }, privacySettings.sessionTimeout * 60 * 1000);
    }

    // Track user activity
    ['mousedown', 'mousemove', 'keypress', 'scroll', 'touchstart'].forEach(event => {
      document.addEventListener(event, resetInactivityTimer, { passive: true });
    });
    resetInactivityTimer();

  // Update user info
  const userNameVault = document.getElementById('user-name-vault');
  if (userNameVault) {
    userNameVault.textContent = session.name || session.email;
  }

    // Logout handler
    const logoutVaultBtn = document.getElementById('logout-vault-btn');
    if (logoutVaultBtn) {
      logoutVaultBtn.onclick = () => {
        sessionStorage.removeItem(`vault_verified_${session.userId}`);
        window.Auth.logout();
        window.location.href = './login.html';
      };
    }

    // Privacy settings button
    const privacySettingsBtn = document.getElementById('privacy-settings-btn');
    const privacySettingsModal = document.getElementById('privacy-settings-modal');
    const closePrivacyModal = document.getElementById('close-privacy-modal');
    const closePrivacySettingsBtn = document.getElementById('close-privacy-settings-btn');
    const savePrivacySettingsBtn = document.getElementById('save-privacy-settings-btn');

    if (privacySettingsBtn) {
      privacySettingsBtn.onclick = () => {
        // Load current settings
        const settings = readPrivacySettings(session.userId);
        document.getElementById('auto-logout-enabled').checked = settings.autoLogout;
        document.getElementById('session-timeout').value = settings.sessionTimeout;
        document.getElementById('require-face-each-time').checked = settings.requireFaceEachTime;
        document.getElementById('show-access-logs').checked = settings.showAccessLogs;
        privacySettingsModal.style.display = 'flex';
        document.body.style.overflow = 'hidden';
      };
    }

    if (closePrivacyModal) closePrivacyModal.onclick = () => { privacySettingsModal.style.display = 'none'; document.body.style.overflow = 'auto'; };
    if (closePrivacySettingsBtn) closePrivacySettingsBtn.onclick = () => { privacySettingsModal.style.display = 'none'; document.body.style.overflow = 'auto'; };
    if (savePrivacySettingsBtn) {
      savePrivacySettingsBtn.onclick = () => {
        const newSettings = {
          autoLogout: document.getElementById('auto-logout-enabled').checked,
          sessionTimeout: parseInt(document.getElementById('session-timeout').value),
          requireFaceEachTime: document.getElementById('require-face-each-time').checked,
          showAccessLogs: document.getElementById('show-access-logs').checked
        };
        writePrivacySettings(session.userId, newSettings);
        privacySettingsModal.style.display = 'none';
        document.body.style.overflow = 'auto';
        alert('Privacy settings saved!');
        if (newSettings.requireFaceEachTime) {
          sessionStorage.removeItem(`vault_verified_${session.userId}`);
        }
      };
    }

    // Access logs button
    const accessLogsBtn = document.getElementById('access-logs-btn');
    const accessLogsModal = document.getElementById('access-logs-modal');
    const accessLogsContent = document.getElementById('access-logs-content');
    const closeLogsModal = document.getElementById('close-logs-modal');
    const closeLogsBtn = document.getElementById('close-logs-btn');
    const clearLogsBtn = document.getElementById('clear-logs-btn');

    function renderAccessLogs() {
      if (!accessLogsContent) return;
      const logs = readAccessLogs(session.userId);
      
      if (logs.length === 0) {
        accessLogsContent.innerHTML = '<p style="text-align: center; color: #64748b; padding: 40px;">No access logs yet.</p>';
        return;
      }

      accessLogsContent.innerHTML = logs.map(log => `
        <div style="padding: 12px; border-bottom: 1px solid rgba(59, 130, 246, 0.2); display: flex; align-items: center; justify-content: space-between;">
          <div>
            <div style="display: flex; align-items: center; gap: 8px;">
              <span style="color: ${log.success ? '#16a34a' : '#dc2626'}; font-size: 18px;">${log.success ? '✓' : '✗'}</span>
              <span style="color: #1e40af; font-weight: 600;">${log.success ? 'Access Granted' : 'Access Denied'}</span>
            </div>
            ${log.reason ? `<div style="color: #64748b; font-size: 12px; margin-top: 4px; margin-left: 26px;">${escapeHtml(log.reason)}</div>` : ''}
          </div>
          <div style="color: #64748b; font-size: 12px; text-align: right;">
            ${formatDate(log.timestamp)}<br>
            ${formatTimeAgo(log.timestamp)}
          </div>
        </div>
      `).join('');
    }

    if (accessLogsBtn) {
      accessLogsBtn.onclick = () => {
        renderAccessLogs();
        accessLogsModal.style.display = 'flex';
        document.body.style.overflow = 'hidden';
      };
    }

    if (closeLogsModal) closeLogsModal.onclick = () => { accessLogsModal.style.display = 'none'; document.body.style.overflow = 'auto'; };
    if (closeLogsBtn) closeLogsBtn.onclick = () => { accessLogsModal.style.display = 'none'; document.body.style.overflow = 'auto'; };
    if (clearLogsBtn) {
      clearLogsBtn.onclick = () => {
        if (confirm('Are you sure you want to clear all access logs?')) {
          localStorage.removeItem(getVaultKey(session.userId, VAULT_ACCESS_LOGS_KEY));
          renderAccessLogs();
        }
      };
    }

    // Modal elements
    const entryModal = document.getElementById('entry-modal');
    const photoModal = document.getElementById('photo-modal');
    const entryDetailModal = document.getElementById('entry-detail-modal');
    const entryForm = document.getElementById('entry-form');
    const photoForm = document.getElementById('photo-form');
    const addEntryBtn = document.getElementById('add-entry-btn');
    const addPhotoBtn = document.getElementById('add-photo-btn');
    const entriesContainer = document.getElementById('vault-entries');
    const emptyState = document.getElementById('empty-state');
    const totalEntriesEl = document.getElementById('total-entries');
    const totalPhotosEl = document.getElementById('total-photos');

    let currentEditingId = null;

  // Open add entry modal
  if (addEntryBtn) {
    addEntryBtn.addEventListener('click', () => {
      currentEditingId = null;
      document.getElementById('modal-title').textContent = 'Add New Entry';
      entryForm.reset();
      entryModal.style.display = 'flex';
      document.body.style.overflow = 'hidden';
    });
  }

  // Open add photo modal
  if (addPhotoBtn) {
    addPhotoBtn.addEventListener('click', () => {
      photoForm.reset();
      document.getElementById('photo-preview').style.display = 'none';
      photoModal.style.display = 'flex';
      document.body.style.overflow = 'hidden';
    });
  }

  // Photo preview
  const photoFileInput = document.getElementById('photo-file');
  if (photoFileInput) {
    photoFileInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (file) {
        const reader = new FileReader();
        reader.onload = (event) => {
          document.getElementById('photo-preview-img').src = event.target.result;
          document.getElementById('photo-preview').style.display = 'block';
        };
        reader.readAsDataURL(file);
      }
    });
  }

  // Close modals
  function closeEntryModal() {
    entryModal.style.display = 'none';
    document.body.style.overflow = 'auto';
    currentEditingId = null;
  }

  function closePhotoModal() {
    photoModal.style.display = 'none';
    document.body.style.overflow = 'auto';
  }

  function closeDetailModal() {
    entryDetailModal.style.display = 'none';
    document.body.style.overflow = 'auto';
  }

  document.getElementById('close-entry-modal')?.addEventListener('click', closeEntryModal);
  document.getElementById('close-photo-modal')?.addEventListener('click', closePhotoModal);
  document.getElementById('close-detail-modal')?.addEventListener('click', closeDetailModal);
  document.getElementById('close-detail-btn')?.addEventListener('click', closeDetailModal);
  document.getElementById('cancel-entry-btn')?.addEventListener('click', closeEntryModal);
  document.getElementById('cancel-photo-btn')?.addEventListener('click', closePhotoModal);

  // Close modals on outside click
  [entryModal, photoModal, entryDetailModal].forEach(modal => {
    if (modal) {
      modal.addEventListener('click', (e) => {
        if (e.target === modal) {
          if (modal === entryModal) closeEntryModal();
          else if (modal === photoModal) closePhotoModal();
          else if (modal === entryDetailModal) closeDetailModal();
        }
      });
    }
  });

  // Save entry
  if (entryForm) {
    entryForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const title = document.getElementById('entry-title').value;
      const category = document.getElementById('entry-category').value;
      const content = document.getElementById('entry-content').value;
      const encrypted = document.getElementById('entry-encrypted').checked;

      const entries = readEntries(session.userId);
      const entry = {
        id: currentEditingId || crypto.randomUUID(),
        title,
        category,
        content,
        encrypted,
        createdAt: currentEditingId ? entries.find(e => e.id === currentEditingId)?.createdAt : Date.now(),
        updatedAt: Date.now()
      };

      if (currentEditingId) {
        const index = entries.findIndex(e => e.id === currentEditingId);
        if (index !== -1) entries[index] = entry;
      } else {
        entries.push(entry);
      }

      writeEntries(session.userId, entries);
      renderEntries();
      closeEntryModal();
    });
  }

  // Save photo
  if (photoForm) {
    photoForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const title = document.getElementById('photo-title').value;
      const file = document.getElementById('photo-file').files[0];

      if (!file) return;

      const reader = new FileReader();
      reader.onload = (event) => {
        const photos = readPhotos(session.userId);
        photos.push({
          id: crypto.randomUUID(),
          title,
          dataUrl: event.target.result,
          createdAt: Date.now()
        });
        writePhotos(session.userId, photos);
        renderEntries();
        closePhotoModal();
      };
      reader.readAsDataURL(file);
    });
  }

  // Render entries
  function renderEntries() {
    const entries = readEntries(session.userId);
    const photos = readPhotos(session.userId);
    const allItems = [
      ...entries.map(e => ({ ...e, type: 'entry' })),
      ...photos.map(p => ({ ...p, type: 'photo' }))
    ].sort((a, b) => (b.createdAt || b.updatedAt || 0) - (a.createdAt || a.updatedAt || 0));

    if (totalEntriesEl) totalEntriesEl.textContent = entries.length;
    if (totalPhotosEl) totalPhotosEl.textContent = photos.length;

    if (allItems.length === 0) {
      if (entriesContainer) entriesContainer.style.display = 'none';
      if (emptyState) emptyState.style.display = 'flex';
      return;
    }

    if (entriesContainer) entriesContainer.style.display = 'grid';
    if (emptyState) emptyState.style.display = 'none';

    if (entriesContainer) {
      entriesContainer.innerHTML = allItems.map(item => {
        if (item.type === 'entry') {
          const categoryColors = {
            credentials: '#667eea',
            notes: '#f093fb',
            financial: '#4facfe',
            personal: '#43e97b',
            other: '#fa709a'
          };
          const categoryColor = categoryColors[item.category] || '#6b7280';
          
          return `
            <div class="vault-entry-card" data-id="${item.id}" data-type="entry">
              <div class="entry-card-header">
                <div class="entry-category-badge" style="background: ${categoryColor}20; color: ${categoryColor}; border-color: ${categoryColor}40;">
                  ${item.category}
                </div>
                ${item.encrypted ? '<span class="encrypted-badge">🔒</span>' : ''}
              </div>
              <h3 class="entry-card-title">${escapeHtml(item.title)}</h3>
              <p class="entry-card-preview">${escapeHtml(item.content.substring(0, 100))}${item.content.length > 100 ? '...' : ''}</p>
              <div class="entry-card-footer">
                <span class="entry-date">${formatDate(item.updatedAt || item.createdAt)}</span>
                <button class="entry-view-btn" data-id="${item.id}">View</button>
              </div>
            </div>
          `;
        } else {
          return `
            <div class="vault-entry-card vault-photo-card" data-id="${item.id}" data-type="photo">
              <div class="photo-card-image">
                <img src="${item.dataUrl}" alt="${escapeHtml(item.title)}">
              </div>
              <div class="photo-card-content">
                <h3 class="entry-card-title">${escapeHtml(item.title)}</h3>
                <div class="entry-card-footer">
                  <span class="entry-date">${formatDate(item.createdAt)}</span>
                  <button class="entry-view-btn" data-id="${item.id}">View</button>
                </div>
              </div>
            </div>
          `;
        }
      }).join('');

      // Add click handlers
      entriesContainer.querySelectorAll('.entry-view-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const id = btn.getAttribute('data-id');
          const card = btn.closest('.vault-entry-card');
          const type = card.getAttribute('data-type');
          showEntryDetail(id, type);
        });
      });
    }
  }

  // Show entry detail
  function showEntryDetail(id, type) {
    if (type === 'entry') {
      const entries = readEntries(session.userId);
      const entry = entries.find(e => e.id === id);
      if (!entry) return;

      document.getElementById('detail-title').textContent = entry.title;
      document.getElementById('detail-content').innerHTML = `
        <div class="detail-meta">
          <span class="detail-category">${entry.category}</span>
          ${entry.encrypted ? '<span class="encrypted-badge">🔒 Encrypted</span>' : ''}
          <span class="detail-date">Created: ${formatDate(entry.createdAt)}</span>
          ${entry.updatedAt !== entry.createdAt ? `<span class="detail-date">Updated: ${formatDate(entry.updatedAt)}</span>` : ''}
        </div>
        <div class="detail-content-text">
          <pre style="white-space: pre-wrap; font-family: inherit; color: #1e293b;">${escapeHtml(entry.content)}</pre>
        </div>
      `;

      // Update delete button
      const deleteBtn = document.getElementById('delete-entry-btn');
      if (deleteBtn) {
        deleteBtn.onclick = () => {
          if (confirm('Are you sure you want to delete this entry?')) {
            const entries = readEntries(session.userId);
            writeEntries(session.userId, entries.filter(e => e.id !== id));
            renderEntries();
            closeDetailModal();
          }
        };
      }

      entryDetailModal.style.display = 'flex';
      document.body.style.overflow = 'hidden';
    } else if (type === 'photo') {
      const photos = readPhotos(session.userId);
      const photo = photos.find(p => p.id === id);
      if (!photo) return;

      document.getElementById('detail-title').textContent = photo.title;
      document.getElementById('detail-content').innerHTML = `
        <div class="detail-meta">
          <span class="detail-date">Added: ${formatDate(photo.createdAt)}</span>
        </div>
        <div class="detail-photo">
          <img src="${photo.dataUrl}" alt="${escapeHtml(photo.title)}" style="max-width: 100%; border-radius: 8px;">
        </div>
      `;

      const deleteBtn = document.getElementById('delete-entry-btn');
      if (deleteBtn) {
        deleteBtn.onclick = () => {
          if (confirm('Are you sure you want to delete this photo?')) {
            const photos = readPhotos(session.userId);
            writePhotos(session.userId, photos.filter(p => p.id !== id));
            renderEntries();
            closeDetailModal();
          }
        };
      }

      entryDetailModal.style.display = 'flex';
      document.body.style.overflow = 'hidden';
    }
  }

  // Utility functions
  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  function formatDate(timestamp) {
    const date = new Date(timestamp);
    return date.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  // Close modals on Escape key
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (entryModal.style.display !== 'none') closeEntryModal();
      if (photoModal.style.display !== 'none') closePhotoModal();
      if (entryDetailModal.style.display !== 'none') closeDetailModal();
    }
  });

    // Initial render
    renderEntries();
  }

  function formatTimeAgo(timestamp) {
    const seconds = Math.floor((Date.now() - timestamp) / 1000);
    if (seconds < 60) return 'Just now';
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    return `${days}d ago`;
  }
});
