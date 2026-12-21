/**
 * Massa de dados de demonstração: 30 funcionários com ~30 dias de histórico.
 *
 * Roda com a API no ar ou parada (grava direto no banco):
 *   npx tsx server/scripts/massaDemo.ts
 *
 * É idempotente: se já existe funcionário cadastrado, não faz nada.
 * Reusa as funções do motor (projeção de escala e cobertura) para os dados
 * nascerem idênticos aos que o sistema criaria em uso real.
 */
import crypto from 'node:crypto';
import { executarMigracoes, db } from '../src/db.js';
import { projetarFuncionario, horizonteProjecao } from '../src/motor/geradorEscala.js';
import { atribuirCobertura } from '../src/motor/cobertura.js';
import { hoje, somarDias, minutosParaHhmm, hhmmParaMinutos } from '../src/motor/regrasTrabalhistas.js';

// ---------- aleatório determinístico (mesma massa em qualquer máquina) ----------
function mulberry32(semente: number) {
  return () => {
    semente |= 0;
    semente = (semente + 0x6d2b79f5) | 0;
    let t = Math.imul(semente ^ (semente >>> 15), 1 | semente);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const aleatorio = mulberry32(20261221);
const inteiro = (min: number, max: number) => min + Math.floor(aleatorio() * (max - min + 1));
const chance = (p: number) => aleatorio() < p;
const escolher = <T>(lista: T[]): T => lista[Math.floor(aleatorio() * lista.length)];

const HOJE = hoje();

// ---------- guarda de idempotência ----------
executarMigracoes();
const jaTem = (db.prepare('SELECT COUNT(*) AS n FROM funcionarios').get() as { n: number }).n;
if (jaTem > 0) {
  console.log(`Já existem ${jaTem} funcionários cadastrados — massa de dados não aplicada.`);
  process.exit(0);
}

const adminId = (db.prepare("SELECT id FROM usuarios WHERE papel = 'admin' ORDER BY id LIMIT 1").get() as { id: number } | undefined)?.id;
if (!adminId) {
  console.log('Nenhum usuário admin encontrado — rode o primeiro acesso antes.');
  process.exit(1);
}

const hashSenha = (senha: string) => {
  const sal = crypto.randomBytes(16).toString('hex');
  return `${sal}:${crypto.scryptSync(senha, sal, 64).toString('hex')}`;
};

// ---------- turnos ----------
const inserirTurno = db.prepare(
  'INSERT INTO turnos (nome, entrada, intervalo_inicio, intervalo_fim, saida, cor) VALUES (?, ?, ?, ?, ?, ?)',
);
const turnoManha = Number(inserirTurno.run('Manhã', '07:00', '11:00', '12:00', '15:00', '#1447e6').lastInsertRowid);
const turnoTarde = Number(inserirTurno.run('Tarde', '13:00', '17:00', '18:00', '21:00', '#7c3aed').lastInsertRowid);
const turnoComercial = Number(inserirTurno.run('Comercial', '08:00', '12:00', '13:00', '17:00', '#047857').lastInsertRowid);
const turnoNoite = Number(inserirTurno.run('Meio período noite', '19:00', null, null, '23:00', '#b45309').lastInsertRowid);

// ---------- padrões de escala ----------
const inserirPadrao = db.prepare('INSERT INTO padroes_escala (nome, ciclo_json, domingo_folga_n) VALUES (?, ?, ?)');
const ciclo = (dias: ({ t: number } | null)[]) => JSON.stringify(dias.map((d) => (d ? { tipo: 'turno', turnoId: d.t } : { tipo: 'folga' })));
// domingo_folga_n: a cada quantos domingos a folga cai no domingo (Lei 10.101/2000: mínimo 1 a cada 3).
// 6x1 → a cada 3 domingos (mínimo legal); 5x2 comercial → todo domingo já é folga.
const padrao6x1M = Number(inserirPadrao.run('6x1 Manhã', ciclo([{ t: turnoManha }, { t: turnoManha }, { t: turnoManha }, { t: turnoManha }, { t: turnoManha }, { t: turnoManha }, null]), 3).lastInsertRowid);
const padrao6x1T = Number(inserirPadrao.run('6x1 Tarde', ciclo([{ t: turnoTarde }, { t: turnoTarde }, { t: turnoTarde }, { t: turnoTarde }, { t: turnoTarde }, { t: turnoTarde }, null]), 3).lastInsertRowid);
const padrao5x2C = Number(inserirPadrao.run('5x2 Comercial', ciclo([{ t: turnoComercial }, { t: turnoComercial }, { t: turnoComercial }, { t: turnoComercial }, { t: turnoComercial }, null, null]), 1).lastInsertRowid);
const padrao6x1N = Number(inserirPadrao.run('6x1 Meio período', ciclo([{ t: turnoNoite }, { t: turnoNoite }, { t: turnoNoite }, { t: turnoNoite }, { t: turnoNoite }, { t: turnoNoite }, null]), 3).lastInsertRowid);

// ---------- feriados (datas fixas nacionais, ano atual e próximo) ----------
const inserirFeriado = db.prepare('INSERT OR IGNORE INTO feriados (data, nome, fecha, anual) VALUES (?, ?, 1, 1)');
const FIXOS: [string, string][] = [
  ['01-01', 'Confraternização Universal'],
  ['21-04', 'Tiradentes'],
  ['01-05', 'Dia do Trabalho'],
  ['07-09', 'Independência do Brasil'],
  ['12-10', 'Nossa Senhora Aparecida'],
  ['02-11', 'Finados'],
  ['15-11', 'Proclamação da República'],
  ['20-11', 'Dia da Consciência Negra'],
  ['25-12', 'Natal'],
];
const anoAtual = Number(HOJE.slice(0, 4));
for (const ano of [anoAtual, anoAtual + 1]) for (const [md, nome] of FIXOS) inserirFeriado.run(`${ano}-${md}`, nome);

// ---------- funcionários + usuários ----------
const NOMES = [
  'Ana Souza', 'Bruno Lima', 'Carla Mendes', 'Diego Rocha', 'Elisa Fernandes',
  'Fabio Santos', 'Gisele Almeida', 'Henrique Costa', 'Irene Barbosa', 'Joao Pereira',
  'Karla Nunes', 'Lucas Martins', 'Marina Ribeiro', 'Nicolas Cardoso', 'Olivia Gomes',
  'Paulo Araújo', 'Queila Monteiro', 'Rafael Teixeira', 'Sabrina Duarte', 'Tiago Freitas',
  'Ursula Vieira', 'Vitor Ramos', 'Wanda Castro', 'Xavier Nogueira', 'Yasmin Pinto',
  'Zeca Oliveira', 'Aline Correia', 'Beto Farias', 'Cintia Lopes', 'Daniel Moreira',
];
const CARGOS = ['Atendente', 'Caixa', 'Auxiliar', 'Estoquista', 'Vendedor(a)', 'Recepcionista', 'Repositor(a)'];
const ALOCACAO = [padrao6x1M, padrao6x1M, padrao6x1M, padrao6x1M, padrao6x1M, padrao6x1M, padrao6x1M, padrao6x1M, padrao6x1M, padrao6x1M,
  padrao6x1T, padrao6x1T, padrao6x1T, padrao6x1T, padrao6x1T, padrao6x1T, padrao6x1T, padrao6x1T,
  padrao5x2C, padrao5x2C, padrao5x2C, padrao5x2C, padrao5x2C, padrao5x2C, padrao5x2C, padrao5x2C,
  padrao6x1N, padrao6x1N, padrao6x1N, padrao6x1N];

const slug = (nome: string) =>
  nome.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z]+/g, '.').replace(/^\.|\.$/g, '');

