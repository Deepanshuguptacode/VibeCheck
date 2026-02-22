/**
 * Admin Authentication Routes
 * POST /api/v1/admin/login
 * POST /api/v1/admin/register
 * POST /api/v1/admin/refresh
 * POST /api/v1/admin/logout
 */

const express = require('express');
const jwt = require('jsonwebtoken');
const router = express.Router();
const { Admin } = require('../models');
const { authMiddleware } = require('../middleware/auth');
const { authLimiter } = require('../middleware/rateLimiter');
const { validate, loginSchema, adminCreateSchema } = require('../middleware/validator');

// ── Login ──
router.post(
  '/login',
  authLimiter,
  validate(loginSchema),
  async (req, res) => {
    try {
      const { email, password } = req.body;

      const admin = await Admin.findOne({ email });
      if (!admin || !admin.isActive) {
        return res.status(401).json({ error: 'Invalid credentials' });
      }

      const isValid = await admin.comparePassword(password);
      if (!isValid) {
        return res.status(401).json({ error: 'Invalid credentials' });
      }

      // Generate tokens
      const accessToken = jwt.sign(
        { id: admin._id, role: admin.role },
        process.env.JWT_ACCESS_SECRET,
        { expiresIn: process.env.JWT_ACCESS_EXPIRY || '15m' }
      );

      const refreshToken = jwt.sign(
        { id: admin._id },
        process.env.JWT_REFRESH_SECRET,
        { expiresIn: process.env.JWT_REFRESH_EXPIRY || '7d' }
      );

      // Save refresh token
      admin.refreshToken = refreshToken;
      admin.lastLogin = new Date();
      await admin.save();

      // Set httpOnly cookies
      res.cookie('accessToken', accessToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'strict',
        maxAge: 15 * 60 * 1000, // 15 min
      });

      res.cookie('refreshToken', refreshToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'strict',
        maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
      });

      res.json({
        admin: admin.toJSON(),
        accessToken, // Also in body for API clients
      });
    } catch (error) {
      console.error('❌ Login error:', error);
      res.status(500).json({ error: 'Login failed' });
    }
  }
);

// ── Register (requires setup key for first admin, or super_admin role) ──
router.post(
  '/register',
  validate(adminCreateSchema),
  async (req, res) => {
    try {
      const { email, password, name, role, collegeId, setupKey } = req.body;

      // Check if any admin exists
      const adminCount = await Admin.countDocuments();

      if (adminCount === 0) {
        // First admin — require setup key
        if (setupKey !== process.env.ADMIN_SETUP_KEY) {
          return res.status(403).json({ error: 'Invalid setup key' });
        }
      } else {
        // Subsequent admins — require authenticated super_admin
        // This is a simplified check; in production, use authMiddleware
        const authHeader = req.headers.authorization;
        if (!authHeader) {
          return res.status(403).json({ error: 'Admin creation requires super_admin authentication' });
        }

        try {
          const token = authHeader.split(' ')[1];
          const decoded = jwt.verify(token, process.env.JWT_ACCESS_SECRET);
          if (decoded.role !== 'super_admin') {
            return res.status(403).json({ error: 'Only super_admin can create new admins' });
          }
        } catch {
          return res.status(403).json({ error: 'Invalid authentication' });
        }
      }

      // Check duplicate
      const existing = await Admin.findOne({ email });
      if (existing) {
        return res.status(409).json({ error: 'Email already registered' });
      }

      const admin = await Admin.create({
        email,
        password,
        name,
        role: adminCount === 0 ? 'super_admin' : role,
        collegeId,
      });

      res.status(201).json({ admin: admin.toJSON() });
    } catch (error) {
      console.error('❌ Register error:', error);
      res.status(500).json({ error: 'Registration failed' });
    }
  }
);

// ── Refresh Token ──
router.post('/refresh', async (req, res) => {
  try {
    const refreshToken = req.cookies?.refreshToken || req.body?.refreshToken;
    if (!refreshToken) {
      return res.status(401).json({ error: 'Refresh token required' });
    }

    const decoded = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
    const admin = await Admin.findById(decoded.id);

    if (!admin || admin.refreshToken !== refreshToken) {
      return res.status(401).json({ error: 'Invalid refresh token' });
    }

    // Generate new tokens (refresh token rotation)
    const newAccessToken = jwt.sign(
      { id: admin._id, role: admin.role },
      process.env.JWT_ACCESS_SECRET,
      { expiresIn: process.env.JWT_ACCESS_EXPIRY || '15m' }
    );

    const newRefreshToken = jwt.sign(
      { id: admin._id },
      process.env.JWT_REFRESH_SECRET,
      { expiresIn: process.env.JWT_REFRESH_EXPIRY || '7d' }
    );

    admin.refreshToken = newRefreshToken;
    await admin.save();

    res.cookie('accessToken', newAccessToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 15 * 60 * 1000,
    });

    res.cookie('refreshToken', newRefreshToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'strict',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });

    res.json({ accessToken: newAccessToken });
  } catch (error) {
    return res.status(401).json({ error: 'Invalid refresh token' });
  }
});

// ── Logout ──
router.post('/logout', authMiddleware, async (req, res) => {
  try {
    req.admin.refreshToken = null;
    await req.admin.save();

    res.clearCookie('accessToken');
    res.clearCookie('refreshToken');
    res.json({ message: 'Logged out successfully' });
  } catch (error) {
    res.status(500).json({ error: 'Logout failed' });
  }
});

// ── Get current admin profile ──
router.get('/me', authMiddleware, (req, res) => {
  res.json({ admin: req.admin });
});

module.exports = router;
