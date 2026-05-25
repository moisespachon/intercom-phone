# 🏍️ Intercom Phones

App de intercomunicación P2P para celulares vía WebRTC. Ideal para viajes en moto con auriculares Bluetooth.

## ¿Cómo funciona?

```
[Celular A] ◄──── WebRTC P2P (audio + chat) ────► [Celular B]
                          ▲
               Signaling Server (Socket.io)
               TURN Server (coturn) — por si la red lo necesita
```

1. Un celular **crea la sala** → obtiene un código de 6 letras (ej: `XK92TM`)
2. El otro celular **ingresa el código** → se conectan
3. Llaman o se mandan mensajes de texto
4. El audio va directo por los auriculares Bluetooth

---

## Requisitos

- Docker + Docker Compose
- Node.js 20+ (solo para desarrollo de la app)

---

## Levantar el backend (Día 1)

```bash
# Clonar y entrar al proyecto
git clone <repo>
cd intercom-phones

# Levantar todos los servicios
docker compose up -d

# Ver logs
docker compose logs -f signaling

# Verificar que funciona
curl http://localhost:3001/health
```

### Probar el servidor de señalización

```bash
# Crear una sala
curl -X POST http://localhost:3001/room/create

# Respuesta esperada:
# {"code":"XK92TM"}
```

---

## Estructura del proyecto

```
intercom-phones/
├── docker-compose.yml          # Dev
├── docker-compose.prod.yml     # Overrides de producción
├── backend/
│   ├── Dockerfile
│   ├── package.json
│   └── src/
│       └── server.js           # Signaling server (Socket.io)
├── app/                        # React Native (Expo) — Día 2+
│   └── src/
│       ├── screens/
│       └── services/
└── coturn/
    └── turnserver.conf         # Config del servidor TURN
```

---

## Versiones / Tags Git

| Tag | Descripción |
|-----|-------------|
| `v0.0.1-init` | Estructura base + backend dockerizado |
| `v0.1.0-mvp-audio` | Llamadas de voz funcionando |
| `v0.1.0-mvp-final` | MVP completo con chat |

---

## Variables de entorno

Copiar `.env.example` a `.env` y ajustar:

```env
PORT=3001
NODE_ENV=development
TURN_USER=intercom
TURN_PASSWORD=intercom2024
```

---

## Despliegue en producción

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d
```

Servicios recomendados (gratis/baratos):
- **Railway.app** — soporta Docker, deploy automático desde Git
- **Render.com** — free tier con Docker
- **Fly.io** — muy bueno para WebSockets
