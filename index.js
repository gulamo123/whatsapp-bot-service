import { Client, LocalAuth, MessageMedia } from 'whatsapp-web.js';
import qrcode from 'qrcode-terminal';
import axios from 'axios';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import http from 'http';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MANUS_PANEL_URL = process.env.MANUS_PANEL_URL || 'http://localhost:3000';
const SESSIONS_DIR = process.env.SESSIONS_DIR || './sessions';
const LOG_LEVEL = process.env.LOG_LEVEL || 'info';
const PORT = process.env.PORT || 3001;

// Criar diretório de sessões se não existir
if (!fs.existsSync(SESSIONS_DIR)) {
  fs.mkdirSync(SESSIONS_DIR, { recursive: true });
}

const activeSessions = new Map();
const qrCodes = new Map(); // Armazenar QR codes gerados

/**
 * Logger simples
 */
const logger = {
  debug: (msg) => LOG_LEVEL === 'debug' && console.log(`[DEBUG] ${msg}`),
  info: (msg) => console.log(`[INFO] ${msg}`),
  warn: (msg) => console.warn(`[WARN] ${msg}`),
  error: (msg) => console.error(`[ERROR] ${msg}`),
};

/**
 * Inicializa uma sessão WhatsApp
 */
async function initializeSession(botId, numberId, phoneNumber) {
  try {
    logger.info(`Inicializando sessão para bot ${botId}, número ${numberId}`);

    // Verificar se já existe uma sessão
    if (activeSessions.has(numberId)) {
      logger.warn(`Sessão ${numberId} já existe`);
      return { success: false, error: 'Sessão já existe' };
    }

    const sessionPath = path.join(SESSIONS_DIR, `bot-${numberId}`);

    const client = new Client({
      authStrategy: new LocalAuth({
        clientId: `bot-${numberId}`,
        dataPath: sessionPath,
      }),
      puppeteer: {
        headless: true,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu'],
      },
    });

    // QR Code
    client.on('qr', (qr) => {
      logger.info(`QR Code gerado para ${phoneNumber} (${numberId})`);
      
      // Armazenar QR code
      qrCodes.set(numberId, qr);
      
      // Exibir no terminal
      qrcode.generate(qr, { small: true });
      
      // Notificar painel
      notifyPanel('qr_generated', botId, numberId, { 
        qr,
        timestamp: new Date().toISOString(),
      }).catch(err => logger.error(`Erro ao notificar QR: ${err.message}`));
    });

    // Pronto
    client.on('ready', async () => {
      logger.info(`✓ Cliente pronto para ${phoneNumber}`);
      
      // Limpar QR code
      qrCodes.delete(numberId);
      
      // Notificar painel
      await notifyPanel('connected', botId, numberId, { 
        phoneNumber,
        timestamp: new Date().toISOString(),
      });
    });

    // Mensagem recebida
    client.on('message', async (msg) => {
      try {
        logger.info(`Mensagem de ${msg.from}: ${msg.body}`);
        
        // Enviar para painel processar
        await handleMessage(botId, numberId, msg);
      } catch (error) {
        logger.error(`Erro ao processar mensagem: ${error.message}`);
      }
    });

    // Desconectado
    client.on('disconnected', async () => {
      logger.warn(`Desconectado: ${phoneNumber}`);
      
      // Notificar painel
      await notifyPanel('disconnected', botId, numberId, {
        timestamp: new Date().toISOString(),
      });

      activeSessions.delete(numberId);
      qrCodes.delete(numberId);
    });

    // Erro
    client.on('error', (error) => {
      logger.error(`Erro no cliente: ${error.message}`);
      notifyPanel('error', botId, numberId, { error: error.message }).catch(() => {});
    });

    // Inicializar
    await client.initialize();

    // Armazenar sessão
    activeSessions.set(numberId, {
      client,
      botId,
      numberId,
      phoneNumber,
      connectedAt: new Date(),
    });

    logger.info(`Sessão ${numberId} inicializada com sucesso`);
    return { success: true };
  } catch (error) {
    logger.error(`Erro ao inicializar sessão: ${error.message}`);
    await notifyPanel('error', botId, numberId, { error: error.message }).catch(() => {});
    throw error;
  }
}

/**
 * Processa mensagem recebida
 */
async function handleMessage(botId, numberId, msg) {
  try {
    const contactNumber = msg.from;
    const contactName = (await msg.getContact()).name || msg.from;
    const messageContent = msg.body;

    logger.info(`Processando mensagem de ${contactNumber}: ${messageContent}`);

    // Enviar para painel via webhook
    const response = await axios.post(
      `${MANUS_PANEL_URL}/api/trpc/whatsappWebhook.receiveMessage`,
      {
        json: {
          botId,
          numberId,
          contactNumber,
          contactName,
          message: messageContent,
        },
      },
      {
        headers: {
          'Content-Type': 'application/json',
        },
        timeout: 10000,
      }
    );

    if (response.data?.result?.data?.response) {
      const botResponse = response.data.result.data.response;
      
      // Enviar resposta no WhatsApp
      await msg.reply(botResponse);
      logger.info(`Resposta enviada para ${contactNumber}: ${botResponse}`);
    }
  } catch (error) {
    logger.error(`Erro ao processar mensagem: ${error.message}`);
    
    // Enviar mensagem de erro
    try {
      await msg.reply('Desculpe, ocorreu um erro ao processar sua mensagem. Tente novamente.');
    } catch (e) {
      logger.error(`Erro ao enviar mensagem de erro: ${e.message}`);
    }
  }
}

