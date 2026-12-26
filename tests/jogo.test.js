/* Testes das regras do jogo escondido. Rodar: node tests/jogo.test.js */
const assert = require('node:assert');
const path = require('node:path');
const { Jogo, gerarLabirinto, codigoCorreto, LARGURA, ALTURA, CENTRO } = require(path.join(__dirname, '..', 'jogo.js'));

/** Números pseudoaleatórios com semente: o teste dá sempre o mesmo resultado. */
function semente(valor) {
  let a = valor >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Labirintos: tudo alcançável, simétrico, sem becos e com túnel
for (let i = 0; i < 300; i++) {
  const jogo = new Jogo(semente(i));
  const { grade } = jogo;
  const mapa = jogo.distancias(CENTRO.x, CENTRO.y);
  for (let y = 0; y < ALTURA; y++) {
    for (let x = 0; x < LARGURA; x++) {
      assert.strictEqual(grade[y][x], grade[y][LARGURA - 1 - x], `labirinto ${i} assimétrico`);
      if (grade[y][x] === 1) continue;
      assert.ok(Number.isFinite(mapa[y][x]), `labirinto ${i}: casa isolada em ${x},${y}`);
      const saidas = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => jogo.livre(x + dx, y + dy)).length;
      assert.ok(saidas >= 2, `labirinto ${i}: beco em ${x},${y}`);
    }
  }
  assert.strictEqual(grade[CENTRO.y][0], 0);
  for (const chave of jogo.itens.keys()) {
    const [x, y] = chave.split(',').map(Number);
    assert.strictEqual(grade[y][x], 0, 'item dentro da parede');
  }
}

// Regras: coleta, reforço, contato, vidas, pausa e fim
{
  const jogo = new Jogo(semente(1));
  jogo.novaPartida();
  assert.strictEqual(jogo.estado, 'preparar');
  jogo.alternarPausa();
  jogo.atualizar(5);
  assert.strictEqual(jogo.estado, 'pausa');
  jogo.alternarPausa();
  jogo.atualizar(2);
  assert.strictEqual(jogo.estado, 'jogando');

  jogo.inimigos.forEach(inimigo => { inimigo.espera = 0; });
  jogo.coletar(1, 1);
  assert.strictEqual(jogo.pontos, 50);
  assert.ok(jogo.reforco > 0 && jogo.inimigos.every(inimigo => inimigo.fraco));

  const alvo = jogo.inimigos[0];
  Object.assign(alvo, { x: jogo.jogador.x, y: jogo.jogador.y, dx: 0, dy: 0, t: 0 });
  jogo.verificarContato(alvo);
  assert.strictEqual(jogo.pontos, 200);
  assert.ok(alvo.espera > 0 && !alvo.fraco && jogo.vidas === 3);

  for (let vidas = 2; vidas >= 0; vidas--) {
    jogo.estado = 'jogando';
    Object.assign(alvo, { x: jogo.jogador.x, y: jogo.jogador.y, dx: 0, dy: 0, t: 0, fraco: false });
    jogo.verificarContato(alvo);
    assert.strictEqual(jogo.vidas, vidas);
    jogo.atualizar(2);
  }
  assert.strictEqual(jogo.estado, 'fim');
}

// Limpar o labirinto leva à próxima fase
{
  const jogo = new Jogo(semente(2));
  jogo.novaPartida();
  jogo.estado = 'jogando';
  jogo.itens.clear();
  jogo.inimigos.forEach(inimigo => { inimigo.espera = 99; });
  jogo.atualizar(0.016);
  assert.strictEqual(jogo.estado, 'venceu');
  jogo.atualizar(2);
  assert.strictEqual(jogo.fase, 2);
  assert.ok(jogo.itens.size > 80);
}

// Código: textos comuns de busca não abrem o jogo
['', ' ', '5G', 'iphone 16', 'galaxy s25', 'jbl', 'moto g', 'jogo'].forEach(texto => assert.ok(!codigoCorreto(texto), texto));

console.log('jogo: ok');
