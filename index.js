const express = require('express');
const axios = require('axios');
const fs = require('fs');
const path = require('path');
const { Client, LocalAuth } = require('whatsapp-web.js');
require('dotenv').config();

const app = express();
app.use(express.json());

const PORT = process.env.PORT || 3001;
const MANUS_PANEL_URL = process.env.MANUS_PANEL_URL || 'http://localhost:3000';
const SESSIONS_DIR = process.env.SESSIONS_DIR || '/tmp/sessions';
const LOG_LEVEL = process.env.LOG_LEVEL || 'info';

// Criar diretório de sessões se não existir
if (!fs.existsSync(SESSIONS_DIR)) {
  fs.mkdirSync(SESSIONS_DIR, { recursive: true });
}

// Store para gerenciar clientes WhatsApp
const clients = new Map();
const qrCodes = new Map();
const sessionInfo = new Map();

// Logger simples
const log = (level, message) => {
  if (LOG_LEVEL === 'debug' || level !== 'debug') {
    console.log(`[${new Date().toISOString()}] [${level.toUpperCase()}] ${message}`);
  }
};

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Listar sessões
app.get('/sessions', (req, res) => {
  const sessionList = Array.from(sessionInfo.entries()).map(([id, info]) => ({
    id,
    phoneNumber: info.phoneNumber,
    isConnected: info.isConnected,
    createdAt: info.createdAt,
  }));
  res.json(sessionList);
});

// Criar nova sessão e gerar QR Code
app.post('/sessions/create', async (req, res) => {
  try {
    const { phoneNumber, numberId } = req.body;

    if (!phoneNumber) {
      return res.status(400).json({ error: 'phoneNumber é obrigatório' });
    }

    const sessionId = `session_${numberId}_${Date.now()}`;
    const sessionDir = path.join(SESSIONS_DIR, sessionId);

    log('info', `Criando sessão: ${sessionId} para ${phoneNumber}`);

    // Criar cliente WhatsApp
    const client = new Client({
      authStrategy: new LocalAuth({
        clientId: sessionId,
        dataPath: sessionDir,
      }),
      puppeteer: {
        headless: true,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage',
        ],
      },
    });

    // Evento: QR Code gerado
    client.on('qr', (qr) => {
      log('info', `QR Code gerado para ${sessionId}`);
      qrCodes.set(sessionId, qr);
      
      // Notificar o painel que um novo QR Code foi gerado
      axios.post(
        `${MANUS_PANEL_URL}/api/trpc/whatsappWebhook.qrCodeGenerated`,
        {
          sessionId,
          phoneNumber,
          numberId,
          qrCode: qr,
        }
      ).catch(err => log('warn', `Erro ao notificar painel sobre QR Code: ${err.message}`));
    });

    // Evento: Cliente pronto
    client.on('ready', () => {
      log('info', `Cliente pronto: ${sessionId} (${phoneNumber})`);
      const info = sessionInfo.get(sessionId);
      if (info) {
        info.isConnected = true;
        info.connectedAt = new Date();
      }
    });

    // Evento: Mensagem recebida
    client.on('message', async (message) => {
      try {
        if (message.fromMe) return;

        const contact = await message.getContact();
        const contactName = contact.name || message.from;
        const contactNumber = message.from;
        const messageContent = message.body;

        log('info', `Mensagem de ${contactName} (${contactNumber}): ${messageContent}`);

        // Enviar para o painel
        try {
          const response = await axios.post(
            `${MANUS_PANEL_URL}/api/trpc/whatsappWebhook.receiveMessage`,
            {
              sessionId,
              botId: numberId,
              numberId,
              contactNumber,
              contactName,
              message: messageContent,
              timestamp: new Date().toISOString(),
            },
            { timeout: 30000 }
          );

          const botResponse = response.data?.response || 'Processado';
          log('info', `Resposta do bot: ${botResponse}`);

          // Enviar resposta no WhatsApp
          await message.reply(botResponse);
          log('info', `Resposta enviada para ${contactName}`);
        } catch (error) {
          log('error', `Erro ao processar no painel: ${error.message}`);
          await message.reply('Desculpe, ocorreu um erro ao processar sua mensagem. Tente novamente mais tarde.');
        }
      } catch (error) {
        log('error', `Erro ao processar mensagem: ${error.message}`);
      }
    });

    // Evento: Desconexão
    client.on('disconnected', () => {
      log('warn', `Cliente desconectado: ${sessionId}`);
      const info = sessionInfo.get(sessionId);
      if (info) {
        info.isConnected = false;
      }
    });

    // Evento: Erro
    client.on('error', (error) => {
      log('error', `Erro no cliente ${sessionId}: ${error.message}`);
    });

    // Armazenar cliente e informações
    clients.set(sessionId, client);
    sessionInfo.set(sessionId, {
      phoneNumber,
      numberId,
      isConnected: false,
      createdAt: new Date(),
      sessionDir,
    });

    // Inicializar cliente
    await client.initialize();

    res.json({
      success: true,
      sessionId,
      message: 'Sessão criada. Aguardando QR Code...',
    });
  } catch (error) {
    log('error', `Erro ao criar sessão: ${error.message}`);
    res.status(500).json({ error: error.message });
  }
});

// Obter QR Code de uma sessão
app.get('/sessions/:sessionId/qrcode', (req, res) => {
  try {
    const { sessionId } = req.params;
    const qrCode = qrCodes.get(sessionId);

    if (!qrCode) {
      return res.status(404).json({ error: 'QR Code não encontrado. Aguarde alguns segundos.' });
    }

    res.json({ qrCode, sessionId });
  } catch (error) {
    log('error', `Erro ao obter QR Code: ${error.message}`);
    res.status(500).json({ error: error.message });
  }
});

// Desconectar sessão
app.post('/sessions/:sessionId/disconnect', async (req, res) => {
  try {
    const { sessionId } = req.params;
    const client = clients.get(sessionId);

    if (!client) {
      return res.status(404).json({ error: 'Sessão não encontrada' });
    }

    await client.destroy();
    clients.delete(sessionId);
    qrCodes.delete(sessionId);
    sessionInfo.delete(sessionId);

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
