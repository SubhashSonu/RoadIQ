import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { chatModel, providerName } from './services/openai.js';
import authRoutes from './routes/auth.js';
import documentRoutes from './routes/documents.js';
import chatRoutes from './routes/chat.js';
import { jwtSecret } from './middleware/jwt-secret.js';
import './db.js';

jwtSecret();

const app = express();

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  }),
);
app.use(
  cors({
    origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  }),
);
app.use(express.json({ limit: '2mb' }));
app.use(
  rateLimit({
    windowMs: 60_000,
    limit: 120,
    standardHeaders: true,
    legacyHeaders: false,
  }),
);

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'roadiq-api',
    provider: providerName(),
    model: chatModel(),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/documents', documentRoutes);
app.use('/api/chat', chatRoutes);

app.use((error, req, res, next) => {
  console.error(error);

  if (error.code === 'LIMIT_FILE_SIZE') {
    return res
      .status(413)
      .json({ error: 'PDF exceeds the configured upload size limit' });
  }

  return res.status(500).json({
    error:
      process.env.NODE_ENV === 'production'
        ? 'Internal server error'
        : error.message,
  });
});

const port = Number(process.env.PORT || 4000);
app.listen(port, '0.0.0.0', () => {
  console.log(`RoadIQ API listening on port ${port}`);
  console.log(`AI provider: ${providerName()} (${chatModel()})`);
});
