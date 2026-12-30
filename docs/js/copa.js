/* Copa do Infinito — estado por data (inscrição até 05/01, início 18/01/2027 20h -03:00). */
(function () {
  'use strict';
  var DEADLINE = Date.parse('2027-01-06T02:59:59Z');
  var START = Date.parse('2027-01-18T23:00:00Z');
  var TEXTS = {
    open: { phase: 'Inscrições abertas · Últimas 5 vagas (27/32 equipes)', cta: 'Inscrever minha equipe' },
    closed: { phase: 'Inscrições encerradas · Começa 18/01/2027 às 20h', cta: 'Ver no site oficial' },
    live: { phase: 'Campeonato em andamento · Começou 18/01/2027 às 20h', cta: 'Acompanhar no site oficial' },
  };

  function phase(now) {
    var t = now == null ? Date.now() : now;
    return t <= DEADLINE ? 'open' : (t < START ? 'closed' : 'live');
  }

  function apply() {
    var t = TEXTS[phase()];
    document.querySelectorAll('[data-copa-phase]').forEach(function (el) { el.textContent = t.phase; });
    document.querySelectorAll('[data-copa-cta]').forEach(function (el) { el.textContent = t.cta; });
    return phase();
  }

  function bindGoto() {
    document.querySelectorAll('[data-goto="copa"]').forEach(function (b) {
      if (b._copaBound) return;
      b._copaBound = true;
      b.addEventListener('click', function () { if (window.Society && window.Society.tab) window.Society.tab('copa'); });
    });
  }

  window.SocietyCopa = { phase: phase, apply: apply };
  window.addEventListener('society:tab', function (ev) {
    if (['tournaments', 'copa', 'home'].indexOf(ev.detail) >= 0) { bindGoto(); apply(); }
  });
  document.addEventListener('DOMContentLoaded', function () { bindGoto(); apply(); });
  apply();
})();