/**
 * Notifica o painel sobre eventos
 */
async function notifyPanel(eventType, botId, numberId, data) {
  try {
    await axios.post(
      `${MANUS_PANEL_URL}/api/trpc/whatsappWebhook.receiveMessage`,
      {
        json: {
          botId,
          numberId,
          contactNumber: 'system',
          contactName: 'System',
          message: `[${eventType}] ${JSON.stringify(data)}`,
        },
      },
      { timeout: 5000 }
    );
  } catch (error) {
    logger.error(`Erro ao notificar painel: ${error.message}`);
  }
}

/**
 * Desconecta uma sessão
 */
async function disconnectSession(numberId) {
  const session = activeSessions.get(numberId);
  if (session) {
    try {
      await session.client.destroy();
      activeSessions.delete(numberId);
      qrCodes.delete(numberId);
      logger.info(`Sessão ${numberId} destruída`);
      return { success: true };
    } catch (error) {
      logger.error(`Erro ao desconectar: ${error.message}`);
      return { success: false, error: error.message };
    }
  }
  return { success: false, error: 'Sessão não encontrada' };
}

/**
 * Obtém status de todas as sessões
 */
function getStatus() {
  const sessions = Array.from(activeSessions.values()).map((s) => ({
    botId: s.botId,
    numberId: s.numberId,
    phoneNumber: s.phoneNumber,
    connectedAt: s.connectedAt,
    status: 'connected',
  }));

  return {
    timestamp: new Date().toISOString(),
    activeSessions: sessions.length,
    sessions,
  };
}

/**
 * Obtém QR Code de uma sessão
 */
function getQRCode(numberId) {
  const qr = qrCodes.get(numberId);
  if (qr) {
    return { success: true, qr };
  }
  return { success: false, error: 'QR Code não encontrado' };
}

/**
 * API HTTP para gerenciar sessões
 */
function startHTTPServer() {
  const server = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
      res.writeHead(200);
      res.end();
      return;
    }

    const url = new URL(req.url, `http://${req.headers.host}`);

    // GET /status
    if (req.method === 'GET' && url.pathname === '/status') {
      res.writeHead(200);
      res.end(JSON.stringify(getStatus()));
      return;
    }

    // GET /qr/:numberId
    if (req.method === 'GET' && url.pathname.startsWith('/qr/')) {
      const numberId = url.pathname.split('/')[2];
      res.writeHead(200);
      res.end(JSON.stringify(getQRCode(parseInt(numberId))));
      return;
    }

    // POST /connect
    if (req.method === 'POST' && url.pathname === '/connect') {
      let body = '';
      req.on('data', chunk => body += chunk);
      req.on('end', async () => {
        try {
          const { botId, numberId, phoneNumber } = JSON.parse(body);
          const result = await initializeSession(botId, numberId, phoneNumber);
          res.writeHead(200);
          res.end(JSON.stringify(result));
        } catch (error) {
          res.writeHead(400);
          res.end(JSON.stringify({ success: false, error: error.message }));
        }
      });
      return;
    }

    // POST /disconnect
    if (req.method === 'POST' && url.pathname === '/disconnect') {
      let body = '';
      req.on('data', chunk => body += chunk);
      req.on('end', async () => {
        try {
          const { numberId } = JSON.parse(body);
          const result = await disconnectSession(numberId);
          res.writeHead(200);
          res.end(JSON.stringify(result));
        } catch (error) {
          res.writeHead(400);
          res.end(JSON.stringify({ success: false, error: error.message }));
        }
      });
      return;
    }

    // 404
    res.writeHead(404);
    res.end(JSON.stringify({ error: 'Rota não encontrada' }));
  });

  server.listen(PORT, () => {
    logger.info(`🚀 Serviço WhatsApp rodando na porta ${PORT}`);
    logger.info(`📊 Status: http://localhost:${PORT}/status`);
    logger.info(`🔗 Painel: ${MANUS_PANEL_URL}`);
    logger.info(`📁 Sessões: ${SESSIONS_DIR}`);
    logger.info(`\n✅ Aguardando conexões...`);
  });

  return server;
}

// Iniciar servidor
startHTTPServer();

// Graceful shutdown
process.on('SIGINT', async () => {
  logger.info('Encerrando...');
  for (const [, session] of activeSessions) {
    try {
      await session.client.destroy();
    } catch (error) {
      logger.error(`Erro ao destruir sessão: ${error.message}`);
    }
  }
  process.exit(0);
});

export { initializeSession, disconnectSession, getStatus, getQRCode };
