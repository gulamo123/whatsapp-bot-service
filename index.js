import { Client, LocalAuth, MessageMedia } from 'whatsapp-web.js';
import qrcode from 'qrcode-terminal';
import axios from 'axios';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MANUS_PANEL_URL = process.env.MANUS_PANEL_URL || 'http://localhost:3000';
const SESSIONS_DIR = process.env.SESSIONS_DIR || './sessions';
const LOG_LEVEL = process.env.LOG_LEVEL || 'info';

// Criar diretório de sessões se não existir
if (!fs.existsSync(SESSIONS_DIR)) {
  fs.mkdirSync(SESSIONS_DIR, { recursive: true });
}

const activeSessions = new Map();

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

    const sessionPath = path.join(SESSIONS_DIR, `bot-${numberId}`);

    const client = new Client({
      authStrategy: new LocalAuth({
        clientId: `bot-${numberId}`,
        dataPath: sessionPath,
      }),
      puppeteer: {
        headless: true,
        args: ['--no-sandbox', '--disable-setuid-sandbox'],
      },
    });

    // QR Code
    client.on('qr', (qr) => {
      logger.info(`QR Code gerado para ${phoneNumber}`);
      qrcode.generate(qr, { small: true });
      
      // Notificar painel
      notifyPanel('qr_generated', botId, numberId, { qr });
    });

    // Pronto
    client.on('ready', async () => {
      logger.info(`✓ Cliente pronto para ${phoneNumber}`);
      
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
    await notifyPanel('error', botId, numberId, { error: error.message });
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
      }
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
 * API HTTP simples para gerenciar sessões
 */
async function startAPI() {
  logger.info(`Serviço WhatsApp iniciado`);
  logger.info(`Painel: ${MANUS_PANEL_URL}`);
  logger.info(`Sessões: ${SESSIONS_DIR}`);
  logger.info(`\nComandos disponíveis:`);
  logger.info(`  - Envie um POST para /connect com { botId, numberId, phoneNumber }`);
  logger.info(`  - Envie um POST para /disconnect com { numberId }`);
  logger.info(`  - Envie um GET para /status`);
  logger.info(`\nAguardando conexões...`);
}

// Iniciar
startAPI();

// Exemplo: conectar ao receber input
process.stdin.on('data', async (data) => {
  const input = data.toString().trim();
  
  if (input.startsWith('connect:')) {
    const [, botId, numberId, phoneNumber] = input.split(':');
    if (botId && numberId && phoneNumber) {
      await initializeSession(parseInt(botId), parseInt(numberId), phoneNumber);
    }
  } else if (input.startsWith('disconnect:')) {
    const [, numberId] = input.split(':');
    if (numberId) {
      await disconnectSession(parseInt(numberId));
    }
  } else if (input === 'status') {
    console.log(JSON.stringify(getStatus(), null, 2));
  } else if (input === 'help') {
    logger.info(`Comandos:`);
    logger.info(`  connect:botId:numberId:phoneNumber - Conectar número`);
    logger.info(`  disconnect:numberId - Desconectar número`);
    logger.info(`  status - Ver status das sessões`);
  }
});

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

export { initializeSession, disconnectSession, getStatus };
