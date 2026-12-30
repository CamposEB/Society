/* /js/role-colors.js
   O nome é sempre branco e forte; a cor do cargo vive só no selo verificado
   e na pílula de sigla (profile.js). Este módulo mantém as cores/siglas por
   cargo e limpa qualquer cor antiga do nome.
   Uso: RoleColors.apply(elemento, perfil) — perfil precisa ter `role`. */
(function () {
  "use strict";

  var ROLES = {
    dev:   { label: "DEV",  className: "role-name-dev",   color: "#ff5d6c" },
    admin: { label: "ADM",  className: "role-name-admin", color: "#5795ff" },
    mod:   { label: "MOD",  className: "role-name-mod",   color: "#5795ff" },
    beta:  { label: "Beta", className: "role-name-beta",  color: "#ff9d2e" },
    streamer: { label: "Streamer", className: "role-name-streamer", color: "#bb77ff" },
    vip:   { label: "VIP", className: "role-name-vip", color: "#f0c45a" }
  };

  var ALIASES = {
    administrador: "admin", administrator: "admin",
    moderador: "mod", moderator: "mod", moderação: "mod", moderacao: "mod",
    desenvolvedor: "dev", developer: "dev",
    "beta tester": "beta", betatester: "beta", tester: "beta"
  };

  var CLASSES = Object.keys(ROLES).map(function (key) { return ROLES[key].className; });

  function normalize(raw) {
    var key = String(raw || "").toLocaleLowerCase("pt-BR").trim();
    if (!key) return "";
    return ROLES[key] ? key : (ALIASES[key] || "");
  }

  function keyFor(profile) {
    if (!profile) return "";
    var direct = normalize(profile.role);
    if (direct) return direct;
    var roles = Array.isArray(profile.community_roles) ? profile.community_roles : [];
    for (var i = 0; i < roles.length; i++) {
      var key = normalize(roles[i]);
      if (key) return key;
    }
    if (profile.is_streamer || profile.isStreamer || profile.streamer) return "streamer";
    if (profile.is_vip || profile.isVip || profile.vip) return "vip";
    return "";
  }

  function preference(profile) {
    var pref = String((profile && profile.name_color) || "").toLocaleLowerCase("pt-BR").trim();
    if (pref === "role" || pref === "default") return pref;
    return keyFor(profile) ? "role" : "default";
  }

  function enabled(profile) {
    return preference(profile) === "role" && Boolean(keyFor(profile));
  }

  function apply(element, profile) {
    if (!element) return;
    // Nome branco sempre: só remove a cor antiga de cargo, nunca aplica outra.
    element.classList.remove("role-name");
    CLASSES.forEach(function (className) { element.classList.remove(className); });
    element.removeAttribute("data-role-name");
    element.style.removeProperty("--role-color");
    element.style.removeProperty("color");
  }

  function label(profileOrRole) {
    var key = typeof profileOrRole === "string" ? normalize(profileOrRole) : keyFor(profileOrRole);
    return key ? ROLES[key].label : "";
  }

  function color(profileOrRole) {
    var key = typeof profileOrRole === "string" ? normalize(profileOrRole) : keyFor(profileOrRole);
    return key ? ROLES[key].color : "";
  }

  window.RoleColors = {
    ROLES: ROLES,
    keyFor: keyFor,
    preference: preference,
    enabled: enabled,
    apply: apply,
    label: label,
    color: color
  };
})();
