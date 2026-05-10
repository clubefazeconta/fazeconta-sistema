# 🌸 Guia de Deploy — Faz&Conta Sistema Interno
### Versão com banco de dados (para duas pessoas)

Este guia coloca o sistema no ar em cerca de **20 minutos**.
Você não precisa saber programação — cada passo está descrito com exatidão.

---

## O que vai acontecer

Você vai criar duas contas gratuitas na internet:
- **GitHub** → onde os arquivos do sistema ficam guardados
- **Railway** → onde o sistema vai rodar e ficar disponível 24h

Depois, você e sua sócia acessam o mesmo endereço no navegador. Os dados ficam num banco de dados compartilhado — tudo sincronizado em tempo real.

---

## PASSO 1 — Criar conta no GitHub

1. Acesse **github.com**
2. Clique em **Sign up** (canto superior direito)
3. Preencha e-mail, senha e nome de usuário
4. Confirme o e-mail que chegará na sua caixa

---

## PASSO 2 — Criar repositório no GitHub

1. Após entrar no GitHub, clique no ícone **+** (canto superior direito)
2. Clique em **New repository**
3. No campo "Repository name", escreva: `fazeconta-sistema`
4. Marque **Private** (privado)
5. Clique em **Create repository**

---

## PASSO 3 — Subir os arquivos

1. Na página do repositório recém-criado, clique em **uploading an existing file**
2. Abra a pasta do sistema no seu computador
3. **Selecione TODOS os arquivos e pastas** e arraste para a área de upload do GitHub:
   - `server.js`
   - `db.js`
   - `package.json`
   - pasta `middleware/` (com o arquivo `auth.js` dentro)
   - pasta `routes/` (com os arquivos `api.js` e `auth.js` dentro)
   - pasta `public/` (com o arquivo `index.html` dentro)
4. Escreva uma mensagem no campo de texto, por exemplo: `sistema fazeconta v1`
5. Clique em **Commit changes**

---

## PASSO 4 — Criar conta no Railway

1. Acesse **railway.app**
2. Clique em **Login**
3. Escolha **Login with GitHub** (isso conecta as duas contas automaticamente)
4. Autorize o Railway quando aparecer a janela de permissão

---

## PASSO 5 — Criar o projeto no Railway

1. Dentro do Railway, clique em **New Project**
2. Escolha **Deploy from GitHub repo**
3. Selecione o repositório `fazeconta-sistema`
4. Clique em **Deploy Now**

Aguarde cerca de 2 minutos. Você verá logs de instalação na tela.

---

## PASSO 6 — Adicionar o banco de dados

1. Dentro do projeto no Railway, clique em **+ New** (ou **Add a Service**)
2. Escolha **Database → PostgreSQL**
3. O Railway vai criar o banco automaticamente e conectar ao seu projeto

---

## PASSO 7 — Configurar as variáveis de ambiente

Ainda dentro do projeto no Railway, clique no serviço do sistema (não o banco):

1. Clique em **Variables** (no menu lateral)
2. Clique em **Add Variable** e adicione as seguintes:

| Nome | Valor |
|------|-------|
| `SESSION_SECRET` | Escreva qualquer frase longa e difícil (ex: `fazeconta2025sistemainterno`) |
| `SETUP_SECRET` | Uma senha que só você vai saber (ex: `minhasenhasecreta123`) |
| `NODE_ENV` | `production` |

> O `DATABASE_URL` é preenchido automaticamente pelo Railway quando você adicionou o banco.

3. Clique em **Deploy** para aplicar as variáveis.

---

## PASSO 8 — Gerar o endereço público

1. Ainda no Railway, clique no seu serviço
2. Vá em **Settings → Networking**
3. Clique em **Generate Domain**
4. Você receberá um endereço como: `fazeconta-sistema.up.railway.app`

---

## PASSO 9 — Criar as contas de usuário (você e sua sócia)

Agora você precisa criar os logins para acessar o sistema. Faça isso via navegador mesmo.

Abra o seguinte endereço (substituindo pelo seu endereço real do Railway):

```
https://SEU-ENDERECO.up.railway.app/api/criar-usuario
```

Para fazer a chamada, use o site **hoppscotch.io** (gratuito, abre no navegador):

1. Acesse **hoppscotch.io**
2. Mude o método para **POST**
3. No campo de URL, cole:
   `https://SEU-ENDERECO.up.railway.app/api/criar-usuario`
4. Clique em **Headers** e adicione:
   - Key: `x-setup-secret`
   - Value: a senha que você definiu em `SETUP_SECRET`
5. Clique em **Body → JSON** e cole:
```json
{
  "nome": "Seu Nome",
  "email": "seu@email.com",
  "senha": "suasenha123"
}
```
6. Clique em **Send**
7. Repita para criar a conta da sua sócia (com os dados dela)

---

## PASSO 10 — Acessar o sistema!

Abra o endereço do Railway no navegador:
`https://SEU-ENDERECO.up.railway.app`

Faça login com o e-mail e senha que você criou. 🎉

Envie o mesmo endereço para sua sócia — ela acessa de onde estiver.

---

## Custo

| Serviço | Custo |
|---------|-------|
| GitHub | Gratuito |
| Railway (sistema) | Gratuito até 500h/mês |
| Railway (banco de dados) | Gratuito até 1GB |
| Total | **R$ 0** para começar |

Se crescer muito: ~US$5/mês (~R$28) pelo Railway Pro.

---

## Perguntas frequentes

**Os dados ficam seguros?**
Sim. O banco fica no Railway (servidores da Amazon), com acesso protegido por senha.

**E se eu esquecer a senha?**
Você pode criar um novo usuário usando o passo 9 com a sua `SETUP_SECRET`.

**Posso usar no celular?**
Sim, o sistema funciona em qualquer navegador. Foi feito para computador, mas funciona no celular também.

**Posso ter um endereço personalizado?**
Sim! No Railway você pode conectar um domínio próprio como `sistema.fazeconta.com.br` nas configurações de Networking.

---

## Precisa de ajuda?

Cole este guia numa conversa com o Claude e diga em qual passo está tendo dificuldade. 💛
