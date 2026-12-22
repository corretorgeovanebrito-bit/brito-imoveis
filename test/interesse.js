'use strict';
const assert = require('assert'); const I = require('../core/interesse');
const sim = ['Gostei dessa propriedade, é bacana. Me fala o preço', 'Quantos cômodos tem essa casa?', 'Tem área mecanizada?', 'Tenho interesse em comprar, me liga 35 99999-1234', 'Qual o valor dessa fazenda?', 'Gostaria de conhecer essa propriedade.', 'Poderia me passar mais informações?', 'Ainda está à venda?', 'Aceita financiamento?', 'Onde fica?', 'Quero visitar no sábado', 'Procuro uma chácara na região de Guaranésia'];
const nao = ['O cara tem que trabalhar muito pra chegar a esse valor', 'Esse imbecil deve ter um terreno pra vender e tá falando besteira', 'Que lugar bonito!', 'Parabéns pelo vídeo', 'Muito caro, não tenho dinheiro', 'Sou corretor, chama no meu zap, tenho várias opções', 'vendo meu sítio em Guaranésia', 'Absurdo esse preço, roubo', 'Deus abençoe', 'Chegar a esse valor é difícil'];
for (const t of sim) assert.ok(I.avaliar(t).ok, 'deveria aceitar: ' + t);
for (const t of nao) assert.ok(!I.avaliar(t).ok, 'deveria recusar: ' + t);
assert.ok(I.gerarFrases(99999).length >= 1000, 'mil frases'); assert.ok(I.vocabulario().length >= 3000, 'vocabulário');
console.log('INTERESSE: TODOS OS TESTES PASSARAM');
