// Shared environment-driven CORS policy for Express and Socket.IO
function getAllowedOrigins() {
  const rawOrigins = process.env.CORS_ORIGIN;
  return rawOrigins
    ? rawOrigins
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean)
    : [];
}

function validateCorsOrigin(origin, callback) {
  const isProduction = process.env.NODE_ENV === 'production';
  const allowedOrigins = getAllowedOrigins();

  // Native mobile apps (React Native), curl, Postman, internal server requests send no Origin header
  if (!origin) {
    return callback(null, true);
  }

  if (!isProduction) {
    if (
      allowedOrigins.length === 0 ||
      allowedOrigins.includes(origin) ||
      /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
    ) {
      return callback(null, true);
    }
  }

  if (allowedOrigins.includes(origin)) {
    return callback(null, true);
  }

  return callback(new Error('Not allowed by CORS'));
}

const corsOptions = {
  origin: validateCorsOrigin,
  credentials: true,
};

module.exports = {
  corsOptions,
  validateCorsOrigin,
  getAllowedOrigins,
};
