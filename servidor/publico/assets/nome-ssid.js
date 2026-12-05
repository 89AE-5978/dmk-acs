/* DMK ACS - padronização opcional do nome do Wi-Fi (SSID).
 * O mesmo arquivo roda no navegador (prévia do nome final) e no servidor (o que vai para o roteador),
 * para a prévia e o envio nunca divergirem. Sem dependências. */
'use strict';
(function (raiz, fabrica) {
  const api = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else raiz.DMKNomeSsid = api;
}(typeof self !== 'undefined' ? self : this, function () {
  const CAPITALIZACOES = {
    manter: 'Manter como digitado',
    maiusculo: 'TUDO MAIÚSCULO',
    minusculo: 'tudo minúsculo',
    primeira_maiuscula: 'Só a primeira letra maiúscula',
    primeira_minuscula: 'só a primeira letra minúscula',
  };
  const PADRAO = { ativo: false, prefixo: '', separador: '', capitalizacao: 'manter', capitalizarPrefixo: false };
  const LIMITE_BYTES = 32;

  /** Configuração limpa (o que vier a mais é ignorado). */
  function normalizarConfig(c) {
    c = c && typeof c === 'object' ? c : {};
    return {
      ativo: c.ativo === true,
      prefixo: String(c.prefixo ?? '').slice(0, 32),
      separador: String(c.separador ?? '').slice(0, 4),
      capitalizacao: Object.prototype.hasOwnProperty.call(CAPITALIZACOES, c.capitalizacao) ? c.capitalizacao : 'manter',
      capitalizarPrefixo: c.capitalizarPrefixo === true,
    };
  }

  // Primeira LETRA do texto (pula números, espaços e símbolos); as demais ficam como estão.
  function trocarPrimeiraLetra(texto, maiuscula) {
    const letras = Array.from(texto);
    for (let i = 0; i < letras.length; i++) {
      const c = letras[i];
      if (c.toLowerCase() !== c.toUpperCase()) {
        letras[i] = maiuscula ? c.toUpperCase() : c.toLowerCase();
        break;
      }
    }
    return letras.join('');
  }
  function capitalizar(texto, modo) {
    switch (modo) {
      case 'maiusculo': return texto.toUpperCase();
      case 'minusculo': return texto.toLowerCase();
      case 'primeira_maiuscula': return trocarPrimeiraLetra(texto, true);
      case 'primeira_minuscula': return trocarPrimeiraLetra(texto, false);
      default: return texto;
    }
  }

  /**
   * Nome final a partir do texto digitado. Desativada: o texto exatamente como digitado.
   * Ativada: prefixo + separador + nome, sem duplicar o prefixo quando o nome já começa com ele
   * (comparação sem diferenciar maiúsculas/minúsculas).
   */
  function montarNome(digitado, config) {
    const c = normalizarConfig(config);
    const texto = String(digitado ?? '');
    if (!c.ativo) return texto;
    const inicio = c.prefixo + c.separador;
    let nome = texto;
    if (inicio) {
      const semEspacos = nome.replace(/^\s+/, '');
      if (semEspacos.toLowerCase().startsWith(inicio.toLowerCase())) nome = semEspacos.slice(inicio.length);
    }
    if (c.capitalizarPrefixo) return capitalizar(inicio + nome, c.capitalizacao);
    return inicio + capitalizar(nome, c.capitalizacao);
  }

  const bytes = (s) => (typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(s).length : Buffer.byteLength(s, 'utf8'));

  /** Erro em português ou '' quando o nome serve como SSID (1 a 32 bytes em UTF-8, sem caracteres de controle). */
  function erroDoNome(nome) {
    const s = String(nome ?? '');
    if (!s.trim()) return 'Informe o nome do Wi-Fi.';
    if (/[\u0000-\u001F\u007F]/.test(s)) return 'O nome do Wi-Fi tem um caractere inválido (quebra de linha ou de controle).';
    const n = bytes(s);
    if (n > LIMITE_BYTES) return `O nome do Wi-Fi ficou com ${n} bytes; o limite é ${LIMITE_BYTES} (letras com acento e emojis ocupam mais de 1 byte).`;
    return '';
  }

  return { CAPITALIZACOES, PADRAO, LIMITE_BYTES, normalizarConfig, montarNome, erroDoNome, bytes };
}));