const inserirFunc = db.prepare(
  "INSERT INTO funcionarios (nome, cargo, telefone, data_admissao, usuario_id) VALUES (?, ?, ?, ?, ?)",
);
const inserirUsuario = db.prepare(
  "INSERT INTO usuarios (nome, nome_usuario, senha_hash, papel, funcionario_id) VALUES (?, ?, ?, 'funcionario', ?)",
);
const vincularUsuario = db.prepare('UPDATE funcionarios SET usuario_id = ? WHERE id = ?');
const inserirVigencia = db.prepare(
  'INSERT INTO funcionario_escalas (funcionario_id, padrao_id, data_inicio) VALUES (?, ?, ?)',
);

const funcionarioIds: number[] = [];
const horizonte = horizonteProjecao();

NOMES.forEach((nome, i) => {
  const usuario = inserirUsuario.run(nome, slug(nome), hashSenha('senha1234'), null);
  const usuarioId = Number(usuario.lastInsertRowid);
  const admissao = somarDias(HOJE, -inteiro(60, 900));
  const func = inserirFunc.run(nome, escolher(CARGOS), `(11) 9${inteiro(6000, 9999)}-${inteiro(1000, 9999)}`, admissao, usuarioId);
  const funcionarioId = Number(func.lastInsertRowid);
  vincularUsuario.run(usuarioId, funcionarioId);
  db.prepare('UPDATE usuarios SET funcionario_id = ? WHERE id = ?').run(funcionarioId, usuarioId);
  // Âncoras escalonadas para as folgas não caírem todas no mesmo dia.
  const inicio = somarDias(HOJE, -inteiro(32, 46));
  inserirVigencia.run(funcionarioId, ALOCACAO[i], inicio);
  projetarFuncionario(funcionarioId, inicio, horizonte);
  funcionarioIds.push(funcionarioId);
});
console.log(`30 funcionários criados e escala projetada até ${horizonte}.`);

