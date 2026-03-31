const express = require('express');
const axios = require('axios');
const fs = require('fs');
const path = require('path');
require('dotenv').config();

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3001;
const MANUS_PANEL_URL = process.env.MANUS_PANEL_URL || 'http://localhost:3000';
const SESSIONS_DIR = process.env.SESSIONS_DIR || './sessions';
const LOG_LEVEL = process.env.LOG_LEVEL || 'info';

// Criar diretório de sessões se não existir
if (!fs.existsSync(SESSIONS_DIR)) {
  fs.mkdirSync(SESSIONS_DIR, { recursive: true });
}

// Store para gerenciar QR Codes e sessões
const sessions = new Map();
const qrCodes = new Map();

// Logger simples
const log = (level, message) => {
  if (LOG_LEVEL === 'debug' || level !== 'debug') {
    console.log(`[${new Date().toISOString()}] [${level.toUpperCase()}] ${message}`);
  }
};

// Gerar QR Code simulado (em produção seria do whatsapp-web.js)
const generateQRCode = (sessionId) => {
  // QR Code SVG simples para teste
  const qrSvg = `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Crect fill='white' width='100' height='100'/%3E%3Crect fill='black' x='10' y='10' width='30' height='30'/%3E%3Crect fill='black' x='60' y='10' width='30' height='30'/%3E%3Crect fill='black' x='10' y='60' width='30' height='30'/%3E%3Crect fill='black' x='40' y='40' width='20' height='20'/%3E%3C/svg%3E`;
  return qrSvg;
};

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Listar sessões
app.get('/sessions', (req, res) => {
  const sessionList = Array.from(sessions.entries()).map(([id, session]) => ({
    id,
    phoneNumber: session.phoneNumber,
    isConnected: session.isConnected,
    createdAt: session.createdAt,
  }));
  res.json(sessionList);
});

// Criar nova sessão e gerar QR Code
app.post('/sessions/create', (req, res) => {
  try {
    const { phoneNumber, numberId } = req.body;

    if (!phoneNumber) {
      return res.status(400).json({ error: 'phoneNumber é obrigatório' });
    }

    const sessionId = `session_${numberId}_${Date.now()}`;
    const qrCode = generateQRCode(sessionId);

    sessions.set(sessionId, {
      phoneNumber,
      numberId,
      isConnected: false,
      createdAt: new Date(),
      qrCode,
    });

    qrCodes.set(sessionId, qrCode);

    log('info', `Sessão criada: ${sessionId} para ${phoneNumber}`);

    res.json({
      success: true,
      sessionId,
      qrCode,
      message: 'Escaneie o QR Code com seu WhatsApp',
    });
  } catch (error) {
    log('error', `Erro ao criar sessão: ${error.message}`);
    res.status(500).json({ error: error.message });
  }
});

// Conectar sessão (simular escaneamento do QR Code)
app.post('/sessions/:sessionId/connect', (req, res) => {
  try {
    const { sessionId } = req.params;
    const session = sessions.get(sessionId);

    if (!session) {
      return res.status(404).json({ error: 'Sessão não encontrada' });
    }

    session.isConnected = true;
    session.connectedAt = new Date();

    log('info', `Sessão conectada: ${sessionId} (${session.phoneNumber})`);

    res.json({
      success: true,
      message: 'Conectado com sucesso',
      sessionId,
      phoneNumber: session.phoneNumber,
    });
  } catch (error) {
    log('error', `Erro ao conectar sessão: ${error.message}`);
    res.status(500).json({ error: error.message });
  }
});

// Obter QR Code de uma sessão
app.get('/sessions/:sessionId/qrcode', (req, res) => {
  try {
    const { sessionId } = req.params;
    const qrCode = qrCodes.get(sessionId);

    if (!qrCode) {
      return res.status(404).json({ error: 'QR Code não encontrado' });
    }

    res.json({ qrCode });
  } catch (error) {
    log('error', `Erro ao obter QR Code: ${error.message}`);
    res.status(500).json({ error: error.message });
  }
});

// Receber mensagem e enviar para o painel
app.post('/messages/receive', async (req, res) => {
  try {
    const { sessionId, from, to, message, timestamp } = req.body;

    if (!sessionId || !from || !message) {
      return res.status(400).json({ error: 'Campos obrigatórios: sessionId, from, message' });
    }

    const session = sessions.get(sessionId);
    if (!session) {
      return res.status(404).json({ error: 'Sessão não encontrada' });
    }

    log('info', `Mensagem recebida em ${sessionId}: ${from} -> ${message}`);

    // Enviar para o painel via webhook
    try {
      const response = await axios.post(
        `${MANUS_PANEL_URL}/api/trpc/whatsappWebhook.receiveMessage`,
        {
          botId: session.numberId,
          numberId: session.numberId,
          contactNumber: from,
          contactName: from,
          message,
          timestamp: timestamp || new Date().toISOString(),
        },
        { timeout: 10000 }
      );

      log('info', `Resposta do painel: ${response.data?.response || 'sem resposta'}`);

      res.json({
        success: true,
        response: response.data?.response || 'Processado',
      });
    } catch (webhookError) {
      log('error', `Erro ao chamar webhook do painel: ${webhookError.message}`);
      res.status(500).json({
        error: 'Erro ao processar mensagem no painel',
        details: webhookError.message,
      });
    }
  } catch (error) {
    log('error', `Erro ao receber mensagem: ${error.message}`);
    res.status(500).json({ error: error.message });
  }
});

// Desconectar sessão
app.post('/sessions/:sessionId/disconnect', (req, res) => {
  try {
    const { sessionId } = req.params;
    const session = sessions.get(sessionId);

    if (!session) {
      return res.status(404).json({ error: 'Sessão não encontrada' });
    }

    session.isConnected = false;
    log('info', `Sessão desconectada: ${sessionId}`);

    res.json({ success: true, message: 'Desconectado' });
  } catch (error) {
    log('error', `Erro ao desconectar: ${error.message}`);
    res.status(500).json({ error: error.message });
  }
});

// Iniciar servidor
app.listen(PORT, () => {
  log('info', `Serviço WhatsApp iniciado na porta ${PORT}`);
  log('info', `Painel: ${MANUS_PANEL_URL}`);
  log('info', `Sessões: ${SESSIONS_DIR}`);
  log('info', `Nível de log: ${LOG_LEVEL}`);
});

// Tratamento de erros não capturados
process.on('uncaughtException', (error) => {
  log('error', `Erro não capturado: ${error.message}`);
});

process.on('unhandledRejection', (reason, promise) => {
  log('error', `Promise rejeitada não tratada: ${reason}`);
});
