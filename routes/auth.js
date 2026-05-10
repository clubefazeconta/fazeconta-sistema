const express = require('express');
const bcrypt = require('bcryptjs');
const { pool } = require('../db');
const router = express.Router();

// GET /login → página de login
router.get('/login', (req, res) => {
  if (req.session?.userId) return res.redirect('/');
  res.send(`<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Faz&Conta — Entrar</title>
<link href="https://fonts.googleapis.com/css2?family=Playfair+Display:wght@400;600&family=DM+Sans:wght@400;500&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:'DM Sans',sans-serif;background:#FAF7F2;display:flex;align-items:center;justify-content:center;min-height:100vh}
.box{background:#fff;border:1px solid #DDD5C8;border-radius:16px;padding:40px;width:100%;max-width:380px;box-shadow:0 8px 32px rgba(92,61,46,0.12)}
.logo{font-family:'Playfair Display',serif;font-size:28px;color:#5C3D2E;text-align:center;margin-bottom:6px}
.sub{text-align:center;font-size:13px;color:#9C8070;margin-bottom:32px}
label{display:block;font-size:11px;font-weight:500;color:#6B5044;text-transform:uppercase;letter-spacing:.04em;margin-bottom:5px}
input{width:100%;padding:10px 13px;border:1.5px solid #DDD5C8;border-radius:8px;font-size:14px;font-family:'DM Sans',sans-serif;outline:none;transition:border .15s;margin-bottom:16px}
input:focus{border-color:#C4633A}
button{width:100%;padding:12px;background:#C4633A;color:#fff;border:none;border-radius:8px;font-size:14px;font-family:'DM Sans',sans-serif;font-weight:500;cursor:pointer;transition:background .15s}
button:hover{background:#B5572F}
.erro{background:#FDE8DE;color:#7A3020;border-radius:8px;padding:10px 14px;font-size:13px;margin-bottom:16px;display:none}
</style>
</head>
<body>
<div class="box">
  <div class="logo">Faz&Conta</div>
  <div class="sub">Sistema Interno</div>
  <div class="erro" id="erro">E-mail ou senha incorretos.</div>
  <form method="POST" action="/login">
    <label>E-mail</label>
    <input type="email" name="email" placeholder="seu@email.com" required autofocus/>
    <label>Senha</label>
    <input type="password" name="senha" placeholder="••••••••" required/>
    <button type="submit">Entrar</button>
  </form>
</div>
<script>
  const params = new URLSearchParams(window.location.search);
  if (params.get('erro')) document.getElementById('erro').style.display = 'block';
</script>
</body></html>`);
});

// POST /login → autenticar
router.post('/login', async (req, res) => {
  const { email, senha } = req.body;
  try {
    const { rows } = await pool.query('SELECT * FROM usuarios WHERE email = $1', [email]);
    if (!rows.length) return res.redirect('/login?erro=1');
    const usuario = rows[0];
    const ok = await bcrypt.compare(senha, usuario.senha_hash);
    if (!ok) return res.redirect('/login?erro=1');
    req.session.userId = usuario.id;
    req.session.userName = usuario.nome;
    res.redirect('/');
  } catch (err) {
    console.error(err);
    res.redirect('/login?erro=1');
  }
});

// POST /logout
router.post('/logout', (req, res) => {
  req.session.destroy(() => res.redirect('/login'));
});

// POST /api/criar-usuario (só funciona se não houver nenhum usuário ainda)
router.post('/api/criar-usuario', async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT COUNT(*) as total FROM usuarios');
    const total = parseInt(rows[0].total);
    // Permite criar usuários pelo env var SECRET no header
    const secret = req.headers['x-setup-secret'];
    if (total > 0 && secret !== process.env.SETUP_SECRET) {
      return res.status(403).json({ error: 'Configuração já realizada' });
    }
    const { nome, email, senha } = req.body;
    if (!nome || !email || !senha) return res.status(400).json({ error: 'Preencha todos os campos' });
    const hash = await bcrypt.hash(senha, 10);
    await pool.query('INSERT INTO usuarios (nome, email, senha_hash) VALUES ($1, $2, $3)', [nome, email, hash]);
    res.json({ ok: true, mensagem: `Usuário ${nome} criado!` });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
