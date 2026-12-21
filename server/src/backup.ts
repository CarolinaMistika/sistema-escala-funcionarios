import { existsSync, mkdirSync, readdirSync, unlinkSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { db, caminhoBanco } from './db.js';

const LIMITE_COPIAS = 30;

const diretorioServidor = path.dirname(fileURLToPath(import.meta.url));
const pastaLocalFallback = path.resolve(diretorioServidor, '..', 'backups');

/**
 * Procura uma pasta sincronizada com a nuvem no computador.
 * Ordem de preferência: variável de ambiente ESCALA_BACKUP_DIR,
 * OneDrive, Google Drive (Meu Drive). Se nada existir, usa a pasta
 * local backups/ dentro do projeto e avisa no console.
 */
function escolherPastaBackup(): { pasta: string; nuvem: boolean } {
  const manual = process.env.ESCALA_BACKUP_DIR;
  if (manual && existsSync(manual)) {
    return { pasta: manual, nuvem: true };
  }

  const home = os.homedir();
  const candidatos = [
    path.join(home, 'OneDrive'),
    path.join(home, 'Meu Drive'),
    path.join(home, 'Google Drive'),
    path.join(home, 'My Drive'),
  ];

  for (const candidato of candidatos) {
    if (existsSync(candidato)) {
      return { pasta: path.join(candidato, 'Backups Escala Funcionários'), nuvem: true };
    }
  }

  return { pasta: pastaLocalFallback, nuvem: false };
}

function dataHoje(): string {
  const agora = new Date();
  const ano = agora.getFullYear();
  const mes = String(agora.getMonth() + 1).padStart(2, '0');
  const dia = String(agora.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

/**
 * Faz a cópia diária do banco ao abrir o sistema.
 * Usa a API de backup do SQLite, segura mesmo com o banco em uso.
 * Mantém no máximo 30 cópias, descartando as mais antigas.
 */
export async function executarBackupDiario(): Promise<void> {
  try {
    const { pasta, nuvem } = escolherPastaBackup();
    mkdirSync(pasta, { recursive: true });

    const hoje = dataHoje();
    const existentes = readdirSync(pasta).filter((nome) => nome.startsWith('escala-') && nome.endsWith('.db'));

    if (existentes.some((nome) => nome.includes(hoje))) {
      console.log(`[backup] Cópia de hoje (${hoje}) já existe em: ${pasta}`);
      return;
    }

    const destino = path.join(pasta, `escala-${hoje}.db`);
    await db.backup(destino);

    // A cópia herda o modo WAL do banco original. Abrir e fechar a cópia
    // força o checkpoint, incorporando tudo ao arquivo principal; depois
    // os arquivos auxiliares podem ser removidos com segurança.
    const copia = new Database(destino);
    copia.pragma('wal_checkpoint(TRUNCATE)');
    copia.close();
    for (const sufixo of ['-wal', '-shm']) {
      const auxiliar = `${destino}${sufixo}`;
      if (existsSync(auxiliar)) unlinkSync(auxiliar);
    }

    console.log(`[backup] Cópia criada: ${destino}${nuvem ? ' (pasta de nuvem)' : ' (ATENÇÃO: pasta local — configure uma pasta de nuvem)'}`);

    const copias = readdirSync(pasta)
      .filter((nome) => nome.startsWith('escala-') && nome.endsWith('.db'))
      .sort();
    const excedente = copias.length - LIMITE_COPIAS;
    for (let i = 0; i < excedente; i++) {
      unlinkSync(path.join(pasta, copias[i]));
      console.log(`[backup] Cópia antiga descartada: ${copias[i]}`);
    }
  } catch (erro) {
    // Backup nunca pode impedir o sistema de abrir.
    console.error('[backup] Falha ao criar cópia de segurança:', erro);
  }
}

export { caminhoBanco };
