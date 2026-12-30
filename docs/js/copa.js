/* Copa do Infinito — estado por data (inscrição até 05/01, início 18/01/2027 20h -03:00)
   e vagas vindas de /api/copa (editáveis pela moderação; padrão 27/32). */
(function () {
  'use strict';
  var DEADLINE = Date.parse('2027-01-06T02:59:59Z');
  var START = Date.parse('2027-01-18T23:00:00Z');
  var config = { inscritas: 27, total: 32 };
  var TEXTS = {
    open: { cta: 'Inscrever minha equipe' },
    closed: { cta: 'Ver no site oficial' },
    live: { cta: 'Acompanhar no site oficial' },
  };

  function phase(now) {
    var t = now == null ? Date.now() : now;
    return t <= DEADLINE ? 'open' : (t < START ? 'closed' : 'live');
  }
  function remaining() { return Math.max(0, config.total - config.inscritas); }
  function soldOut() { return config.inscritas >= config.total; }
  function spotsText() { return config.inscritas + '/' + config.total + ' equipes'; }
  function remainingText() {
    if (soldOut()) return 'Vagas esgotadas (' + config.total + '/' + config.total + ' equipes).';
    return (remaining() === 1 ? 'Última vaga' : 'Últimas ' + remaining() + ' vagas') + ' (' + spotsText() + ').';
  }
  function phaseText() {
    if (soldOut()) return 'Vagas esgotadas (' + config.total + '/' + config.total + ' equipes)';
    var p = phase();
    if (p === 'open') return 'Inscrições abertas · ' + (remaining() === 1 ? 'Última vaga' : 'Últimas ' + remaining() + ' vagas') + ' (' + spotsText() + ')';
    if (p === 'closed') return 'Inscrições encerradas · Começa 18/01/2027 às 20h';
    return 'Campeonato em andamento · Começou 18/01/2027 às 20h';
  }

  function apply() {
    var so = soldOut();
    document.querySelectorAll('[data-copa-phase]').forEach(function (el) { el.textContent = phaseText(); });
    document.querySelectorAll('[data-copa-spots]').forEach(function (el) { el.textContent = spotsText(); });
    document.querySelectorAll('[data-copa-remaining]').forEach(function (el) { el.textContent = remainingText(); });
    document.querySelectorAll('[data-copa-progress]').forEach(function (el) {
      el.style.width = (config.total ? Math.round(config.inscritas * 100 / config.total) : 0) + '%';
    });
    document.querySelectorAll('[data-copa-cta]').forEach(function (el) {
      el.style.display = so ? 'none' : '';
      el.textContent = TEXTS[phase()].cta;
    });
    document.querySelectorAll('[data-copa-soldout]').forEach(function (el) {
      el.style.display = so ? '' : 'none';
    });
    document.querySelectorAll('.hub-decision button').forEach(function (b) {
      if (!b.textContent.includes('Copa do Infinito')) return;
      b.style.display = so ? 'none' : '';
      var small = b.querySelector('small');
      if (small) small.textContent = remaining() === 1 ? 'Última vaga — inscreva sua equipe' : 'Últimas ' + remaining() + ' vagas — inscreva sua equipe';
    });
    return phase();
  }

  function loadConfig() {
    return fetch('/api/copa', { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (d && Number.isFinite(d.inscritas) && Number.isFinite(d.total) && d.total > 0)
          config = { inscritas: d.inscritas, total: d.total };
        apply();
      })
      .catch(function () { apply(); });
  }

  function bindGoto() {
    document.querySelectorAll('[data-goto="copa"]').forEach(function (b) {
      if (b._copaBound) return;
      b._copaBound = true;
      b.addEventListener('click', function () { if (window.Society && window.Society.tab) window.Society.tab('copa'); });
    });
  }

  window.SocietyCopa = {
    phase: phase,
    apply: apply,
    config: function () { return { inscritas: config.inscritas, total: config.total, remaining: remaining(), soldOut: soldOut() }; },
  };
  window.addEventListener('society:tab', function (ev) {
    if (['tournaments', 'copa', 'home'].indexOf(ev.detail) >= 0) { bindGoto(); apply(); loadConfig(); }
  });
  document.addEventListener('DOMContentLoaded', function () { bindGoto(); apply(); loadConfig(); });
  apply();
  loadConfig();
})();
