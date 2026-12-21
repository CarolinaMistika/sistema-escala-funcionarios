import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db.js';
import { exigirAdmin } from '../autenticacao.js';

export const rotasConfiguracoes = Router();

/** Dados da empresa (exibidos nas telas e no futuro recibo/relatórios). */
rotasConfiguracoes.get('/empresa', (_req, res) => {
  const linhas = db.prepare("SELECT chave, valor FROM configuracoes WHERE chave IN ('nome_empresa', 'telefone_empresa', 'endereco_empresa')").all() as {
    chave: string;
    valor: string;
  }[];
  const mapa = Object.fromEntries(linhas.map((l) => [l.chave, l.valor]));
  res.json({
    nome: mapa['nome_empresa'] ?? 'Escala de Funcionários',
    telefone: mapa['telefone_empresa'] ?? '',
    endereco: mapa['endereco_empresa'] ?? '',
  });
});

const esquemaEmpresa = z.object({
  nome: z.string().trim().min(1, 'Informe o nome da empresa.'),
  telefone: z.string().trim(),
  endereco: z.string().trim(),
});

rotasConfiguracoes.put('/empresa', exigirAdmin, (req, res) => {
  const dados = esquemaEmpresa.parse(req.body);
  const gravar = db.prepare('INSERT INTO configuracoes (chave, valor) VALUES (?, ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor');
  const atualizar = db.transaction(() => {
    gravar.run('nome_empresa', dados.nome);
    gravar.run('telefone_empresa', dados.telefone);
    gravar.run('endereco_empresa', dados.endereco);
  });
  atualizar();
  res.json(dados);
});

/** Cores do sistema por função (primaria, sucesso, perigo, aviso). Cor nula = padrão. */
const PAPEIS_COR = ['primaria', 'sucesso', 'perigo', 'aviso'] as const;
const corOpcional = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Cor inválida.').nullable();
const esquemaTema = z.object({
  cores: z.object({
    primaria: corOpcional,
    sucesso: corOpcional,
    perigo: corOpcional,
    aviso: corOpcional,
  }),
});

rotasConfiguracoes.get('/tema', (_req, res) => {
  const linha = db.prepare("SELECT valor FROM configuracoes WHERE chave = 'tema_cores'").get() as { valor: string } | undefined;
  const padrao = Object.fromEntries(PAPEIS_COR.map((p) => [p, null]));
  try {
    res.json({ cores: { ...padrao, ...(linha ? JSON.parse(linha.valor) : {}) } });
  } catch {
    res.json({ cores: padrao });
  }
});

rotasConfiguracoes.put('/tema', exigirAdmin, (req, res) => {
  const dados = esquemaTema.parse(req.body);
  db.prepare("INSERT INTO configuracoes (chave, valor) VALUES ('tema_cores', ?) ON CONFLICT(chave) DO UPDATE SET valor = excluded.valor").run(JSON.stringify(dados.cores));
  res.json(dados);
});
