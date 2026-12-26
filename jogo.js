/* ══════════════════════════════════════════════════════════
   CAÇA-SINAL — jogo escondido
   Um chip percorre o labirinto, coleta os pacotes de dados e foge
   das interferências. Cada fase tem um labirinto novo.

   Fica invisível até alguém digitar o código no campo de busca.
   Não lê nem altera preços, planos ou qualquer dado do site.

   Partes: 1. código · 2. labirinto · 3. regras · 4. desenho · 5. tela

   Trocar o código: rode `node jogo.js NOVOCODIGO` e cole o número
   em HASH_DO_CODIGO.
   ══════════════════════════════════════════════════════════ */
(() => {
  'use strict';

  /* ── 1. Código ── */
  const HASH_DO_CODIGO = 0x4dc113aa;

  /** Ignora maiúsculas, acentos, espaços e pontuação. */
  function normalizarCodigo(texto) {
    return String(texto).normalize('NFD').toUpperCase().replace(/[^A-Z0-9]/g, '');
  }

  /** FNV-1a de 32 bits: só evita deixar o código escrito no arquivo. Não é segurança. */
  function hashDoCodigo(texto) {
    let hash = 0x811c9dc5;
    for (const letra of normalizarCodigo(texto)) {
      hash = Math.imul(hash ^ letra.charCodeAt(0), 0x01000193) >>> 0;
    }
    return hash;
  }

  function codigoCorreto(texto) {
    return normalizarCodigo(texto).length > 0 && hashDoCodigo(texto) === HASH_DO_CODIGO;
  }

  /* ── 2. Labirinto (gerado, simétrico e sem becos sem saída) ── */
  const LARGURA = 15;
  const ALTURA = 19;
  const CENTRO = { x: 7, y: 9 };
  const INICIO = { x: 7, y: 17 };
  const ANTENAS = [[1, 1], [13, 1], [1, 17], [13, 17]];
  const DIRECOES = [{ dx: 1, dy: 0 }, { dx: -1, dy: 0 }, { dx: 0, dy: 1 }, { dx: 0, dy: -1 }];

  const daVolta = x => (x + LARGURA) % LARGURA;

  function gerarLabirinto(aleatorio = Math.random) {
    const grade = Array.from({ length: ALTURA }, () => new Array(LARGURA).fill(1));
    const abrir = (x, y) => { grade[y][x] = 0; grade[y][LARGURA - 1 - x] = 0; };
    const meio = (LARGURA - 1) / 2;

    // Busca em profundidade só na metade esquerda; a direita é espelhada
    const pilha = [[CENTRO.x, CENTRO.y]];
    abrir(CENTRO.x, CENTRO.y);
    while (pilha.length) {
      const [x, y] = pilha[pilha.length - 1];
      const vizinhos = DIRECOES
        .map(({ dx, dy }) => [x + dx * 2, y + dy * 2, x + dx, y + dy])
        .filter(([nx, ny]) => nx > 0 && nx <= meio && ny > 0 && ny < ALTURA - 1 && grade[ny][nx] === 1);
      if (!vizinhos.length) { pilha.pop(); continue; }
      const [nx, ny, px, py] = vizinhos[Math.floor(aleatorio() * vizinhos.length)];
      abrir(px, py);
      abrir(nx, ny);
      pilha.push([nx, ny]);
    }

    // Túnel lateral na linha do meio
    abrir(0, CENTRO.y);

    // Abre paredes nos becos e mais algumas ao acaso, para sempre haver rota de fuga
    for (let y = 1; y < ALTURA - 1; y += 2) {
      for (let x = 1; x <= meio; x += 2) {
        const fechadas = DIRECOES
          .map(({ dx, dy }) => [x + dx, y + dy])
          .filter(([px, py]) => px > 0 && px < LARGURA - 1 && py > 0 && py < ALTURA - 1 && grade[py][px] === 1);
        const saidas = DIRECOES.filter(({ dx, dy }) => grade[y + dy][daVolta(x + dx)] === 0).length;
        if (fechadas.length && (saidas < 2 || aleatorio() < 0.12)) {
          const [px, py] = fechadas[Math.floor(aleatorio() * fechadas.length)];
          abrir(px, py);
        }
      }
    }
    return grade;
  }

  /* ── 3. Regras (sem tela, para poder testar) ── */
  const VIDAS = 3;
  const PONTOS_VIDA_EXTRA = 5000;
  const INTERFERENCIAS = [
    { nome: 'Ruído',  cor: '#ff5470', estilo: 'cacar' },
    { nome: 'Eco',    cor: '#ffa63d', estilo: 'cercar' },
    { nome: 'Atraso', cor: '#c58bff', estilo: 'vagar' },
    { nome: 'Queda',  cor: '#4fe0b0', estilo: 'rondar' },
  ];

  class Jogo {
    constructor(aleatorio = Math.random) {
      this.aleatorio = aleatorio;
      this.estado = 'menu';          // menu · preparar · jogando · pausa · perdeu · venceu · fim
      this.novaPartida();
      this.estado = 'menu';
    }

    novaPartida() {
      this.pontos = 0;
      this.vidas = VIDAS;
      this.fase = 0;
      this.proximaVida = PONTOS_VIDA_EXTRA;
      this.eventos = [];
      this.proximaFase();
    }

    proximaFase() {
      this.fase += 1;
      this.grade = gerarLabirinto(this.aleatorio);
      this.itens = new Map();         // "x,y" → 'dado' | 'antena'
      for (let y = 1; y < ALTURA - 1; y++) {
        for (let x = 1; x < LARGURA - 1; x++) {
          const reservado = (x === INICIO.x && y === INICIO.y) || (x === CENTRO.x && y === CENTRO.y);
          if (this.grade[y][x] === 0 && !reservado) this.itens.set(`${x},${y}`, 'dado');
        }
      }
      ANTENAS.forEach(([x, y]) => this.itens.set(`${x},${y}`, 'antena'));
      this.totalItens = this.itens.size;
      this.brinde = null;
      this.brindeUsado = false;
      this.posicionar();
    }

    posicionar() {
      this.jogador = { ...INICIO, dx: 0, dy: 0, t: 0, olhar: { dx: 1, dy: 0 } };
      this.desejo = null;
      this.reforco = 0;
      this.combo = 0;
      const quantidade = this.fase < 3 ? 3 : 4;
      this.inimigos = INTERFERENCIAS.slice(0, quantidade)
        .map((tipo, i) => ({ ...tipo, ...CENTRO, dx: 0, dy: 0, t: 0, espera: 0.6 + i * 2.4, fraco: false }));
      this.estado = 'preparar';
      this.relogio = 1.4;
    }

    get velocidadeJogador() { return 6; }
    get velocidadeInimigo() { return Math.min(5.7, 4.1 + 0.22 * (this.fase - 1)); }
    get duracaoReforco() { return Math.max(3.5, 7 - 0.4 * (this.fase - 1)); }

    livre(x, y) { return y >= 0 && y < ALTURA && this.grade[y][daVolta(x)] === 0; }

    virar(dx, dy) { this.desejo = { dx, dy }; }

    alternarPausa() {
      if (this.estado === 'jogando' || this.estado === 'preparar') { this.antesDaPausa = this.estado; this.estado = 'pausa'; }
      else if (this.estado === 'pausa') this.estado = this.antesDaPausa;
    }

    pausar() { if (this.estado === 'jogando' || this.estado === 'preparar') this.alternarPausa(); }

    somar(valor, x, y) {
      this.pontos += valor;
      if (valor >= 100) this.eventos.push({ texto: `+${valor}`, x, y });
      if (this.pontos >= this.proximaVida) {
        this.proximaVida += PONTOS_VIDA_EXTRA;
        this.vidas += 1;
        this.eventos.push({ texto: '+1 vida', x: this.jogador.x, y: this.jogador.y - 1 });
      }
    }

    /** Avança uma peça pelo labirinto; aoChegar decide a direção em cada casa. */
    mover(peca, distancia, aoChegar) {
      let resta = distancia;
      while (resta > 1e-9) {
        if (peca.t === 0) {
          aoChegar(peca);
          if (!peca.dx && !peca.dy) return;
        }
        const falta = 1 - peca.t;
        if (resta < falta) { peca.t += resta; return; }
        resta -= falta;
        peca.x = daVolta(peca.x + peca.dx);
        peca.y += peca.dy;
        peca.t = 0;
      }
    }

    decidirJogador(p) {
      this.coletar(p.x, p.y);
      if (this.desejo && this.livre(p.x + this.desejo.dx, p.y + this.desejo.dy)) {
        p.dx = this.desejo.dx;
        p.dy = this.desejo.dy;
      } else if (!this.livre(p.x + p.dx, p.y + p.dy)) {
        p.dx = 0;
        p.dy = 0;
      }
      if (p.dx || p.dy) p.olhar = { dx: p.dx, dy: p.dy };
    }

    /** Meia-volta imediata, sem esperar a próxima casa. */
    inverterSePreciso() {
      const p = this.jogador;
      if (!this.desejo || p.t === 0 || this.desejo.dx !== -p.dx || this.desejo.dy !== -p.dy) return;
      p.x = daVolta(p.x + p.dx);
      p.y += p.dy;
      p.t = 1 - p.t;
      p.dx = this.desejo.dx;
      p.dy = this.desejo.dy;
      p.olhar = { dx: p.dx, dy: p.dy };
    }

    coletar(x, y) {
      const chave = `${x},${y}`;
      const item = this.itens.get(chave);
      if (item) {
        this.itens.delete(chave);
        this.somar(item === 'antena' ? 50 : 10, x, y);
        if (item === 'antena') {
          this.reforco = this.duracaoReforco;
          this.combo = 0;
          this.inimigos.forEach(inimigo => { if (inimigo.espera <= 0) inimigo.fraco = true; });
        }
        if (!this.brindeUsado && this.itens.size < this.totalItens * 0.55) {
          this.brindeUsado = true;
          this.brinde = { ...CENTRO, tempo: 9 };
        }
      }
      if (this.brinde && this.brinde.x === x && this.brinde.y === y) {
        this.brinde = null;
        this.somar(300 * this.fase, x, y);
      }
    }

    /** Distância de cada casa até o alvo, andando pelos corredores. */
    distancias(alvoX, alvoY) {
      const mapa = Array.from({ length: ALTURA }, () => new Array(LARGURA).fill(Infinity));
      const fila = [[alvoX, alvoY]];
      mapa[alvoY][alvoX] = 0;
      for (let i = 0; i < fila.length; i++) {
        const [x, y] = fila[i];
        for (const { dx, dy } of DIRECOES) {
          const nx = daVolta(x + dx);
          const ny = y + dy;
          if (this.livre(nx, ny) && mapa[ny][nx] === Infinity) {
            mapa[ny][nx] = mapa[y][x] + 1;
            fila.push([nx, ny]);
          }
        }
      }
      return mapa;
    }

    decidirInimigo(inimigo) {
      const abertas = DIRECOES.filter(({ dx, dy }) => this.livre(inimigo.x + dx, inimigo.y + dy));
      const semVoltar = abertas.filter(({ dx, dy }) => dx !== -inimigo.dx || dy !== -inimigo.dy);
      const opcoes = semVoltar.length ? semVoltar : abertas;
      const { jogador } = this;
      let alvo = { x: jogador.x, y: jogador.y };
      let distraido = Math.max(0.05, 0.28 - 0.04 * this.fase);

      if (inimigo.estilo === 'cercar') {
        // Mira algumas casas à frente do jogador
        for (let i = 0; i < 4 && this.livre(alvo.x + jogador.olhar.dx, alvo.y + jogador.olhar.dy); i++) {
          alvo = { x: daVolta(alvo.x + jogador.olhar.dx), y: alvo.y + jogador.olhar.dy };
        }
      } else if (inimigo.estilo === 'vagar') {
        distraido = 0.6;
      }

      const mapa = this.distancias(alvo.x, alvo.y);
      if (inimigo.estilo === 'rondar' && mapa[inimigo.y][inimigo.x] > 7) distraido = 0.8;

      let escolha = opcoes[Math.floor(this.aleatorio() * opcoes.length)];
      if (inimigo.fraco || this.aleatorio() >= distraido) {
        const sinal = inimigo.fraco ? -1 : 1;
        const custo = ({ dx, dy }) => sinal * mapa[inimigo.y + dy][daVolta(inimigo.x + dx)];
        escolha = opcoes.reduce((melhor, opcao) => (custo(opcao) < custo(melhor) ? opcao : melhor));
      }
      inimigo.dx = escolha.dx;
      inimigo.dy = escolha.dy;
    }

    atualizar(dt) {
      if (this.estado === 'preparar' || this.estado === 'perdeu' || this.estado === 'venceu') {
        this.relogio -= dt;
        if (this.relogio > 0) return;
        if (this.estado === 'preparar') this.estado = 'jogando';
        else if (this.estado === 'venceu') this.proximaFase();
        else if (this.vidas > 0) this.posicionar();
        else this.estado = 'fim';
        return;
      }
      if (this.estado !== 'jogando') return;

      this.inverterSePreciso();
      this.mover(this.jogador, this.velocidadeJogador * dt, p => this.decidirJogador(p));

      if (this.reforco > 0) {
        this.reforco -= dt;
        if (this.reforco <= 0) this.inimigos.forEach(inimigo => { inimigo.fraco = false; });
      }
      if (this.brinde) {
        this.brinde.tempo -= dt;
        if (this.brinde.tempo <= 0) this.brinde = null;
      }

      for (const inimigo of this.inimigos) {
        if (inimigo.espera > 0) { inimigo.espera -= dt; continue; }
        const velocidade = this.velocidadeInimigo * (inimigo.fraco ? 0.55 : 1);
        this.mover(inimigo, velocidade * dt, peca => this.decidirInimigo(peca));
        this.verificarContato(inimigo);
        if (this.estado !== 'jogando') return;
      }

      if (this.itens.size === 0) {
        this.estado = 'venceu';
        this.relogio = 1.5;
      }
    }

    verificarContato(inimigo) {
      const p = this.jogador;
      const distancia = Math.hypot(
        (p.x + p.dx * p.t) - (inimigo.x + inimigo.dx * inimigo.t),
        (p.y + p.dy * p.t) - (inimigo.y + inimigo.dy * inimigo.t),
      );
      if (distancia > 0.62) return;
      if (inimigo.fraco) {
        this.combo += 1;
        this.somar(150 * this.combo, inimigo.x, inimigo.y);
        Object.assign(inimigo, CENTRO, { dx: 0, dy: 0, t: 0, espera: 3, fraco: false });
        return;
      }
      this.vidas -= 1;
      this.estado = 'perdeu';
      this.relogio = 1.1;
    }
  }

  // Fora do navegador (testes e `node jogo.js CODIGO`)
  if (typeof document === 'undefined') {
    module.exports = { Jogo, gerarLabirinto, codigoCorreto, hashDoCodigo, LARGURA, ALTURA, INICIO, CENTRO, ANTENAS };
    if (require.main === module) console.log(`0x${hashDoCodigo(process.argv[2] || '').toString(16).padStart(8, '0')}`);
    return;
  }

  /* ── 4. Desenho ── */
  const CORES = { fundo: '#071230', dado: '#ffd98a', antena: '#7ee2ff', chip: '#f6f9ff', ouro: '#f2bd4b' };
  const TRILHAS = [['#0f4a55', '#23c4b4'], ['#3b2a78', '#9a7bff'], ['#5a2550', '#f27bb8'], ['#4d3a17', '#e0a844']];   // [borda, fio] por fase
  const poucoMovimento = window.matchMedia?.('(prefers-reduced-motion: reduce)');

  class Desenho {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.fundo = document.createElement('canvas');
      this.textos = [];
      this.casa = 0;
    }

    ajustar(larguraCss, alturaCss) {
      const casa = Math.max(8, Math.floor(Math.min(larguraCss / LARGURA, alturaCss / ALTURA) * 4) / 4);
      const escala = Math.min(3, window.devicePixelRatio || 1);
      if (casa === this.casa && escala === this.escala) return;
      this.casa = casa;
      this.escala = escala;
      this.canvas.width = Math.round(casa * LARGURA * escala);
      this.canvas.height = Math.round(casa * ALTURA * escala);
      this.canvas.style.width = `${casa * LARGURA}px`;
      this.canvas.style.height = `${casa * ALTURA}px`;
      this.gradeDesenhada = null;
    }

    /** Paredes como trilhas de uma placa de circuito; desenhadas uma vez por fase. */
    desenharFundo({ grade, fase }) {
      if (this.gradeDesenhada === grade) return;
      this.gradeDesenhada = grade;
      this.fundo.width = this.canvas.width;
      this.fundo.height = this.canvas.height;
      const c = this.fundo.getContext('2d');
      const u = this.canvas.width / LARGURA;
      c.scale(u, u);
      c.fillStyle = CORES.fundo;
      c.fillRect(0, 0, LARGURA, ALTURA);
      c.lineCap = 'round';
      const parede = (x, y) => x >= 0 && x < LARGURA && y >= 0 && y < ALTURA && grade[y][x] === 1;
      const [borda, fio] = TRILHAS[(fase - 1) % TRILHAS.length];
      for (const [cor, espessura] of [[borda, 0.5], [fio, 0.14]]) {
        c.strokeStyle = cor;
        c.lineWidth = espessura;
        c.beginPath();
        for (let y = 0; y < ALTURA; y++) {
          for (let x = 0; x < LARGURA; x++) {
            if (!parede(x, y)) continue;
            c.moveTo(x + 0.5, y + 0.5);
            c.lineTo(x + 0.5, y + 0.5);
            if (parede(x + 1, y)) { c.moveTo(x + 0.5, y + 0.5); c.lineTo(x + 1.5, y + 0.5); }
            if (parede(x, y + 1)) { c.moveTo(x + 0.5, y + 0.5); c.lineTo(x + 0.5, y + 1.5); }
          }
        }
        c.stroke();
      }
    }

    quadro(jogo, tempo) {
      if (!this.casa) return;
      const { ctx: c } = this;
      const calmo = Boolean(poucoMovimento?.matches);
      this.desenharFundo(jogo);
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.drawImage(this.fundo, 0, 0);
      const u = this.canvas.width / LARGURA;
      c.scale(u, u);

      for (const [chave, tipo] of jogo.itens) {
        const [x, y] = chave.split(',').map(Number);
        if (tipo === 'dado') this.dado(c, x + 0.5, y + 0.5);
        else this.antena(c, x + 0.5, y + 0.5, calmo ? 0.5 : (tempo * 0.9) % 1);
      }
      if (jogo.brinde) this.brinde(c, jogo.brinde.x + 0.5, jogo.brinde.y + 0.5);

      if (jogo.estado !== 'perdeu') {
        for (const inimigo of jogo.inimigos) {
          this.naBorda(inimigo, (x, y) => this.interferencia(c, x, y, inimigo, jogo, tempo, calmo));
        }
      }
      const encolher = jogo.estado === 'perdeu' ? Math.max(0, jogo.relogio / 1.1) : 1;
      this.naBorda(jogo.jogador, (x, y) => this.chip(c, x, y, jogo, encolher));

      this.flutuantes(c, jogo, tempo);
    }

    /** Desenha dos dois lados quando a peça atravessa o túnel. */
    naBorda(peca, desenhar) {
      const x = peca.x + peca.dx * peca.t + 0.5;
      const y = peca.y + peca.dy * peca.t + 0.5;
      desenhar(x, y);
      if (x < 1) desenhar(x + LARGURA, y);
      if (x > LARGURA - 1) desenhar(x - LARGURA, y);
    }

    dado(c, x, y) {
      c.fillStyle = CORES.dado;
      c.fillRect(x - 0.085, y - 0.085, 0.17, 0.17);
    }

    antena(c, x, y, onda) {
      c.strokeStyle = CORES.antena;
      c.fillStyle = CORES.antena;
      c.lineWidth = 0.08;
      c.beginPath();
      c.moveTo(x, y - 0.08);
      c.lineTo(x - 0.17, y + 0.36);
      c.moveTo(x, y - 0.08);
      c.lineTo(x + 0.17, y + 0.36);
      c.stroke();
      c.beginPath();
      c.arc(x, y - 0.1, 0.09, 0, Math.PI * 2);
      c.fill();
      [0.22, 0.36].forEach((raio, i) => {
        c.globalAlpha = 0.45 + 0.55 * Math.abs(Math.sin(Math.PI * (onda - i * 0.25)));
        c.beginPath();
        c.arc(x, y - 0.1, raio, -0.75, 0.75);
        c.moveTo(x + Math.cos(Math.PI - 0.75) * raio, y - 0.1 + Math.sin(Math.PI - 0.75) * raio);
        c.arc(x, y - 0.1, raio, Math.PI - 0.75, Math.PI + 0.75);
        c.stroke();
      });
      c.globalAlpha = 1;
    }

    brinde(c, x, y) {
      c.fillStyle = '#ff5470';
      c.fillRect(x - 0.32, y - 0.12, 0.64, 0.46);
      c.fillRect(x - 0.37, y - 0.25, 0.74, 0.18);
      c.fillStyle = CORES.dado;
      c.fillRect(x - 0.06, y - 0.25, 0.12, 0.59);
      c.strokeStyle = CORES.dado;
      c.lineWidth = 0.07;
      c.beginPath();
      c.ellipse(x - 0.13, y - 0.34, 0.13, 0.08, 0.5, 0, Math.PI * 2);
      c.moveTo(x + 0.26, y - 0.34);
      c.ellipse(x + 0.13, y - 0.34, 0.13, 0.08, -0.5, 0, Math.PI * 2);
      c.stroke();
    }

    /** O jogador: um chip de celular com o canto cortado. */
    chip(c, x, y, jogo, tamanho) {
      if (tamanho <= 0) return;
      const { olhar } = jogo.jogador;
      c.save();
      c.translate(x, y);
      c.scale(tamanho, tamanho);
      if (jogo.reforco > 0) {
        c.strokeStyle = CORES.antena;
        c.lineWidth = 0.07;
        c.beginPath();
        c.arc(0, 0, 0.55, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (jogo.reforco / jogo.duracaoReforco));
        c.stroke();
      }
      c.fillStyle = CORES.chip;
      c.beginPath();
      c.moveTo(-0.3, -0.38);
      c.lineTo(0.12, -0.38);
      c.lineTo(0.32, -0.18);
      c.lineTo(0.32, 0.38);
      c.lineTo(-0.3, 0.38);
      c.closePath();
      c.fill();
      c.fillStyle = CORES.ouro;
      c.fillRect(-0.19, 0.06, 0.4, 0.24);
      c.strokeStyle = '#9a6b12';
      c.lineWidth = 0.035;
      c.beginPath();
      c.moveTo(-0.19, 0.18);
      c.lineTo(0.21, 0.18);
      c.moveTo(0.01, 0.06);
      c.lineTo(0.01, 0.3);
      c.stroke();
      c.fillStyle = '#0a1f4f';
      [-0.11, 0.12].forEach(px => {
        c.beginPath();
        c.arc(px + olhar.dx * 0.05, -0.11 + olhar.dy * 0.05, 0.065, 0, Math.PI * 2);
        c.fill();
      });
      c.restore();
    }

    /** As interferências: faíscas de estática com pontas irregulares. */
    interferencia(c, x, y, inimigo, jogo, tempo, calmo) {
      const acabando = jogo.reforco < 1.6 && Math.floor(jogo.reforco * 5) % 2 === 0;
      const fraco = inimigo.fraco;
      c.save();
      c.translate(x, y);
      if (inimigo.espera > 0) c.globalAlpha = 0.4;
      const passo = calmo ? 0 : Math.floor(tempo * 9);
      const pontas = 9;
      c.beginPath();
      for (let i = 0; i < pontas * 2; i++) {
        const angulo = (Math.PI * i) / pontas;
        const tremor = 0.05 * Math.sin(i * 12.9 + passo * 2.1 + inimigo.nome.length);
        const raio = (i % 2 ? 0.27 : 0.43) + tremor;
        c.lineTo(Math.cos(angulo) * raio, Math.sin(angulo) * raio);
      }
      c.closePath();
      c.fillStyle = fraco ? (acabando ? '#dfe9ff' : '#3c5aa8') : inimigo.cor;
      c.fill();
      c.strokeStyle = fraco && !acabando ? '#dfe9ff' : '#1a0d24';
      c.fillStyle = c.strokeStyle;
      c.lineWidth = 0.055;
      c.beginPath();
      if (fraco) {
        [-0.11, 0.11].forEach(px => {
          c.moveTo(px - 0.05, -0.12);
          c.lineTo(px + 0.05, -0.02);
          c.moveTo(px + 0.05, -0.12);
          c.lineTo(px - 0.05, -0.02);
        });
      } else {
        // Sobrancelhas inclinadas: dá para reconhecer sem depender da cor
        c.moveTo(-0.18, -0.15);
        c.lineTo(-0.05, -0.08);
        c.moveTo(0.18, -0.15);
        c.lineTo(0.05, -0.08);
      }
      c.moveTo(-0.14, 0.13);
      c.lineTo(-0.07, 0.07);
      c.lineTo(0, 0.13);
      c.lineTo(0.07, 0.07);
      c.lineTo(0.14, 0.13);
      c.stroke();
      if (!fraco) {
        [-0.1, 0.1].forEach(px => {
          c.beginPath();
          c.arc(px + inimigo.dx * 0.03, -0.02 + inimigo.dy * 0.03, 0.045, 0, Math.PI * 2);
          c.fill();
        });
      }
      c.restore();
    }

    flutuantes(c, jogo, tempo) {
      jogo.eventos.splice(0).forEach(evento => this.textos.push({ ...evento, inicio: tempo }));
      this.textos = this.textos.filter(texto => tempo - texto.inicio < 0.9);
      c.font = '700 0.62px Inter, "Segoe UI", sans-serif';
      c.textAlign = 'center';
      c.lineWidth = 0.16;
      c.strokeStyle = CORES.fundo;
      c.fillStyle = '#fff';
      this.textos.forEach(({ texto, x, y, inicio }) => {
        const px = Math.min(LARGURA - 1.4, Math.max(1.4, x + 0.5));
        const py = Math.max(0.9, y + 0.4 - (tempo - inicio) * 0.9);
        c.strokeText(texto, px, py);
        c.fillText(texto, px, py);
      });
    }
  }

  /* ── 5. Tela, controles e desbloqueio ── */
  const CHAVE_LIBERADO = 'tim-jogo-liberado';
  const CHAVE_RECORDE = 'tim-jogo-recorde';

  function ler(chave) {
    try { return localStorage.getItem(chave); } catch (erro) { return null; }
  }
  function gravar(chave, valor) {
    try {
      if (valor === null) localStorage.removeItem(chave);
      else localStorage.setItem(chave, valor);
    } catch (erro) { /* armazenamento indisponível: vale só nesta visita */ }
  }

  let tela = null;

  function montarTela() {
    const dialogo = document.createElement('dialog');
    dialogo.className = 'jogo';
    dialogo.setAttribute('aria-labelledby', 'jogoTitulo');
    dialogo.innerHTML = `
      <div class="jogo-topo">
        <h2 id="jogoTitulo">Caça-Sinal</h2>
        <button type="button" class="jogo-botao" data-acao="pausa">Pausar</button>
        <button type="button" class="jogo-botao" data-acao="fechar">Fechar</button>
      </div>
      <dl class="jogo-placar">
        <div><dt>Pontos</dt><dd data-campo="pontos">0</dd></div>
        <div><dt>Recorde</dt><dd data-campo="recorde">0</dd></div>
        <div><dt>Fase</dt><dd data-campo="fase">1</dd></div>
        <div><dt>Vidas</dt><dd data-campo="vidas">3</dd></div>
      </dl>
      <div class="jogo-area">
        <canvas class="jogo-quadro" tabindex="0" role="img" aria-label="Labirinto do jogo. Use as setas para andar e a barra de espaço para pausar."></canvas>
        <div class="jogo-aviso" aria-live="polite">
          <h3></h3>
          <p></p>
          <button type="button" class="jogo-principal" data-acao="jogar"></button>
          <button type="button" class="jogo-esconder" data-acao="esconder">Esconder o jogo de novo</button>
        </div>
      </div>
      <div class="jogo-setas">
        ${[['cima', 'Cima', 'M12 5v14M6 11l6-6 6 6'], ['esquerda', 'Esquerda', 'M19 12H5M11 6l-6 6 6 6'], ['direita', 'Direita', 'M5 12h14M13 6l6 6-6 6'], ['baixo', 'Baixo', 'M12 5v14M6 13l6 6 6-6']]
          .map(([nome, rotulo, d]) => `<button type="button" class="jogo-seta jogo-seta--${nome}" data-seta="${nome}" aria-label="${rotulo}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"></path></svg></button>`).join('')}
      </div>`;
    document.body.append(dialogo);

    const buscar = seletor => dialogo.querySelector(seletor);
    const canvas = buscar('canvas');
    const area = buscar('.jogo-area');
    const aviso = buscar('.jogo-aviso');
    const campos = Object.fromEntries([...dialogo.querySelectorAll('[data-campo]')].map(el => [el.dataset.campo, el]));
    const jogo = new Jogo();
    const desenho = new Desenho(canvas);
    let recorde = Number(ler(CHAVE_RECORDE)) || 0;
    let recordeAnterior = recorde;
    let quadroId = 0;
    let anterior = 0;
    let estadoNaTela = '';

    const escrever = (campo, valor) => {
      const texto = Number(valor).toLocaleString('pt-BR');
      if (campos[campo].textContent !== texto) campos[campo].textContent = texto;
    };

    function atualizarAviso() {
      if (jogo.estado === estadoNaTela) return;
      const antes = estadoNaTela;
      estadoNaTela = jogo.estado;
      const toque = window.matchMedia?.('(pointer: coarse)').matches;
      const textos = {
        menu: ['Você achou o jogo secreto!', `Colete todos os pacotes de dados e fuja das interferências. Pegue uma antena para ganhar reforço e eliminar quem estiver no caminho. ${toque ? 'Deslize o dedo no labirinto ou use as setas da tela.' : 'Ande com as setas do teclado; a barra de espaço pausa.'}`, 'Jogar'],
        preparar: [`Fase ${jogo.fase}`, 'Prepare-se', ''],
        pausa: ['Jogo pausado', '', 'Continuar'],
        venceu: ['Sinal recuperado!', 'A próxima fase tem outro labirinto.', ''],
        fim: ['Fim de jogo', `${jogo.pontos > recordeAnterior ? 'Novo recorde: ' : 'Você fez '}${jogo.pontos.toLocaleString('pt-BR')} pontos.`, 'Jogar de novo'],
      };
      const conteudo = textos[jogo.estado];
      aviso.hidden = !conteudo;
      buscar('[data-acao="pausa"]').disabled = !['jogando', 'preparar', 'pausa'].includes(jogo.estado);
      buscar('[data-acao="pausa"]').textContent = jogo.estado === 'pausa' ? 'Continuar' : 'Pausar';
      if (conteudo) {
        const [titulo, texto, botao] = conteudo;
        aviso.querySelector('h3').textContent = titulo;
        aviso.querySelector('p').textContent = texto;
        aviso.querySelector('p').hidden = !texto;
        aviso.classList.toggle('jogo-aviso--leve', !botao);
        const principal = aviso.querySelector('.jogo-principal');
        principal.textContent = botao;
        principal.hidden = !botao;
        aviso.querySelector('.jogo-esconder').hidden = jogo.estado !== 'menu' && jogo.estado !== 'fim';
        if (botao && antes) principal.focus({ preventScroll: true });
      }
    }

    function atualizarPlacar() {
      if (jogo.pontos > recorde) recorde = jogo.pontos;
      escrever('pontos', jogo.pontos);
      escrever('recorde', recorde);
      escrever('fase', jogo.fase);
      escrever('vidas', jogo.vidas);
    }

    function salvarRecorde() { if (recorde > 0) gravar(CHAVE_RECORDE, String(recorde)); }

    function ajustarTamanho() {
      if (dialogo.open) desenho.ajustar(area.clientWidth, area.clientHeight);
    }

    function quadro(agora) {
      quadroId = requestAnimationFrame(quadro);
      const dt = Math.min(0.05, (agora - anterior) / 1000);
      anterior = agora;
      jogo.atualizar(dt);
      if (jogo.estado === 'fim' && estadoNaTela !== 'fim') salvarRecorde();
      atualizarPlacar();
      atualizarAviso();
      desenho.quadro(jogo, agora / 1000);
    }

    function jogar() {
      if (jogo.estado === 'pausa') jogo.alternarPausa();
      else {
        recordeAnterior = recorde;
        jogo.novaPartida();
      }
      canvas.focus({ preventScroll: true });
    }

    function abrir() {
      if (dialogo.open) return;
      document.documentElement.classList.add('jogo-aberto');
      dialogo.showModal();
      ajustarTamanho();
      anterior = performance.now();
      cancelAnimationFrame(quadroId);
      quadroId = requestAnimationFrame(quadro);
      if (!aviso.hidden) aviso.querySelector('.jogo-principal').focus({ preventScroll: true });
    }

    // Fechar (ou Esc) pausa: ao abrir de novo, a partida continua
    dialogo.addEventListener('close', () => {
      jogo.pausar();
      cancelAnimationFrame(quadroId);
      salvarRecorde();
      document.documentElement.classList.remove('jogo-aberto');
    });

    dialogo.addEventListener('click', evento => {
      const acao = evento.target.closest('[data-acao]')?.dataset.acao;
      if (acao === 'fechar') dialogo.close();
      if (acao === 'jogar') jogar();
      if (acao === 'pausa') {
        jogo.alternarPausa();
        if (jogo.estado !== 'pausa') canvas.focus({ preventScroll: true });
      }
      if (acao === 'esconder') {
        gravar(CHAVE_LIBERADO, null);
        document.querySelector('.jogo-atalho')?.remove();
        dialogo.close();
      }
    });

    const SETAS = { cima: [0, -1], baixo: [0, 1], esquerda: [-1, 0], direita: [1, 0] };
    const TECLAS = {
      ArrowUp: 'cima', ArrowDown: 'baixo', ArrowLeft: 'esquerda', ArrowRight: 'direita',
      KeyW: 'cima', KeyS: 'baixo', KeyA: 'esquerda', KeyD: 'direita',
    };
    dialogo.addEventListener('keydown', evento => {
      if (evento.ctrlKey || evento.metaKey || evento.altKey) return;
      const seta = SETAS[TECLAS[evento.code]];
      if (seta) {
        jogo.virar(...seta);
        evento.preventDefault();
      } else if (evento.code === 'KeyP' || (evento.code === 'Space' && evento.target === canvas)) {
        if (!evento.repeat) jogo.alternarPausa();
        evento.preventDefault();
      }
    });

    dialogo.querySelectorAll('[data-seta]').forEach(botao => {
      const virar = () => jogo.virar(...SETAS[botao.dataset.seta]);
      botao.addEventListener('pointerdown', evento => { evento.preventDefault(); virar(); });
      botao.addEventListener('click', virar);       // leitor de tela e teclado
    });

    // Deslizar o dedo: vira assim que o movimento fica claro, sem precisar soltar
    let toqueInicial = null;
    canvas.addEventListener('pointerdown', evento => {
      toqueInicial = { x: evento.clientX, y: evento.clientY };
      canvas.setPointerCapture?.(evento.pointerId);
    });
    canvas.addEventListener('pointermove', evento => {
      if (!toqueInicial) return;
      const dx = evento.clientX - toqueInicial.x;
      const dy = evento.clientY - toqueInicial.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 18) return;
      if (Math.abs(dx) > Math.abs(dy)) jogo.virar(Math.sign(dx), 0);
      else jogo.virar(0, Math.sign(dy));
      toqueInicial = { x: evento.clientX, y: evento.clientY };
    });
    ['pointerup', 'pointercancel'].forEach(tipo => canvas.addEventListener(tipo, () => { toqueInicial = null; }));

    document.addEventListener('visibilitychange', () => { if (document.hidden) jogo.pausar(); });
    if (typeof ResizeObserver === 'function') new ResizeObserver(ajustarTamanho).observe(area);
    else window.addEventListener('resize', ajustarTamanho);

    return { abrir };
  }

  function abrirJogo() {
    tela = tela || montarTela();
    tela.abrir();
  }

  /** Depois de liberado, um atalho discreto fica no rodapé deste aparelho. */
  function mostrarAtalho() {
    const rodape = document.querySelector('.footer-inner');
    if (!rodape || rodape.querySelector('.jogo-atalho')) return;
    const atalho = document.createElement('button');
    atalho.type = 'button';
    atalho.className = 'jogo-atalho';
    atalho.textContent = 'Jogar Caça-Sinal';
    atalho.addEventListener('click', abrirJogo);
    rodape.append(atalho);
  }

  if (typeof HTMLDialogElement !== 'function') return;   // navegador muito antigo: o jogo não aparece
  if (ler(CHAVE_LIBERADO) === '1') mostrarAtalho();

  // Na captura, para o código não chegar à busca de produtos
  document.addEventListener('input', evento => {
    const campo = evento.target;
    if (campo.id !== 'searchInput' || !codigoCorreto(campo.value)) return;
    evento.stopPropagation();
    campo.value = '';
    campo.dispatchEvent(new Event('input', { bubbles: true }));
    campo.blur();
    gravar(CHAVE_LIBERADO, '1');
    mostrarAtalho();
    abrirJogo();
  }, true);
})();
