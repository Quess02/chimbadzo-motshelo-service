'use strict';
require('dotenv').config();
const express = require('express');
const helmet  = require('helmet');
const cors    = require('cors');
const morgan  = require('morgan');

const app  = express();
const PORT = process.env.PORT || 3003;

app.use(helmet());
app.use(cors({
    origin: process.env.CORS_ORIGIN || 'http://localhost:5174',
    credentials: true,
}));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(morgan('dev'));

// ── Database ──────────────────────────────────────────────────────────────────
const { connectMongo } = require('./config/mongo');
connectMongo()
    .then(() => console.log('[Motshelo] MongoDB connected'))
    .catch((err) => { console.error('[Motshelo] MongoDB error:', err); process.exit(1); });

// ── Routes ────────────────────────────────────────────────────────────────────
app.use('/api/v1/motshelo', require('./routes/motshelo.routes'));

// ── Health ────────────────────────────────────────────────────────────────────
app.get('/health', (_req, res) =>
    res.json({ status: 'ok', service: 'chimbadzo-motshelo', version: '1.0.0' })
);

app.all('*', (req, res) =>
    res.status(404).json({ status: false, message: `Route ${req.originalUrl} not found` })
);

// ── Error handler ─────────────────────────────────────────────────────────────
app.use((err, _req, res, _next) => {
    console.error('[Error]', err);
    res.status(err.status ?? 500).json({ status: false, message: err.message ?? 'Internal server error' });
});

app.listen(PORT, () => console.log(`[Motshelo] Service running on port ${PORT}`));
