/* api-adapter.js — Fase 3 (site antigo literal sobre a API Cloudflare).
   O app.js antigo falava WebSocket com mensagens {t:"..."}; aqui um
   WebSocket falso traduz cada mensagem para as rotas REST /api/...
   existentes em functions/ e devolve as respostas no formato antigo.
   Sem lobby, sem chat/DM, sem LFG. */
(function () {
  "use strict";

  var ME = null;          // usuário da sessão (publicUser) ou null
  var GUEST = false;
  var PROFILE_STATS = null;
  var QUIZ = null;        // sessão do quiz do dia (perguntas em sequência)
  var PRACTICE = null;

  var PRACTICE_QUESTIONS = [
    { q: "Qual herói é conhecido como 'Rei da Selva' e tem uma habilidade que o torna invulnerável por um curto período?", o: ["Lancelot", "Hayabusa", "Gusion", "Ling"], c: 1, e: "Hayabusa usa sua ultimate para se tornar invulnerável e atacar múltiplos inimigos." },
    { q: "Qual desses itens concede redução de cura aos inimigos?", o: ["Lâmina do Desespero", "Rugido do Maléfico", "Foice da Corrosão", "Alabarda Marinha"], c: 3, e: "A Alabarda Marinha (Sea Halberd) é o item físico que aplica o efeito de redução de cura." },
    { q: "Qual é a rota padrão do herói Khufra?", o: ["EXP", "Mid", "Roam (Suporte)", "Gold"], c: 2, e: "Khufra é um Tank com muito controle de grupo, ideal para a rota de Roam." },
    { q: "Quanto tempo leva para a primeira Tartaruga aparecer no mapa?", o: ["1:00", "2:00", "3:00", "4:00"], c: 1, e: "A primeira Tartaruga surge aos 2 minutos de jogo." },
    { q: "Qual feitiço de batalha é obrigatório para quem joga na selva (jungle)?", o: ["Flash", "Purificar", "Caçar (Retribuição)", "Teleporte"], c: 2, e: "O Caçar (Retribuição) é essencial para causar dano aos monstros e garantir objetivos." },
    { q: "Qual herói tem a habilidade de puxar os inimigos com um gancho?", o: ["Franco", "Layla", "Miya", "Tigreal"], c: 0, e: "Franco é um Tank que usa seu gancho (Iron Hook) para puxar o alvo para perto do time." },
    { q: "O que significa 'CC' no jogo?", o: ["Cura Constante", "Controle de Grupo", "Crítico Certo", "Custo de Combate"], c: 1, e: "CC significa Crowd Control (Controle de Grupo), como stuns, slows e silences." },
    { q: "Qual desses é um Emblema de Classe?", o: ["Emblema do Caçador", "Emblema do Mago", "Emblema do Lord", "Emblema do Ouro"], c: 1, e: "Existem emblemas específicos para classes como Mago, Assassino, Tank, etc." },
    { q: "Quem derrota o Lord concede um buff significativo ao time. Onde ele geralmente aparece?", o: ["No meio do mapa", "Na selva superior", "Na selva inferior", "Na base inimiga"], c: 0, e: "O Lord aparece no poço central (pit) do mapa." },
    { q: "Qual item é essencial para atiradores aumentarem o dano crítico?", o: ["Fúria do Berserker", "Botas Mágicas", "Imortalidade", "Véu Exótico"], c: 0, e: "Fúria do Berserker aumenta o dano crítico e a taxa de crítico." }
  ];

  function api(path, options) {
    options = options || {};
    var init = { method: options.method || "GET", headers: { Accept: "application/json" } };
    if (options.body !== undefined) {
      init.headers["Content-Type"] = "application/json";
      init.body = JSON.stringify(options.body);
    }
    return fetch(path, init).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (!res.ok) {
          var err = new Error(data.error || data.message || ("Erro HTTP " + res.status));
          err.status = res.status;
          throw err;
        }
        return data;
      });
    });
  }

  /* ---------- extras locais do perfil (fallback de aparelhos antigos) ----------
     Desde a migration 0003 os campos vivem no D1 (users.profile_* etc.) e o
     adapter os envia em profile_set/settings_set. O localStorage fica só como
     reserva de leitura para quem salvou antes da migration. */
  function extrasKey(nick) { return "society.profile_extras." + nick; }
  function loadExtras(nick) {
    try { return JSON.parse(localStorage.getItem(extrasKey(nick)) || "{}") || {}; }
    catch (e) { return {}; }
  }
  function saveExtras(nick, extras) {
    try { localStorage.setItem(extrasKey(nick), JSON.stringify(extras)); } catch (e) {}
  }

  var LANE_TO_ROLE = { EXP: "EXP lane", Gold: "Gold lane", Jungle: "Jungle", Mid: "Mid", Roam: "Roam" };
  var ROLE_TO_LANE = { "EXP lane": "EXP", "Gold lane": "Gold", Jungle: "Jungle", Mid: "Mid", Roam: "Roam" };

  var ACHIEVEMENT_LABELS = { primeira_vitoria: "Primeira vitória", veterano: "Veterano da Society", imparavel: "Imparável", mvp_casa: "MVP da casa", mestre_builds: "Mestre das builds", cerebro_quiz: "Cérebro do quiz", elite: "Elite", fundador: "Fundador" };
  function achievementDisplayTitle(user, cosmeticName) {
    var eq = user && user.equipped_achievement;
    if (eq === "none") return "";
    if (eq && ACHIEVEMENT_LABELS[eq]) return ACHIEVEMENT_LABELS[eq];
    return (user && user.profile_title) || cosmeticName || "";
  }

  function profileShape(user, stats, cosmetics) {
    var extras = loadExtras(user.nick);
    var st = stats || {};
    // D1 primeiro (migration 0003); localStorage antigo só como reserva.
    function pick(dbVal, exVal, dflt) {
      if (dbVal != null && dbVal !== "") return dbVal;
      if (exVal != null && exVal !== "") return exVal;
      return dflt;
    }
    var visibility = pick(user.visibility, extras.is_private === true ? "private" : extras.visibility, "public");
    return {
      joined_at: user.created_at ? user.created_at * 1000 : null,
      eclipse: user.equipped_frame==="society-frame",
      aurora: user.equipped_banner==="society-banner",
      username: user.nick,
      display_name: user.display_name || user.nick,
      avatar: pick(user.avatar_url, extras.avatar, ""),
      banner: pick(user.banner_url, extras.banner, ""),
      avatar_r2_key: user.avatar_r2_key || "",
      banner_r2_key: user.banner_r2_key || "",
      avatar_focal_x: user.avatar_focal_x != null ? user.avatar_focal_x : 0.5,
      avatar_focal_y: user.avatar_focal_y != null ? user.avatar_focal_y : 0.5,
      avatar_zoom: user.avatar_zoom != null ? user.avatar_zoom : 1,
      banner_focal_x: user.banner_focal_x != null ? user.banner_focal_x : 0.5,
      banner_focal_y: user.banner_focal_y != null ? user.banner_focal_y : 0.5,
      banner_zoom: user.banner_zoom != null ? user.banner_zoom : 1,
      rank: user.rank || "",
      stars: user.stars != null ? user.stars : (extras.stars != null ? extras.stars : null),
      game_role: LANE_TO_ROLE[user.lane] || "",
      hero: user.main_hero || "",
      favorite_heroes: Array.isArray(user.favorite_heroes) ? user.favorite_heroes : [],
      gid: user.game_id || "",
      bio: user.bio || "",
      title: achievementDisplayTitle(user, cosmetics?.title?.name || ""),
      equipped_achievement: user.equipped_achievement || null,
      titles: Array.isArray(user.titles) ? user.titles : null,
      accent: pick(user.profile_accent, extras.accent, ""),
      frame: pick(user.profile_frame, extras.frame, "default"),
      theme: pick(user.profile_theme, extras.theme, "classic"),
      avatar_shape: pick(user.avatar_shape, extras.avatar_shape, "round"),
      name_color: pick(user.name_color, extras.name_color, "default"),
      visibility: visibility,
      is_private: visibility === "private",
      details_hidden: Boolean(user.details_hidden),
      show_stats: user.show_stats !== undefined ? Boolean(user.show_stats) : extras.show_stats !== false,
      show_activity: user.show_activity !== undefined ? Boolean(user.show_activity) : extras.show_activity !== false,
      stream_url: pick(user.stream_url, extras.stream_url, ""),
      notifications: user.notifications || extras.notifications || { messages: true, invites: true, events: true, activity: true },
      role: user.role || "user",
      community_roles: [
        ...(user.role && user.role !== "user" ? [user.role] : []),
        ...(user.is_streamer ? ["streamer"] : []),
      ],
      is_streamer: Boolean(user.is_streamer),
      email: user.email || null,
      online: ME && user.nick === ME.nick,
      stats: {
        coins: user.coins != null ? Number(user.coins) : null,
        quizzes: st.quiz_days_answered != null ? Number(st.quiz_days_answered) : null,
        builds_approved: st.builds_approved || 0,
        likes_received: st.likes_received || 0,
        tournaments_won: st.tournaments_won || 0
      },
      achievements: [],
      activity: []
    };
  }

  function roleFlags(role) {
    return {
      is_admin: role === "admin" || role === "mod" || role === "dev",
      is_moderator: role === "mod" || role === "dev",
      is_dev: role === "dev",
      is_vip: false, is_streamer: false, is_beta: false
    };
  }

  function secondsToMidnight() {
    var now = new Date();
    var end = new Date(now); end.setHours(24, 0, 0, 0);
    return Math.max(0, Math.round((end - now) / 1000));
  }

  /* ---------- quiz ---------- */
  function quizState() {
    if (GUEST || !ME) {
      return { t: "quiz_state", locked: true, q: "Faça login para responder o quiz do dia.", o: [], done: false, coins: 0, streak: 0, next_in: secondsToMidnight() };
    }
    if (!QUIZ) {
      return { t: "quiz_state", q: "Carregando quiz...", o: [], done: false, coins: 0, streak: 0, next_in: secondsToMidnight() };
    }
    var st = PROFILE_STATS || {};
    var freshDone = QUIZ && QUIZ.done && QUIZ.fresh;
    var answeredQ = (st.quiz_questions_answered || 0) + (freshDone ? (QUIZ.total || 0) : 0);
    var hitsQ = (st.quiz_total_hits || 0) + (freshDone ? (QUIZ.score || 0) : 0);
    var base = {
      t: "quiz_state", coins: 0, next_in: secondsToMidnight(),
      streak: st.quiz_current_streak || 0, best_streak: st.quiz_best_streak || 0,
      answered: answeredQ, hits: hitsQ,
      accuracy: answeredQ ? Math.round(hitsQ * 100 / answeredQ) : null
    };
    if (QUIZ.done) {
      base.coins = QUIZ.coins;
      base.balance = ME ? Number(ME.coins || 0) : null;
      base.done = true;
      base.q = "Você acertou " + QUIZ.score + " de " + QUIZ.total + " no quiz de hoje.";
      base.o = [];
      base.score = QUIZ.score;
      base.total = QUIZ.total;
      base.results = QUIZ.results || [];
      base.was_correct = QUIZ.score === QUIZ.total;
      base.explain = base.results.length ? "" : (QUIZ.results || []).map(function (r, i) {
        return (i + 1) + ". " + (r.correct ? "✓" : "✗") + " " + r.question +
          (r.explanation ? " — " + r.explanation : "");
      }).join("\n");
      return base;
    }
    var q = QUIZ.questions[QUIZ.idx];
    base.done = false;
    base.q = "Pergunta " + (QUIZ.idx + 1) + " de " + QUIZ.questions.length + " — " + q.question;
    base.o = q.options;
    return base;
  }

  function loadQuiz() {
    if (GUEST || !ME) { QUIZ = null; return Promise.resolve(quizState()); }
    return api("/api/quiz/today").then(function (data) {
      if (data.answered) {
        QUIZ = { done: true, score: data.score, total: data.total, results: data.results || [], coins: data.coins_awarded || 0 };
      } else {
        QUIZ = { done: false, questions: data.questions || [], answers: [], idx: 0, total: data.total };
      }
      return api("/api/users/" + encodeURIComponent(ME.nick)).then(function (pub) {
        if (pub && pub.profile && pub.profile.stats) PROFILE_STATS = pub.profile.stats;
      }).catch(function () {}).then(function () { return quizState(); });
    }).catch(function () {
      QUIZ = null;
      var s = quizState();
      s.q = "O quiz do dia ainda não foi configurado. Volte mais tarde!";
      return s;
    });
  }

  /* ---------- init ---------- */
  function buildInit(emit) {
    return api("/api/me").then(function (data) {
      ME = data.user; GUEST = false;
      ME.titles = data.titles || null;
      if (Array.isArray(data.new_titles) && data.new_titles.length) {
        var labels = data.new_titles.slice(0, 3);
        setTimeout(function () { labels.forEach(function (l) { window.Society?.toast?.("🏆 Título desbloqueado: " + l); }); }, 600);
      }
      return api("/api/users/" + encodeURIComponent(ME.nick)).catch(function () { return null; })
        .then(function (pub) {
          PROFILE_STATS = pub && pub.profile ? pub.profile.stats : null;
          var cosmetics = pub && pub.profile ? pub.profile.cosmetics : null;
          return loadQuiz().then(function (quiz) {
            var flags = roleFlags(ME.role);
            emit(Object.assign({
              t: "init", token: "cookie", self: ME.nick, is_guest: false,
              profile: profileShape(ME, PROFILE_STATS, cosmetics),
              me: { coins: Number(ME.coins || 0), owned: [], equip: {} },
              shop: {}, quiz: quiz, unread: 0,
              role: ME.role, auth_provider: ME.email ? "password" : "discord",
              needs_nick: Boolean(ME.needs_nick)
            }, flags));
          });
        });
    });
  }

  function guestInit(emit) {
    ME = null; GUEST = true; PROFILE_STATS = null;
    emit({
      t: "init", self: "visitante", is_guest: true,
      profile: { username: "visitante", display_name: "Visitante", stats: {}, achievements: [], activity: [] },
      me: { coins: 0, owned: [], equip: {} }, shop: {}, quiz: quizState(), unread: 0,
      role: "user", auth_provider: "guest",
      is_admin: false, is_moderator: false, is_dev: false, is_vip: false, is_streamer: false, is_beta: false
    });
  }

  /* ---------- meta / builds ---------- */
  function mapMeta(e) {
    return {
      id: e.id, hero: e.hero, lane: e.lane, tier: e.tier, patch: e.patch,
      notes: e.note || "", author: e.author ? e.author.nick : "equipe",
      helpful: e.useful_count || 0, not_helpful: e.disagree_count || 0,
      my_vote: e.my_vote === "useful" ? 1 : e.my_vote === "disagree" ? -1 : 0,
      own: Boolean(ME && e.author && e.author.nick === ME.nick),
      created_at: e.created_at
    };
  }
  function sendMeta(emit) {
    return api("/api/meta").then(function (data) {
      emit({ t: "community_meta", list: (data.entries || []).map(mapMeta) });
    });
  }
  function mapBuild(b) {
    return {
      id: b.id, featured_until:b.featured_until, title: b.title || "", hero: b.hero, lane: b.lane, items: b.items || [], emblem: b.emblem || "",
      spell: b.spell || "", patch: b.patch || "", notes: b.notes || "",
      author: b.author ? b.author.nick : "equipe",
      author_display_name: b.author ? (b.author.display_name || b.author.nick) : "equipe",
      author_role: b.author ? (b.author.role || null) : null,
      author_is_streamer: Boolean(b.author && b.author.is_streamer),
      author_name_color: b.author ? (b.author.name_color || "default") : "default",
      author_avatar_url: b.author ? (b.author.avatar_url || null) : null,
    author_achievement_title: b.author ? (b.author.achievement_title || null) : null,
      author_avatar_focal_x: b.author && b.author.avatar_focal_x != null ? b.author.avatar_focal_x : null,
      author_avatar_focal_y: b.author && b.author.avatar_focal_y != null ? b.author.avatar_focal_y : null,
      author_avatar_zoom: b.author && b.author.avatar_zoom != null ? b.author.avatar_zoom : null,
      helpful: b.likes_count || 0, helpful_7d: b.likes_count || 0, helpful_30d: b.likes_count || 0,
      not_helpful: Number(b.dislikes_count || 0), my_vote: Number(b.my_vote ?? (b.liked_by_me ? 1 : 0)),
      vote_supports_negative: b.vote_supports_negative !== false,
      own: Boolean(ME && b.author && b.author.nick === ME.nick),
      created_at: b.created_at, status: b.status
    };
  }
  function sendBuilds(emit, m) {
    var qs = new URLSearchParams();
    if (m.hero) qs.set("hero", m.hero);
    if (m.lane) qs.set("lane", m.lane);
    var periodMs = m.period === "7d" ? 7 * 86400e3 : m.period === "30d" ? 30 * 86400e3 : null;
    function fetchSort(sort) {
      var q = new URLSearchParams(qs); q.set("sort", sort);
      return api("/api/builds?" + q.toString()).then(function (d) { return (d.builds || []).map(mapBuild); });
    }
    return Promise.all([fetchSort("likes"), fetchSort("recent")]).then(function (lists) {
      var trending = lists[0], recent = lists[1];
      if (periodMs) {
        var cutoff = (Date.now() - periodMs) / 1000;
        trending = trending.filter(function (b) { return b.featured_until || b.created_at >= cutoff; });
        recent = recent.filter(function (b) { return b.created_at >= cutoff; });
      }
      emit({
        t: "community_builds", request_id: m.request_id,
        list: m.sort === "recent" ? recent : trending,
        trending: trending, recent: recent
      });
    });
  }

  /* ---------- torneios ---------- */
  function mapTournament(t, detail) {
    var entries = detail && detail.entries ? detail.entries.filter(function (e) { return e.status !== "withdrawn"; }) : [];
    var status = t.status === "finished" ? "completed"
      : t.status === "cancelled" ? "cancelled"
      : t.status === "open" ? "open" : t.status === "ongoing" ? "live" : "scheduled";
    return {
      id: t.id, title: t.title, description: t.description || "",
      game: "Mobile Legends: Bang Bang", format: "Eliminação simples",
      prize: t.prize_coins ? t.prize_coins + " moedas" : "",
      start_at: t.starts_at ? new Date(t.starts_at * 1000).toISOString() : new Date().toISOString(),
      end_at: t.starts_at ? new Date((t.starts_at + 86400) * 1000).toISOString() : new Date().toISOString(),
      max_teams: t.max_entries, team_count: entries.length || t.entries_count || 0,
      teams: entries.map(function (e) { return { team: e.nick, players: [e.display_name || e.nick] }; }),
      registered: Boolean(ME && entries.some(function (e) { return e.nick === ME.nick; })),
      my_entry: ME && entries.some(function (e) { return e.nick === ME.nick; })
        ? { team: ME.nick, players: [ME.display_name || ME.nick] } : null,
      status: status, winner: t.champion ? t.champion.nick : ""
    };
  }
  function sendTournaments(emit) {
    return api("/api/tournaments").then(function (data) {
      var list = data.tournaments || [];
      return Promise.all(list.map(function (t) {
        return api("/api/tournaments/" + encodeURIComponent(t.id))
          .then(function (d) { return mapTournament(d.tournament || t, d); })
          .catch(function () { return mapTournament(t, null); });
      })).then(function (mapped) { emit({ t: "tournaments", list: mapped }); });
    });
  }

  /* ---------- moderação ---------- */
  function sendModeration(emit) {
    return api("/api/mod/queue").then(function (q) {
      var reports = (q.open_reports || []).map(function (r) {
        return {
          id: r.id,
          target: r.target ? (r.target.nick || r.target.author_nick || "") : "",
          reporter: r.reporter ? r.reporter.nick : "",
          category: "other", details: r.reason || "", status: "open",
          created_at: r.created_at
        };
      });
      emit({ t: "moderation_data", reports: reports, mutes: [] });
      window.dispatchEvent(new CustomEvent("society:mod-queue", { detail: q }));
    });
  }

  function requireLogin(emit) {
    if (ME) return true;
    emit({ t: "guest_restricted", m: "Crie uma conta gratuita para usar este recurso." });
    return false;
  }

  /* ---------- roteador de mensagens antigas ---------- */
  function dispatch(m, emit) {
    var t = m.t;
    function fail(scope, err) {
      if (scope === "meta" || scope === "builds") emit({ t: "community_error", scope: scope, m: err.message });
      else if (scope === "tournament") emit({ t: "tournament_error", m: err.message });
      else if (scope === "profile") emit({ t: "profile_error", m: err.message });
      else if (scope === "settings") emit({ t: "settings_error", m: err.message });
      else if (scope === "report") emit({ t: "report_error", m: err.message });
      else if (scope === "moderation") emit({ t: "moderation_error", m: err.message });
      else emit({ t: "error", m: err.message });
    }

    switch (t) {
      case "session_login":
      case "login":
        return buildInit(emit).catch(function () { emit({ t: "session_invalid" }); });

      case "password_login":
        return api("/api/auth/login", { method: "POST", body: { identifier: m.nick, password: m.password } })
          .then(function () { return buildInit(emit); })
          .catch(function (err) { emit({ t: "error", m: err.message }); });

      case "password_register":
        return api("/api/auth/register", { method: "POST", body: {
            nick: m.nick || undefined, email: m.email || undefined,
            password: m.password, display_name: m.display_name || m.profile_name || undefined
          } })
          .then(function () { return buildInit(emit); })
          .catch(function (err) { emit({ t: "error", m: err.message }); });

      case "guest_login":
        guestInit(emit); return Promise.resolve();

      case "google_login":
        window.location.assign("/api/auth/google");
        return Promise.resolve();

      case "community_meta_list":
        return sendMeta(emit).catch(function (err) { fail("meta", err); });

      case "community_meta_submit":
        if (!requireLogin(emit)) return Promise.resolve();
        return api("/api/meta", { method: "POST", body: {
            hero: m.hero, lane: m.lane, tier: m.tier || undefined,
            patch: m.patch || undefined, note: m.notes || undefined
          } })
          .then(function (data) {
            emit({ t: "community_saved", scope: "meta",
              m: data.entry && data.entry.status === "approved"
                ? "Indicação publicada na meta!" : "Indicação enviada para a moderação. Obrigado!" });
            return sendMeta(emit);
          })
          .catch(function (err) { fail("meta", err); });

      case "community_meta_vote":
        if (!requireLogin(emit)) return Promise.resolve();
        return api("/api/meta/" + encodeURIComponent(m.id) + "/vote", { method: "POST",
            body: { vote: m.value === 1 ? "useful" : m.value === -1 ? "disagree" : null } })
          .then(function () { return sendMeta(emit); })
          .catch(function (err) { fail("meta", err); });

      case "community_build_list":
        return sendBuilds(emit, m).catch(function (err) { fail("builds", err); });

      case "community_build_submit":
        if (!requireLogin(emit)) return Promise.resolve();
        window.BUILD_REQUEST_SEQ = window.BUILD_REQUEST_SEQ || 0;
        var buildRequestId = 1000000 + (++window.BUILD_REQUEST_SEQ);
        return api("/api/builds", { method: "POST", body: {
            hero: m.hero, lane: m.lane,
            items: String(m.items || "").split(",").map(function (x) { return x.trim(); }).filter(Boolean),
            emblem: m.emblem || undefined, spell: m.spell || undefined,
            patch: m.patch || undefined, notes: m.notes || undefined
          } })
          .then(function (data) {
            emit({ t: "community_saved", scope: "builds",
              m: data.build && data.build.status === "approved"
                ? "Build publicada!" : "Build enviada para a moderação. Obrigado!" });
            return sendBuilds(emit, { sort: "popular", period: "all", request_id: buildRequestId });
          })
          .catch(function (err) { fail("builds", err); });

      case "community_build_vote":
        if (!requireLogin(emit)) return Promise.resolve();
        return api("/api/builds/" + encodeURIComponent(m.id) + "/like", { method: "POST", body: { vote: m.value } })
          .then(function () { return sendBuilds(emit, { sort: "popular", period: "all" }); })
          .catch(function (err) { fail("builds", err); });

      case "profile_view":
        return api("/api/users/" + encodeURIComponent(m.nick)).then(function (data) {
          var p = data.profile;
          var shape = profileShape(
            { nick: p.nick, created_at:p.created_at, equipped_frame:p.equipped_frame, equipped_banner:p.equipped_banner, display_name: p.display_name, avatar_url: p.avatar_url, banner_url: p.banner_url,
              role: p.role, is_streamer: p.is_streamer, rank: p.rank, lane: p.lane, main_hero: p.main_hero,
              favorite_heroes: p.favorite_heroes, game_id: p.game_id, bio: p.bio,
              profile_frame: p.profile_frame, profile_theme: p.profile_theme,
              profile_accent: p.profile_accent, profile_title: p.profile_title,
              avatar_shape: p.avatar_shape, name_color: p.name_color,
              visibility: p.visibility, details_hidden: p.details_hidden,
              show_stats: p.show_stats, show_activity: p.show_activity,
              stream_url: p.stream_url, stars: p.stars },
            p.stats, p.cosmetics);
          shape.builds = data.builds || [];
          emit({ t: "pview", nick: p.nick, p: shape });
        }).catch(function (err) { emit({ t: "error", m: err.message }); });

      case "profile_set": {
        if (!requireLogin(emit)) return Promise.resolve();
        var extras = loadExtras(ME.nick);
        ["title", "accent", "frame", "theme", "avatar_shape", "name_color", "visibility",
         "is_private", "show_stats", "show_activity", "stream_url", "stars"].forEach(function (k) {
          if (k in m) extras[k] = m[k];
        });
        if (m.avatar) extras.avatar = m.avatar;
        if (m.banner) extras.banner = m.banner;
        saveExtras(ME.nick, extras); // reserva local; a fonte da verdade é o D1
        var body = {
          display_name: m.display_name, rank: m.rank || null,
          lane: ROLE_TO_LANE[m.role] || null, main_hero: m.hero || null,
          game_id: m.gid || null, bio: m.bio || null
        };
        // Campos de aparência/privacidade persistidos (migration 0003).
        if ("title" in m && !document.getElementById("profileTitleInput")?.readOnly) body.profile_title = m.title || null;
        if ("accent" in m) body.profile_accent = m.accent || null;
        if ("frame" in m) body.profile_frame = m.frame || null;
        if ("theme" in m) body.profile_theme = m.theme || null;
        if ("avatar_shape" in m) body.avatar_shape = m.avatar_shape || null;
        if ("name_color" in m) body.name_color = m.name_color || null;
        if ("visibility" in m) body.visibility = m.visibility;
        else if ("is_private" in m) body.is_private = Boolean(m.is_private);
        if ("show_stats" in m) body.show_stats = Boolean(m.show_stats);
        if ("show_activity" in m) body.show_activity = Boolean(m.show_activity);
        if ("stream_url" in m) body.stream_url = m.stream_url || null;
        if ("stars" in m) body.stars = m.stars;
        if ("avatar" in m) body.avatar_url = m.avatar || null;
        if ("banner" in m) body.banner_url = m.banner || null;
        if ("avatar_r2_key" in m) body.avatar_r2_key = m.avatar_r2_key || null;
        if ("banner_r2_key" in m) body.banner_r2_key = m.banner_r2_key || null;
        if ("avatar_focal_x" in m) body.avatar_focal_x = m.avatar_focal_x;
        if ("avatar_focal_y" in m) body.avatar_focal_y = m.avatar_focal_y;
        if ("avatar_zoom" in m) body.avatar_zoom = m.avatar_zoom;
        if ("banner_focal_x" in m) body.banner_focal_x = m.banner_focal_x;
        if ("banner_focal_y" in m) body.banner_focal_y = m.banner_focal_y;
        if ("banner_zoom" in m) body.banner_zoom = m.banner_zoom;
        if (Array.isArray(m.favorite_heroes)) body.favorite_heroes = m.favorite_heroes;
        if (ME.needs_nick && m.username) body.nick = m.username;
        return api("/api/me/profile", { method: "POST", body: body })
          .then(function (data) {
            ME = data.user;
            emit({ t: "profile", p: profileShape(ME, PROFILE_STATS, null) });
          })
          .catch(function (err) { fail("profile", err); });
      }

      case "settings_set": {
        if (!requireLogin(emit)) return Promise.resolve();
        var ex = loadExtras(ME.nick);
        ex.notifications = m.notifications;
        ex.is_private = m.is_private; ex.show_stats = m.show_stats; ex.show_activity = m.show_activity;
        ex.visibility = m.is_private ? "private" : "public";
        saveExtras(ME.nick, ex); // reserva local; a fonte da verdade é o D1
        var sbody = {};
        if (m.notifications) sbody.notifications = m.notifications;
        if ("is_private" in m) sbody.visibility = m.is_private ? "private" : "public";
        if ("show_stats" in m) sbody.show_stats = Boolean(m.show_stats);
        if ("show_activity" in m) sbody.show_activity = Boolean(m.show_activity);
        return api("/api/me/profile", { method: "POST", body: sbody })
          .then(function (data) {
            ME = data.user;
            emit({ t: "settings", profile: profileShape(ME, PROFILE_STATS, null) });
          })
          .catch(function (err) { fail("settings", err); });
      }

      case "password_change":
        if (!requireLogin(emit)) return Promise.resolve();
        if (m.current) {
          // Troca direta: exige a senha atual (POST /api/auth/change-password).
          return api("/api/auth/change-password", { method: "POST", body: {
              current_password: m.current, new_password: m.new } })
            .then(function () {
              emit({ t: "password_changed", m: "Senha alterada com sucesso. Você continua conectado neste aparelho." });
            })
            .catch(function (err) { emit({ t: "password_error", m: err.message }); });
        }
        if (!ME.email) {
          emit({ t: "password_error", m: "Sua conta não tem email cadastrado, então não dá para redefinir a senha por aqui. Fale com a moderação no Discord." });
          return Promise.resolve();
        }
        return api("/api/auth/forgot-password", { method: "POST", body: { email: ME.email } })
          .then(function () {
            emit({ t: "password_changed", m: "Enviamos um link de redefinição para o seu email. Abra o link para escolher a nova senha." });
          })
          .catch(function (err) { emit({ t: "password_error", m: err.message }); });

      case "quiz_get":
        return loadQuiz().then(function (s) { emit(s); });

      case "quiz_answer": {
        if (!requireLogin(emit) || !QUIZ || QUIZ.done) return Promise.resolve();
        QUIZ.answers[QUIZ.idx] = m.i;
        if (QUIZ.idx < QUIZ.questions.length - 1) {
          QUIZ.idx += 1;
          emit(quizState());
          return Promise.resolve();
        }
        return api("/api/quiz/answer", { method: "POST", body: { answers: QUIZ.answers } })
          .then(function (data) {
            QUIZ = { done: true, fresh: true, score: data.score, total: data.total, results: data.results || [], coins: data.coins_awarded || 0 };
            if (ME) ME.coins = Number(ME.coins || 0) + Number(data.coins_awarded || 0);
            emit({ t: "quiz_result", ok: data.score > 0, reward: data.coins_awarded || 0, bonus: 0, state: quizState() });
            emit({ t: "me", coins: ME ? Number(ME.coins || 0) : 0, owned: [], equip: {} });
          })
          .catch(function (err) {
            if (err.status === 409) return loadQuiz().then(function (s) { emit(s); });
            emit({ t: "quiz_state", q: err.message, o: [], done: true, coins: 0, next_in: secondsToMidnight() });
          });
      }

      case "quiz_practice": {
        var pool = PRACTICE_QUESTIONS.map(function (q, i) { return i; })
          .filter(function (i) { return i !== m.exclude; });
        var idx = pool[Math.floor(Math.random() * pool.length)];
        PRACTICE = PRACTICE_QUESTIONS[idx];
        emit({ t: "quiz_practice", id: idx, q: PRACTICE.q, o: PRACTICE.o });
        return Promise.resolve();
      }

      case "quiz_practice_answer": {
        var q = PRACTICE_QUESTIONS[m.id] || PRACTICE;
        if (!q) return Promise.resolve();
        emit({ t: "quiz_practice_result", id: m.id, picked: m.i, correct: q.c, ok: m.i === q.c, explain: q.e });
        return Promise.resolve();
      }

      case "quiz_ranking":
        return api("/api/quiz/ranking?period=all").then(function (data) {
          var list = (data.ranking || []).map(function (r, i) {
            return {
              pos: i + 1, nick: r.nick, name: r.display_name || r.nick,
              hits: r.total != null ? r.total : (r.score || 0),
              accuracy: r.days ? Math.round(100 * (r.total || 0) / (r.days * 5)) : 0,
              me: Boolean(ME && r.nick === ME.nick)
            };
          });
          var mine = list.find(function (e) { return e.me; }) || null;
          emit({ t: "quiz_ranking", list: list, me: mine, players: list.length });
        }).catch(function () { emit({ t: "quiz_ranking", list: [], me: null, players: 0 }); });

      case "tournament_list":
        return sendTournaments(emit).catch(function (err) { fail("tournament", err); });

      case "tournament_register":
        if (!requireLogin(emit)) return Promise.resolve();
        return api("/api/tournaments/" + encodeURIComponent(m.id) + "/join",
            { method: "POST", body: { action: m.leave ? "leave" : "join" } })
          .then(function () {
            emit({ t: "tournament_saved", m: m.leave ? "Você saiu do torneio." : "Inscrição individual confirmada!" });
            return sendTournaments(emit);
          })
          .catch(function (err) { fail("tournament", err); });

      case "tournament_save": {
        if (!requireLogin(emit)) return Promise.resolve();
        var prizeCoins = parseInt(String(m.prize || "").replace(/\D/g, ""), 10) || 0;
        var payload = {
          title: m.title, description: m.description || undefined,
          max_entries: m.max_teams, prize_coins: prizeCoins,
          starts_at: m.start_at ? Math.floor(new Date(m.start_at).getTime() / 1000) : undefined
        };
        var req = m.id
          ? api("/api/tournaments/" + encodeURIComponent(m.id), { method: "PATCH", body: payload })
              .then(function () {
                if (m.status === "cancelled") {
                  return api("/api/tournaments/" + encodeURIComponent(m.id),
                    { method: "PATCH", body: { action: "cancel" } });
                }
              })
          : api("/api/tournaments", { method: "POST", body: payload })
              .then(function (data) {
                if (m.status !== "draft" && data.tournament) {
                  return api("/api/tournaments/" + encodeURIComponent(data.tournament.id),
                    { method: "PATCH", body: { action: "open" } });
                }
              });
        return req.then(function () {
            emit({ t: "tournament_saved", m: "Torneio salvo." });
            return sendTournaments(emit);
          })
          .catch(function (err) { fail("tournament", err); });
      }

      case "tournament_delete":
        if (!requireLogin(emit)) return Promise.resolve();
        return api("/api/tournaments/" + encodeURIComponent(m.id),
            { method: "PATCH", body: { action: "cancel" } })
          .then(function () {
            emit({ t: "tournament_saved", m: "Torneio cancelado (a API nova não exclui, cancela)." });
            return sendTournaments(emit);
          })
          .catch(function (err) { fail("tournament", err); });

      case "report_submit":
        if (!requireLogin(emit)) return Promise.resolve();
        return api("/api/reports", { method: "POST", body: {
            target_type: "user", target_id: m.target,
            reason: "[" + (m.category || "outro") + "] " + (m.details || "")
          } })
          .then(function () { emit({ t: "report_submitted", m: "Denúncia enviada. A moderação vai analisar." }); })
          .catch(function (err) { fail("report", err); });

      case "moderation_list":
        return sendModeration(emit).catch(function (err) { fail("moderation", err); });

      case "admin_roles_list":
        return api("/api/mod/users?limit=200").then(function (data) {
          var list = (data.users || []).map(function (u) {
            return {
              id: u.id, nick: u.nick, display_name: u.display_name, role: u.role || "user",
              coins: Number(u.coins || 0), status: u.status || "active", muted_until: u.muted_until || null,
              avatar: u.avatar_url || null, avatar_url: u.avatar_url || null,
              avatar_focal_x: u.avatar_focal_x, avatar_focal_y: u.avatar_focal_y, avatar_zoom: u.avatar_zoom,
              is_streamer: Boolean(u.is_streamer),
              frame: u.profile_frame || null, accent: u.profile_accent || null,
              google_linked: Boolean(u.google_linked), created_at: u.created_at || 0,
            };
          });
          if (ME && !list.some(function (a) { return a.nick === ME.nick; })) {
            list.unshift({ id: ME.id, nick: ME.nick, display_name: ME.display_name, role: ME.role, coins: Number(ME.coins || 0), status: "active", muted_until: null, avatar: ME.avatar_url || ME.avatar || null, avatar_url: ME.avatar_url || null, avatar_focal_x: ME.avatar_focal_x, avatar_focal_y: ME.avatar_focal_y, avatar_zoom: ME.avatar_zoom, is_streamer: Boolean(ME.is_streamer), google_linked: false, created_at: 0 });
          }
          emit({ t: "admin_roles", list: list });
        }).catch(function () {
          emit({ t: "admin_roles", list: ME ? [{ id: ME.id, nick: ME.nick, display_name: ME.display_name, role: ME.role, coins: Number(ME.coins || 0), status: "active", muted_until: null, avatar: ME.avatar_url || null, avatar_focal_x: ME.avatar_focal_x, avatar_focal_y: ME.avatar_focal_y, avatar_zoom: ME.avatar_zoom, is_streamer: Boolean(ME.is_streamer) }] : [] });
        });

      case "moderation_action": {
        if (!requireLogin(emit)) return Promise.resolve();
        var actionMap = {
          review: null, close: "resolve_report", dismiss: "dismiss_report",
          mute_10m: "mute", mute_1h: "mute", mute_24h: "mute"
        };
        var minutes = m.action === "mute_10m" ? 10 : m.action === "mute_1h" ? 60 : 1440;
        if (m.action === "review") {
          emit({ t: "moderation_saved", m: "Denúncia marcada em análise (registro local; a API nova mantém a denúncia aberta)." });
          return Promise.resolve();
        }
        var body = actionMap[m.action] === "mute"
          ? null
          : { action: actionMap[m.action], target_type: "report", target_id: m.id };
        var req2 = body
          ? api("/api/mod/action", { method: "POST", body: body })
          : api("/api/mod/queue").then(function (q) {
              var rep = (q.open_reports || []).find(function (r) { return String(r.id) === String(m.id); });
              var targetId = rep && rep.target ? rep.target.id : null;
              if (!targetId) throw new Error("Não foi possível identificar o jogador denunciado.");
              return api("/api/mod/action", { method: "POST", body: {
                action: "mute", target_type: "user", target_id: targetId, minutes: minutes } });
            });
        return req2.then(function () {
            emit({ t: "moderation_saved", m: "Ação registrada." });
            return sendModeration(emit);
          })
          .catch(function (err) { fail("moderation", err); });
      }

      case "moderation_unmute":
        if (!requireLogin(emit)) return Promise.resolve();
        return api("/api/mod/action", { method: "POST", body: {
            action: "unban", target_type: "user", target_id: m.target } })
          .then(function () {
            emit({ t: "moderation_saved", m: "Silenciamento removido." });
            return sendModeration(emit);
          })
          .catch(function (err) { fail("moderation", err); });

      case "admin_role_set":
        if (!requireLogin(emit)) return Promise.resolve();
        if (!["user", "mod", "admin"].includes(m.role)) {
          emit({ t: "admin_roles_error", m: "A API nova só aceita os papéis user, mod e admin (dev só via SQL no D1; beta/streamer/vip não existem nela)." });
          return Promise.resolve();
        }
        return api("/api/mod/action", { method: "POST", body: {
            action: "set_role", target_type: "user", target_id: m.nick, role: m.role } })
          .then(function () { emit({ t: "admin_roles_saved", m: "Papel atualizado." }); })
          .catch(function (err) { emit({ t: "admin_roles_error", m: err.message }); });

      case "admin_coins_adjust": {
        if (!requireLogin(emit)) return Promise.resolve();
        var grantAmount = Number(m.amount);
        var grantNote = String(m.note || "").trim();
        if (!Number.isInteger(grantAmount) || grantAmount <= 0) {
          emit({ t: "admin_roles_error", m: "Informe uma quantidade de moedas maior que zero." });
          return Promise.resolve();
        }
        if (grantNote.length < 3) {
          emit({ t: "admin_roles_error", m: "Informe o motivo da concessão (mínimo 3 caracteres)." });
          return Promise.resolve();
        }
        return api("/api/mod/action", { method: "POST", body: {
            action: "adjust_coins", target_type: "user", target_id: m.target_id,
            amount: grantAmount, note: grantNote,
            idempotency_key: m.idempotency_key || ("ui-grant:" + Date.now() + ":" + Math.random().toString(36).slice(2, 10)) } })
          .then(function (data) {
            emit({ t: "admin_roles_saved", m: "Moedas concedidas" + (data && data.balance != null ? " — novo saldo: " + data.balance : "") + ". Registrado no extrato." });
          })
          .catch(function (err) { emit({ t: "admin_roles_error", m: err.message }); });
      }

      case "admin_user_action": {
        if (!requireLogin(emit)) return Promise.resolve();
        var userAction = m.action === "ban" ? "ban" : m.action === "unban" ? "unban" : null;
        if (!userAction) {
          emit({ t: "admin_roles_error", m: "Ação inválida." });
          return Promise.resolve();
        }
        return api("/api/mod/action", { method: "POST", body: {
            action: userAction, target_type: "user", target_id: m.target_id } })
          .then(function () { emit({ t: "admin_roles_saved", m: userAction === "ban" ? "Usuário banido." : "Usuário reativado (banimento/silêncio removido)." }); })
          .catch(function (err) { emit({ t: "admin_roles_error", m: err.message }); });
      }

      case "mod_shop_items_list":
        return api("/api/mod/shop-items").then(function (data) {
          emit({ t: "mod_shop_items", items: data.items || [] });
        }).catch(function (err) { emit({ t: "mod_shop_items_error", m: err.message }); });

      case "mod_shop_item_create":
        if (!requireLogin(emit)) return Promise.resolve();
        return api("/api/mod/shop-items", { method: "POST", body: m.item || {} })
          .then(function () { emit({ t: "mod_shop_items_saved", m: "Item cadastrado na loja." }); })
          .catch(function (err) { emit({ t: "mod_shop_items_error", m: err.message }); });

      case "mod_shop_item_update":
        if (!requireLogin(emit)) return Promise.resolve();
        return api("/api/mod/shop-items", { method: "PATCH", body: Object.assign({ item_id: m.id }, m.item || {}) })
          .then(function () { emit({ t: "mod_shop_items_saved", m: "Item atualizado." }); })
          .catch(function (err) { emit({ t: "mod_shop_items_error", m: err.message }); });

      case "mod_shop_item_delete":
        if (!requireLogin(emit)) return Promise.resolve();
        return api("/api/mod/shop-items?id=" + encodeURIComponent(m.id), { method: "DELETE" })
          .then(function (data) { emit({ t: "mod_shop_items_saved", m: "Item excluído: " + ((data && data.name) || m.id) + "." }); })
          .catch(function (err) { emit({ t: "mod_shop_items_error", m: err.message }); });

      case "mod_shop_orders_list":
        return api("/api/mod/shop-orders").then(function (data) {
          emit({ t: "mod_shop_orders", orders: data.orders || [] });
        }).catch(function (err) { emit({ t: "mod_shop_orders_error", m: err.message }); });

      case "mod_shop_order_deliver":
        if (!requireLogin(emit)) return Promise.resolve();
        return api("/api/mod/shop-orders", { method: "POST", body: {
            action: "deliver", order_id: m.id, note: m.note || "" } })
          .then(function () { emit({ t: "mod_shop_orders_saved", m: "Pedido marcado como entregue." }); })
          .catch(function (err) { emit({ t: "mod_shop_orders_error", m: err.message }); });

      case "hero_contrib_list":
        emit({ t: "hero_contrib", hero: m.hero, list: [] });
        return Promise.resolve();
      case "hero_contrib_submit":
      case "hero_contrib_vote":
        emit({ t: "hero_contrib_error", m: "Contribuições de herói ainda não têm rota na API nova." });
        return Promise.resolve();

      case "buy":
      case "equip":
        emit({ t: "error", m: "Use a aba Loja para comprar e equipar cosméticos." });
        return Promise.resolve();

      default:
        // lobby/chat/DM/LFG/amigos/posts/live: fora desta versão. Avisar em vez
        // de fingir sucesso (nada de botão que parece funcionar e não faz nada).
        if (t.indexOf("dm_") === 0 || t.indexOf("lfg_") === 0 || t.indexOf("room") === 0 ||
            t.indexOf("friend_") === 0 || t === "stream_live_set") {
          emit({ t: "error", m: "Este recurso ainda não está disponível na Society nesta versão." });
        }
        return Promise.resolve();
    }
  }

  /* ---------- WebSocket falso ---------- */
  function FakeSocket() {
    this.readyState = 0;
    var self = this;
    setTimeout(function () {
      self.readyState = 1;
      if (typeof self.onopen === "function") self.onopen();
    }, 0);
  }
  FakeSocket.CONNECTING = 0; FakeSocket.OPEN = 1; FakeSocket.CLOSING = 2; FakeSocket.CLOSED = 3;
  FakeSocket.prototype.send = function (data) {
    var m;
    try { m = JSON.parse(data); } catch (e) { return; }
    var self = this;
    var emit = function (obj) {
      if (self.readyState !== 1) return;
      window.dispatchEvent(new CustomEvent("society:ws", { detail: obj }));
      if (typeof self.onmessage === "function") self.onmessage({ data: JSON.stringify(obj) });
    };
    Promise.resolve(dispatch(m, emit)).catch(function (err) {
      emit({ t: "error", m: err && err.message ? err.message : "Erro inesperado." });
    });
  };
  FakeSocket.prototype.close = function () {
    this.readyState = 3;
    if (typeof this.onclose === "function") this.onclose();
  };

  window.WebSocket = FakeSocket;
  window.SocietyApi = { api: api, me: function () { return ME; }, isGuest: function () { return GUEST; } };
})();
