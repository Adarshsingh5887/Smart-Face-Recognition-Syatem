(() => {
  const USERS_KEY = 'fra_users_v1';
  const SESSION_KEY = 'fra_session_v1';

  function readUsers() {
    try { return JSON.parse(localStorage.getItem(USERS_KEY) || '[]'); } catch { return []; }
  }
  function writeUsers(users) {
    localStorage.setItem(USERS_KEY, JSON.stringify(users));
  }
  function getSession() {
    try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); } catch { return null; }
  }
  function setSession(session) {
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(SESSION_KEY);
  }

  function register(name, email, password, faceDescriptor) {
    const users = readUsers();
    if (users.find(u => u.email.toLowerCase() === String(email).toLowerCase())) return false;
    const userId = crypto.randomUUID();
    users.push({ id: userId, name, email, password });
    writeUsers(users);
    
    // Store face descriptor for this user
    if (faceDescriptor) {
      const faceData = {
        descriptor: Array.from(faceDescriptor), // Convert Float32Array to regular array
        timestamp: Date.now()
      };
      writeFaces(userId, [faceData]);
    }
    
    return true;
  }

  function login(email, password) {
    const users = readUsers();
    const user = users.find(u => u.email.toLowerCase() === String(email).toLowerCase() && u.password === password);
    if (!user) return false;
    setSession({ userId: user.id, name: user.name, email: user.email });
    return true;
  }

  function logout() { setSession(null); }

  function requireAuth(redirectTo = './login.html') {
    const s = getSession();
    if (!s) window.location.replace(redirectTo);
    return s;
  }

  // Face data per user
  function faceKey(userId) { return `fra_faces_${userId}`; }
  function readFaces(userId) {
    try { 
      const data = JSON.parse(localStorage.getItem(faceKey(userId)) || '[]');
      // Convert arrays back to Float32Array for face-api.js
      return data.map(item => ({
        ...item,
        descriptor: item.descriptor ? new Float32Array(item.descriptor) : null
      }));
    } catch { return []; }
  }
  function writeFaces(userId, labeled) {
    // Convert Float32Array to regular array for storage
    const dataToStore = labeled.map(item => ({
      ...item,
      descriptor: item.descriptor ? Array.from(item.descriptor) : null
    }));
    localStorage.setItem(faceKey(userId), JSON.stringify(dataToStore));
  }
  function clearFaces(userId) { localStorage.removeItem(faceKey(userId)); }
  function getUserFaceDescriptor(userId) {
    const faces = readFaces(userId);
    return faces.length > 0 ? faces[0].descriptor : null;
  }

  window.Auth = { register, login, logout, requireAuth, getSession, readFaces, writeFaces, clearFaces, getUserFaceDescriptor };
})();





