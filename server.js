const express = require('express');
const session = require('express-session');
const pgSession = require('connect-pg-simple')(session);
const path = require('path');
const { pool, initDB } = require('./db');
const { requireAuth } = require('./middleware/auth');
const apiRouter = require('./routes/api');

const app = express();

app.set('trust proxy', 1);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// CORS para carrinho e formulário externos
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type,Authorization');
  if (req.method === 'OPTIONS') return res.sendStatus(200);
  next();
});

app.use(session({
  store: new pgSession({ pool, tableName: 'session' }),
  secret: process.env.SESSION_SECRET || 'fazeconta-secret-2025',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 30 * 24 * 60 * 60 * 1000, secure: false, sameSite: 'lax' }
}));

// Rotas públicas da API (sem login) — montadas em /api para o router ver o path correto
const publicApiRouter = require('./routes/api');
app.use('/api/mp/checkout', (req, res, next) => { req.url = '/mp/checkout'; publicApiRouter(req, res, next); });
app.use('/api/cupons/validar', (req, res, next) => { req.url = '/cupons/validar'; publicApiRouter(req, res, next); });
app.use('/api/cupons/usar', (req, res, next) => { req.url = '/cupons/usar'; publicApiRouter(req, res, next); });
app.use('/api/cores', (req, res, next) => { req.url = '/cores'; publicApiRouter(req, res, next); });
app.use('/api/precos', (req, res, next) => { req.url = '/precos'; publicApiRouter(req, res, next); });
app.use('/api/assinantes', (req, res, next) => { req.url = '/assinantes'; publicApiRouter(req, res, next); });
app.use('/api/webhook/mp', (req, res, next) => { req.url = '/webhook/mp'; publicApiRouter(req, res, next); });

// Rotas públicas de autenticação
app.use('/', require('./routes/auth'));

// Páginas públicas
app.get('/carrinho', (req, res) => res.sendFile(path.join(__dirname, 'public', 'carrinho.html')));
app.get('/formulario', (req, res) => res.sendFile(path.join(__dirname, 'public', 'formulario.html')));

// Página de retorno do Mercado Pago — redireciona imediatamente para o formulário
// O MP chama esta URL após aprovação da assinatura. Como assinaturas recorrentes
// não suportam auto_return, usamos esta página intermediária com meta redirect.
app.get('/retorno', (req, res) => {
  const qs = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
  res.send(`<!DOCTYPE html><html><head>
    <meta charset="UTF-8">
    <meta http-equiv="refresh" content="0;url=/formulario${qs}">
    <title>Redirecionando...</title>
    <script>window.location.replace('/formulario${qs}');</script>
  </head><body style="font-family:sans-serif;text-align:center;padding:60px;color:#555">
    <p>Redirecionando para o formulário...</p>
  </body></html>`);
});
app.get('/site', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index-site.html')));
// Rotas protegidas por login
app.use('/api', requireAuth, apiRouter);
app.use('/static', express.static(path.join(__dirname, 'public')));
app.get('/', requireAuth, (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

const PORT = process.env.PORT || 3000;
initDB().then(() => {
  app.listen(PORT, () => console.log(`Faz&Conta rodando na porta ${PORT}`));
}).catch(err => {
  console.error('Erro ao iniciar banco:', err);
  process.exit(1);
});
