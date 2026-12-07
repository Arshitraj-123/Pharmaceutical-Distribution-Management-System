// Polyfill globalThis.crypto for Node 18 compatibility (prevents MongoDB driver SCRAM handshake errors)
if (typeof globalThis.crypto === 'undefined') {
  try {
    globalThis.crypto = require('crypto').webcrypto;
  } catch (e) {
    globalThis.crypto = require('crypto');
  }
}

// Global crash resilience for Hostinger / production environments
process.on('uncaughtException', (err) => {
  console.error('[Process] Uncaught Exception:', err.message, err.stack);
});
process.on('unhandledRejection', (reason, promise) => {
  console.error('[Process] Unhandled Rejection at:', promise, 'reason:', reason);
});

require('dotenv').config();

// Ensure safe defaults so missing optional env vars don't crash Hostinger deployment
process.env.NODE_ENV = process.env.NODE_ENV || 'production';
process.env.PORT = process.env.PORT || '3000';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'aadhya_pharmex_super_secret_key_2026';
process.env.MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/pharma';

if (!process.env.MONGO_URI || process.env.MONGO_URI === 'mongodb://127.0.0.1:27017/pharma') {
  console.warn('[Server] Notice: Running with default MONGO_URI. Configure MongoDB Atlas connection string in Hostinger environment variables or .env for persistent cloud storage.');
}

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const http = require('http');
const path = require('path');
const fs = require('fs');
const zlib = require('zlib');
const { Server } = require('socket.io');
const rateLimit = require('express-rate-limit');

// Routes & Cron
const dashboardRoutes = require('./routes/dashboard');
const ordersRoutes = require('./routes/orders');
const inventoryRoutes = require('./routes/inventory');
const retailersRoutes = require('./routes/retailers');
const productsRoutes = require('./routes/products');
const deliveryRoutes = require('./routes/delivery');
const invoicesRoutes = require('./routes/invoices');
const purchasesRoutes = require('./routes/purchases');
const schemesRoutes = require('./routes/schemes');
const complianceRoutes = require('./routes/compliance');
const reportsRoutes = require('./routes/reports');
const notificationsRoutes = require('./routes/notifications');
const settingsRoutes = require('./routes/settings');
const usersRoutes = require('./routes/users');
const auditLogsRoutes = require('./routes/auditLogs');
const authRoutes = require('./routes/auth');
const paymentsRoutes = require('./routes/payments');
require('./cron/jobs');

// Models
const User = require('./models/User');
const Otp = require('./models/Otp');
const Product = require('./models/Product');
const Company = require('./models/Company');
const Retailer = require('./models/Retailer');
const Inventory = require('./models/Inventory');
const Order = require('./models/Order');
const Dispatch = require('./models/Dispatch');
const Invoice = require('./models/Invoice');
const Settings = require('./models/Settings');
const { logAction } = require('./utils/audit');

const RAW_PORT = process.env.PORT || '3000';
const IS_PIPE_OR_SOCKET = typeof RAW_PORT === 'string' && (RAW_PORT.startsWith('/') || RAW_PORT.startsWith('\\\\'));
const PORT = IS_PIPE_OR_SOCKET ? RAW_PORT : (parseInt(RAW_PORT, 10) || 3000);
const JWT_SECRET = process.env.JWT_SECRET || 'aadhya_pharmex_super_secret_key_2026';
const MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/pharma';
const PUBLIC_HTML_PATH = process.env.PUBLIC_HTML_PATH || '/home/u777107112/domains/aadyamedicineagencies.com/public_html';

const app = express();

// Enable trust proxy for Hostinger reverse proxy (Nginx / Passenger / Cloudflare)
app.set('trust proxy', 1);

const server = http.createServer(app);

// Parse allowed frontend origins from environment variables
const parseAllowedOrigins = () => {
  const origins = [];
  if (process.env.FRONTEND_URL) {
    origins.push(...process.env.FRONTEND_URL.split(',').map(s => s.trim()));
  }
  if (process.env.ADMIN_URL) {
    origins.push(...process.env.ADMIN_URL.split(',').map(s => s.trim()));
  }
  if (process.env.RETAILER_URL) {
    origins.push(...process.env.RETAILER_URL.split(',').map(s => s.trim()));
  }
  if (process.env.ALLOWED_ORIGINS) {
    origins.push(...process.env.ALLOWED_ORIGINS.split(',').map(s => s.trim()));
  }
  return origins.filter(Boolean);
};

