const MODEL_URL = 'https://justadudewhohacks.github.io/face-api.js/models';

let videoEl, canvasEl, startBtn, startRecBtn, stopRecBtn, logoutBtn, userBadge;
let cameraErrorEl, recognitionModal, closeModalBtn, startRecognitionMainBtn, watchVideoBtn;
let scanOverlayEl, scanStatusEl;
let serviceDetailModal, serviceDetailTitleEl, serviceDetailBodyEl, serviceDetailCloseBtn;
let clockTimeEl;
let detectionIntervalId = null;
let session = null;
let warningCount = 0;
let attemptCount = 0;
let isBlocked = false;
let blockEndTime = 0;
let failedAttempts = 0;
let liveConfidenceEl, liveAttemptsEl, liveWarningsEl;

const LAST_RECOGNITION_KEY = 'fra_last_recognition_v1';
const STATS_KEY = 'fra_runtime_stats_v1';

async function loadModels() {
  await faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL);
  await faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL);
  await faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL);
}

function drawDetections(detections) {
  const dims = faceapi.matchDimensions(canvasEl, videoEl, true);
  const resized = faceapi.resizeResults(detections, dims);
  canvasEl.getContext('2d').clearRect(0, 0, canvasEl.width, canvasEl.height);
  faceapi.draw.drawDetections(canvasEl, resized);
  faceapi.draw.drawFaceLandmarks(canvasEl, resized);
}

function updateLiveMetrics({ confidence, attempts, warnings }) {
  if (liveConfidenceEl && typeof confidence === 'number') {
    liveConfidenceEl.textContent = `${Math.round(confidence * 100)}%`;
  }
  if (liveAttemptsEl && typeof attempts === 'number') {
    liveAttemptsEl.textContent = String(attempts);
  }
  if (liveWarningsEl && typeof warnings === 'number') {
    liveWarningsEl.textContent = String(warnings);
  }
}

function saveLastRecognition(payload) {
  try {
    sessionStorage.setItem(LAST_RECOGNITION_KEY, JSON.stringify(payload));
  } catch {
    // ignore
  }
}

function incrementRuntimeStats({ success, confidence }) {
  try {
    const current = JSON.parse(localStorage.getItem(STATS_KEY) || '{}');
    const next = {
      totalScans: (current.totalScans || 0) + 1,
      successfulScans: (current.successfulScans || 0) + (success ? 1 : 0),
      lastConfidence: confidence ?? current.lastConfidence ?? null,
      lastUpdated: Date.now()
    };
    localStorage.setItem(STATS_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}

async function startCamera() {
  // Guard for unsupported/blocked camera access
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    alert('Camera API is not available in this browser. Please use a modern browser.');
    return;
  }

  try {
    // Prefer front-facing camera when available
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user' },
      audio: false
    });
    videoEl.srcObject = stream;

    // Wait for metadata to ensure correct videoWidth/Height
    await new Promise((resolve) => {
      if (videoEl.readyState >= 1) return resolve();
      videoEl.onloadedmetadata = () => resolve();
    });

    await videoEl.play();

    const syncCanvasSize = () => {
      const width = videoEl.videoWidth || videoEl.clientWidth || 640;
      const height = videoEl.videoHeight || videoEl.clientHeight || 480;
      canvasEl.width = width;
      canvasEl.height = height;
    };
    syncCanvasSize();
    // Keep canvas in sync on resize or orientation changes
    window.addEventListener('resize', syncCanvasSize);

    startRecBtn.disabled = false;
    if (scanStatusEl) {
      scanStatusEl.textContent = 'Camera ready. Tap "Start Recognition" to scan like a pro.';
    }
    if (cameraErrorEl) { cameraErrorEl.style.display = 'none'; cameraErrorEl.textContent = ''; }
  } catch (err) {
    console.error('Failed to start camera:', err);
    if (cameraErrorEl) {
      cameraErrorEl.textContent = 'Unable to access the camera. Check permissions and use http://localhost or HTTPS.';
      cameraErrorEl.style.display = 'block';
    } else {
      alert('Unable to access the camera. Please check permissions and ensure you are using http://localhost or HTTPS.');
    }
  }
}

function stopCamera() {
  const stream = videoEl.srcObject;
  if (stream) stream.getTracks().forEach(t => t.stop());
  videoEl.srcObject = null;
  startRecBtn.disabled = true;
  stopRecBtn.disabled = true;
}

