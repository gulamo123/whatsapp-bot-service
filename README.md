# WhatsApp Bot Service

Serviço externo para gerenciar sessões WhatsApp e enviar respostas automáticas via API do painel Manus.

## 📋 Pré-requisitos

- Node.js 16+
- npm ou pnpm
- Acesso à internet
- URL do painel Manus (ex: `https://whatsappbot-ekasbq8d.manus.space`)

## 🚀 Instalação

### 1. Clonar ou copiar os arquivos

```bash
cd whatsapp-bot-service
```

### 2. Instalar dependências

```bash
npm install
# ou
pnpm install
```

### 3. Configurar variáveis de ambiente

```bash
cp .env.example .env
```

Edite o arquivo `.env`:

```env
MANUS_PANEL_URL=https://whatsappbot-ekasbq8d.manus.space
SESSIONS_DIR=./sessions
LOG_LEVEL=info
```

## 🎯 Como Usar

### Iniciar o serviço

```bash
npm start
# ou para desenvolvimento com auto-reload
npm run dev
```

### Conectar um número WhatsApp

No painel Manus:

1. Vá para **Gerenciar Números**
2. Clique em **Novo Número**
3. Adicione o número (ex: +5511987654321)
4. Clique em **Conectar**
5. Um QR Code será exibido

**No terminal do serviço:**

```
Escaneie o QR Code com seu telefone do WhatsApp
```

Após escanear, o número estará conectado e pronto para receber mensagens.

### Comandos do Terminal

Enquanto o serviço está rodando, você pode usar:

```bash
# Ver status de todas as sessões
status

# Conectar um número manualmente
connect:1:1:+5511987654321

# Desconectar um número
disconnect:1

# Ver ajuda
help
```

## 🔄 Fluxo de Funcionamento

```
1. Usuário envia mensagem no WhatsApp
   ↓
2. whatsapp-web.js recebe a mensagem
   ↓
3. Serviço envia para o painel Manus via webhook
   ↓
4. Painel processa com GPT-4 e gera resposta
   ↓
5. Serviço recebe a resposta
   ↓
6. whatsapp-web.js envia resposta no WhatsApp
   ↓
7. Usuário recebe a resposta
```

## 📊 Status das Sessões

O serviço mantém rastreamento de todas as sessões ativas. Use `status` para ver:

```json
{
  "timestamp": "2026-03-29T15:30:00.000Z",
  "activeSessions": 1,
  "sessions": [
    {
      "botId": 1,
      "numberId": 1,
      "phoneNumber": "+5511987654321",
      "connectedAt": "2026-03-29T15:25:00.000Z",
      "status": "connected"
    }
  ]
}
```

## 🐛 Troubleshooting

### Erro: "Cannot find module 'whatsapp-web.js'"

```bash
npm install whatsapp-web.js
```

### QR Code não aparece

1. Verifique se o terminal suporta caracteres especiais
2. Tente usar `qrcode-terminal` em outro terminal
3. Verifique a conexão com a internet

### Mensagens não são recebidas

1. Verifique se o número está conectado (use `status`)
2. Verifique se a URL do painel está correta no `.env`
3. Verifique os logs do painel Manus

### Serviço para de responder

O serviço pode desconectar se:
- A conexão com internet cair
- O WhatsApp desconectar a sessão
- Houver erro na API do painel

Reinicie o serviço:

```bash
npm start
```

## 📝 Logs

Os logs mostram:

```
[INFO] Inicializando sessão para bot 1, número 1
[INFO] QR Code gerado para +5511987654321
[INFO] ✓ Cliente pronto para +5511987654321
[INFO] Mensagem de 5511987654321@c.us: Olá!
[INFO] Processando mensagem de 5511987654321@c.us: Olá!
[INFO] Resposta enviada para 5511987654321@c.us: Olá! Como posso ajudar?
```

## 🔒 Segurança

- As sessões são armazenadas localmente em `./sessions`
- Não compartilhe a pasta `sessions` publicamente
- Use HTTPS para a URL do painel
- Mantenha o serviço em um servidor seguro

## 📦 Deploy em Produção

### Opção 1: VPS (Recomendado)

1. Alugue um VPS (DigitalOcean, Linode, AWS, etc)
2. Instale Node.js
3. Clone o repositório
4. Configure `.env`
5. Use PM2 para manter rodando:

```bash
npm install -g pm2
pm2 start index.js --name "whatsapp-bot"
pm2 startup
pm2 save
```

### Opção 2: Docker

```dockerfile
FROM node:18-alpine

WORKDIR /app

COPY package*.json ./
RUN npm install

COPY . .

CMD ["npm", "start"]
```

```bash
docker build -t whatsapp-bot-service .
docker run -d --name whatsapp-bot -v $(pwd)/sessions:/app/sessions whatsapp-bot-service
```

### Opção 3: Railway, Render, Heroku

Esses serviços suportam Node.js. Configure as variáveis de ambiente e faça deploy.

## 📞 Suporte

Para problemas:

1. Verifique os logs
2. Verifique a conexão com internet
3. Verifique se o painel Manus está acessível
4. Reinicie o serviço

## ⚠️ Disclaimer

Este serviço usa whatsapp-web.js, que não é oficialmente suportado pelo WhatsApp. Use por sua conta e risco. O WhatsApp pode bloquear contas que usam automação não oficial.

Para uso em produção, considere usar a [WhatsApp Business API oficial](https://www.whatsapp.com/business/api/).
