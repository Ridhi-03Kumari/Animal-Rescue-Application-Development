const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const path = require('path');

const authRoutes = require('./routes/auth');
const reportRoutes = require('./routes/reports');
const caseRoutes = require('./routes/cases');
const rescuerRoutes = require('./routes/rescuers');
const dispatchRoutes = require('./routes/dispatch');
const triageRoutes = require('./routes/triage');
const animalRoutes = require('./routes/animals');
const contactRoutes = require('./routes/contacts');
const coordinatorRoutes = require('./routes/coordinator');
const uploadRoutes = require('./routes/upload');
const adoptionRoutes = require('./routes/adoptions');
const errorHandler = require('./middleware/errorHandler');
const { isDbConnected } = require('./utils/devStore');
const { corsOptions, getAllowedOrigins } = require('./config/cors');
const { isConfigured: isCloudinaryConfigured } = require('./config/cloudinary');
const { isConfigured: isFirebaseConfigured } = require('./config/firebase');

const app = express();

const isProduction = process.env.NODE_ENV === 'production';

// Trust reverse-proxy hops in production so rate limiting inspects the client IP. One hop suits
// Render/Railway/Nginx; set TRUST_PROXY_HOPS=2 when a CDN such as CloudFront sits in front of Nginx.
if (isProduction || process.env.TRUST_PROXY === 'true') {
  app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS) || 1);
}

// Security headers with Helmet
app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);

// Environment-driven CORS configuration
const allowedOrigins = getAllowedOrigins();

if (isProduction && allowedOrigins.length === 0) {
  throw new Error(
    '[FATAL CONFIG ERROR] CORS_ORIGIN environment variable is required in production. ' +
    'Please set CORS_ORIGIN (e.g. CORS_ORIGIN=https://your-domain.com).'
  );
}

app.use(cors(corsOptions));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Static uploads directory for animal photos
app.use('/uploads', express.static(path.join(__dirname, '../public/uploads')));

// Health check - confirms system readiness and live dependency status
app.get('/api/v1/health', (req, res) => {
  const dbConnected = isDbConnected();
  const requireRealDb =
    process.env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_DB !== 'true';
  const services = {
    mongodb: dbConnected,
    cloudinary: Boolean(isCloudinaryConfigured),
    gemini: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim()),
    firebase: Boolean(isFirebaseConfigured()),
  };

  if (requireRealDb && !dbConnected) {
    return res.status(503).json({
      status: 'error',
      message: 'Primary database is disconnected',
      city: 'Bengaluru',
      database: 'disconnected',
      services,
    });
  }

  return res.json({
    status: 'ok',
    message: 'Animal Emergency Rescue & Smart Response API is running',
    city: 'Bengaluru',
    // 'mongodb' = real database connected, 'demo' = in-memory dev store
    database: dbConnected ? 'mongodb' : 'demo',
    services,
    features: [
      'smart_dispatch_scoring',
      'gemini_ai_triage',
      'socket_live_tracking',
      'qr_digital_animal_profiles',
      'emergency_contacts_bengaluru',
      'coordinator_manual_intervention',
    ],
  });
});

// API Routes
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/reports', reportRoutes);
app.use('/api/v1/cases', caseRoutes);
app.use('/api/v1/rescuers', rescuerRoutes);
app.use('/api/v1/dispatch', dispatchRoutes);
app.use('/api/v1/triage', triageRoutes);
app.use('/api/v1/animals', animalRoutes);
app.use('/api/v1/contacts', contactRoutes);
app.use('/api/v1/coordinator', coordinatorRoutes);
app.use('/api/v1/upload', uploadRoutes);
app.use('/api/v1/adoptions', adoptionRoutes);

// Unknown API routes -> JSON 404, then the error handler (keep both last)
app.use('/api', errorHandler.notFound);
app.use(errorHandler);

module.exports = app;
