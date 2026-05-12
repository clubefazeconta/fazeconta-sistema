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
      mapa[e.assinante_id].push({
        key: e.key, status: e.status, checklist: e.checklist,
        rastreio: e.rastreio, dataCriacao: e.criado_em,
        status_pagamento: e.status_pagamento || 'pendente',
        data_pagamento: e.data_pagamento || null,
        valor_pago: e.valor_pago || null,
        frete_recebido: e.frete_recebido || null,
        frete_pago: e.frete_pago || null,
        cupom_codigo: e.cupom_codigo || null,
        desconto_valor: e.desconto_valor || null,
        desconto_pct: e.desconto_pct || null
      });
    });
    res.json(assinantes.map(a => ({ ...a, membros: a.membros||[], notas: a.notas||[], envios: mapa[a.id]||[] })));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/assinantes', async (req, res) => {
  const { nome, whats, email, cpf, plano, inicio, elastico, discos, endereco, cep, rua, numero, complemento, bairro, cidade, uf, membros, notas, status } = req.body;
  try {
    const { rows } = await pool.query(
      `INSERT INTO assinantes (nome, whats, email, cpf, plano, inicio, elastico, discos, endereco, cep, rua, numero, complemento, bairro, cidade, uf, membros, notas, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19) RETURNING *`,
      [nome, whats, email, cpf, plano, inicio||null, elastico, discos, endereco, cep||null, rua||null, numero||null, complemento||null, bairro||null, cidade||null, uf||null, JSON.stringify(membros||[]), JSON.stringify(notas||[]), status||'lead']
    );
    res.json({ ...rows[0], envios: [] });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.put('/assinantes/:id', async (req, res) => {
  const { nome, whats, email, cpf, plano, inicio, elastico, discos, endereco, membros, notas, inativo, status, cep, rua, numero, complemento, bairro, cidade, uf } = req.body;
  try {
    const { rows } = await pool.query(
      `UPDATE assinantes SET nome=$1, whats=$2, email=$3, cpf=$4, plano=$5, inicio=$6,
       elastico=$7, discos=$8, endereco=$9, membros=$10, notas=$11, inativo=$12,
       status=$13, cep=$14, rua=$15, numero=$16, complemento=$17, bairro=$18, cidade=$19, uf=$20,
       atualizado_em=NOW() WHERE id=$21 RETURNING *`,
      [nome, whats, email, cpf, plano, inicio||null, elastico, discos, endereco,
       JSON.stringify(membros||[]), JSON.stringify(notas||[]), inativo||false,
       status||'lead', cep||null, rua||null, numero||null, complemento||null, bairro||null, cidade||null, uf||null,
       req.params.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Não encontrado' });
    res.json(rows[0]);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.delete('/assinantes/:id', async (req, res) => {
  const idNum = parseInt(req.params.id);
  if(!idNum || isNaN(idNum)) return res.status(400).json({ error: 'ID inválido' });
  try {
    // Exclui envios vinculados primeiro (sem CASCADE no schema)
    await pool.query('DELETE FROM envios WHERE assinante_id=$1', [idNum]);
    await pool.query('DELETE FROM assinantes WHERE id=$1', [idNum]);
    res.json({ ok: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.patch('/assinantes/:id/inativo', async (req, res) => {
  try {
    const { rows: cur } = await pool.query('SELECT inativo, status FROM assinantes WHERE id=$1', [req.params.id]);
    if (!cur.length) return res.status(404).json({ error: 'Não encontrado' });
    const novoInativo = !cur[0].inativo;
    const novoStatus = novoInativo ? 'inativo' : (cur[0].status === 'inativo' ? 'ativo' : cur[0].status);
    const { rows } = await pool.query(
      'UPDATE assinantes SET inativo=$1, status=$2, atualizado_em=NOW() WHERE id=$3 RETURNING inativo, status',
      [novoInativo, novoStatus, req.params.id]
    );
    res.json({ inativo: rows[0].inativo, status: rows[0].status });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.patch('/assinantes/:id/status', async (req, res) => {
  const { status } = req.body;
  const validos = ['lead', 'ativo', 'experiencia', 'inativo', 'concluido'];
  if (!validos.includes(status)) return res.status(400).json({ error: 'Status inválido' });
  try {
    const inativo = status === 'inativo';
    const { rows } = await pool.query(
      'UPDATE assinantes SET status=$1, inativo=$2, atualizado_em=NOW() WHERE id=$3 RETURNING *',
      [status, inativo, req.params.id]
    );
    res.json(rows[0]);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ENVIOS
router.put('/envios', async (req, res) => {
  const { assinante_id, key, status, checklist, rastreio, status_pagamento, data_pagamento, valor_pago, frete_pago, frete_recebido, cupom_codigo, desconto_valor, desconto_pct } = req.body;
  try {
    const { rows } = await pool.query(
      `INSERT INTO envios (assinante_id, key, status, checklist, rastreio, status_pagamento, data_pagamento)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (assinante_id, key) DO UPDATE SET
         status=EXCLUDED.status, checklist=EXCLUDED.checklist, rastreio=EXCLUDED.rastreio,
         status_pagamento=COALESCE(EXCLUDED.status_pagamento, envios.status_pagamento),
         data_pagamento=COALESCE(EXCLUDED.data_pagamento, envios.data_pagamento)
       RETURNING *`,
      [assinante_id, key, status||'pendente', JSON.stringify(checklist||{}), rastreio||'',
       status_pagamento||'pendente', data_pagamento||null]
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

// Migração: colunas adicionais
(async () => {
  try {
    await pool.query(`ALTER TABLE cupons ADD COLUMN IF NOT EXISTS tipo_comissao VARCHAR(20)`);
    await pool.query(`ALTER TABLE cupons ADD COLUMN IF NOT EXISTS nome_parceiro VARCHAR(200)`);
    await pool.query(`ALTER TABLE cupons ADD COLUMN IF NOT EXISTS pct_comissao NUMERIC(5,2)`);
    await pool.query(`ALTER TABLE envios ADD COLUMN IF NOT EXISTS valor_pago NUMERIC(10,2)`);
  } catch(e) {}
})();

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
  res.sendStatus(200); // Responde imediatamente ao MP
  try {
    const { type, data } = req.body;
    const mpToken = process.env.MP_ACCESS_TOKEN;
    if (!mpToken || !data?.id) return;

    // ── Pagamento único (Experiência) ──────────────────────────────
    if (type === 'payment') {
      const payment = await (await fetch(`https://api.mercadopago.com/v1/payments/${data.id}`, {
        headers: { 'Authorization': `Bearer ${mpToken}` }
      })).json();

      if (payment.status !== 'approved') return;

      // Encontra assinante pelo external_reference ou mp_payment_id
      const extRef = payment.external_reference || '';
      let assinante = null;

      // Tenta achar pelo mp_payment_id
      const { rows: byPayment } = await pool.query(
        'SELECT * FROM assinantes WHERE mp_payment_id=$1', [String(data.id)]
      );
      if (byPayment.length) assinante = byPayment[0];

      // Tenta achar pelo external_reference (formato: exp_<timestamp>_<id>)
      if (!assinante && extRef.includes('_')) {
        const parts = extRef.split('_');
        const possibleId = parts[parts.length - 1];
        if (!isNaN(possibleId)) {
          const { rows: byRef } = await pool.query('SELECT * FROM assinantes WHERE id=$1', [possibleId]);
          if (byRef.length) assinante = byRef[0];
        }
      }

      if (!assinante) return;

      const hoje = new Date().toISOString().split('T')[0];
      const novoStatus = assinante.plano === 'experiencia' ? 'experiencia' : 'ativo';

      // Atualiza status do assinante
      await pool.query(
        'UPDATE assinantes SET status=$1, inativo=FALSE, atualizado_em=NOW() WHERE id=$2',
        [novoStatus, assinante.id]
      );

      // Cria linha de envio com pagamento confirmado
      const envioKey = hoje + (assinante.plano === 'experiencia' ? '-exp' : '');
      // Extrai cupom e desconto das notas do assinante
      const notasExp = Array.isArray(assinante.notas) ? assinante.notas : JSON.parse(assinante.notas||'[]');
      let cupomCodigoExp = null, descontoPctExp = null, descontoValorExp = null, freteRecebidoExp = null;
      for(const n of notasExp){
        const txt = typeof n === 'string' ? n : (n.texto||'');
        const mCupom = txt.match(/\[Cupom:\s*([^\s\]]+)/i);
        if(mCupom) cupomCodigoExp = mCupom[1].toUpperCase();
      }
      // Busca desconto_pct do cupom se houver
      if(cupomCodigoExp){
        const {rows:cRows} = await pool.query('SELECT desconto_pct FROM cupons WHERE codigo=$1',[cupomCodigoExp]).catch(()=>({rows:[]}));
        if(cRows.length) {
          descontoPctExp = parseFloat(cRows[0].desconto_pct)||null;
          const valorPagoExp = payment.transaction_amount||null;
          if(descontoPctExp && valorPagoExp) descontoValorExp = parseFloat((valorPagoExp / (1 - descontoPctExp/100) * (descontoPctExp/100)).toFixed(2));
        }
      }
      // Frete recebido vem do checkout (salvo na external_reference ou notas)
      for(const n of notasExp){
        const txt = typeof n === 'string' ? n : (n.texto||'');
        const mFrete = txt.match(/Frete[:\s]+R\$\s*([\d,.]+)/i);
        if(mFrete) freteRecebidoExp = parseFloat(mFrete[1].replace(',','.'))||null;
      }
      const valorExpPago = payment.transaction_amount||null;
      await pool.query(
        `INSERT INTO envios (assinante_id, key, status, checklist, rastreio, status_pagamento, data_pagamento, valor_pago, frete_recebido, cupom_codigo, desconto_valor, desconto_pct)
         VALUES ($1,$2,'pendente','{}','',$3,$4,$5,$6,$7,$8,$9)
         ON CONFLICT (assinante_id, key) DO UPDATE SET
           status_pagamento='pago', data_pagamento=$4,
           valor_pago=COALESCE($5, envios.valor_pago),
           frete_recebido=COALESCE($6, envios.frete_recebido),
           cupom_codigo=COALESCE($7, envios.cupom_codigo),
           desconto_valor=COALESCE($8, envios.desconto_valor),
           desconto_pct=COALESCE($9, envios.desconto_pct)`,
        [assinante.id, envioKey, 'pago', hoje, valorExpPago, freteRecebidoExp, cupomCodigoExp, descontoValorExp, descontoPctExp]
      );

      // Atualiza data de início se não tiver
      if (!assinante.inicio) {
        await pool.query('UPDATE assinantes SET inicio=$1 WHERE id=$2', [hoje, assinante.id]);
      }
    }

    // ── Assinatura recorrente (Mensal/Anual) ───────────────────────
    if (type === 'subscription_preapproval' && data?.id) {
      const sub = await (await fetch(`https://api.mercadopago.com/preapproval/${data.id}`, {
        headers: { 'Authorization': `Bearer ${mpToken}` }
      })).json();

      const { rows: assinantes } = await pool.query(
        'SELECT * FROM assinantes WHERE mp_subscription_id=$1', [data.id]
      );
      if (!assinantes.length) return;
      const assinante = assinantes[0];

      if (sub.status === 'authorized') {
        await pool.query(
          'UPDATE assinantes SET status=\'ativo\', inativo=FALSE, mp_status=$1, mp_proximo_pagamento=$2, atualizado_em=NOW() WHERE id=$3',
          [sub.status, sub.next_payment_date?.split('T')[0]||null, assinante.id]
        );
      } else if (sub.status === 'cancelled' || sub.status === 'paused') {
        await pool.query(
          'UPDATE assinantes SET status=\'inativo\', inativo=TRUE, mp_status=$1, atualizado_em=NOW() WHERE id=$2',
          [sub.status, assinante.id]
        );
      } else {
        await pool.query(
          'UPDATE assinantes SET mp_status=$1, mp_proximo_pagamento=$2, atualizado_em=NOW() WHERE id=$3',
          [sub.status, sub.next_payment_date?.split('T')[0]||null, assinante.id]
        );
      }
    }

    // ── Pagamento de assinatura recorrente ─────────────────────────
    if (type === 'subscription_authorized_payment' && data?.id) {
      const authPayment = await (await fetch(`https://api.mercadopago.com/authorized_payments/${data.id}`, {
        headers: { 'Authorization': `Bearer ${mpToken}` }
      })).json();

      if (authPayment.status !== 'processed') return;

      const subId = authPayment.preapproval_id;
      const { rows: assinantes } = await pool.query(
        'SELECT * FROM assinantes WHERE mp_subscription_id=$1', [subId]
      );
      if (!assinantes.length) return;
      const assinante = assinantes[0];

      const hoje = new Date().toISOString().split('T')[0];
      const diaInicio = assinante.inicio ? new Date(assinante.inicio+'T12:00').getDate() : new Date().getDate();
      const envioKey = hoje.substring(0,7) + '-' + String(diaInicio).padStart(2,'0');

      // Extrai cupom/desconto/frete das notas do assinante
      const notasSub = Array.isArray(assinante.notas) ? assinante.notas : JSON.parse(assinante.notas||'[]');
      let cupomCodigoSub = null, descontoPctSub = null, descontoValorSub = null, freteRecebidoSub = null;
      for(const n of notasSub){
        const txt = typeof n === 'string' ? n : (n.texto||'');
        const mCupom = txt.match(/\[Cupom:\s*([^\s\]]+)/i);
        if(mCupom) cupomCodigoSub = mCupom[1].toUpperCase();
        const mFrete = txt.match(/Frete[:\s]+R\$\s*([\d,.]+)/i);
        if(mFrete) freteRecebidoSub = parseFloat(mFrete[1].replace(',','.'))||null;
      }
      if(cupomCodigoSub){
        const {rows:cRowsSub} = await pool.query('SELECT desconto_pct FROM cupons WHERE codigo=$1',[cupomCodigoSub]).catch(()=>({rows:[]}));
        if(cRowsSub.length){
          descontoPctSub = parseFloat(cRowsSub[0].desconto_pct)||null;
          const vp = authPayment.transaction_amount||null;
          if(descontoPctSub && vp) descontoValorSub = parseFloat((vp / (1 - descontoPctSub/100) * (descontoPctSub/100)).toFixed(2));
        }
      }
      const valorSubPago = authPayment.transaction_amount||null;

      // Cria linha de envio para este mês com pagamento confirmado
      await pool.query(
        `INSERT INTO envios (assinante_id, key, status, checklist, rastreio, status_pagamento, data_pagamento, valor_pago, frete_recebido, cupom_codigo, desconto_valor, desconto_pct)
         VALUES ($1,$2,'pendente','{}','','pago',$3,$4,$5,$6,$7,$8)
         ON CONFLICT (assinante_id, key) DO UPDATE SET
           status_pagamento='pago', data_pagamento=$3,
           valor_pago=COALESCE($4, envios.valor_pago),
           frete_recebido=COALESCE($5, envios.frete_recebido),
           cupom_codigo=COALESCE($6, envios.cupom_codigo),
           desconto_valor=COALESCE($7, envios.desconto_valor),
           desconto_pct=COALESCE($8, envios.desconto_pct)`,
        [assinante.id, envioKey, hoje, valorSubPago, freteRecebidoSub, cupomCodigoSub, descontoValorSub, descontoPctSub]
      );

      // Atualiza status do assinante para ativo se não estiver
      await pool.query(
        'UPDATE assinantes SET status=\'ativo\', inativo=FALSE, atualizado_em=NOW() WHERE id=$1',
        [assinante.id]
      );
    }

  } catch (err) { console.error('Webhook MP erro:', err); }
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
  const { plano, adultos, criancas, pequeninos, cupom, desconto_pct, extras, precoBase, frete, total, urlRetorno, payerEmail, assinante_id } = req.body;
  const mpToken = process.env.MP_ACCESS_TOKEN;
  if (!mpToken) return res.status(400).json({ error: 'MP não configurado' });

  const NOMES = { experiencia: 'Box Experiência Faz&Conta', mensal: 'Box Mensal Faz&Conta', anual: 'Box Anual Faz&Conta', influencer: 'Box Influencer Faz&Conta' };
  const FREQ = { mensal: { freq: 1, tipo: 'months' }, anual: { freq: 12, tipo: 'months' }, influencer: { freq: 1, tipo: 'months' } };
  const nome = NOMES[plano] || 'Box Faz&Conta';
  const valorFinal = Math.round(total * 100) / 100;
  const baseUrl = urlRetorno || 'https://fazeconta-sistema-production.up.railway.app';
  const formularioUrl = baseUrl + '/formulario?plano=' + plano + '&adultos=' + adultos + '&criancas=' + criancas + '&pequeninos=' + pequeninos + '&extras=' + extras + '&base=' + precoBase + '&frete=' + frete + '&total=' + valorFinal + (cupom ? '&cupom=' + cupom : '') + (assinante_id ? '&aid=' + assinante_id : '');
  const extRef = (plano === 'experiencia' ? 'exp' : plano) + '_' + Date.now() + (assinante_id ? '_' + assinante_id : '');

  try {
    if (plano === 'experiencia') {
      const body = {
        items: [{ title: nome, quantity: 1, currency_id: 'BRL', unit_price: valorFinal }],
        back_urls: {
          success: formularioUrl + '&status=approved',
          failure: baseUrl + '/carrinho?erro=1',
          pending: formularioUrl + '&status=pending'
        },
        auto_return: 'approved',
        statement_descriptor: 'FAZ&CONTA',
        external_reference: extRef,
        payer: payerEmail ? { email: payerEmail } : undefined,
      };
      const r = await fetch('https://api.mercadopago.com/checkout/preferences', {
        method: 'POST',
        headers: { 'Authorization': 'Bearer ' + mpToken, 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = await r.json();
      if (!r.ok) return res.status(400).json({ error: data.message || 'Erro MP', detail: data });

      // Salva mp_payment_id no assinante para o webhook encontrar
      if (assinante_id) {
        await pool.query('UPDATE assinantes SET mp_payment_id=$1 WHERE id=$2', [data.id, assinante_id]);
      }
      res.json({ url: data.init_point, id: data.id });

    } else {
      const freq = FREQ[plano] || FREQ.mensal;
      const descricaoExtras = extras > 0 ? ` (+${extras} membro${extras > 1 ? 's' : ''} extra${extras > 1 ? 's' : ''})` : '';
      const descricaoCupom = cupom ? ` [Cupom: ${cupom} -${desconto_pct}%]` : '';
      const body = {
        reason: nome + descricaoExtras + descricaoCupom,
        external_reference: extRef,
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

      // Salva subscription_id no assinante
      if (assinante_id) {
        await pool.query('UPDATE assinantes SET mp_subscription_id=$1 WHERE id=$2', [data.id, assinante_id]);
      }
      res.json({ url: data.init_point, id: data.id });
    }
  } catch (err) {
    console.error('Erro MP checkout:', err);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/precos — retorna preços dos planos
router.get('/precos', async (req, res) => {
  try {
    const { rows } = await pool.query(
      "SELECT chave, valor FROM configuracoes WHERE chave IN ('preco_exp','preco_men','preco_anu','preco_inf','frete_men','frete_anu','frete_exp')"
    );
    const map = {};
    rows.forEach(r => { map[r.chave] = parseFloat(r.valor) || 0; });
    // Defaults se não existirem
    const defaults = { preco_exp: 199.80, preco_men: 169.00, preco_anu: 149.00, preco_inf: 169.00, frete_men: 8.00, frete_anu: 0, frete_exp: 0 };
    Object.entries(defaults).forEach(([k,v]) => { if(map[k] === undefined) map[k] = v; });
    res.json(map);
  } catch(err) { res.status(500).json({ error: err.message }); }
});

// PUT /api/precos — salva preços dos planos
router.put('/precos', async (req, res) => {
  try {
    const campos = ['preco_exp','preco_men','preco_anu','preco_inf','frete_men','frete_anu','frete_exp'];
    for(const campo of campos) {
      if(req.body[campo] !== undefined) {
        await pool.query(
          "INSERT INTO configuracoes (chave, valor, atualizado_em) VALUES ($1,$2,NOW()) ON CONFLICT (chave) DO UPDATE SET valor=EXCLUDED.valor, atualizado_em=NOW()",
          [campo, String(req.body[campo])]
        );
      }
    }
    res.json({ ok: true });
  } catch(err) { res.status(500).json({ error: err.message }); }
});

// GET /api/financeiro — dados para dashboard financeiro
router.get('/financeiro', async (req, res) => {
  try {
    // Histórico mês a mês — todos os campos financeiros
    const { rows: historicoMes } = await pool.query(`
      SELECT
        substring(e.key, 1, 7) as mes,
        COUNT(*) as total_envios,
        COUNT(DISTINCT e.assinante_id) as assinantes_pagantes,
        COALESCE(SUM(e.valor_pago), 0) as receita_liquida_mp,
        COALESCE(SUM(e.frete_recebido), 0) as frete_recebido,
        COALESCE(SUM(e.frete_pago), 0) as frete_pago,
        COALESCE(SUM(e.desconto_valor), 0) as descontos,
        COALESCE(SUM(e.valor_pago + COALESCE(e.desconto_valor,0)), 0) as receita_bruta
      FROM envios e
      WHERE e.status_pagamento = 'pago'
        AND e.key >= to_char(NOW() - INTERVAL '13 months', 'YYYY-MM')
      GROUP BY mes ORDER BY mes DESC
    `);

    // Comissões por mês (afiliados/embaixadores)
    const { rows: comissoesMes } = await pool.query(`
      SELECT
        substring(e.key, 1, 7) as mes,
        SUM(
          CASE
            WHEN c.tipo_comissao = 'afiliado' THEN
              CASE WHEN (SELECT COUNT(*) FROM envios e2 WHERE e2.assinante_id = e.assinante_id AND e2.status_pagamento='pago' AND e2.key <= e.key) = 1
                THEN COALESCE(e.valor_pago,0) * 0.10 ELSE 0 END
            WHEN c.tipo_comissao = 'embaixador' THEN COALESCE(e.valor_pago,0) * 0.07
            WHEN c.tipo_comissao = 'custom' THEN COALESCE(e.valor_pago,0) * COALESCE(c.pct_comissao,0) / 100
            ELSE 0
          END
        ) as comissoes
      FROM envios e
      JOIN cupons c ON c.codigo = e.cupom_codigo
      WHERE e.status_pagamento = 'pago'
        AND e.key >= to_char(NOW() - INTERVAL '13 months', 'YYYY-MM')
      GROUP BY mes ORDER BY mes DESC
    `);

    // Assinantes ativos por plano
    const { rows: ativosPorPlano } = await pool.query(`
      SELECT plano, COUNT(*) as total
      FROM assinantes WHERE inativo = FALSE GROUP BY plano
    `);

    // Churn por mês
    const { rows: churnMes } = await pool.query(`
      SELECT to_char(atualizado_em, 'YYYY-MM') as mes, COUNT(*) as cancelamentos
      FROM assinantes
      WHERE inativo = TRUE AND atualizado_em >= NOW() - INTERVAL '6 months'
      GROUP BY mes ORDER BY mes DESC
    `);

    // Cupons usados por mês
    const { rows: cupomMes } = await pool.query(`
      SELECT
        to_char(cu.usado_em, 'YYYY-MM') as mes,
        c.codigo, c.tipo_comissao, c.nome_parceiro, COUNT(*) as usos
      FROM cupom_usos cu
      JOIN cupons c ON c.id = cu.cupom_id
      WHERE cu.usado_em >= NOW() - INTERVAL '6 months'
      GROUP BY mes, c.codigo, c.tipo_comissao, c.nome_parceiro
      ORDER BY mes DESC, usos DESC
    `);

    res.json({ historicoMes, comissoesMes, ativosPorPlano, churnMes, cupomMes });
  } catch(err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