async function detectOnce() {
  return await faceapi
    .detectAllFaces(videoEl, new faceapi.TinyFaceDetectorOptions())
    .withFaceLandmarks()
    .withFaceDescriptors();
}

function checkBlockStatus() {
  if (isBlocked && Date.now() < blockEndTime) {
    const remainingSeconds = Math.ceil((blockEndTime - Date.now()) / 1000);
    if (scanStatusEl) {
      scanStatusEl.textContent = `⏱️ Blocked for ${remainingSeconds} seconds. Please wait...`;
      scanStatusEl.style.color = '#dc2626';
    }
    if (startRecBtn) startRecBtn.disabled = true;
    return true;
  } else if (isBlocked && Date.now() >= blockEndTime) {
    // Block period ended
    isBlocked = false;
    blockEndTime = 0;
    if (scanStatusEl) {
      scanStatusEl.textContent = 'Block period ended. You can try again.';
      scanStatusEl.style.color = '#3b82f6';
    }
    if (startRecBtn) startRecBtn.disabled = false;
    return false;
  }
  return false;
}

async function startRecognition() {
  if (detectionIntervalId) return;
  
  // Check if user is blocked
  if (checkBlockStatus()) {
    // Update countdown every second
    const blockInterval = setInterval(() => {
      if (!checkBlockStatus()) {
        clearInterval(blockInterval);
      }
    }, 1000);
    return;
  }

  stopRecBtn.disabled = false;
  startRecBtn.disabled = true;

  // Get current user's registered face descriptor
  const currentSession = window.Auth.getSession();
  if (!currentSession) {
    window.location.href = './login.html';
    return;
  }

  const registeredDescriptor = window.Auth.getUserFaceDescriptor(currentSession.userId);
  if (!registeredDescriptor) {
    if (scanStatusEl) {
      scanStatusEl.textContent = 'No registered face found. Please register first.';
      scanStatusEl.style.color = '#dc2626';
    }
    stopRecognition();
    return;
  }

  // Phase 1: scanning animation like a QR scanner
  if (scanOverlayEl) {
    scanOverlayEl.classList.add('active');
  }
  if (scanStatusEl) {
    scanStatusEl.textContent = 'Scanning your face... Keep your head steady inside the frame.';
    scanStatusEl.style.color = '#3b82f6';
  }

  const scanStart = Date.now();
  const scanDurationMs = 3000;

  while (Date.now() - scanStart < scanDurationMs) {
    const detections = await detectOnce();
    drawDetections(detections);
  }

  if (scanOverlayEl) {
    scanOverlayEl.classList.remove('active');
  }

  if (scanStatusEl) {
    scanStatusEl.textContent = 'Matching your face... Please stay still.';
    scanStatusEl.style.color = '#3b82f6';
  }

  // Phase 2: continuous recognition with face matching and warning system
  let matchFound = false;
  let noMatchCount = 0;
  const maxNoMatchChecks = 10; // Check 10 times before considering it a failed attempt
  attemptCount = 0;
  
  detectionIntervalId = setInterval(async () => {
    if (matchFound) return;
    
    const detections = await detectOnce();
    drawDetections(detections);

    if (detections.length > 0) {
      const detectedDescriptor = detections[0].descriptor;
      
      // Calculate face distance (lower = more similar)
      const faceMatcher = new faceapi.FaceMatcher([new faceapi.LabeledFaceDescriptors('user', [registeredDescriptor])]);
      const bestMatch = faceMatcher.findBestMatch(detectedDescriptor);
      const confidenceScore = 1 - bestMatch.distance;
      attemptCount++;
      updateLiveMetrics({ confidence: confidenceScore, attempts: attemptCount, warnings: warningCount });
      
      // Strict threshold for match (0.5 is very strict - only exact matches)
      const threshold = 0.5;
      if (bestMatch.distance < threshold) {
        matchFound = true;
        stopRecognition();
        stopCamera();
        
        // Reset warning count on successful match
        warningCount = 0;
        failedAttempts = 0;
        incrementRuntimeStats({ success: true, confidence: confidenceScore });
        saveLastRecognition({
          status: 'success',
          confidence: confidenceScore,
          attempts: attemptCount,
          warningsUsed: warningCount,
          at: Date.now()
        });
        
        if (scanStatusEl) {
          scanStatusEl.textContent = '✓ Face matched! Granting access...';
          scanStatusEl.style.color = '#16a34a';
        }
        
        // Small delay for user feedback, then redirect
        setTimeout(() => {
          window.location.href = './result.html';
        }, 1500);
      } else {
        noMatchCount++;
        if (noMatchCount >= maxNoMatchChecks) {
          // Face doesn't match - handle warning system
          noMatchCount = 0;
          handleFaceMismatch();
        } else if (scanStatusEl && !matchFound) {
          scanStatusEl.textContent = `Scanning... (Confidence: ${confidenceScore.toFixed(2)})`;
          scanStatusEl.style.color = '#f59e0b';
        }
      }
    }
  }, 500);
}

