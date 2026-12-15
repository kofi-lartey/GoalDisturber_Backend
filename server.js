import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import helmet from 'helmet';
import compression from 'compression';
import connectDB from './src/config/database.js';
import { errorHandler } from './src/middleware/errorHandler.js';
import { protect } from './src/middleware/auth.js';
import { cookieParser } from './src/middleware/cookieParser.js';
import authRoute from './src/routes/authRoute.js';
import meRoute from './src/routes/meRoute.js';
import notificationRoute from './src/routes/notificationRoute.js';
import webhookRoute from './src/routes/webhookRoute.js';
import goalRoute from './src/routes/goalRoute.js';
import wallRoute from './src/routes/wallRoute.js';
import calendarRoute from './src/routes/calendarRoute.js';
import integrationRoute from './src/routes/integrationRoute.js';
import settingsRoute from './src/routes/settingsRoute.js';
import aiRoute from './src/routes/aiRoute.js';
import adminRoute from './src/routes/adminRoute.js';
import internalRoute from './src/routes/internalRoute.js';
import superAdminRoute from './src/routes/superAdminRoute.js';
import * as dash from './src/controllers/dashboardController.js';
import { config } from './src/config/index.js';

const app = express();
// Authenticated API responses must never be cached or revalidated by URL
// alone: Express's default ETag is derived only from the body, so a browser
// revalidating with If-None-Match gets a bodyless 304 for /goals etc. and
// the fetch layer surfaces that instead of the cached payload.
app.set('etag', false);
app.use('/api/v1', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});
connectDB();

app.use(helmet());
app.use(compression());
app.use(cors({ origin: config.corsOrigin, credentials: true }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser);

if (config.nodeEnv === 'development') app.use(morgan('dev'));

app.get('/api/v1/health', (req, res) => {
  res.json({ status: 'OK', timestamp: new Date().toISOString() });
});
app.get('/api/v1/health/ready', async (req, res) => {
  try {
    const mongoose = (await import('mongoose')).default;
    const ok = mongoose.connection.readyState === 1;
    res.status(ok ? 200 : 503).json({ status: ok ? 'ready' : 'not_ready', timestamp: new Date().toISOString() });
  } catch (e) { res.status(503).json({ status: 'not_ready' }); }
});

app.use('/api/v1/goals', goalRoute);
app.use('/api/v1/wall', wallRoute);
app.use('/api/v1/me', calendarRoute);
app.use('/api/v1/calendar', calendarRoute);
app.use('/api/v1/integrations', integrationRoute);
app.use('/api/v1/settings', settingsRoute);
app.use('/api/v1/ai', aiRoute);
app.use('/api/v1/admin', adminRoute);
app.use('/api/v1/superadmin', superAdminRoute);
app.use('/api/v1/me', notificationRoute);
app.use('/api/v1/webhooks', webhookRoute);
app.get('/api/v1/me/dashboard', protect, dash.getDashboard);
app.get('/api/v1/me/today', protect, dash.getToday);
app.get('/api/v1/me/insights', protect, dash.getInsights);
app.use('/api/v1/auth', authRoute);
app.use('/api/v1/me', meRoute);

app.use(errorHandler);

const PORT = config.port;
const server = app.listen(PORT, () => console.log(`Server running in ${config.nodeEnv} mode on port ${PORT}`));
process.on('unhandledRejection', (err) => { console.log(`Error: ${err.message}`); server.close(() => process.exit(1)); });
export default app;