// ---------- histórico: faltas diretas + batidas de ponto ----------
const inserirPonto = db.prepare(
  "INSERT INTO pontos (funcionario_id, tipo, batido_em, lat, lng, precisao_m, origem) VALUES (?, ?, ?, ?, ?, ?, 'proprio')",
);
const inserirFalta = db.prepare(
  'INSERT OR IGNORE INTO faltas (funcionario_id, data, justificada, motivo, marcado_por) VALUES (?, ?, ?, ?, ?)',
);
const marcarDia = db.prepare("UPDATE escala_dias SET status = ?, ausencia_tipo = ?, atualizado_em = datetime('now','localtime') WHERE id = ?");

const LAT_BASE = -23.548;
const LNG_BASE = -46.639;
const MOTIVOS_FALTA = ['Problema familiar', 'Imprevisto de saúde', 'Problema com transporte', 'Compromisso pessoal', null];

const jitter = (hhmm: string, min: number, max: number) => minutosParaHhmm(hhmmParaMinutos(hhmm) + inteiro(min, max));
const ponto = (fid: number, tipo: string, data: string, hhmm: string) =>
  inserirPonto.run(fid, tipo, `${data} ${hhmm}:00`, LAT_BASE + (aleatorio() - 0.5) * 0.008, LNG_BASE + (aleatorio() - 0.5) * 0.008, inteiro(5, 80));

const diasTrabalhados = db
  .prepare(
    `SELECT e.id, e.funcionario_id, e.data, t.entrada, t.intervalo_inicio, t.intervalo_fim, t.saida
     FROM escala_dias e JOIN turnos t ON t.id = e.turno_id
     WHERE e.status = 'trabalha' AND e.data BETWEEN ? AND ?`,
  )
  .all(somarDias(HOJE, -30), somarDias(HOJE, -1)) as {
  id: number;
  funcionario_id: number;
  data: string;
  entrada: string;
  intervalo_inicio: string | null;
  intervalo_fim: string | null;
  saida: string;
}[];

let faltas = 0;
let batidas = 0;
for (const dia of diasTrabalhados) {
  if (chance(0.05)) {
    const justificada = chance(0.35) ? 1 : 0;
    inserirFalta.run(dia.funcionario_id, dia.data, justificada, justificada ? escolher(MOTIVOS_FALTA) : null, adminId);
    marcarDia.run('falta', null, dia.id);
    faltas++;
    continue;
  }
  const faltaUltima = chance(0.05);
  const faltaIntervalo = dia.intervalo_inicio && chance(0.03);
  ponto(dia.funcionario_id, 'entrada', dia.data, jitter(dia.entrada, -20, 25));
  batidas++;
  if (dia.intervalo_inicio && dia.intervalo_fim && !faltaIntervalo) {
    ponto(dia.funcionario_id, 'saida_almoco', dia.data, jitter(dia.intervalo_inicio, -10, 15));
    ponto(dia.funcionario_id, 'retorno_almoco', dia.data, jitter(dia.intervalo_fim, -5, 20));
    batidas += 2;
  }
  if (!faltaUltima) {
    ponto(dia.funcionario_id, 'saida', dia.data, jitter(dia.saida, -10, 30));
    batidas++;
  }
}
console.log(`${faltas} faltas diretas e ${batidas} batidas de ponto geradas.`);

