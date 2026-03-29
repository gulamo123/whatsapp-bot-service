# 🚀 Setup no Railway (Gratuito)

Este guia vai te ensinar a colocar o bot rodando 24/7 no Railway **de graça**.

## 📋 Pré-requisitos

- Conta no GitHub (você já tem: **gulamo123**)
- Conta no Railway (vamos criar)

## ✅ Passo 1: Criar Conta no Railway

1. Abra https://railway.app
2. Clique em **"Start Free"**
3. Clique em **"Continue with GitHub"**
4. Autorize o Railway a acessar sua conta GitHub
5. Pronto! Você está logado

## ✅ Passo 2: Criar um Novo Projeto

1. Clique em **"New Project"**
2. Clique em **"Deploy from GitHub repo"**
3. Procure por **"whatsapp-bot-service"** (o repositório que vamos criar)
4. Clique em **"Deploy"**

## ✅ Passo 3: Configurar Variáveis de Ambiente

1. No Railway, vá para **"Variables"**
2. Adicione as variáveis:

```
MANUS_PANEL_URL=https://whatsappbot-ekasbq8d.manus.space
SESSIONS_DIR=/tmp/sessions
LOG_LEVEL=info
```

3. Clique em **"Save"**

## ✅ Passo 4: Deploy

1. Clique em **"Deploy"**
2. Espere 2-3 minutos
3. Quando terminar, você verá um link público (ex: `whatsapp-bot-service.railway.app`)

## ✅ Passo 5: Verificar se Está Rodando

1. Clique no link público
2. Você verá os logs do serviço rodando

## 🎯 Passo 6: Conectar ao Painel

1. Abra o painel Manus: https://whatsappbot-ekasbq8d.manus.space
2. Vá para **"Gerenciar Números"**
3. Clique em **"Novo Número"**
4. Digite seu número do WhatsApp
5. Clique em **"Conectar"**
6. Escaneie o QR Code com seu WhatsApp

## ✅ Pronto!

Seu bot está rodando 24/7 no Railway **de graça**! 🎉

## 📊 Monitorar

No Railway, você pode:
- Ver logs em tempo real
- Reiniciar o serviço
- Ver uso de memória e CPU

## ⚠️ Importante

- Railway oferece **5GB/mês grátis** (mais que suficiente)
- Se ultrapassar, você precisa adicionar um cartão de crédito
- O serviço roda 24/7 sem você fazer nada

## 🆘 Problemas

**Serviço parou?**
- Clique em **"Redeploy"** no Railway

**Não conecta ao WhatsApp?**
- Verifique se a URL do painel está correta
- Verifique os logs no Railway

**QR Code não aparece?**
- Aguarde 30 segundos
- Recarregue a página

---

Qualquer dúvida, me avisa! 😊
