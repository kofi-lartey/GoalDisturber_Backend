import 'dotenv/config';

export const config = {
  port: process.env.PORT || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  mongoURI: process.env.MONGODB_URI,
  jwtSecret: process.env.JWT_SECRET || 'dev-secret-change-me',
  jwtAccessExpire: process.env.JWT_ACCESS_EXPIRE || '15m',
  jwtRefreshExpire: process.env.JWT_REFRESH_EXPIRE || '30d',
  corsOrigin: (process.env.CORS_ORIGIN || 'http://localhost:5173,https://goaldisturber.netlify.app').split(',').map(s=>s.trim()),
  // Render sets RENDER=true automatically; treat that as production too so
  // secure cookies are used even if NODE_ENV/COOKIE_SECURE were not set.
  cookieSecure: process.env.NODE_ENV === 'production' || process.env.COOKIE_SECURE === 'true' || process.env.RENDER === 'true',
  cloudinary: {
    cloudName: process.env.CLOUDINARY_CLOUD_NAME || '',
    apiKey: process.env.CLOUDINARY_API_KEY || '',
    apiSecret: process.env.CLOUDINARY_API_SECRET || '',
    folder: process.env.CLOUDINARY_PROFILE_FOLDER || 'goaldisturber/profiles',
  },
};
