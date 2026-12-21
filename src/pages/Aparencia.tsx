import { useEffect, useMemo, useState } from 'react';
import { BotaoOuvir } from '../components/acessibilidade/BotaoOuvir';
import { Button } from '../components/ui/Button';
import { Palette } from 'lucide-react';
import { CabecalhoPagina } from '../components/ui/CabecalhoPagina';
import type { VarianteBotao } from '../components/ui/Button';
import { api, FalhaApi } from '../services/api';
import { falar } from '../services/fala';
import { anunciar } from '../services/anuncios';
import {
  CONTRASTE_MINIMO,
  CORES_PADRAO,
  PAPEIS,
  ROTULOS_PAPEL,
  TEMA_VAZIO,
  aplicarTema,
  carregarTema,
  contrasteComBranco,
  salvarTema,
  validarTema,
} from '../services/tema';
import type { CoresTema, PapelCor } from '../services/tema';

interface RegraCor {
  papel: PapelCor | null;
  variante: VarianteBotao;
  nome: string;
  uso: string;
  exemplos: string;
}

const REGRAS: RegraCor[] = [
  { papel: 'primaria', variante: 'primario', nome: 'Principal', uso: 'Ação principal da tela e navegação.', exemplos: 'Cadastrar produto, Buscar, Nova venda, Ir para o pagamento' },
  { papel: 'sucesso', variante: 'sucesso', nome: 'Confirmar', uso: 'Confirmar, salvar e concluir.', exemplos: 'Salvar, Finalizar venda, Imprimir, Ativar' },
  { papel: 'aviso', variante: 'aviso', nome: 'Atenção', uso: 'Exige cuidado, mas não apaga nada.', exemplos: 'Vender sem estoque, Redefinir senha, Desbloquear' },
  { papel: 'perigo', variante: 'perigo', nome: 'Perigo', uso: 'Apaga, desativa ou reduz algo.', exemplos: 'Desativar, Remover, Diminuir estoque' },
  { papel: null, variante: 'secundario', nome: 'Neutro', uso: 'Voltar, cancelar e ações auxiliares. Cor fixa.', exemplos: 'Voltar, Cancelar, Editar, Próxima página' },
];

const DESCRICAO_PAPEL: Record<PapelCor, string> = {
  primaria: 'Menu lateral, botões principais e destaques.',
  sucesso: 'Botões de salvar, confirmar e concluir.',
  perigo: 'Botões de desativar, remover e reduzir.',
  aviso: 'Botões que pedem atenção.',
};

