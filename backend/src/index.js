const express = require('express');
const path = require('path');
const http = require('http');
const cors = require('cors');
const morgan = require('morgan');
const socketIo = require('socket.io');
const mongoose = require('mongoose');
const dotenv = require('dotenv');
const authRoutes = require('./routes/auth');
const patientRoutes = require('./routes/patients');
const conversationRoutes = require('./routes/conversations');
const { authenticateToken } = require('./middleware/auth');
const { logInfo } = require('./utils/logger');

dotenv.config();

// Verify API key is loaded
if (process.env.OPENAI_API_KEY) {
  console.log('✅ OPENAI_API_KEY loaded successfully (length:', process.env.OPENAI_API_KEY.length, ')');
} else {
  console.warn('⚠️  OPENAI_API_KEY is NOT configured in .env file');
}

const app = express();
const server = http.createServer(app);
const io = new socketIo.Server(server, {
  cors: {
    origin: process.env.FRONTEND_URL || 'http://localhost:3000',
    methods: ['GET', 'POST'],
    credentials: true,
  },
});

app.use(cors({ origin: process.env.FRONTEND_URL || 'http://localhost:3000', credentials: true }));
app.use(express.json({ limit: '20mb' }));
app.use(morgan('dev'));

app.use('/api/auth', authRoutes);
app.use('/api/patients', authenticateToken, patientRoutes);
app.use('/api/conversations', authenticateToken, conversationRoutes);

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
app.use('/uploads', express.static(path.join(__dirname, '..', 'uploads')));

io.on('connection', (socket) => {
  logInfo(`Socket connected: ${socket.id}`);
  socket.on('join-session', (sessionId) => {
    socket.join(sessionId);
  });
});

app.set('socketio', io);

const mongoUri = process.env.MONGO_URI || 'mongodb://localhost:27017/doctor_diarization';
mongoose.connect(mongoUri, { useNewUrlParser: true, useUnifiedTopology: true })
  .then(() => logInfo('Connected to MongoDB'))
  .catch((err) => {
    console.error('MongoDB connection error', err);
    process.exit(1);
  });

const port = process.env.PORT || 4000;
server.listen(port, () => logInfo(`Backend listening on http://localhost:${port}`));