const allowedOrigins = parseAllowedOrigins();

const isOriginAllowed = (origin) => {
  // Allow requests with no origin (e.g. mobile apps, curl, server-to-server, Postman)
  if (!origin) return true;

  // Allow production domain, all subdomains, Hostinger preview domains, and localhost
  if (
    origin.includes('aadyamedicineagencies.com') ||
    origin.includes('hostingersite.com') ||
    origin.startsWith('http://localhost') ||
    origin.startsWith('http://127.0.0.1') ||
    origin.startsWith('https://localhost')
  ) {
    return true;
  }

  // If no origins configured, allow all (helpful during initial deployment)
  if (allowedOrigins.length === 0) return true;

  // Check against allowed list (exact or without trailing slash)
  const cleanOrigin = origin.replace(/\/$/, '');
  return allowedOrigins.some(allowed => cleanOrigin === allowed.replace(/\/$/, ''));
};

const corsOptions = {
  origin: (origin, callback) => {
    if (isOriginAllowed(origin)) {
      callback(null, true);
    } else {
      console.warn(`[CORS] Untrusted origin: ${origin}`);
      callback(null, false);
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'Origin']
};

const io = new Server(server, {
  cors: {
    origin: (origin, callback) => {
      callback(null, isOriginAllowed(origin));
    },
    credentials: true,
    methods: ['GET', 'POST']
  },
  transports: ['websocket', 'polling']
});

// Socket.io Authentication Middleware
io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  if (!token) return next(new Error('Authentication error: No token provided'));
  
  jwt.verify(token, JWT_SECRET, (err, decoded) => {
    if (err) return next(new Error('Authentication error: Invalid token'));
    socket.user = decoded;
    next();
  });
});

// Helmet configured to allow Razorpay, Google Identity Services, Fonts, and Popups
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: [
        "'self'",
        "'unsafe-inline'",
        "'unsafe-eval'",
        "https://checkout.razorpay.com",
        "https://cdn.razorpay.com",
        "https://accounts.google.com",
        "https://cdn.jsdelivr.net",
        "https://apis.google.com"
      ],
      scriptSrcElem: [
        "'self'",
        "'unsafe-inline'",
        "https://checkout.razorpay.com",
        "https://cdn.razorpay.com",
        "https://accounts.google.com",
        "https://cdn.jsdelivr.net",
        "https://apis.google.com"
      ],
      styleSrc: [
        "'self'",
        "'unsafe-inline'",
        "https://fonts.googleapis.com",
        "https://cdn.jsdelivr.net",
        "https://accounts.google.com"
      ],
      styleSrcElem: [
        "'self'",
        "'unsafe-inline'",
        "https://fonts.googleapis.com",
        "https://cdn.jsdelivr.net",
        "https://accounts.google.com"
      ],
      fontSrc: [
        "'self'",
        "https://fonts.gstatic.com",
        "https://cdn.jsdelivr.net",
        "data:"
      ],
      imgSrc: [
        "'self'",
        "data:",
        "blob:",
        "https:",
        "https://*.googleusercontent.com",
        "https://accounts.google.com",
        "https://*.razorpay.com"
      ],
      connectSrc: [
        "'self'",
        "https:",
        "wss:",
        "ws:",
        "https://api.razorpay.com",
        "https://lumberjack.razorpay.com",
        "https://accounts.google.com",
        "https://*.googleapis.com"
      ],
      frameSrc: [
        "'self'",
        "https://api.razorpay.com",
        "https://checkout.razorpay.com",
        "https://accounts.google.com"
      ],
      objectSrc: ["'none'"],
      upgradeInsecureRequests: []
    }
  },
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  crossOriginOpenerPolicy: false
}));
app.use(cors(corsOptions));
app.use(express.json());

