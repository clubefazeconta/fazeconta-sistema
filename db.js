const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false
});

async function initDB() {
  const client = await pool.connect();
  try {
    await client.query(`
      -- Usuários do sistema
      CREATE TABLE IF NOT EXISTS usuarios (
        id SERIAL PRIMARY KEY,
        nome TEXT NOT NULL,
        email TEXT UNIQUE NOT NULL,
        senha_hash TEXT NOT NULL,
        criado_em TIMESTAMPTZ DEFAULT NOW()
      );

      -- Sessões (para manter login)
      CREATE TABLE IF NOT EXISTS session (
        sid TEXT PRIMARY KEY,
        sess JSON NOT NULL,
        expire TIMESTAMPTZ NOT NULL
      );
      CREATE INDEX IF NOT EXISTS session_expire_idx ON session(expire);

      -- Assinantes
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
        criado_em TIMESTAMPTZ DEFAULT NOW(),
        atualizado_em TIMESTAMPTZ DEFAULT NOW()
      );

      -- Envios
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

      -- Configurações gerais (jornada, checklists, config ME)
      CREATE TABLE IF NOT EXISTS configuracoes (
        chave TEXT PRIMARY KEY,
        valor JSONB NOT NULL,
        atualizado_em TIMESTAMPTZ DEFAULT NOW()
      );
    `);
    console.log('✅ Banco de dados iniciado com sucesso');
  } finally {
    client.release();
  }
}

module.exports = { pool, initDB };