// ---------- solicitações: aprovadas, recusadas e pendentes ----------
const inserirSolicitacao = db.prepare(
  `INSERT INTO solicitacoes (funcionario_id, tipo, data_inicio, data_fim, motivo, status, respondido_por, respondido_em, resposta_motivo, criado_em)
   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
);
const diaEscala = db.prepare("SELECT id, status, turno_id FROM escala_dias WHERE funcionario_id = ? AND data = ?");
const emFolga = db.prepare(
  "SELECT funcionario_id FROM escala_dias WHERE data = ? AND status = 'folga' AND funcionario_id != ?",
);

/** Replica a aprovação: falta justificada + dia vira sem_cobertura; tenta cobrir. */
const aprovarPassado = (fid: number, tipo: 'falta' | 'atestado' | 'ferias', de: string, ate: string, motivo: string, criadoEm: string) => {
  const r = inserirSolicitacao.run(fid, tipo, de, ate, motivo, 'aprovada', adminId, criadoEm, null, criadoEm);
  const solicitacaoId = Number(r.lastInsertRowid);
  if (tipo === 'ferias') {
    db.prepare("INSERT INTO ferias (funcionario_id, data_inicio, data_fim, origem, solicitacao_id) VALUES (?, ?, ?, 'solicitacao', ?)").run(fid, de, ate, solicitacaoId);
  }
  for (let data = de; data <= ate; data = somarDias(data, 1)) {
    if (tipo !== 'ferias') {
      inserirFalta.run(fid, data, 1, tipo === 'atestado' ? 'Atestado aprovado' : motivo, adminId);
    }
    const dia = diaEscala.get(fid, data) as { id: number; status: string } | undefined;
    if (!dia || dia.status !== 'trabalha') continue;
    marcarDia.run('sem_cobertura', tipo, dia.id);
    // Só tenta cobrir dias que já passaram ou é hoje — buracos futuros ficam
    // abertos de propósito, para a gestão resolver pela tela de Escala.
    if (data > HOJE) continue;
    const candidatos = (emFolga.all(data, fid) as { funcionario_id: number }[]).map((c) => c.funcionario_id);
    for (const substituto of candidatos) {
      try {
        atribuirCobertura(data, fid, substituto, adminId);
        break;
      } catch {
        continue;
      }
    }
  }
};

// Atestados e faltas avisadas aprovadas no passado (a maioria coberta).
aprovarPassado(funcionarioIds[2], 'atestado', somarDias(HOJE, -22), somarDias(HOJE, -20), 'Atestado médico de 3 dias', `${somarDias(HOJE, -24)} 09:12:00`);
aprovarPassado(funcionarioIds[5], 'falta', somarDias(HOJE, -15), somarDias(HOJE, -15), 'Falecimento de familiar', `${somarDias(HOJE, -16)} 08:40:00`);
aprovarPassado(funcionarioIds[11], 'atestado', somarDias(HOJE, -9), somarDias(HOJE, -8), 'Consulta e exames', `${somarDias(HOJE, -10)} 14:05:00`);
aprovarPassado(funcionarioIds[19], 'falta', somarDias(HOJE, -6), somarDias(HOJE, -6), 'Problema familiar', `${somarDias(HOJE, -7)} 07:55:00`);

// Uma aprovada para amanhã: buraco ativo para a gestão cobrir.
aprovarPassado(funcionarioIds[7], 'atestado', somarDias(HOJE, 1), somarDias(HOJE, 2), 'Cirurgia agendada', `${HOJE} 08:20:00`);

// Recusadas.
inserirSolicitacao.run(funcionarioIds[4], 'falta', somarDias(HOJE, -12), somarDias(HOJE, -12), 'Compromisso pessoal', 'recusada', adminId, `${somarDias(HOJE, -13)} 10:00:00`, 'Escala já está no limite de cobertura', `${somarDias(HOJE, -14)} 16:30:00`);
inserirSolicitacao.run(funcionarioIds[21], 'ferias', somarDias(HOJE, -5), somarDias(HOJE, 9), 'Viagem marcada', 'recusada', adminId, `${somarDias(HOJE, -8)} 11:15:00`, 'Período coincide com férias de outro colega do setor', `${somarDias(HOJE, -9)} 09:00:00`);

// Pendentes (futuras) — aparecem na tela de aprovações.
inserirSolicitacao.run(funcionarioIds[9], 'atestado', somarDias(HOJE, 4), somarDias(HOJE, 5), 'Exames agendados', 'pendente', null, null, null, `${HOJE} 07:45:00`);
inserirSolicitacao.run(funcionarioIds[14], 'ferias', somarDias(HOJE, 30), somarDias(HOJE, 44), 'Férias de 15 dias', 'pendente', null, null, null, `${somarDias(HOJE, -1)} 15:20:00`);
inserirSolicitacao.run(funcionarioIds[26], 'falta', somarDias(HOJE, 6), somarDias(HOJE, 6), 'Mudança de endereço', 'pendente', null, null, null, `${HOJE} 06:10:00`);

// ---------- férias passadas (cobertas) e férias em andamento (buracos vivos) ----------
db.prepare("INSERT INTO ferias (funcionario_id, data_inicio, data_fim, origem) VALUES (?, ?, ?, 'admin')").run(
  funcionarioIds[16], somarDias(HOJE, -28), somarDias(HOJE, -21),
);
for (let data = somarDias(HOJE, -28); data <= somarDias(HOJE, -21); data = somarDias(data, 1)) {
  const dia = diaEscala.get(funcionarioIds[16], data) as { id: number; status: string } | undefined;
  if (dia && dia.status === 'trabalha') marcarDia.run('ferias', null, dia.id);
}

aprovarPassado(funcionarioIds[24], 'ferias', somarDias(HOJE, -3), somarDias(HOJE, 11), 'Férias solicitadas', `${somarDias(HOJE, -30)} 10:00:00`);

console.log('Solicitações, férias e coberturas geradas.');

// ---------- notificações de contexto para a gestão ----------
const inserirNotificacao = db.prepare(
  'INSERT INTO notificacoes (usuario_id, tipo, titulo, texto, dados_json, lida, criado_em) VALUES (?, ?, ?, ?, ?, ?, ?)',
);
const gestao = db.prepare("SELECT id FROM usuarios WHERE papel IN ('admin','gerente') AND ativo = 1").all() as { id: number }[];
for (const g of gestao) {
  inserirNotificacao.run(g.id, 'aprovacao_pendente', 'Solicitações aguardando', 'Há 3 solicitações pendentes de aprovação.', null, 0, `${HOJE} 08:00:00`);
  inserirNotificacao.run(g.id, 'sem_cobertura', 'Escala com buracos', 'Ainda há dias sem cobertura nos próximos dias.', null, 0, `${HOJE} 08:01:00`);
}

// ---------- resumo ----------
const contagem = (tabela: string) => (db.prepare(`SELECT COUNT(*) AS n FROM ${tabela}`).get() as { n: number }).n;
const buracosFuturos = (db.prepare("SELECT COUNT(*) AS n FROM escala_dias WHERE status = 'sem_cobertura' AND data >= ?").get(HOJE) as { n: number }).n;
console.log('--- Resumo ---');
console.log(`funcionários: ${contagem('funcionarios')} | usuários: ${contagem('usuarios')} | dias de escala: ${contagem('escala_dias')}`);
console.log(`pontos: ${contagem('pontos')} | faltas: ${contagem('faltas')} | solicitações: ${contagem('solicitacoes')} | férias: ${contagem('ferias')}`);
console.log(`buracos futuros sem cobertura: ${buracosFuturos}`);
console.log('Login dos funcionários: <nome>.<sobrenome> (ex.: ana.souza) — senha senha1234');
