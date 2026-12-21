import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db.js';
import { exigirGerente } from '../autenticacao.js';
import { naoEncontrado } from '../erros.js';
import { reaplicarMarcadoresTodos, projetarTodos, horizonteProjecao } from '../motor/geradorEscala.js';
import { hoje } from '../motor/regrasTrabalhistas.js';

/**
 * Feriados: cada data pode ser "fecha" (ninguém trabalha — a escala vira
 * 'feriado') ou "trabalha" (dia normal com marcação). `anual = 1` repete
 * todo ano no mesmo dia/mês. Inclui importação dos feriados nacionais.
 */
export const rotasFeriados = Router();

const esquemaFeriado = z.object({
  data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use o formato AAAA-MM-DD.'),
  nome: z.string().trim().min(1, 'Informe o nome do feriado.'),
  fecha: z.boolean().default(true),
  anual: z.boolean().default(true),
});

interface FeriadoLinha {
  id: number;
  data: string;
  nome: string;
  fecha: number;
  anual: number;
  ativo: number;
}

function apresentar(f: FeriadoLinha) {
  return { id: f.id, data: f.data, nome: f.nome, fecha: f.fecha === 1, anual: f.anual === 1, ativo: f.ativo === 1 };
}

rotasFeriados.get('/', (req, res) => {
  const ano = req.query.ano ? String(req.query.ano) : null;
  const feriados = db
    .prepare(
      `SELECT * FROM feriados
       WHERE ativo = 1 ${ano ? "AND (data LIKE ? OR anual = 1)" : ''}
       ORDER BY data`,
    )
    .all(...(ano ? [`${ano}-%`] : [])) as FeriadoLinha[];
  res.json({ feriados: feriados.map(apresentar) });
});

rotasFeriados.post('/', exigirGerente, (req, res) => {
  const dados = esquemaFeriado.parse(req.body);
  const r = db
    .prepare('INSERT INTO feriados (data, nome, fecha, anual) VALUES (?, ?, ?, ?) ON CONFLICT (data, nome) DO UPDATE SET fecha = excluded.fecha, anual = excluded.anual, ativo = 1')
    .run(dados.data, dados.nome, dados.fecha ? 1 : 0, dados.anual ? 1 : 0);
  const id = Number(r.lastInsertRowid) || (db.prepare('SELECT id FROM feriados WHERE data = ? AND nome = ?').get(dados.data, dados.nome) as { id: number }).id;
  reaplicarMarcadoresTodos(hoje(), horizonteProjecao());
  projetarTodos();
  res.status(201).json({ ok: true, id });
});

rotasFeriados.post('/:id/alternar-fecha', exigirGerente, (req, res) => {
  const f = db.prepare('SELECT * FROM feriados WHERE id = ? AND ativo = 1').get(Number(req.params.id)) as FeriadoLinha | undefined;
  if (!f) throw naoEncontrado('Feriado não encontrado.');
  const novo = f.fecha === 1 ? 0 : 1;
  db.prepare('UPDATE feriados SET fecha = ? WHERE id = ?').run(novo, f.id);
  reaplicarMarcadoresTodos(hoje(), horizonteProjecao());
  projetarTodos();
  res.json({ fecha: novo === 1 });
});

rotasFeriados.post('/:id/desativar', exigirGerente, (req, res) => {
  const f = db.prepare('SELECT id FROM feriados WHERE id = ? AND ativo = 1').get(Number(req.params.id)) as { id: number } | undefined;
  if (!f) throw naoEncontrado('Feriado não encontrado.');
  db.prepare('UPDATE feriados SET ativo = 0 WHERE id = ?').run(f.id);
  reaplicarMarcadoresTodos(hoje(), horizonteProjecao());
  projetarTodos();
  res.json({ ok: true });
});

// ---------- feriados nacionais do Brasil ----------

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher). */
function pascoa(ano: number): Date {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(ano, mes - 1, dia));
}

function dataIso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function somarDiasData(d: Date, dias: number): Date {
  return new Date(d.getTime() + dias * 86400000);
}

export function feriadosNacionais(ano: number): { data: string; nome: string }[] {
  const p = pascoa(ano);
  return [
    { data: `${ano}-01-01`, nome: 'Confraternização Universal' },
    { data: `${ano}-04-21`, nome: 'Tiradentes' },
    { data: `${ano}-05-01`, nome: 'Dia do Trabalho' },
    { data: `${ano}-09-07`, nome: 'Independência do Brasil' },
    { data: `${ano}-10-12`, nome: 'Nossa Senhora Aparecida' },
    { data: `${ano}-11-02`, nome: 'Finados' },
    { data: `${ano}-11-15`, nome: 'Proclamação da República' },
    { data: `${ano}-11-20`, nome: 'Dia da Consciência Negra' },
    { data: `${ano}-12-25`, nome: 'Natal' },
    { data: dataIso(somarDiasData(p, -48)), nome: 'Carnaval (segunda-feira)' },
    { data: dataIso(somarDiasData(p, -47)), nome: 'Carnaval (terça-feira)' },
    { data: dataIso(somarDiasData(p, -2)), nome: 'Sexta-feira Santa' },
    { data: dataIso(somarDiasData(p, 60)), nome: 'Corpus Christi' },
  ];
}

/** Cadastra os feriados nacionais de um ano (sem repetir os já cadastrados). */
rotasFeriados.post('/importar-nacionais', exigirGerente, (req, res) => {
  const ano = z.number().int().min(2000).max(2100).parse(req.body?.ano ?? new Date().getFullYear());
  const inserir = db.prepare('INSERT OR IGNORE INTO feriados (data, nome, fecha, anual) VALUES (?, ?, 1, 1)');
  let criados = 0;
  const transacao = db.transaction(() => {
    for (const f of feriadosNacionais(ano)) {
      criados += Number(inserir.run(f.data, f.nome).changes);
    }
  });
  transacao();
  reaplicarMarcadoresTodos(hoje(), horizonteProjecao());
  projetarTodos();
  res.status(201).json({ importados: criados });
});
