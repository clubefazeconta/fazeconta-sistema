const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false
});

async function initDB() {
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS usuarios (
        id SERIAL PRIMARY KEY,
        nome TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        senha_hash TEXT NOT NULL,
        criado_em TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS session (
        sid TEXT PRIMARY KEY,
        sess JSON NOT NULL,
        expire TIMESTAMPTZ NOT NULL
      );
      CREATE INDEX IF NOT EXISTS session_expire_idx ON session(expire);

      CREATE TABLE IF NOT EXISTS assinantes (
        id SERIAL PRIMARY KEY,
        nome TEXT NOT NULL,
        whats TEXT,
        email TEXT,
        cpf TEXT,
        plano TEXT NOT NULL,
        inicio DATE,
        elastico TEXT,
        discos TEXT,
        endereco TEXT,
        inativo BOOLEAN DEFAULT FALSE,
        membros JSONB DEFAULT '[]',
        notas JSONB DEFAULT '[]',
        mp_subscription_id TEXT,
        mp_status TEXT DEFAULT 'nao_configurado',
        mp_proximo_pagamento DATE,
        criado_em TIMESTAMPTZ DEFAULT NOW(),
        atualizado_em TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS envios (
        id SERIAL PRIMARY KEY,
        assinante_id INTEGER REFERENCES assinantes(id) ON DELETE CASCADE,
        key TEXT NOT NULL,
        status TEXT DEFAULT 'pendente',
        checklist JSONB DEFAULT '{}',
        rastreio TEXT DEFAULT '',
        criado_em TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE(assinante_id, key)
      );

      CREATE TABLE IF NOT EXISTS configuracoes (
        chave TEXT PRIMARY KEY,
        valor JSONB NOT NULL,
        atualizado_em TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS cupons (
        id SERIAL PRIMARY KEY,
        codigo TEXT UNIQUE NOT NULL,
        desconto_pct INTEGER NOT NULL,
        ativo BOOLEAN DEFAULT TRUE,
        usos_limite INTEGER DEFAULT NULL,
        usos_atual INTEGER DEFAULT 0,
        validade DATE DEFAULT NULL,
        descricao TEXT DEFAULT '',
        criado_em TIMESTAMPTZ DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS cores (
        id SERIAL PRIMARY KEY,
        nome TEXT NOT NULL,
        hex TEXT NOT NULL,
        tipo TEXT NOT NULL DEFAULT 'ambos',
        ativo BOOLEAN DEFAULT TRUE,
        ordem INTEGER DEFAULT 0
      );

      ALTER TABLE assinantes ADD COLUMN IF NOT EXISTS mp_subscription_id TEXT;
      ALTER TABLE assinantes ADD COLUMN IF NOT EXISTS mp_status TEXT DEFAULT 'nao_configurado';
      ALTER TABLE assinantes ADD COLUMN IF NOT EXISTS mp_proximo_pagamento DATE;
      ALTER TABLE assinantes ADD COLUMN IF NOT EXISTS cep TEXT;
      ALTER TABLE assinantes ADD COLUMN IF NOT EXISTS rua TEXT;
      ALTER TABLE assinantes ADD COLUMN IF NOT EXISTS numero TEXT;
      ALTER TABLE assinantes ADD COLUMN IF NOT EXISTS complemento TEXT;
      ALTER TABLE assinantes ADD COLUMN IF NOT EXISTS bairro TEXT;
      ALTER TABLE assinantes ADD COLUMN IF NOT EXISTS cidade TEXT;
      ALTER TABLE assinantes ADD COLUMN IF NOT EXISTS uf TEXT;
      ALTER TABLE assinantes ADD COLUMN IF NOT EXISTS status TEXT DEFAULT 'lead';
      ALTER TABLE assinantes ADD COLUMN IF NOT EXISTS mp_payment_id TEXT;
      ALTER TABLE envios ADD COLUMN IF NOT EXISTS status_pagamento TEXT DEFAULT 'pendente';
      ALTER TABLE envios ADD COLUMN IF NOT EXISTS data_pagamento DATE;

      -- Histórico de usos de cupons
      CREATE TABLE IF NOT EXISTS cupom_usos (
        id SERIAL PRIMARY KEY,
        cupom_id INTEGER REFERENCES cupons(id) ON DELETE CASCADE,
        usado_em TIMESTAMPTZ DEFAULT NOW()
      );
    `);

    // Inserir cores padrão se tabela vazia
    const { rows: coresExist } = await client.query('SELECT COUNT(*) as c FROM cores');
    if (parseInt(coresExist[0].c) === 0) {
      const coresPadrao = [
        ['Rosa', '#F4A0B0', 1], ['Verde', '#7BC47A', 2],
        ['Azul', '#7AB0E0', 3], ['Amarelo', '#F0D060', 4],
        ['Lilás', '#C8A8E0', 5], ['Laranja', '#F0A060', 6],
        ['Vermelho', '#E07070', 7], ['Branco', '#F5F5F5', 8],
        ['Preto', '#333333', 9], ['Transparente', '#E8E8E8', 10],
        ['Nude', '#E8C8A8', 11], ['Turquesa', '#60C8C0', 12],
      ];
      for (const [nome, hex, ordem] of coresPadrao) {
        await client.query(
          'INSERT INTO cores (nome, hex, tipo, ordem) VALUES ($1,$2,$3,$4)',
          [nome, hex, 'ambos', ordem]
        );
      }
    }

    console.log('Banco de dados iniciado com sucesso');
  } finally {
    client.release();
  }
}

module.exports = { pool, initDB };