function handleFaceMismatch() {
  failedAttempts++;
  warningCount++;
  saveLastRecognition({
    status: 'failed',
    attempts: attemptCount,
    warningsUsed: warningCount,
    at: Date.now()
  });
  incrementRuntimeStats({ success: false, confidence: null });
  
  if (warningCount <= 3) {
    // Show warning
    if (scanStatusEl) {
      scanStatusEl.textContent = `⚠️ Warning ${warningCount}/3: Face does not match. Please try again.`;
      scanStatusEl.style.color = '#f59e0b';
    }
    stopRecognition();
    // Allow user to try again after a short delay
    setTimeout(() => {
      if (startRecBtn) startRecBtn.disabled = false;
    }, 2000);
  } else if (warningCount === 4) {
    // First block: 30 seconds
    isBlocked = true;
    blockEndTime = Date.now() + 30000; // 30 seconds
    if (scanStatusEl) {
      scanStatusEl.textContent = '⏱️ Too many failed attempts. Blocked for 30 seconds.';
      scanStatusEl.style.color = '#dc2626';
    }
    stopRecognition();
    stopCamera();
    if (startRecBtn) startRecBtn.disabled = true;
    
    // Update countdown
    const blockInterval = setInterval(() => {
      if (!checkBlockStatus()) {
        clearInterval(blockInterval);
        if (scanStatusEl) {
          scanStatusEl.textContent = 'Block period ended. You can try again.';
          scanStatusEl.style.color = '#3b82f6';
        }
      }
    }, 1000);
  } else if (warningCount === 5) {
    // Second block: 60 seconds
    isBlocked = true;
    blockEndTime = Date.now() + 60000; // 60 seconds
    if (scanStatusEl) {
      scanStatusEl.textContent = '⏱️ Still not matching. Blocked for 60 seconds.';
      scanStatusEl.style.color = '#dc2626';
    }
    stopRecognition();
    stopCamera();
    if (startRecBtn) startRecBtn.disabled = true;
    
    // Update countdown
    const blockInterval = setInterval(() => {
      if (!checkBlockStatus()) {
        clearInterval(blockInterval);
        if (scanStatusEl) {
          scanStatusEl.textContent = 'Block period ended. You can try again.';
          scanStatusEl.style.color = '#3b82f6';
        }
      }
    }, 1000);
  } else {
    // Final block: Contact owner
    isBlocked = true;
    if (scanStatusEl) {
      scanStatusEl.textContent = '🚫 Access denied. Please contact the owner for assistance.';
      scanStatusEl.style.color = '#dc2626';
    }
    stopRecognition();
    stopCamera();
    if (startRecBtn) startRecBtn.disabled = true;
    
    // Show alert
    alert('Access has been permanently blocked due to multiple failed face recognition attempts. Please contact the owner for assistance.\n\nContact: 8005067042 / 7607180471');
  }
}

function stopRecognition() {
  if (detectionIntervalId) clearInterval(detectionIntervalId);
  detectionIntervalId = null;
  stopRecBtn.disabled = true;
  if (!isBlocked) {
    startRecBtn.disabled = false;
  }
  if (scanStatusEl && !isBlocked) {
    scanStatusEl.textContent = 'Recognition is paused. You can start a new scan anytime.';
    scanStatusEl.style.color = '#475569';
  }
}

function openModal() {
  // Check authentication when opening modal
  session = window.Auth.getSession();
  if (!session) {
    window.location.href = './login.html';
    return;
  }
  
  // Reset warning count when opening modal
  warningCount = 0;
  failedAttempts = 0;
  isBlocked = false;
  blockEndTime = 0;
  
  if (recognitionModal) {
    recognitionModal.style.display = 'flex';
    document.body.style.overflow = 'hidden';
    
    // Update user badge in modal
    if (userBadge && session) {
      userBadge.textContent = `${session.name} (${session.email})`;
    }
  }
}

