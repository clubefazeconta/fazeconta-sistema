const express = require('express');
const { pool } = require('../db');
const fetch = require('node-fetch');
const router = express.Router();

// ─────────────────────────────────────────────────────────
// ASSINANTES
// ─────────────────────────────────────────────────────────

// GET /api/assinantes
router.get('/assinantes', async (req, res) => {
  try {
    const { rows: assinantes } = await pool.query(
      'SELECT * FROM assinantes ORDER BY nome ASC'
    );
    const { rows: envios } = await pool.query(
      'SELECT * FROM envios ORDER BY key ASC'
    );
    // Montar envios dentro de cada assinante
    const mapa = {};
    envios.forEach(e => {
      if (!mapa[e.assinante_id]) mapa[e.assinante_id] = [];
      mapa[e.assinante_id].push({
        key: e.key,
        status: e.status,
        checklist: e.checklist,
        rastreio: e.rastreio,
        dataCriacao: e.criado_em
      });
    });
    const resultado = assinantes.map(a => ({
      ...a,
      membros: a.membros || [],
      notas: a.notas || [],
      envios: mapa[a.id] || []
    }));
    res.json(resultado);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// POST /api/assinantes — criar
router.post('/assinantes', async (req, res) => {
  const { nome, whats, email, cpf, plano, inicio, elastico, discos, endereco, membros, notas } = req.body;
  try {
    const { rows } = await pool.query(
      `INSERT INTO assinantes (nome, whats, email, cpf, plano, inicio, elastico, discos, endereco, membros, notas)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [nome, whats, email, cpf, plano, inicio||null, elastico, discos, endereco,
       JSON.stringify(membros||[]), JSON.stringify(notas||[])]
    );
    res.json({ ...rows[0], envios: [] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/assinantes/:id — editar
router.put('/assinantes/:id', async (req, res) => {
  const { id } = req.params;
  const { nome, whats, email, cpf, plano, inicio, elastico, discos, endereco, membros, notas, inativo } = req.body;
  try {
    const { rows } = await pool.query(
      `UPDATE assinantes SET nome=$1, whats=$2, email=$3, cpf=$4, plano=$5, inicio=$6,
       elastico=$7, discos=$8, endereco=$9, membros=$10, notas=$11, inativo=$12,
       atualizado_em=NOW() WHERE id=$13 RETURNING *`,
      [nome, whats, email, cpf, plano, inicio||null, elastico, discos, endereco,
       JSON.stringify(membros||[]), JSON.stringify(notas||[]), inativo||false, id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Não encontrado' });
    res.json(rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// DELETE /api/assinantes/:id
router.delete('/assinantes/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM assinantes WHERE id=$1', [req.params.id]);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/assinantes/:id/inativo — toggle inativo
router.patch('/assinantes/:id/inativo', async (req, res) => {
  try {
    const { rows } = await pool.query(
      'UPDATE assinantes SET inativo = NOT inativo, atualizado_em=NOW() WHERE id=$1 RETURNING inativo',
      [req.params.id]
    );
    res.json({ inativo: rows[0].inativo });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─────────────────────────────────────────────────────────
// ENVIOS
// ─────────────────────────────────────────────────────────

// PUT /api/envios — criar ou atualizar envio
router.put('/envios', async (req, res) => {
  const { assinante_id, key, status, checklist, rastreio } = req.body;
  try {
    const { rows } = await pool.query(
      `INSERT INTO envios (assinante_id, key, status, checklist, rastreio)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (assinante_id, key) DO UPDATE
       SET status=EXCLUDED.status, checklist=EXCLUDED.checklist, rastreio=EXCLUDED.rastreio
       RETURNING *`,
      [assinante_id, key, status||'pendente', JSON.stringify(checklist||{}), rastreio||'']
    );
    res.json(rows[0]);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

// ─────────────────────────────────────────────────────────
// CONFIGURAÇÕES (jornada, checklists, config ME)
// ─────────────────────────────────────────────────────────

// GET /api/config/:chave
router.get('/config/:chave', async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT valor FROM configuracoes WHERE chave=$1', [req.params.chave]);
    if (!rows.length) return res.json(null);
    res.json(rows[0].valor);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/config/:chave
router.put('/config/:chave', async (req, res) => {
  try {
    await pool.query(
      `INSERT INTO configuracoes (chave, valor, atualizado_em)
       VALUES ($1,$2,NOW())
       ON CONFLICT (chave) DO UPDATE SET valor=EXCLUDED.valor, atualizado_em=NOW()`,
      [req.params.chave, JSON.stringify(req.body)]
    );
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─────────────────────────────────────────────────────────
// PROXY MELHOR ENVIO
// ─────────────────────────────────────────────────────────

router.post('/me', async (req, res) => {
  const { token, method = 'GET', endpoint, body } = req.body;
  if (!token || !endpoint) return res.status(400).json({ error: 'token e endpoint obrigatórios' });
  try {
    const options = {
      method,
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'User-Agent': 'FazeConta/2.0 (contato@fazeconta.com.br)',
      }
    };
    if (body && method !== 'GET') options.body = JSON.stringify(body);
    const meRes = await fetch(`https://melhorenvio.com.br/api/v2${endpoint}`, options);
    const ct = meRes.headers.get('content-type') || '';
    if (ct.includes('application/pdf')) {
      const buf = await meRes.buffer();
      res.set('Content-Type', 'application/pdf');
      return res.send(buf);
    }
    const data = await meRes.json();
    res.status(meRes.status).json(data);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/me/usuario — retorna nome do usuário logado
router.get('/me/usuario', (req, res) => {
  res.json({ nome: req.session.userName });
});

module.exports = router;
