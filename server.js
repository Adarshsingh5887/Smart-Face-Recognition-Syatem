'use strict';

const express = require('express');
const path = require('path');
const mongoose = require('mongoose');
const cors = require('cors');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// --- MongoDB connection (visible in MongoDB Compass) ---
// Default local URI; override with env var MONGODB_URI if needed
const MONGODB_URI =
  process.env.MONGODB_URI || 'mongodb://localhost:27017/face-recog';

mongoose
  .connect(MONGODB_URI, {
    useNewUrlParser: true,
    useUnifiedTopology: true,
  })
  .then(() => {
    console.log('Connected to MongoDB at', MONGODB_URI);
  })
  .catch((err) => {
    console.error('MongoDB connection error:', err.message);
  });

// --- Basic User model (for login/register storage) ---
const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true, index: true },
    password: { type: String, required: true },
    // Optional: store face descriptor array so you can later
    // move face data from localStorage to Mongo if you want
    faceDescriptor: { type: [Number], default: [] },
  },
  { timestamps: true }
);

const User = mongoose.model('User', userSchema);

// --- Middleware ---
app.use(cors());
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));

// Serve static frontend
app.use(express.static(path.join(__dirname)));

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

// --- API routes (used by backend, viewable in Compass) ---

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, mongoConnected: mongoose.connection.readyState === 1 });
});

// Register user in MongoDB
app.post('/api/users/register', async (req, res) => {
  try {
    const { name, email, password, faceDescriptor } = req.body || {};

    if (!name || !email || !password) {
      return res.status(400).json({ error: 'name, email, and password are required' });
    }

    const existing = await User.findOne({ email: email.toLowerCase() }).lean();
    if (existing) {
      return res.status(409).json({ error: 'User with this email already exists' });
    }

    const user = await User.create({
      name,
      email: email.toLowerCase(),
      password, // NOTE: stored in plain text for demo; hash in real apps
      faceDescriptor: Array.isArray(faceDescriptor) ? faceDescriptor : [],
    });

    res.status(201).json({
      id: user._id,
      name: user.name,
      email: user.email,
      createdAt: user.createdAt,
    });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Login user from MongoDB
app.post('/api/users/login', async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: 'email and password are required' });
    }

    const user = await User.findOne({
      email: email.toLowerCase(),
      password,
    }).lean();

    if (!user) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }

    res.json({
      id: user._id,
      name: user.name,
      email: user.email,
    });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// (Optional) list users to inspect in Compass quickly
app.get('/api/users', async (_req, res) => {
  try {
    const users = await User.find({}, { name: 1, email: 1, createdAt: 1 }).lean();
    res.json(users);
  } catch (err) {
    console.error('List users error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});