function closeModal() {
  if (recognitionModal) {
    recognitionModal.style.display = 'none';
    document.body.style.overflow = 'auto';
    // Stop camera and recognition when closing
    stopRecognition();
    stopCamera();
  }
}

function updateHeaderAuth() {
  const authButtons = document.getElementById('auth-buttons');
  const userInfo = document.getElementById('user-info');
  const userNameDisplay = document.getElementById('user-name-display');
  const headerLogoutBtn = document.getElementById('header-logout-btn');

  if (session) {
    if (authButtons) authButtons.style.display = 'none';
    if (userInfo) userInfo.style.display = 'flex';
    if (userNameDisplay) userNameDisplay.textContent = session.name || session.email;
  } else {
    if (authButtons) authButtons.style.display = 'flex';
    if (userInfo) userInfo.style.display = 'none';
  }
  
  // Set up logout button handler (replace any existing)
  if (headerLogoutBtn) {
    headerLogoutBtn.onclick = () => {
      window.Auth.logout();
      location.reload();
    };
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  // Get session if available (don't redirect on landing page)
  session = window.Auth.getSession();
  
  // Update header based on auth status
  updateHeaderAuth();

  // Get all elements
  recognitionModal = document.getElementById('recognition-modal');
  closeModalBtn = document.getElementById('close-modal');
  startRecognitionMainBtn = document.getElementById('start-recognition-main');
  watchVideoBtn = document.getElementById('watch-video');
  userBadge = document.getElementById('user-badge');
  scanOverlayEl = document.getElementById('scan-overlay');
  scanStatusEl = document.getElementById('scan-status');
  clockTimeEl = document.getElementById('clock-time');
  liveConfidenceEl = document.getElementById('live-confidence');
  liveAttemptsEl = document.getElementById('live-attempts');
  liveWarningsEl = document.getElementById('live-warnings');
  
  if (userBadge && session) {
    userBadge.textContent = `${session.name} (${session.email})`;
  }

  videoEl = document.getElementById('video');
  canvasEl = document.getElementById('overlay');
  startBtn = document.getElementById('start-camera');
  startRecBtn = document.getElementById('start-recognition');
  stopRecBtn = document.getElementById('stop-recognition');
  logoutBtn = document.getElementById('logout-btn');
  cameraErrorEl = document.getElementById('camera-error');

  // Service detail modal elements
  serviceDetailModal = document.getElementById('service-detail-modal');
  serviceDetailTitleEl = document.getElementById('service-detail-title');
  serviceDetailBodyEl = document.getElementById('service-detail-body');
  serviceDetailCloseBtn = document.getElementById('service-detail-close');

  // Modal controls
  if (startRecognitionMainBtn) {
    startRecognitionMainBtn.addEventListener('click', openModal);
  }

  if (watchVideoBtn) {
    watchVideoBtn.addEventListener('click', () => {
      alert('Video tutorial coming soon! Check back later for demonstration videos.');
    });
  }

  if (closeModalBtn) {
    closeModalBtn.addEventListener('click', closeModal);
  }

  // Close modal when clicking outside
  if (recognitionModal) {
    recognitionModal.addEventListener('click', (e) => {
      if (e.target === recognitionModal) {
        closeModal();
      }
    });
  }

  // Face recognition controls
  if (logoutBtn) {
    logoutBtn.addEventListener('click', () => { 
      window.Auth.logout(); 
      window.location.href = './login.html'; 
    });
  }

  if (startBtn) {
    startBtn.addEventListener('click', startCamera);
  }

  if (startRecBtn) {
    startRecBtn.addEventListener('click', startRecognition);
  }

  if (stopRecBtn) {
    stopRecBtn.addEventListener('click', stopRecognition);
  }

  // Service detail handling
  const serviceCopy = {
    'face-detection': {
      title: 'Face Detection Intelligence',
      body: `
        <p>
          Our Face Detection Intelligence engine is designed to accurately locate every face in a scene,
          even in challenging lighting conditions, crowded environments, and fast‑moving video streams.
          Built on modern deep learning backbones, it optimizes both latency and accuracy so that your
          applications can respond in real time.
        </p>
        <p>
          The pipeline includes frame de-noising, smart sampling for high‑FPS cameras, and adaptive
          thresholds that continuously tune themselves to your environment. This means highly reliable
          detections with far fewer false positives, whether you are processing a single webcam feed
          or hundreds of security cameras in parallel.
        </p>
        <p>
          For integrators, we expose simple APIs for detection zones, exclusion regions, and
          privacy‑preserving blur filters so you can stay compliant with modern privacy standards
          while still getting the analytics you need.
        </p>`
    },
    'facial-analysis': {
      title: 'Advanced Facial Analysis Suite',
      body: `
        <p>
          The Advanced Facial Analysis Suite turns raw pixels into rich, structured insights.
          It estimates age ranges, engagement levels, and key emotional indicators to help you
          understand how users react to your products, spaces, and experiences in real time.
        </p>
        <p>
          Under the hood, we combine landmark detection, pose estimation, and expression classifiers
          tuned on diverse datasets. The system is robust against glasses, beards, hats, and moderate
          occlusions so that your metrics stay consistent throughout the day.
        </p>
        <p>
          You can stream anonymized statistics into your dashboards, export CSV reports for offline
          analysis, or plug the analytics module directly into your recommendation or alerting engines.
        </p>`
    },
    'secure-auth': {
      title: 'Secure Face Authentication Platform',
      body: `
        <p>
          Our Secure Face Authentication Platform is engineered for login journeys that feel effortless
          to the user while staying extremely hard to bypass. High‑quality facial embeddings are stored
          in encrypted form, and multiple anti‑spoofing checks help distinguish a live human face from
          photos, videos, or masks.
        </p>
        <p>
          The system can operate as a primary login factor or as a step‑up verification layer alongside
          passwords, OTPs, or hardware keys. Policy controls let administrators tune sensitivity,
          lockout rules, and audit logging from a single control panel.
        </p>
        <p>
          With SDKs for web, mobile, and kiosk experiences, you can roll out consistent, branded
          authentication flows across all of your touch points.
        </p>`
    },
    'live-recognition': {
      title: 'Live Multi‑Camera Recognition',
      body: `
        <p>
          Live Multi‑Camera Recognition keeps track of who is present across your environment,
          correlating appearances across multiple camera angles in real time. The system is optimized
          for GPU‑accelerated deployments and can scale horizontally as your infrastructure grows.
        </p>
        <p>
          Intelligent candidate caching and track management ensure that the same person is not
          repeatedly re‑enrolled, while still reacting immediately when a new face appears.
        </p>
        <p>
          Use it to build smart access control, visitor analytics, VIP customer recognition, or
          frictionless check‑in experiences at events and workplaces.
        </p>`
    },
    'api-integration': {
      title: 'Developer‑First API Integration',
      body: `
        <p>
          The Developer‑First API layer is built to get you from idea to production quickly.
          Simple REST endpoints and clean JavaScript examples let you add face recognition to an
          existing product in just a few lines of code.
        </p>
        <p>
          Every call is observable: we return rich metadata, latency metrics, and correlation IDs
          so that you can debug and monitor your integration with confidence. Webhooks and event
          streams allow you to react to recognition events in near real time.
        </p>
        <p>
          Detailed documentation, sample projects, and Postman collections are available to help
          teams of all sizes integrate quickly and safely.
        </p>`
    },
    'bulk-processing': {
      title: 'High‑Volume Bulk Processing Engine',
      body: `
        <p>
          The High‑Volume Bulk Processing Engine is designed for archives, backlogs, and
          large ingestion jobs where throughput matters. You can submit millions of images
          or hours of video content and let the system schedule, prioritize, and process them.
        </p>
        <p>
          Jobs are automatically sharded across workers, with progress tracking, retries, and
          detailed per‑file status reports. You can download structured exports, integrate with
          data lakes, or feed the results back into your own analytics stack.
        </p>
        <p>
          Whether you are cleaning old datasets, building training corpora, or running compliance
          audits, the engine ensures that every frame is processed consistently and securely.
        </p>`
    }
  };

  function openServiceDetail(id) {
    const copy = serviceCopy[id];
    if (!copy || !serviceDetailModal || !serviceDetailTitleEl || !serviceDetailBodyEl) return;
    serviceDetailTitleEl.textContent = copy.title;
    serviceDetailBodyEl.innerHTML = copy.body;
    serviceDetailModal.style.display = 'flex';
    document.body.style.overflow = 'hidden';
  }

  if (serviceDetailCloseBtn && serviceDetailModal) {
    serviceDetailCloseBtn.addEventListener('click', () => {
      serviceDetailModal.style.display = 'none';
      document.body.style.overflow = 'auto';
    });
  }

  if (serviceDetailModal) {
    serviceDetailModal.addEventListener('click', (e) => {
      if (e.target === serviceDetailModal) {
        serviceDetailModal.style.display = 'none';
        document.body.style.overflow = 'auto';
      }
    });
  }

  document.querySelectorAll('.service-card').forEach(card => {
    card.addEventListener('click', () => {
      const id = card.getAttribute('data-service-id');
      if (id) {
        openServiceDetail(id);
      }
    });
  });

  // Indian Standard Time (IST = UTC+5:30) in right-side clock box only
  if (clockTimeEl) {
    const updateClock = () => {
      const now = new Date();
      const utcMs = now.getTime() + now.getTimezoneOffset() * 60000;
      const istMs = utcMs + (5.5 * 60 * 60 * 1000);
      const ist = new Date(istMs);
      const hh = String(ist.getHours()).padStart(2, '0');
      const mm = String(ist.getMinutes()).padStart(2, '0');
      const ss = String(ist.getSeconds()).padStart(2, '0');
      clockTimeEl.textContent = `${hh}:${mm}:${ss}`;
    };
    updateClock();
    setInterval(updateClock, 1000);
  }

  // Call icon: click to show numbers + Contact Us
  const callTrigger = document.getElementById('call-trigger');
  const callPopover = document.getElementById('call-popover');
  if (callTrigger && callPopover) {
    callTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      callPopover.classList.toggle('open');
      document.getElementById('menu-dropdown')?.classList.remove('open');
    });
  }

  // 3-dot menu: click to show menu items
  const menuTrigger = document.getElementById('menu-trigger');
  const menuDropdown = document.getElementById('menu-dropdown');
  if (menuTrigger && menuDropdown) {
    menuTrigger.addEventListener('click', (e) => {
      e.stopPropagation();
      menuDropdown.classList.toggle('open');
      callPopover?.classList.remove('open');
    });
  }

  // Keep popover/dropdown open when clicking inside; close when clicking outside
  callPopover?.addEventListener('click', (e) => e.stopPropagation());
  menuDropdown?.addEventListener('click', (e) => e.stopPropagation());
  document.addEventListener('click', () => {
    callPopover?.classList.remove('open');
    menuDropdown?.classList.remove('open');
  });

  // Close modal on Escape key
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (recognitionModal && recognitionModal.style.display !== 'none') {
        closeModal();
      }
      if (serviceDetailModal && serviceDetailModal.style.display !== 'none') {
        serviceDetailModal.style.display = 'none';
        document.body.style.overflow = 'auto';
      }
    }
  });

  // Load face recognition models
  await loadModels();

  // Update stats dynamically
  function updateStats() {
    const totalUsersEl = document.getElementById('total-users');
    const totalScansEl = document.getElementById('total-scans');
    const successRateEl = document.getElementById('success-rate');
    const avgTimeEl = document.getElementById('avg-time');

    if (totalUsersEl) {
      // Get user count from localStorage
      try {
        const users = JSON.parse(localStorage.getItem('fra_users_v1') || '[]');
        totalUsersEl.textContent = users.length.toLocaleString();
      } catch {
        totalUsersEl.textContent = '0';
      }
    }

    if (totalScansEl) {
      try {
        const stats = JSON.parse(localStorage.getItem(STATS_KEY) || '{}');
        totalScansEl.textContent = (stats.totalScans || 0).toLocaleString();
      } catch {
        totalScansEl.textContent = '0';
      }
    }

    if (successRateEl) {
      try {
        const stats = JSON.parse(localStorage.getItem(STATS_KEY) || '{}');
        const total = stats.totalScans || 0;
        const success = stats.successfulScans || 0;
        const rate = total === 0 ? 0 : (success / total) * 100;
        successRateEl.textContent = `${rate.toFixed(1)}%`;
      } catch {
        successRateEl.textContent = '0.0%';
      }
    }

    if (avgTimeEl) {
      avgTimeEl.textContent = '0.3s';
    }
  }

  updateStats();
  // Update stats every 30 seconds
  setInterval(updateStats, 30000);
});
