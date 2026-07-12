import express from 'express';
import { errorHandler } from './middleware/errorHandler';
import tokenInsightRouter from './routes/tokenInsight';
import hyperliquidPnlRouter from './routes/hyperliquidPnl';

const app = express();

app.use(express.json());

// Liveness probe for Docker / health checks
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.use('/api/token', tokenInsightRouter);
app.use('/api/hyperliquid', hyperliquidPnlRouter);

// Must be registered last to catch errors from routes above
app.use(errorHandler);

export default app;
