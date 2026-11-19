require('dotenv').config();
const http = require('http');
const mongoose = require('mongoose');
const connectDB = require('./src/config/db');

const PORT = process.env.PORT || 5000;

let activeServer = null;
let stopEscalation = null;

// Connect to database before loading Express/Socket modules so Atlas-connected servers never load DevStore
async function startServer() {
  try {
    await connectDB();
  } catch {
    console.error('🛑 Shutting down server because MongoDB is unavailable in production.');
    process.exit(1);
  }

  const app = require('./src/app');
  const { initSocket } = require('./src/socket');
  const {
    startEscalationProcessor,
    stopEscalationProcessor,
  } = require('./src/services/escalationProcessor');

  stopEscalation = stopEscalationProcessor;
  activeServer = http.createServer(app);
  initSocket(activeServer);

  activeServer.listen(PORT, () => {
    console.log(`\n🚀 Server running on http://localhost:${PORT}`);
    console.log(`📡 Socket.IO live tracking initialized`);
    console.log(`🩺 Health check: http://localhost:${PORT}/api/v1/health\n`);
    startEscalationProcessor();
  });
}

startServer();

// Graceful shutdown handling
function gracefulShutdown(signal) {
  console.log(`\n🛑 Received ${signal}. Shutting down gracefully...`);
  if (stopEscalation) stopEscalation();
  const finalize = async () => {
    try {
      if (mongoose.connection.readyState !== 0) {
        await mongoose.connection.close();
      }
    } catch {
      // ignore disconnect error on shutdown
    }
    process.exit(0);
  };
  if (activeServer && activeServer.listening) {
    activeServer.close(finalize);
  } else {
    finalize();
  }
}

process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
