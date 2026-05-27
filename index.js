require('dotenv').config();
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3002;

// ─── Security & logging ────────────────────────────────────────────────────
app.use(helmet());
app.use(cors({
    origin: process.env.CORS_ORIGIN || 'http://localhost:5173',
    credentials: true,
}));

// ─── Body parsers ──────────────────────────────────────────────────────────
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ─── Static files ──────────────────────────────────────────────────────────
app.use(express.static(path.join(__dirname, '/public')));

// ─── Database & cache ──────────────────────────────────────────────────────
const { connectMongo } = require('./config/mongo');
connectMongo()
    .then(() => {
        console.log('MongoDB connected');
        require('./scheduler/loanScheduler');
    })
    .catch((err) => console.error('MongoDB connection error:', err));

const { getRedis } = require('./config/redis');
const redis = getRedis();
redis.on('connect', () => console.log('Redis connected'));
redis.on('error', (err) => console.error('Redis error:', err));

// ─── Routes ────────────────────────────────────────────────────────────────
app.use('/api/v1/auth', require('./routes/authRoutes'));
app.use('/api/v1/user', require('./routes/userRoutes'));
app.use('/api/v1/admin', require('./routes/adminRoutes'));
app.use('/api/v1/lms', require('./routes/lms.routes'));
app.use('/loanee', require('./routes/loanee.routes'));
app.use('/loan', require('./routes/loan.routes'));

app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'loan-service' }));
app.get('/', (_req, res) => res.json({ message: 'Mugariro Loan Service' }));

// ─── Start ─────────────────────────────────────────────────────────────────
app.listen(PORT, () => console.log(`Loan Service running on port ${PORT}`));