/** Painel (somente administrador) para trocar as cores do sistema por função. */
export default function Aparencia() {
  const [admin, setAdmin] = useState<boolean | null>(null);
  const [cores, setCores] = useState<CoresTema>(TEMA_VAZIO);
  const [salvando, setSalvando] = useState(false);
  const [erroServidor, setErroServidor] = useState('');

  useEffect(() => {
    api
      .get<{ usuario: { papel: string } }>('/api/auth/sessao')
      .then((r) => setAdmin(r.usuario.papel === 'admin'))
      .catch(() => setAdmin(false));
    carregarTema().then(setCores);
    // Ao sair sem salvar, volta para as cores gravadas.
    return () => {
      carregarTema();
    };
  }, []);

  const problema = useMemo(() => validarTema(cores), [cores]);

  const mudar = (novas: CoresTema) => {
    setCores(novas);
    setErroServidor('');
    // Prévia ao vivo: só aplica se as cores forem válidas.
    if (!validarTema(novas)) aplicarTema(novas);
  };

  const alterarPapel = (papel: PapelCor, valor: string | null) => mudar({ ...cores, [papel]: valor });

  const restaurarPadrao = () => {
    mudar(TEMA_VAZIO);
    aplicarTema(TEMA_VAZIO);
    falar('Cores padrão restauradas na prévia. Toque em salvar para manter.');
  };

  const salvar = async () => {
    setSalvando(true);
    setErroServidor('');
    try {
      await salvarTema(cores);
      falar('Cores salvas. Todo o sistema já usa as novas cores.');
      anunciar('Cores salvas.');
    } catch (e) {
      const mensagem = e instanceof FalhaApi ? e.erro.mensagem : 'Não foi possível salvar as cores.';
      setErroServidor(mensagem);
      falar(mensagem);
    } finally {
      setSalvando(false);
    }
  };

  if (admin === false) {
    return (
      <main className="px-4 py-6 lg:px-8">
        <div className="mx-auto max-w-3xl rounded-xl border-2 border-yellow-300 bg-yellow-50 p-6 text-center">
          <p className="text-xl font-bold text-yellow-900">Somente o administrador pode mudar as cores do sistema.</p>
        </div>
      </main>
    );
  }

  return (
    <main className="px-4 py-6 lg:px-8">
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        <CabecalhoPagina titulo="Cores do sistema" descricao="Cada cor tem uma função. Escolha as cores de cada uma." icone={Palette} resumo="Cores do sistema. Cada cor tem uma função: azul para ação principal, verde para confirmar e salvar, âmbar para atenção e vermelho para perigo. Escolha as cores de cada função e veja o resultado na hora. O sistema não aceita cores claras demais nem muito parecidas entre si. Toque em salvar para manter." />

        <section aria-label="Regras de cores" className="flex flex-col gap-3 rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
          <h2 className="text-2xl font-bold text-gray-800">Regras: o que cada cor significa</h2>
          <ul className="flex flex-col gap-3">
            {REGRAS.map((regra) => (
              <li key={regra.nome} className="flex flex-wrap items-center gap-4 rounded-lg border border-gray-200 p-3">
                <Button variante={regra.variante} className="min-w-36 px-4 py-2 text-base" tabIndex={-1} aria-hidden="true">
                  {regra.nome}
                </Button>
                <div className="min-w-48 flex-1">
                  <p className="text-lg font-semibold text-gray-800">{regra.uso}</p>
                  <p className="text-base text-gray-600">Ex.: {regra.exemplos}</p>
                </div>
                <BotaoOuvir texto={`Cor ${regra.nome}. ${regra.uso} Exemplos: ${regra.exemplos}.`} />
              </li>
            ))}
          </ul>
        </section>

        <section aria-label="Escolher as cores" className="flex flex-col gap-4 rounded-2xl border border-gray-200 bg-white p-6 shadow-sm">
          <h2 className="text-2xl font-bold text-gray-800">Escolher as cores</h2>

          {PAPEIS.map((papel) => {
            const valor = cores[papel] ?? CORES_PADRAO[papel];
            const contraste = contrasteComBranco(valor);
            const bom = contraste >= CONTRASTE_MINIMO;
            return (
              <div key={papel} className="flex flex-wrap items-center gap-4 rounded-lg border border-gray-200 p-3">
                <input
                  type="color"
                  value={valor}
                  onChange={(e) => alterarPapel(papel, e.target.value)}
                  onFocus={() => falar(`Escolher a cor ${ROTULOS_PAPEL[papel]}`)}
                  aria-label={`Cor ${ROTULOS_PAPEL[papel]}`}
                  className="h-14 w-20 cursor-pointer rounded-lg border-2 border-gray-300 bg-white p-1"
                />
                <div className="min-w-48 flex-1">
                  <p className="text-lg font-bold text-gray-800">
                    {ROTULOS_PAPEL[papel]}
                    <span className="ml-2 font-mono text-base font-normal text-gray-500">{valor.toUpperCase()}</span>
                  </p>
                  <p className="text-base text-gray-600">{DESCRICAO_PAPEL[papel]}</p>
                  <p className={`text-sm font-semibold ${bom ? 'text-green-800' : 'text-red-700'}`}>
                    Leitura do texto branco: {contraste.toFixed(1)}:1 {bom ? '— boa' : `— fraca (mínimo ${CONTRASTE_MINIMO}:1)`}
                  </p>
                </div>
                <Button variante="secundario" className="px-4 py-2 text-base" disabled={cores[papel] === null} onClick={() => alterarPapel(papel, null)}>
                  Padrão
                </Button>
              </div>
            );
          })}

          {(problema || erroServidor) && (
            <p role="alert" className="rounded-lg bg-red-50 px-4 py-3 text-lg font-semibold text-red-700">
              {problema ?? erroServidor}
            </p>
          )}
        </section>

        <div className="flex flex-wrap gap-3">
          <Button variante="sucesso" disabled={salvando || Boolean(problema)} onClick={salvar}>
            {salvando ? 'Salvando...' : 'Salvar cores'}
          </Button>
          <Button variante="secundario" onClick={restaurarPadrao}>
            Restaurar cores padrão
          </Button>
        </div>
      </div>
    </main>
  );
}
