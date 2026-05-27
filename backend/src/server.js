const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const { v4: uuidv4 } = require('uuid');

const app = express();
app.use(cors());
app.use(express.json());

const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
});

// ── Estado en memoria ──────────────────────────────────────────────────────────
// rooms: { [roomCode]: { users: [{ id, socketId, name }] } }
const rooms = {};

// ── Helpers ───────────────────────────────────────────────────────────────────
function getRoomUsers(roomCode) {
  return rooms[roomCode]?.users ?? [];
}

function leaveAllRooms(socketId) {
  for (const code of Object.keys(rooms)) {
    const room = rooms[code];
    room.users = room.users.filter((u) => u.socketId !== socketId);
    if (room.users.length === 0) {
      delete rooms[code];
      console.log(`[room] ${code} eliminada (vacía)`);
    }
  }
}

// ── REST: health check ────────────────────────────────────────────────────────
app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    rooms: Object.keys(rooms).length,
    timestamp: new Date().toISOString(),
  });
});

// ── REST: crear sala con código aleatorio ─────────────────────────────────────
app.post('/room/create', (_req, res) => {
  const code = Math.random().toString(36).substring(2, 8).toUpperCase();
  rooms[code] = { users: [] };
  console.log(`[room] creada: ${code}`);
  res.json({ code });
});

// ── REST: asegurar sala con código específico (contactos) ─────────────────────
// Si la sala ya existe, no hace nada. Si no, la crea.
app.post('/room/ensure', (req, res) => {
  const code = req.body?.code?.toUpperCase().trim();
  if (!code) return res.status(400).json({ error: 'code requerido' });
  if (!rooms[code]) {
    rooms[code] = { users: [] };
    console.log(`[room] asegurada con código fijo: ${code}`);
  }
  res.json({ code });
});

// ── WebSocket: señalización WebRTC ────────────────────────────────────────────
io.on('connection', (socket) => {
  console.log(`[socket] conectado: ${socket.id}`);

  // ── Unirse a una sala ───────────────────────────────────────────────────────
  socket.on('join-room', ({ roomCode, userName }) => {
    const code = roomCode.toUpperCase().trim();

    if (!rooms[code]) {
      socket.emit('error', { message: `La sala "${code}" no existe.` });
      return;
    }

    const users = getRoomUsers(code);

    if (users.length >= 2) {
      socket.emit('error', { message: 'La sala ya está llena (máx. 2).' });
      return;
    }

    // Agregar usuario
    const user = { id: uuidv4(), socketId: socket.id, name: userName || 'Usuario' };
    rooms[code].users.push(user);
    socket.join(code);

    console.log(`[room] ${user.name} (${socket.id}) se unió a ${code}`);

    // Confirmar al que se unió — isCreator=true si es el primero en la sala
    socket.emit('room-joined', {
      roomCode: code,
      userId: user.id,
      isCreator: rooms[code].users.length === 1,
      users: getRoomUsers(code).map((u) => ({ id: u.id, name: u.name })),
    });

    // Notificar al otro participante
    socket.to(code).emit('peer-joined', {
      userId: user.id,
      name: user.name,
    });
  });

  // ── Señalización WebRTC: offer ──────────────────────────────────────────────
  socket.on('webrtc-offer', ({ roomCode, offer }) => {
    console.log(`[webrtc] offer de ${socket.id} en sala ${roomCode}`);
    socket.to(roomCode).emit('webrtc-offer', { offer, fromSocketId: socket.id });
  });

  // ── Señalización WebRTC: answer ─────────────────────────────────────────────
  socket.on('webrtc-answer', ({ roomCode, answer }) => {
    console.log(`[webrtc] answer de ${socket.id} en sala ${roomCode}`);
    socket.to(roomCode).emit('webrtc-answer', { answer });
  });

  // ── Señalización WebRTC: ICE candidate ─────────────────────────────────────
  socket.on('webrtc-ice-candidate', ({ roomCode, candidate }) => {
    socket.to(roomCode).emit('webrtc-ice-candidate', { candidate });
  });

  // ── Chat: mensaje de texto ──────────────────────────────────────────────────
  socket.on('chat-message', ({ roomCode, message, senderName }) => {
    const payload = {
      id: uuidv4(),
      message,
      senderName,
      timestamp: new Date().toISOString(),
    };
    // Enviar al otro participante (no al propio)
    socket.to(roomCode).emit('chat-message', payload);
    console.log(`[chat] ${senderName} en ${roomCode}: ${message}`);
  });

  // ── Llamada: colgar ─────────────────────────────────────────────────────────
  socket.on('call-end', ({ roomCode }) => {
    console.log(`[call] fin de llamada en sala ${roomCode}`);
    socket.to(roomCode).emit('call-ended');
  });

  // ── Desconexión ─────────────────────────────────────────────────────────────
  socket.on('disconnect', () => {
    console.log(`[socket] desconectado: ${socket.id}`);
    // Notificar a las salas donde estaba
    for (const code of Object.keys(rooms)) {
      const wasInRoom = rooms[code]?.users.some((u) => u.socketId === socket.id);
      if (wasInRoom) {
        socket.to(code).emit('peer-disconnected');
      }
    }
    leaveAllRooms(socket.id);
  });
});

// ── Arrancar servidor ─────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3001;
server.listen(PORT, () => {
  console.log(`✅  Signaling server corriendo en puerto ${PORT}`);
});