// Global NoSQL Operator Injection Sanitizer (strips $, . operators from req.body, req.query, req.params)
const sanitizeNoSQL = (obj) => {
  if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
    for (const key of Object.keys(obj)) {
      if (key.startsWith('$') || key.includes('.')) {
        delete obj[key];
      } else if (typeof obj[key] === 'object' && obj[key] !== null) {
        sanitizeNoSQL(obj[key]);
        if (Object.keys(obj[key]).length === 0) {
          delete obj[key];
        }
      }
    }
  } else if (Array.isArray(obj)) {
    for (let i = 0; i < obj.length; i++) {
      if (obj[i] && typeof obj[i] === 'object') sanitizeNoSQL(obj[i]);
    }
  }
};

app.use((req, res, next) => {
  if (req.body) sanitizeNoSQL(req.body);
  if (req.query) sanitizeNoSQL(req.query);
  if (req.params) sanitizeNoSQL(req.params);
  next();
});

// Prevent Array-Wrapping & Non-String Injection on Authentication / Identity Parameters
const SCALAR_AUTH_FIELDS = [
  'email', 'password', 'newPassword', 'currentPassword', 
  'resetToken', 'token', 'otp', 'verificationToken', 
  'answer1', 'answer2', 'securityAnswer1', 'securityAnswer2'
];

app.use((req, res, next) => {
  if (req.body && typeof req.body === 'object') {
    for (const field of SCALAR_AUTH_FIELDS) {
      if (field in req.body && req.body[field] !== null && req.body[field] !== undefined) {
        if (typeof req.body[field] !== 'string') {
          return res.status(400).json({ 
            message: `Invalid format for '${field}'. Expected a plain string value.` 
          });
        }
      }
    }
  }
  next();
});

app.use((req, res, next) => {
  req.io = io;
  next();
});

// Backend status endpoint (moved from root /)
app.get('/api/status', (req, res) => {
  const roots = typeof getCandidateStaticRoots === 'function' ? getCandidateStaticRoots() : [];
  const cssFile = typeof resolveFileFromRoots === 'function' ? resolveFileFromRoots('assets/styles-oK3JbF5h.css') : null;
  const jsFile = typeof resolveFileFromRoots === 'function' ? resolveFileFromRoots('assets/index-ButrKtv4.js') : null;
  res.json({
    status: 'online',
    name: 'Aadya Pharma Distribution API',
    version: '1.0.0',
    environment: process.env.NODE_ENV,
    uptime: `${Math.floor(process.uptime())}s`,
    timestamp: new Date().toISOString(),
    diagnostics: {
      cwd: process.cwd(),
      dirname: __dirname,
      publicHtmlPath: PUBLIC_HTML_PATH,
      roots,
      cssFound: !!cssFile,
      cssPath: cssFile,
      jsFound: !!jsFile,
      jsPath: jsFile
    }
  });
});

// Health check endpoint for uptime monitors and load balancers
app.get('/api/health', (req, res) => {
  const dbState = mongoose.connection.readyState;
  const dbStatusMap = { 0: 'disconnected', 1: 'connected', 2: 'connecting', 3: 'disconnecting' };

  res.status(dbState === 1 ? 200 : 503).json({
    status: dbState === 1 ? 'healthy' : 'degraded',
    database: dbStatusMap[dbState] || 'unknown',
    uptime: process.uptime(),
    timestamp: new Date().toISOString()
  });
});

