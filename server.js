import express from 'express';
import dotenv from 'dotenv';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import session from 'express-session';
import MongoStore from 'connect-mongo';
import path from 'path';
import { fileURLToPath } from 'url';
import createRoutes from './routes/create/createRoutes.js';
import { passport } from './routes/create/middleware/passport.js';
import { allowSandboxedH5PAsset, allowSandboxedH5PLibraryPreflight } from './routes/create/middleware/h5pAssetHeaders.js';
import connectDB, { getMongoUri } from './routes/create/config/database.js';
import mongoose from 'mongoose';


// ES6 __dirname equivalent
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables from .env file
dotenv.config();

console.log('🚀 Starting TLEF-CREATE server...');
console.log('📦 Environment:', process.env.NODE_ENV || 'development');
console.log('🔌 Port:', process.env.PORT || 7736);
console.log('🌐 Frontend URL:', process.env.FRONTEND_URL || 'not set');

// Connect to database
console.log('🔗 Connecting to MongoDB...');
connectDB().catch(err => {
  console.error('❌ Failed to connect to MongoDB:', err.message);
  // Don't exit immediately in production to allow health checks
  if (process.env.NODE_ENV !== 'production') {
    process.exit(1);
  }
});

// Durable authoring commands are claimed with Mongo leases across instances.
// Polling also recovers safe checkpoints after a server restart.
import('./routes/create/services/authoring/authoringService.js')
  .then(({ startAuthoringWorker }) => startAuthoringWorker())
  .catch(() => console.error('Studio authoring worker could not start.'));

// Initialize RAG service on server startup
console.log('🔧 Initializing RAG service...');
import('./routes/create/services/ragService.js')
  .then(module => {
    const ragService = module.default;
    console.log('✅ RAG service import successful');
    // The service will initialize itself asynchronously
  })
  .catch(err => {
    console.error('❌ Failed to import RAG service:', err.message);
    console.error('💡 RAG features may not work properly');
  });

// Initialize system prompt templates on server startup
console.log('🔧 Initializing system prompt templates...');
import('./routes/create/services/promptTemplateInitializer.js')
  .then(module => {
    module.initializePromptTemplates();
  })
  .catch(err => {
    console.error('❌ Failed to initialize prompt templates:', err.message);
    console.error('💡 Prompt template features may not work properly');
  });

// Initialize Lumi H5P server
console.log('🔧 Initializing Lumi H5P server...');
import('./routes/create/services/lumiService.js')
  .then(module => module.initializeLumi())
  .then(() => console.log('✅ Lumi H5P server ready'))
  .catch(err => {
    console.error('❌ Failed to initialize Lumi:', err.message);
    console.error('💡 Canvas H5P export may not work properly');
  });

// Start LTI 1.3 tool (mounted at /lti below) — only if configured
let ltiApp = null;
let ltiFailed = false;
if (process.env.LTI_CLIENT_ID) {
  console.log('🔧 Starting LTI 1.3 server...');
  import('./routes/create/services/ltiService.js')
    .then(module => module.startLtiServer())
    .then(app => { ltiApp = app; })
    .catch(err => {
      ltiFailed = true;
      console.error('❌ Failed to start LTI server:', err.message);
      console.error('💡 Canvas LTI integration may not work properly');
    });
} else {
  console.log('ℹ️  LTI_CLIENT_ID not set — LTI server skipped (Canvas grade passback unavailable)');
}

const app = express();
const PORT = process.env.PORT || 7736;

// Canvas reaches the LTI tool under /lti. It must run ahead of the app's own
// body, cookie and session middleware: ltijs signs cookies with its own key,
// and cookie-parser skips requests whose cookies were already parsed.
if (process.env.LTI_CLIENT_ID) {
  app.use('/lti', (req, res, next) => {
    if (!ltiApp) {
      return res.status(503).send(ltiFailed
        ? 'LTI tool is unavailable; check the server logs for "Failed to start LTI server"'
        : 'LTI tool is starting, please retry');
    }
    return ltiApp(req, res, next);
  });
}

// CORS configuration for frontend integration
// In production, strip port numbers from FRONTEND_URL as they shouldn't be in browser requests
let corsOrigin;
if (process.env.NODE_ENV === 'production') {
  if (process.env.FRONTEND_URL) {
    // Remove port from URL (e.g., https://domain.com:8092 -> https://domain.com)
    corsOrigin = process.env.FRONTEND_URL.replace(/:\d+$/, '');
    console.log('🔒 CORS origin set to:', corsOrigin);
  } else {
    corsOrigin = true; // Allow same-origin
  }
} else {
  corsOrigin = ['http://localhost:3000', 'http://localhost:8080', 'http://localhost:8081', 'http://localhost:8090', 'http://localhost:8092', 'http://localhost:8093', 'http://tlef-create-dev.com:7737'];
}

