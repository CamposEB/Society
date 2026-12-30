/* Quiz diário ligado à API (Fase 2).
   Logado: 5 perguntas do dia sem gabarito, resposta única no servidor,
   recompensa por acerto perfeito.
   Sem login ou com a API fora do ar, o quiz estático atual
   (Treino/Meu Progresso) continua funcionando. */
(function () {
  'use strict';
  var S = window.SocietySocial;
  var pagina = document.getElementById('quizPage');
  if (!pagina) return;

  function el(tag, texto, cls) {
    var n = document.createElement(tag);
    if (texto != null) n.textContent = texto;
    if (cls) n.className = cls;
    return n;
  }

  var box = el('section', null, 'api-quiz-box');
  box.id = 'quizApiBox';
  box.setAttribute('aria-label', 'Quiz do dia');
  pagina.insertBefore(box, pagina.firstChild);
  var msg = el('p', null, 'social-msg');
  msg.setAttribute('role', 'status');

  function esconderDiarioEstatico() {
    var painel = document.getElementById('quizPanelDaily');
    if (painel) painel.hidden = true;
    var aba = document.getElementById('quizTabDaily');
    if (aba) aba.hidden = true;
  }

  async function mostrarResultados(data) {
    box.replaceChildren();
    box.appendChild(el('h2', 'Quiz de hoje: ' + data.score + '/' + data.total + ' acertos'));
    var perfeito = data.score === data.total;
    var resumo;
    if (perfeito && data.coins_awarded > 0) {
      var saldo = null;
      try { saldo = (await S.api('/api/coins')).balance; } catch (e) { /* saldo opcional */ }
      resumo = 'Quiz perfeito! +2 moedas creditadas.' + (saldo != null ? ' Saldo: ' + saldo + ' moedas.' : '');
    } else if (perfeito) {
      resumo = 'Quiz perfeito! Crédito a partir de 7 dias de conta, até 10 por semana.';
    } else {
      resumo = 'Você acertou ' + data.score + ' de ' + data.total + '. Para ganhar as 2 moedas, é preciso acertar todas (' + data.total + '/' + data.total + ').';
    }
    var resumoEl = el('p', resumo, 'social-muted');
    if (perfeito) { resumoEl.style.color = 'var(--q-ok, #3ecf8e)'; resumoEl.style.fontWeight = '700'; }
    box.appendChild(resumoEl);
    box.appendChild(el('p', 'Quiz concluído. Amanhã tem mais!', 'social-muted'));
    var LETRAS = 'ABCDEFGH';
    (data.results || []).forEach(function (r, i) {
      var item = el('div', null, 'mini-build quiz-result-q' + (r.correct ? ' is-correct' : ' is-wrong'));
      var head = el('h3', null, 'quiz-result-head');
      head.appendChild(el('span', r.correct ? '✓ Correta' : '✗ Errada', 'quiz-result-mark'));
      head.appendChild(el('span', (i + 1) + '. ' + r.question));
      item.appendChild(head);
      (r.options || []).forEach(function (op, j) {
        var cls = 'api-quiz-opt' + (j === r.correct_index ? ' correct' : j === r.selected_index ? ' wrong' : '');
        var linha = el('div', op, cls);
        linha.style.cursor = 'default';
        item.appendChild(linha);
      });
      if (!r.correct) item.appendChild(el('p', 'Sua resposta: ' + LETRAS[r.selected_index] + ' — correta: ' + LETRAS[r.correct_index], 'social-muted'));
      if (r.explanation) item.appendChild(el('p', r.explanation, 'social-muted'));
      box.appendChild(item);
    });
    var links = el('div', null, 'social-links');
    var rank = el('a', 'Ver ranking do quiz');
    rank.href = 'ranking.html';
    links.appendChild(rank);
    box.appendChild(links);
    box.appendChild(msg);
  }

  async function iniciar(user) {
    if (!user) {
      box.appendChild(el('h2', 'Quiz do dia'));
      var aviso = el('p', null, 'social-muted');
      aviso.appendChild(document.createTextNode('Entre para responder o quiz do dia (5 perguntas, 2 moedas por acerto perfeito após sete dias de conta). O modo treino abaixo segue livre. Projeto de fã, sem afiliação com a Moonton. '));
      var entrar = el('a', 'Entrar');
      entrar.href = 'entrar.html';
      entrar.style.color = 'var(--accent)';
      aviso.appendChild(entrar);
      box.appendChild(aviso);
      return;
    }
    var data;
    try {
      data = await S.api('/api/quiz/today');
    } catch (err) {
      box.remove(); // API fora do ar: fica só o estático
      return;
    }
    if (data.answered) {
      esconderDiarioEstatico();
      mostrarResultados(data);
      return;
    }
    esconderDiarioEstatico();
    var escolhidas = data.questions.map(function () { return null; });
    box.appendChild(el('h2', 'Quiz do dia — ' + data.date));
    box.appendChild(el('p', 'Escolha uma alternativa por pergunta. Uma tentativa por dia, até 10 moedas por semana.', 'social-muted'));
    data.questions.forEach(function (q, qi) {
      var item = el('div', null, 'mini-build');
      item.appendChild(el('h3', (qi + 1) + '. ' + q.question));
      (q.options || []).forEach(function (op, oi) {
        var btn = el('button', op, 'api-quiz-opt');
        btn.type = 'button';
        btn.setAttribute('aria-pressed', 'false');
        btn.addEventListener('click', function () {
          escolhidas[qi] = oi;
          btn.parentNode.querySelectorAll('.api-quiz-opt').forEach(function (b) { b.setAttribute('aria-pressed', 'false'); });
          btn.setAttribute('aria-pressed', 'true');
        });
        item.appendChild(btn);
      });
      box.appendChild(item);
    });
    var enviar = el('button', 'Enviar respostas', 'btn btn-gold');
    enviar.type = 'button';
    enviar.style.marginTop = '10px';
    enviar.addEventListener('click', async function () {
      if (escolhidas.some(function (x) { return x === null; })) {
        S.msg(msg, 'Responda todas as perguntas antes de enviar.', 'erro');
        return;
      }
      enviar.disabled = true;
      try {
        var resp = await S.api('/api/quiz/answer', { method: 'POST', body: { answers: escolhidas } });
        mostrarResultados(resp);
      } catch (err) {
        enviar.disabled = false;
        S.msg(msg, err.message, 'erro');
      }
    });
    box.append(enviar, msg);
  }

  S.me().then(function (user) {
    S.atualizarNav(user);
    iniciar(user);
  });
})();
