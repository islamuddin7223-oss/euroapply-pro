import express from 'express';
const app = express();
app.disable('x-powered-by');
app.get('/health', (_req, res) => { res.json({ status: 'ok' }); });
app.listen(Number(process.env.PORT ?? 3001), '127.0.0.1');
