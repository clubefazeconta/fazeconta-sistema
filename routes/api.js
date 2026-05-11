const express = require('express');
const { pool } = require('../db');
const fetch = require('node-fetch');
const router = express.Router();

// ASSINANTES
router.get('/assinantes', async (req, res) => {
  try {
    const { rows: assinantes } = await pool.query('SELECT * FROM assinantes ORDER BY nome ASC');
    const { rows: envios } = await pool.query('SELECT * FROM envios ORDER BY key ASC');
    const mapa = {};
    envios.forEach(e => {
      if (!mapa[e.assinante_id]) mapa[e.assinante_id] = [];
      mapa[e.assinante_id].push({ key: e.key, status: e.status, checklist: e.checklist, rastreio: e.rastreio, dataCriacao: e.criado_em });
    });
    res.json(assinantes.map(a => ({ ...a, membros: a.membros||[], notas: a.notas||[], envios: mapa[a.id]||[] })));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/assinantes', async (req, res) => {
  const { nome, whats, email, cpf, plano, inicio, elastico, discos, endereco, cep, rua, numero, complemento, bairro, cidade, uf, membros, notas } = req.body;
  try {
    const { rows } = await pool.query(
      `INSERT INTO assinantes (nome, whats, email, cpf, plano, inicio, elastico, discos, endereco, cep, rua, numero, complemento, bairro, cidade, uf, membros, notas)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18) RETURNING *`,
      [nome, whats, email, cpf, plano, inicio||null, elastico, discos, endereco, cep||null, rua||null, numero||null, complemento||null, bairro||null, cidade||null, uf||null, JSON.stringify(membros||[]), JSON.stringify(notas||[])]
    );
    res.json({ ...rows[0], envios: [] });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.put('/assinantes/:id', async (req, res) => {
  const { nome, whats, email, cpf, plano, inicio, elastico, discos, endereco, membros, notas, inativo } = req.body;
  try {
    const { rows } = await pool.query(
      `UPDATE assinantes SET nome=$1, whats=$2, email=$3, cpf=$4, plano=$5, inicio=$6,
       elastico=$7, discos=$8, endereco=$9, membros=$10, notas=$11, inativo=$12, atualizado_em=NOW()
       WHERE id=$13 RETURNING *`,
      [nome, whats, email, cpf, plano, inicio||null, elastico, discos, endereco,
       JSON.stringify(membros||[]), JSON.stringify(notas||[]), inativo||false, req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Não encontrado' });
    res.json(rows[0]);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.delete('/assinantes/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM assinantes WHERE id=$1', [req.params.id]);
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.patch('/assinantes/:id/inativo', async (req, res) => {
  try {
    const { rows } = await pool.query('UPDATE assinantes SET inativo = NOT inativo, atualizado_em=NOW() WHERE id=$1 RETURNING inativo', [req.params.id]);
    res.json({ inativo: rows[0].inativo });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ENVIOS
router.put('/envios', async (req, res) => {
  const { assinante_id, key, status, checklist, rastreio } = req.body;
  try {
    const { rows } = await pool.query(
      `INSERT INTO envios (assinante_id, key, status, checklist, rastreio) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (assinante_id, key) DO UPDATE SET status=EXCLUDED.status, checklist=EXCLUDED.checklist, rastreio=EXCLUDED.rastreio RETURNING *`,
      [assinante_id, key, status||'pendente', JSON.stringify(checklist||{}), rastreio||'']
    );
    res.json(rows[0]);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// CONFIGURAÇÕES
router.get('/config/:chave', async (req, res) => {
  try {
    const { rows } = await pool.query('SELECT valor FROM configuracoes WHERE chave=$1', [req.params.chave]);
    res.json(rows.length ? rows[0].valor : null);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.put('/config/:chave', async (req, res) => {
  try {
    await pool.query(
      `INSERT INTO configuracoes (chave, valor, atualizado_em) VALUES ($1,$2,NOW())
       ON CONFLICT (chave) DO UPDATE SET valor=EXCLUDED.valor, atualizado_em=NOW()`,
      [req.params.chave, JSON.stringify(req.body)]
    );
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// PROXY MELHOR ENVIO
router.post('/me', async (req, res) => {
  const { token, method = 'GET', endpoint, body } = req.body;
  if (!token || !endpoint) return res.status(400).json({ error: 'token e endpoint obrigatorios' });
  try {
    const options = { method, headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json', 'Accept': 'application/json', 'User-Agent': 'FazeConta/2.0' } };
    if (body && method !== 'GET') options.body = JSON.stringify(body);
    const meRes = await fetch(`https://melhorenvio.com.br/api/v2${endpoint}`, options);
    const ct = meRes.headers.get('content-type') || '';
    if (ct.includes('application/pdf')) { const buf = await meRes.buffer(); res.set('Content-Type', 'application/pdf'); return res.send(buf); }
    res.status(meRes.status).json(await meRes.json());
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.get('/me/usuario', (req, res) => { res.json({ nome: req.session.userName }); });

// CUPONS
router.get('/cupons', async (req, res) => {
  try { res.json((await pool.query('SELECT * FROM cupons ORDER BY criado_em DESC')).rows); }
  catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/cupons', async (req, res) => {
  const { codigo, desconto_pct, usos_limite, validade, descricao } = req.body;
  try {
    const { rows } = await pool.query(
      `INSERT INTO cupons (codigo, desconto_pct, usos_limite, validade, descricao) VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [codigo.toUpperCase().trim(), desconto_pct, usos_limite||null, validade||null, descricao||'']
    );
    res.json(rows[0]);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.patch('/cupons/:id/toggle', async (req, res) => {
  try { res.json((await pool.query('UPDATE cupons SET ativo = NOT ativo WHERE id=$1 RETURNING ativo', [req.params.id])).rows[0]); }
  catch (err) { res.status(500).json({ error: err.message }); }
});

router.delete('/cupons/:id', async (req, res) => {
  try { await pool.query('DELETE FROM cupons WHERE id=$1', [req.params.id]); res.json({ ok: true }); }
  catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/cupons/validar', async (req, res) => {
  const { codigo } = req.body;
  try {
    const { rows } = await pool.query('SELECT * FROM cupons WHERE codigo=$1 AND ativo=TRUE', [codigo.toUpperCase().trim()]);
    if (!rows.length) return res.status(404).json({ error: 'Cupom inválido ou inativo' });
    const c = rows[0];
    // Desativa automaticamente se expirado
    if (c.validade && new Date(c.validade) < new Date()) {
      await pool.query('UPDATE cupons SET ativo=FALSE WHERE id=$1', [c.id]);
      return res.status(400).json({ error: 'Cupom expirado' });
    }
    if (c.usos_limite && c.usos_atual >= c.usos_limite) {
      await pool.query('UPDATE cupons SET ativo=FALSE WHERE id=$1', [c.id]);
      return res.status(400).json({ error: 'Cupom esgotado' });
    }
    res.json({ desconto_pct: c.desconto_pct, descricao: c.descricao });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// CORES
router.get('/cores', async (req, res) => {
  try { res.json((await pool.query('SELECT * FROM cores ORDER BY ordem ASC')).rows); }
  catch (err) { res.status(500).json({ error: err.message }); }
});

router.patch('/cores/:id/toggle', async (req, res) => {
  try { res.json((await pool.query('UPDATE cores SET ativo = NOT ativo WHERE id=$1 RETURNING ativo', [req.params.id])).rows[0]); }
  catch (err) { res.status(500).json({ error: err.message }); }
});

router.put('/cores/:id', async (req, res) => {
  const { nome, hex, tipo } = req.body;
  try { res.json((await pool.query('UPDATE cores SET nome=$1, hex=$2, tipo=$3 WHERE id=$4 RETURNING *', [nome, hex, tipo, req.params.id])).rows[0]); }
  catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/cores', async (req, res) => {
  const { nome, hex, tipo } = req.body;
  try {
    const { rows: max } = await pool.query('SELECT MAX(ordem) as m FROM cores');
    const { rows } = await pool.query('INSERT INTO cores (nome, hex, tipo, ordem) VALUES ($1,$2,$3,$4) RETURNING *', [nome, hex, tipo||'ambos', (max[0].m||0)+1]);
    res.json(rows[0]);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// WEBHOOK MERCADO PAGO
router.post('/webhook/mp', async (req, res) => {
  try {
    const { type, data } = req.body;
    const mpToken = process.env.MP_ACCESS_TOKEN;
    if (!mpToken) { res.sendStatus(200); return; }
    if (type === 'subscription_preapproval' && data?.id) {
      const sub = await (await fetch(`https://api.mercadopago.com/preapproval/${data.id}`, { headers: { 'Authorization': `Bearer ${mpToken}` } })).json();
      await pool.query(`UPDATE assinantes SET mp_status=$1, mp_proximo_pagamento=$2, atualizado_em=NOW() WHERE mp_subscription_id=$3`, [sub.status, sub.next_payment_date?.split('T')[0]||null, data.id]);
      if (sub.status === 'cancelled') await pool.query(`UPDATE assinantes SET inativo=TRUE, atualizado_em=NOW() WHERE mp_subscription_id=$1`, [data.id]);
    }
    res.sendStatus(200);
  } catch (err) { console.error('Webhook MP:', err); res.sendStatus(200); }
});

router.get('/mp/status/:id', async (req, res) => {
  try {
    const mpToken = process.env.MP_ACCESS_TOKEN;
    const { rows } = await pool.query('SELECT mp_subscription_id FROM assinantes WHERE id=$1', [req.params.id]);
    if (!rows.length || !rows[0].mp_subscription_id) return res.json({ mp_status: 'nao_configurado' });
    if (!mpToken) return res.json({ mp_status: 'mp_nao_configurado' });
    const sub = await (await fetch(`https://api.mercadopago.com/preapproval/${rows[0].mp_subscription_id}`, { headers: { 'Authorization': `Bearer ${mpToken}` } })).json();
    await pool.query('UPDATE assinantes SET mp_status=$1, mp_proximo_pagamento=$2 WHERE id=$3', [sub.status, sub.next_payment_date?.split('T')[0]||null, req.params.id]);
    res.json({ mp_status: sub.status, proximo: sub.next_payment_date });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET /api/cupons/:id/usos — histórico de usos por mês
router.get('/cupons/:id/usos', async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT to_char(usado_em, 'YYYY-MM') as mes, COUNT(*) as total
       FROM cupom_usos WHERE cupom_id=$1
       GROUP BY mes ORDER BY mes DESC`, [req.params.id]
    );
    res.json(rows);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST /api/cupons/usar — registra uso com data
router.post('/cupons/usar', async (req, res) => {
  const { codigo } = req.body;
  try {
    const { rows } = await pool.query('SELECT id FROM cupons WHERE codigo=$1', [codigo.toUpperCase().trim()]);
    if (rows.length) {
      await pool.query('UPDATE cupons SET usos_atual = usos_atual + 1 WHERE id=$1', [rows[0].id]);
      // Registra na tabela de histórico se existir
      await pool.query('INSERT INTO cupom_usos (cupom_id, usado_em) VALUES ($1, NOW()) ON CONFLICT DO NOTHING', [rows[0].id]).catch(()=>{});
    }
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});


// ─────────────────────────────────────────────────────────
// CHECKOUT MERCADO PAGO
// ─────────────────────────────────────────────────────────

// POST /api/mp/checkout — cria preferência de pagamento ou assinatura
router.post('/mp/checkout', async (req, res) => {
  const { plano, adultos, criancas, pequeninos, cupom, desconto_pct, extras, precoBase, frete, total, urlRetorno, payerEmail } = req.body;
  const mpToken = process.env.MP_ACCESS_TOKEN;
  if (!mpToken) return res.status(400).json({ error: 'MP não configurado' });

  const NOMES = { experiencia: 'Box Experiência Faz&Conta', mensal: 'Box Mensal Faz&Conta', anual: 'Box Anual Faz&Conta', influencer: 'Box Influencer Faz&Conta' };
  const FREQ = { mensal: { freq: 1, tipo: 'months' }, anual: { freq: 12, tipo: 'months' }, influencer: { freq: 1, tipo: 'months' } };
  const nome = NOMES[plano] || 'Box Faz&Conta';
  const valorFinal = Math.round(total * 100) / 100;
  const baseUrl = urlRetorno || 'https://fazeconta-sistema-production.up.railway.app';
  const formularioUrl = baseUrl + '/formulario?plano=' + plano + '&adultos=' + adultos + '&criancas=' + criancas + '&pequeninos=' + pequeninos + '&extras=' + extras + '&base=' + precoBase + '&frete=' + frete + '&total=' + valorFinal + (cupom ? '&cupom=' + cupom : '');

  try {
    if (plano === 'experiencia') {
      // Compra única — Checkout Pro
      const body = {
        items: [{
          title: nome,
          quantity: 1,
          currency_id: 'BRL',
          unit_price: valorFinal
        }],
        back_urls: {
          success: formularioUrl + '&status=approved',
          failure: baseUrl + '/carrinho?erro=1',
          pending: formularioUrl + '&status=pending'
        },
        auto_return: 'approved',
        statement_descriptor: 'FAZ&CONTA',
        external_reference: 'exp_' + Date.now(),
      };
      const r = await fetch('https://api.mercadopago.com/checkout/preferences', {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + mpToken, 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = await r.json();
      if (!r.ok) return res.status(400).json({ error: data.message || 'Erro MP', detail: data });
      res.json({ url: data.init_point, id: data.id });

    } else {
      // Assinatura recorrente — Preapproval
      const freq = FREQ[plano] || FREQ.mensal;
      const descricaoExtras = extras > 0 ? ` (+${extras} membro${extras > 1 ? 's' : ''} extra${extras > 1 ? 's' : ''})` : '';
      const descricaoCupom = cupom ? ` [Cupom: ${cupom} -${desconto_pct}%]` : '';
      const body = {
        preapproval_plan_id: null,
        reason: nome + descricaoExtras + descricaoCupom,
        external_reference: plano + '_' + Date.now(),
        payer_email: payerEmail || 'cliente@clubefazeconta.com.br',
        auto_recurring: {
          frequency: freq.freq,
          frequency_type: freq.tipo,
          transaction_amount: valorFinal,
          currency_id: 'BRL',
        },
        back_url: formularioUrl,
        status: 'pending',
      };
      const r = await fetch('https://api.mercadopago.com/preapproval', {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + mpToken, 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = await r.json();
      if (!r.ok) return res.status(400).json({ error: data.message || 'Erro MP', detail: data });
      res.json({ url: data.init_point, id: data.id });
    }
  } catch (err) {
    console.error('Erro MP checkout:', err);
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
