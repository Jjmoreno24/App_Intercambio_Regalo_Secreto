import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import http from 'node:http';
import path from 'node:path';
import { WebSocket, WebSocketServer } from 'ws';
import { AppError, RoomStore } from './src/server/store.ts';
import type { WsEvent } from './src/shared/types.ts';

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

async function bootstrap() {
  const app = express();
  const server = http.createServer(app);
  const store = new RoomStore();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  // Cabeceras básicas de seguridad
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Servidor WebSocket en /ws
  const wss = new WebSocketServer({ server, path: '/ws' });
  const subscriptions = new Map<string, Set<WebSocket>>();
  const socketRoom = new WeakMap<WebSocket, string>();

  function broadcastToRoom(roomCode: string, payload: WsEvent) {
    const code = roomCode.toUpperCase();
    const clients = subscriptions.get(code);
    if (!clients || clients.size === 0) return;
    const message = JSON.stringify(payload);
    for (const client of clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(message);
      }
    }
  }

  wss.on('connection', (ws) => {
    ws.on('message', async (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as { type?: string; roomCode?: string };
        if (msg.type === 'subscribe' && typeof msg.roomCode === 'string') {
          const code = msg.roomCode.trim().toUpperCase();
          const prev = socketRoom.get(ws);
          if (prev && prev !== code) {
            subscriptions.get(prev)?.delete(ws);
          }
          if (!subscriptions.has(code)) {
            subscriptions.set(code, new Set());
          }
          subscriptions.get(code)!.add(ws);
          socketRoom.set(ws, code);

          try {
            const room = await store.getPublicRoom(code);
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'room:state', room } satisfies WsEvent));
            }
          } catch (err) {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(
                JSON.stringify({
                  type: 'error',
                  message: err instanceof AppError ? err.message : 'No se pudo cargar la sala.',
                } satisfies WsEvent)
              );
            }
          }
        }
      } catch {
        // Ignorar mensajes malformados
      }
    });

    ws.on('close', () => {
      const code = socketRoom.get(ws);
      if (code) {
        subscriptions.get(code)?.delete(ws);
        if (subscriptions.get(code)?.size === 0) {
          subscriptions.delete(code);
        }
      }
    });
  });

  // Sincronización periódica de respaldo entre instancias conectadas (cada 15 s)
  const syncInterval = setInterval(async () => {
    for (const [code, clients] of subscriptions.entries()) {
      if (clients.size === 0) continue;
      try {
        const room = await store.getPublicRoom(code);
        broadcastToRoom(code, { type: 'room:state', room });
      } catch {
        // Ignorar si la sala ya no existe
      }
    }
  }, 15_000);
  syncInterval.unref();

  function extractBearer(req: Request): string | null {
    const auth = req.headers.authorization;
    if (!auth || !auth.startsWith('Bearer ')) return null;
    return auth.slice(7).trim() || null;
  }

  app.get('/api/health', async (_req, res) => {
    const health = await store.checkHealth();
    res.json(health);
  });

  app.post('/api/rooms', async (req, res, next) => {
    try {
      const result = await store.createRoom(req.body || {});
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/rooms/:code', async (req, res, next) => {
    try {
      const room = await store.getPublicRoom(req.params.code);
      res.json({ room });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/rooms/:code/join', async (req, res, next) => {
    try {
      const result = await store.joinRoom(req.params.code, req.body?.name, req.body?.pin);
      broadcastToRoom(result.room.code, {
        type: 'participant:joined',
        room: result.room,
        participant: result.participant,
      });
      res.status(201).json({
        room: result.room,
        token: result.token,
        participantId: result.participant.id,
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/rooms/:code/recover', async (req, res, next) => {
    try {
      const result = await store.recoverSession(req.params.code, req.body || {});
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/rooms/:code/me', async (req, res, next) => {
    try {
      const result = await store.getMe(req.params.code, extractBearer(req));
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/rooms/:code/letter', async (req, res, next) => {
    try {
      const result = await store.saveLetter(req.params.code, extractBearer(req), req.body || {});
      broadcastToRoom(result.room.code, {
        type: 'participant:ready',
        room: result.room,
        participantId: result.actorId,
        participantName: result.actorName,
      });
      res.json({ room: result.room, me: result.me });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/rooms/:code/exclusions', async (req, res, next) => {
    try {
      const result = await store.addExclusion(
        req.params.code,
        extractBearer(req),
        req.body?.participantAId,
        req.body?.participantBId
      );
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/rooms/:code/exclusions/:exclusionId', async (req, res, next) => {
    try {
      const result = await store.removeExclusion(
        req.params.code,
        extractBearer(req),
        req.params.exclusionId
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/rooms/:code/participants/:participantId/recovery-link', async (req, res, next) => {
    try {
      const result = await store.issueRecoveryToken(
        req.params.code,
        extractBearer(req),
        req.params.participantId
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/rooms/:code/participants/:participantId', async (req, res, next) => {
    try {
      const result = await store.removeParticipant(
        req.params.code,
        extractBearer(req),
        req.params.participantId
      );
      broadcastToRoom(result.room.code, {
        type: 'participant:removed',
        room: result.room,
        participantId: req.params.participantId,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/rooms/:code/draw', async (req, res, next) => {
    try {
      const bearer = extractBearer(req);
      const { room } = await store.startDraw(req.params.code, bearer);
      broadcastToRoom(room.code, { type: 'room:drawn', room });
      const meResult = await store.getMe(room.code, bearer);
      res.json(meResult);
    } catch (err) {
      next(err);
    }
  });

  app.put('/api/rooms/:code/ornaments', async (req, res, next) => {
    try {
      const result = await store.upsertOrnament(req.params.code, extractBearer(req), req.body || {});
      broadcastToRoom(result.room.code, {
        type: 'ornament:updated',
        room: result.room,
        ornament: result.ornament,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/rooms/:code', async (req, res, next) => {
    try {
      const deleted = await store.deleteRoom(req.params.code, extractBearer(req));
      broadcastToRoom(deleted.code, {
        type: 'room:deleted',
        roomCode: deleted.code,
      });
      res.json({ deleted: true, code: deleted.code });
    } catch (err) {
      next(err);
    }
  });

  app.delete('/api/rooms/:code/ornaments/:ornamentId', async (req, res, next) => {
    try {
      const result = await store.deleteOrnament(
        req.params.code,
        extractBearer(req),
        req.params.ornamentId
      );
      broadcastToRoom(result.room.code, {
        type: 'ornament:deleted',
        room: result.room,
        ornamentId: result.ornamentId,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // Manejo de errores API en español
  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      res.status(err.status).json({
        error: err.message,
        code: err.code,
        ...(err.extra || {}),
      });
      return;
    }
    res.status(500).json({ error: 'Ocurrió un error inesperado en el servidor.' });
  });

  // Rutas /api no encontradas responden JSON 404 en lugar de HTML del SPA
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'Ruta de API no encontrada.' });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Regalo Secreto escuchando en http://localhost:${PORT} (${store.persistenceMode})`);
  });
}

bootstrap().catch((err) => {
  console.error('Error fatal al iniciar el servidor:', err);
  process.exit(1);
});