// Mount Routes
app.use('/api/auth', authRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/orders', ordersRoutes);
app.use('/api/inventory', inventoryRoutes);
app.use('/api/retailers', retailersRoutes);
app.use('/api/products', productsRoutes);
app.use('/api/delivery', deliveryRoutes);
app.use('/api/invoices', invoicesRoutes);
app.use('/api/purchases', purchasesRoutes);
app.use('/api/schemes', schemesRoutes);
app.use('/api/compliance', complianceRoutes);
app.use('/api/reports', reportsRoutes);
app.use('/api/notifications', notificationsRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/audit-logs', auditLogsRoutes);
app.post('/api/create-order', paymentsRoutes.createOrderHandler);
app.post('/api/verify-payment', paymentsRoutes.verifyPaymentHandler);
app.use('/api/payments', paymentsRoutes);

// Mock Order route for testing (disabled in production)
const { verifyToken } = require('./middleware/auth');
app.post('/api/orders/mock', verifyToken, (req, res) => {
  if (process.env.NODE_ENV === 'production') {
    return res.status(403).json({ message: 'Forbidden in production' });
  }
  req.io.emit('dashboard:refresh-kpis');
  res.json({ message: 'Order placed, refreshing KPIs via socket' });
});

// Catch unhandled API requests - NEVER rewrite /api/* to a frontend index.html
app.all(/^\/api(\/.*)?$/, (req, res) => {
  res.status(404).json({ code: 'NOT_FOUND', message: 'API endpoint not found' });
});

// Pure Node.js synchronous ZIP extractor (zero external shell tools required)
function extractZipBuffer(zipPath, outDir) {
  try {
    if (!fs.existsSync(zipPath)) return 0;
    const buf = fs.readFileSync(zipPath);
    let pos = 0;
    let count = 0;
    while (pos < buf.length - 4) {
      if (buf.readUInt32LE(pos) === 0x04034b50) { // PK\x03\x04
        const compMethod = buf.readUInt16LE(pos + 8);
        const compSize = buf.readUInt32LE(pos + 18);
        const nameLen = buf.readUInt16LE(pos + 26);
        const extraLen = buf.readUInt16LE(pos + 28);
        const fileName = buf.toString('utf8', pos + 30, pos + 30 + nameLen).replace(/\\/g, '/');
        const dataStart = pos + 30 + nameLen + extraLen;
        const dataEnd = dataStart + compSize;
        const compData = buf.subarray(dataStart, dataEnd);

        const targetPath = path.join(outDir, fileName);
        if (fileName.endsWith('/')) {
          fs.mkdirSync(targetPath, { recursive: true });
        } else {
          fs.mkdirSync(path.dirname(targetPath), { recursive: true });
          let fileData = null;
          if (compMethod === 0) {
            fileData = compData;
          } else if (compMethod === 8) {
            try { fileData = zlib.inflateRawSync(compData); } catch {}
          }
          if (fileData) {
            fs.writeFileSync(targetPath, fileData);
            count++;
          }
        }
        pos = dataEnd;
      } else {
        pos++;
      }
    }
    return count;
  } catch (err) {
    console.warn(`[ZIP] Error extracting ${zipPath}:`, err.message);
    return 0;
  }
}

// Shallow file search helper (searches down up to maxDepth levels)
function findFileShallow(baseDir, targetName, maxDepth = 3, currentDepth = 0) {
  if (currentDepth > maxDepth) return null;
  try {
    if (!fs.existsSync(baseDir)) return null;
    const entries = fs.readdirSync(baseDir, { withFileTypes: true });
    for (const ent of entries) {
      const full = path.join(baseDir, ent.name);
      if (ent.isFile() && ent.name === targetName) {
        return full;
      }
      if (ent.isDirectory() && ent.name !== 'node_modules' && ent.name !== '.git') {
        const found = findFileShallow(full, targetName, maxDepth, currentDepth + 1);
        if (found) return found;
      }
    }
  } catch {}
  return null;
}

// Dynamically evaluated candidate static root directories
const cachedExtraRoots = new Set();
const getCandidateStaticRoots = () => {
  const dirs = [
    path.join(__dirname, 'dist'),
    path.join(process.cwd(), 'dist'),
    __dirname,
    process.cwd(),
    PUBLIC_HTML_PATH,
    path.join(PUBLIC_HTML_PATH, 'dist'),
    path.join(__dirname, 'public_html'),
    path.join(__dirname, 'public_html', 'dist'),
    path.join(__dirname, '..'),
    path.join(__dirname, '..', 'dist'),
    path.join(__dirname, '..', 'public_html'),
    path.join(__dirname, '..', 'public_html', 'dist'),
    path.join(process.cwd(), 'public_html'),
    path.join(process.cwd(), 'public_html', 'dist'),
    '/home/u777107112/public_html',
    '/home/u777107112/public_html/dist',
    '/home/u777107112/domains/aadyamedicineagencies.com/public_html',
    '/home/u777107112/domains/aadyamedicineagencies.com/public_html/dist',
    path.join(__dirname, '..', 'pharma-retailer', 'dist'),
    path.join(__dirname, '..', 'pharma-app', 'dist'),
    ...cachedExtraRoots
  ];
  return Array.from(new Set(dirs)).filter(d => {
    try {
      return fs.existsSync(d) && fs.statSync(d).isDirectory();
    } catch {
      return false;
    }
  });
};

// Auto-extract dist.zip on boot or when assets are missing
const extractZipIfPresent = () => {
  const roots = getCandidateStaticRoots();
  for (const r of roots) {
    const zipPath = path.join(r, 'dist.zip');
    if (fs.existsSync(zipPath)) {
      const assetsDir = path.join(r, 'assets');
      const hasAssets = fs.existsSync(assetsDir) && fs.readdirSync(assetsDir).length > 0;
      if (!hasAssets) {
        console.log(`[Static] Extracting ${zipPath} into ${r}...`);
        const extracted = extractZipBuffer(zipPath, r);
        console.log(`[Static] Extracted ${extracted} files from ${zipPath}`);
        if (extracted > 0) {
          cachedExtraRoots.add(r);
        }
      }
    }
  }
};
extractZipIfPresent();

// Helper to find a file across candidate roots, with fallback shallow search
const resolveFileFromRoots = (relativePath) => {
  const cleanRel = relativePath.replace(/^[/\\]+/, '');
  const roots = getCandidateStaticRoots();

  // 1. Direct match in known roots
  for (const r of roots) {
    const candidate = path.join(r, cleanRel);
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  }

  // 2. If it's a specific asset (e.g. styles-xxx.css or index-xxx.js), shallow search
  const baseName = path.basename(cleanRel);
  if (baseName.includes('-') && (baseName.endsWith('.css') || baseName.endsWith('.js') || baseName.endsWith('.webp') || baseName.endsWith('.png') || baseName.endsWith('.jpg') || baseName.endsWith('.svg') || baseName.endsWith('.avif'))) {
    for (const r of roots) {
      const found = findFileShallow(r, baseName, 3);
      if (found) {
        const assetDir = path.dirname(found);
        const rootDir = path.dirname(assetDir);
        cachedExtraRoots.add(rootDir);
        cachedExtraRoots.add(assetDir);
        return found;
      }
    }
  }

  return null;
};

// Handle /assets/* requests (retailer assets)
app.use('/assets', (req, res, next) => {
  let found = resolveFileFromRoots(path.join('assets', req.path)) ||
              resolveFileFromRoots(path.join('dist', 'assets', req.path)) ||
              resolveFileFromRoots(req.path);
  if (!found) {
    // Attempt lazy zip extraction if dist.zip exists
    extractZipIfPresent();
    found = resolveFileFromRoots(path.join('assets', req.path)) ||
            resolveFileFromRoots(path.join('dist', 'assets', req.path)) ||
            resolveFileFromRoots(req.path);
  }
  if (found) {
    return res.sendFile(found);
  }
  res.status(404).type('text/plain').send('Asset not found');
});

// Handle /admin/assets/* requests (admin assets)
app.use('/admin/assets', (req, res, next) => {
  let found = resolveFileFromRoots(path.join('admin', 'assets', req.path)) ||
              resolveFileFromRoots(path.join('dist', 'admin', 'assets', req.path)) ||
              resolveFileFromRoots(path.join('assets', req.path)) ||
              resolveFileFromRoots(req.path);
  if (!found) {
    extractZipIfPresent();
    found = resolveFileFromRoots(path.join('admin', 'assets', req.path)) ||
            resolveFileFromRoots(path.join('dist', 'admin', 'assets', req.path)) ||
            resolveFileFromRoots(path.join('assets', req.path)) ||
            resolveFileFromRoots(req.path);
  }
  if (found) {
    return res.sendFile(found);
  }
  res.status(404).type('text/plain').send('Admin asset not found');
});

// Handle /dist/assets/* requests (if accessed via /dist prefix)
app.use('/dist/assets', (req, res, next) => {
  const found = resolveFileFromRoots(path.join('assets', req.path)) ||
                resolveFileFromRoots(path.join('dist', 'assets', req.path)) ||
                resolveFileFromRoots(req.path);
  if (found) {
    return res.sendFile(found);
  }
  res.status(404).type('text/plain').send('Asset not found');
});

// Static files at root (favicon.ico, robots.txt, icons.svg, etc.)
app.use((req, res, next) => {
  if ((req.method === 'GET' || req.method === 'HEAD') && path.extname(req.path)) {
    const found = resolveFileFromRoots(req.path);
    if (found) {
      return res.sendFile(found);
    }
  }
  next();
});

// Admin SPA routes:
// Redirect /admin (strictly without trailing slash) to /admin/
app.get('/admin', (req, res, next) => {
  if (req.originalUrl.split('?')[0] === '/admin') {
    return res.redirect(301, '/admin/');
  }
  next();
});

// Admin SPA fallback: /admin/* -> admin/index.html
app.get(/^\/admin(\/.*)?$/, (req, res) => {
  const adminIndex = resolveFileFromRoots(path.join('admin', 'index.html')) ||
                     resolveFileFromRoots(path.join('dist', 'admin', 'index.html'));
  if (adminIndex) {
    res.sendFile(adminIndex, { dotfiles: 'allow' });
  } else {
    res.status(404).type('text/plain').send('Admin frontend build not found');
  }
});

// Retailer / Landing SPA Fallback: anything else -> index.html
app.get(/^(?!\/api).*$/, (req, res) => {
  const retailerIndex = resolveFileFromRoots('index.html') ||
                        resolveFileFromRoots(path.join('dist', 'index.html'));
  if (retailerIndex) {
    res.sendFile(retailerIndex, { dotfiles: 'allow' });
  } else {
    res.status(404).type('text/plain').send('Retailer frontend build not found');
  }
});

// Global Error Handler
app.use((err, req, res, next) => {
  console.error('Unhandled Error:', err);
  res.status(500).json({ code: 'SERVER_ERROR', message: err.message });
});

// Initialize default Admin and Retailer users if not exist
const initDb = async () => {
  try {
    const shouldReset = process.env.RESET_DEFAULT_USERS === 'true';

    // 1. Admin User
    let admin = await User.findOne({ email: 'admin@adhyapharma.in' });
    if (!admin) {
      admin = await User.create({
        fullName: 'Admin User',
        email: 'admin@adhyapharma.in',
        password: bcrypt.hashSync('Password123!', 12),
        role: 'Admin',
        status: 'Active',
        failedLoginAttempts: 0,
        lockedUntil: null
      });
      console.log('Default Admin user created (admin@adhyapharma.in / Password123!)');
    } else if (shouldReset) {
      admin.password = bcrypt.hashSync('Password123!', 12);
      admin.status = 'Active';
      admin.failedLoginAttempts = 0;
      admin.lockedUntil = null;
      await admin.save();
      console.log('Default Admin credentials refreshed (RESET_DEFAULT_USERS=true)');
    } else {
      console.log('Default Admin user verified (credentials preserved).');
    }

    // 2. Retailer Profile & User (Apollo Pharmacy)
    let retailer = await Retailer.findOne({ name: 'Apollo Pharmacy' });
    if (!retailer) {
      retailer = await Retailer.create({
        name: 'Apollo Pharmacy',
        city: 'Saharanpur',
        creditLimit: 200000,
        outstandingBalance: 0,
        status: 'Active'
      });
      console.log('Default Retailer profile created: Apollo Pharmacy');
    }

    let retailerUser = await User.findOne({ email: 'retailer@adhyapharma.in' });
    if (!retailerUser) {
      retailerUser = await User.create({
        fullName: 'Apollo Retailer',
        email: 'retailer@adhyapharma.in',
        password: bcrypt.hashSync('Password123!', 12),
        role: 'Retailer',
        status: 'Active',
        retailerId: retailer._id,
        failedLoginAttempts: 0,
        lockedUntil: null
      });
      console.log('Default Retailer user created (retailer@adhyapharma.in / Password123!)');
    } else if (shouldReset) {
      retailerUser.password = bcrypt.hashSync('Password123!', 12);
      retailerUser.role = 'Retailer';
      retailerUser.status = 'Active';
      retailerUser.retailerId = retailer._id;
      retailerUser.failedLoginAttempts = 0;
      retailerUser.lockedUntil = null;
      await retailerUser.save();
      console.log('Default Retailer credentials refreshed (RESET_DEFAULT_USERS=true)');
    } else {
      console.log('Default Retailer user verified (credentials preserved).');
    }
  } catch (err) {
    console.error('Error during initDb database seeding:', err);
  }
};

// Database event listeners
mongoose.connection.on('connected', () => console.log('[MongoDB] Connected successfully.'));
mongoose.connection.on('error', (err) => console.error('[MongoDB] Connection error:', err));
mongoose.connection.on('disconnected', () => console.warn('[MongoDB] Disconnected. Waiting for reconnection...'));

// Disable command buffering so routes respond immediately instead of hanging for 10s if MongoDB is offline
mongoose.set('bufferCommands', false);

// Connect to MongoDB with 5s timeout
mongoose.connect(MONGO_URI, {
  serverSelectionTimeoutMS: 5000,
  connectTimeoutMS: 5000
})
  .then(async () => {
    console.log('Connected to MongoDB Database: pharma');
    
    // Seed or update default settings
    await Settings.findOneAndUpdate(
      {},
      {
        $set: {
          businessName: 'Aadya Medicine Agencies',
          legalName: 'RIYA KAUSHIK',
          tradeName: 'AADYA MEDICINE AGENCIES',
          phone: '7217521744',
          constitution: 'Proprietorship',
          registrationNumber: '09MHMPK6914Q1Z5',
          registrationDate: new Date('2026-06-06'),
          address: 'Nagar Nigam Number 14/1679, Kishanpura, Saharanpur, Uttar Pradesh 247001',
          gstin: '09MHMPK6914Q1Z5',
          drugLicense: 'DL-BR-PAT-123456',
          state: 'Uttar Pradesh',
          stateCode: '09',
        },
        $setOnInsert: {
          bankDetails: {
            accountName: 'Aadya Medicine Agencies Current A/C',
            accountNumber: '123456789012',
            ifsc: 'HDFC0001234',
            bankName: 'HDFC Bank, Kankarbagh Branch'
          }
        }
      },
      { upsert: true, new: true }
    );
    console.log('Default Settings verified & updated.');

    // Auto-synchronize product GST tax slabs with confirmed rates
    try {
      const { getGstRate } = require('./utils/gst');
      const products = await Product.find({});
      let syncCount = 0;
      for (const prod of products) {
        const expectedRate = getGstRate(prod.category, prod.tradeName);
        if (prod.gstRate !== expectedRate) {
          prod.gstRate = expectedRate;
          await prod.save();
          syncCount++;
        }
      }
      if (syncCount > 0) {
        console.log(`[GST Sync] Automatically updated ${syncCount} products to confirmed GST tax slabs.`);
      }
    } catch (gstSyncErr) {
      console.warn('[GST Sync] Product GST sync notice:', gstSyncErr.message);
    }
  })
  .catch(err => console.error('Initial MongoDB connection error:', err));

mongoose.connection.once('open', () => {
  initDb();
});

// Start HTTP Server
if (IS_PIPE_OR_SOCKET) {
  server.listen(PORT, () => {
    console.log(`Backend server running on Hostinger socket/pipe: ${PORT} [${process.env.NODE_ENV}]`);
    console.log(`Serving static frontends from: ${getCandidateStaticRoots()[0] || PUBLIC_HTML_PATH}`);
  });
} else {
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Backend server running on http://0.0.0.0:${PORT} [${process.env.NODE_ENV}]`);
    console.log(`Serving static frontends from: ${getCandidateStaticRoots()[0] || PUBLIC_HTML_PATH}`);
  });
}

// Graceful shutdown handler for Hostinger / PM2 / Passenger
const gracefulShutdown = (signal) => {
  console.log(`Received ${signal}. Gracefully shutting down HTTP server and database...`);
  server.close(async () => {
    console.log('HTTP server closed.');
    try {
      await mongoose.connection.close(false);
      console.log('MongoDB connection closed.');
      process.exit(0);
    } catch (err) {
      console.error('Error closing MongoDB connection:', err);
      process.exit(1);
    }
  });

  // Force shutdown after 10 seconds if hanging
  setTimeout(() => {
    console.error('Forcefully terminating process after shutdown timeout.');
    process.exit(1);
  }, 10000);
};

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
