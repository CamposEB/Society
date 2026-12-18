/* auth.js — Fase 3: login do site antigo ligado na API nova.
   Discord (OAuth) + nick/email e senha + visitante. Google dormente:
   os botões continuam ocultos até as credenciais existirem. */
(function () {
  "use strict";
  var loginTab = document.getElementById("authLoginTab");
  var registerTab = document.getElementById("authRegisterTab");
  var loginPanel = document.getElementById("authLoginPanel");
  var registerPanel = document.getElementById("authRegisterPanel");
  var message = document.getElementById("googleAuthMessage");
  var err = document.getElementById("err");

  function setAuthMode(mode) {
    var registering = mode === "register";
    loginPanel.hidden = registering;
    registerPanel.hidden = !registering;
    loginTab.classList.toggle("is-active", !registering);
    registerTab.classList.toggle("is-active", registering);
    loginTab.setAttribute("aria-selected", String(!registering));
    registerTab.setAttribute("aria-selected", String(registering));
    message.textContent = "";
    err.textContent = "";
  }
  loginTab.addEventListener("click", function () { setAuthMode("login"); });
  registerTab.addEventListener("click", function () { setAuthMode("register"); });

  try {
    if (sessionStorage.getItem("society.auth_mode") === "register") {
      sessionStorage.removeItem("society.auth_mode");
      setAuthMode("register");
    }
  } catch (e) {}

  var params = new URLSearchParams(location.search);
  var ERROS = {
    "oauth-nao-configurado": "O login com Discord ainda não foi configurado neste servidor. Use nick/email e senha.",
    "oauth-invalido": "A tentativa de login com Discord expirou ou foi cancelada. Tente de novo.",
    "oauth-falhou": "Não foi possível concluir o login com Discord. Tente de novo ou entre com nick/email e senha.",
    "conta-suspensa": "Esta conta está suspensa. Se achar que é um erro, fale com a moderação no Discord.",
    "conta-existente": "Este email já está vinculado a outro login social. Entre com aquele provedor ou com email e senha."
  };
  if (params.has("erro")) {
    err.textContent = ERROS[params.get("erro")] || "Algo não saiu como esperado. Tente de novo.";
  }

  document.getElementById("createPasswordAccount").addEventListener("click", function () {
    var nick = document.getElementById("registerNick").value.trim();
    var emailEl = document.getElementById("registerEmail");
    var email = emailEl ? emailEl.value.trim() : "";
    var password = document.getElementById("registerPassword").value;
    var confirm = document.getElementById("registerPasswordConfirm").value;
    err.textContent = "";
    if (!/^[A-Za-z0-9_]{3,14}$/.test(nick)) {
      err.textContent = "Escolha um nick de 3 a 14 letras, números ou _.";
      return;
    }
    if (password.length < 8) {
      err.textContent = "A senha precisa ter pelo menos 8 caracteres.";
      return;
    }
    if (password !== confirm) {
      err.textContent = "A confirmação não corresponde à senha.";
      return;
    }
    message.textContent = "Criando sua conta…";
    if (typeof window.societyPasswordRegister === "function") {
      window.societyPasswordRegister({ nick: nick, email: email || undefined, password: password });
    }
  });

  var guestButton = document.getElementById("guestLogin");
  if (guestButton) {
    guestButton.addEventListener("click", function () {
      if (typeof window.societyGuestLogin === "function") window.societyGuestLogin();
    });
  }

  /* Conta nova via Discord nasce sem nick definitivo (needs_nick):
     pede o nick usando o diálogo que já existia na tela antiga. */
  var nickDialog = document.getElementById("googleProfileDialog");
  var nickForm = document.getElementById("googleProfileForm");
  var nickInput = document.getElementById("googleProfileName");
  var nickTitle = document.getElementById("googleProfileTitle");
  window.addEventListener("society:ws", function (ev) {
    var m = ev.detail || {};
    if (m.t === "init" && m.needs_nick && nickDialog && !nickDialog.open) {
      if (nickTitle) nickTitle.textContent = "Escolha seu nick";
      nickInput.value = "";
      nickInput.maxLength = 14;
      nickInput.placeholder = "3 a 14 letras, números ou _";
      setTimeout(function () {
        try { nickDialog.showModal(); nickInput.focus(); } catch (e) {}
      }, 300);
    }
  });
  if (nickForm) {
    nickForm.addEventListener("submit", function (event) {
      event.preventDefault();
      var nick = nickInput.value.trim();
      if (!/^[A-Za-z0-9_]{3,14}$/.test(nick)) {
        err.textContent = "Escolha um nick de 3 a 14 letras, números ou _.";
        return;
      }
      fetch("/api/me/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ nick: nick })
      }).then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          if (!res.ok) throw new Error(data.error || "Não foi possível salvar o nick.");
          location.href = "/";
        });
      }).catch(function (e) { err.textContent = e.message; });
    });
  }
  var nickCancel = document.getElementById("googleProfileCancel");
  if (nickCancel) nickCancel.addEventListener("click", function () { nickDialog.close(); });
})();