app.use(allowSandboxedH5PLibraryPreflight);
app.use(cors({
  origin: corsOrigin,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));

// Middleware - limits for file uploads (reduced from 100mb to 50mb for safety)
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use(cookieParser());

// Session middleware for passport
// For staging/production behind proxy, we need to trust the proxy
if (process.env.NODE_ENV === 'production') {
  app.set('trust proxy', 1); // Trust first proxy (nginx)
}

// HARDCODED FIX FOR STAGING: Disable secure cookies for staging environment
const isStaging = process.env.NODE_ENV === 'production' && 
                  (process.env.FRONTEND_URL?.includes('staging') || 
                   process.env.PORT === '8090');

// Session configuration with environment-specific cookie settings
const sessionConfig = {
  secret: process.env.SESSION_SECRET || 'your-secret-key-change-in-production',
  resave: false,
  saveUninitialized: false,
  store: MongoStore.create({
    mongoUrl: getMongoUri(),
    collectionName: 'sessions',
    ttl: 24 * 60 * 60,
    autoRemove: 'native',
    touchAfter: 60 * 60
  }),
  cookie: {
    httpOnly: true,
    maxAge: 24 * 60 * 60 * 1000, // 24 hours
    ...(process.env.NODE_ENV === 'production'
      ? { secure: false, sameSite: 'lax' } // Production/staging: CSRF protection
      : { sameSite: false } // Development: allow cross-port cookies
    )
  },
  name: 'tlef.sid' // Custom session name
};

sessionConfig.store.on('error', (error) => {
  console.error('❌ MongoDB session store error:', error);
});

app.use(session(sessionConfig));

// Initialize passport
app.use(passport.initialize());
app.use(passport.session());

// Health check endpoint (before other routes for priority)
app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || 'development',
    port: PORT,
    mongodb: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected'
  });
});

// Test endpoint to verify nginx routing
app.get('/api/test', (_req, res) => {
  res.json({
    message: 'Backend is working!',
    timestamp: new Date().toISOString(),
    server: 'TLEF-CREATE Staging'
  });
});

// HARDCODED: Debug middleware for staging - always on for debugging auth issues
if (process.env.NODE_ENV === 'production') {
  app.use((req, _res, next) => {
    // Only log API auth endpoints to reduce noise
    if (req.path.includes('/auth/')) {
      console.log('🔍 Auth Request:', req.method, req.path);
      console.log('🍪 Cookies:', req.cookies);
      console.log('📦 Session ID:', req.sessionID);
      console.log('👤 User:', req.user ? req.user.cwlId : 'none');
      console.log('✅ Authenticated:', req.isAuthenticated ? req.isAuthenticated() : false);
    }
    next();
  });
}

// SAML Shibboleth.sso compatibility route
// UBC's IdP metadata uses /Shibboleth.sso/SAML2/POST, so redirect to our Express callback
app.post('/Shibboleth.sso/SAML2/POST', (req, res) => {
  console.log('🔄 Redirecting Shibboleth.sso callback to /api/create/auth/saml/callback');
  // Forward the request to the actual SAML callback handler
  req.url = '/api/create/auth/saml/callback';
  app.handle(req, res);
});

// Local docker-simple-saml compatibility route
// The local IdP registers this SP with a fixed ACS of <base_url>/auth/saml/callback
// (see saml20-sp-remote.php) and ignores the callbackUrl in our AuthnRequest, so it
// always POSTs the assertion here. Forward it to our Express callback handler.
app.post('/auth/saml/callback', (req, res) => {
  console.log('🔄 Redirecting /auth/saml/callback to /api/create/auth/saml/callback');
  req.url = '/api/create/auth/saml/callback';
  app.handle(req, res);
});

// Local IdP SingleLogoutService endpoint is registered as <base_url>/auth/logout.
app.get('/auth/logout', (req, res) => {
  console.log('🔄 Redirecting /auth/logout to /api/create/auth/logout');
  req.url = '/api/create/auth/logout';
  app.handle(req, res);
});

// Static serving for extracted H5P preview files (before API routes to avoid rate limiting)
app.use(
  '/h5p-preview-files',
  allowSandboxedH5PAsset,
  express.static(path.join(__dirname, 'routes', 'create', 'uploads', 'h5p-preview'))
);

// Mount the API router FIRST (before static files)
app.use('/api/create', createRoutes);

// Serve static files from dist in production
if (process.env.NODE_ENV === 'production') {
  // Log static file serving for debugging
  console.log('📁 Serving static files from:', path.join(__dirname, 'dist'));
  
  // Serve static files
  app.use(express.static(path.join(__dirname, 'dist')));
  
  // Handle SPA routing - serve index.html for all non-API routes
  app.get('*', (req, res) => {
    // Don't serve SPA for API routes
    if (req.path.startsWith('/api/')) {
      console.log('❌ API endpoint not found:', req.path);
      return res.status(404).json({ error: 'API endpoint not found' });
    }
    const indexPath = path.join(__dirname, 'dist', 'index.html');
    console.log('📄 Serving index.html for:', req.path);
    res.sendFile(indexPath);
  });
} else {
  // Development mode - show server status
  app.get('/', (_req, res) => {
    res.json({
      message: 'TLEF Web Server is running in development mode',
      api: `/api/create`,
      frontend: 'Run `npm run dev` for frontend development server'
    });
  });
}

// Error handling middleware
app.use((err, _req, res, _next) => {
  console.error('❌ Unhandled error:', err);
  res.status(500).json({
    error: 'Internal server error',
    message: process.env.NODE_ENV === 'production' ? 'An error occurred' : err.message
  });
});

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`✅ Server is running on http://localhost:${PORT}`);
  console.log(`📡 Health check available at http://localhost:${PORT}/health`);
  console.log(`🎯 CREATE app API available at http://localhost:${PORT}/api/create`);
  
});

// Graceful shutdown
process.on('SIGTERM', () => {
  console.log('👋 SIGTERM signal received: closing HTTP server');
  server.close(async () => {
    console.log('🔴 HTTP server closed');
    // Mongoose 8+ doesn't accept callbacks for close()
    await mongoose.connection.close();
    console.log('🔴 MongoDB connection closed');
    process.exit(0);
  });
});
