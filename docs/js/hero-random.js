(function () {
  "use strict";

  let dialog = null;
  let rollPending = false;

  function toast(message) {
    if (window.SocietyToast) window.SocietyToast(message);
  }

  function pickHero() {
    const catalog = window.HERO_CATALOG || [];
    if (!catalog.length) return null;
    return catalog[Math.floor(Math.random() * catalog.length)];
  }

  function renderHero(hero) {
    if (!dialog || !hero) return;
    const image = dialog.querySelector(".random-hero-image");
    const name = dialog.querySelector(".random-hero-name");
    const role = dialog.querySelector(".random-hero-role");
    const url = window.HeroCatalog?.imageUrl ? window.HeroCatalog.imageUrl(hero) : "";

    name.textContent = hero.name || "Herói";
    role.textContent = Array.isArray(hero.roles) && hero.roles.length
      ? hero.roles.map((item) => window.HeroCatalog?.roleLabel?.(item) || item).join(" / ")
      : "Herói";
    image.src = url || "/assets/skin-placeholder.svg";
    image.alt = hero.name ? `Retrato de ${hero.name}` : "Retrato do herói sorteado";
    image.hidden = false;
  }

  function closeDialog() {
    if (!dialog) return;
    const current = dialog;
    dialog = null;
    if (current.open) current.close();
    current.remove();
  }

  function buildDialog(hero) {
    closeDialog();

    const modal = document.createElement("dialog");
    modal.className = "random-hero-dialog";
    modal.setAttribute("aria-labelledby", "randomHeroTitle");

    const card = document.createElement("div");
    card.className = "random-hero-card";
    const eyebrow = document.createElement("p");
    eyebrow.className = "random-hero-eyebrow";
    eyebrow.textContent = "O DESTINO ESCOLHEU";
    const image = document.createElement("img");
    image.className = "random-hero-image";
    image.loading = "eager";
    image.onerror = () => {
      image.onerror = null;
      image.src = "/assets/skin-placeholder.svg";
    };
    const title = document.createElement("h2");
    title.className = "random-hero-name";
    title.id = "randomHeroTitle";
    const role = document.createElement("p");
    role.className = "random-hero-role";
    const again = document.createElement("button");
    again.className = "random-hero-again";
    again.type = "button";
    again.textContent = "Sortear Novamente";
    const close = document.createElement("button");
    close.className = "random-hero-close";
    close.type = "button";
    close.textContent = "Fechar";

    again.addEventListener("click", () => renderHero(pickHero()));
    close.addEventListener("click", closeDialog);
    modal.addEventListener("click", (event) => {
      if (event.target === modal) closeDialog();
    });
    modal.addEventListener("close", () => {
      if (dialog === modal) dialog = null;
      modal.remove();
    });

    card.append(eyebrow, image, title, role, again, close);
    modal.append(card);
    document.body.append(modal);
    dialog = modal;
    renderHero(hero);
    modal.showModal();
    close.focus();
  }

  window.sortearHeroi = async function () {
    if (rollPending) return;
    rollPending = true;
    try {
      if (window.HERO_CATALOG_READY && typeof window.HERO_CATALOG_READY.then === "function") {
        await window.HERO_CATALOG_READY;
      }
      const hero = pickHero();
      if (!hero) {
        toast("Não foi possível carregar o catálogo de heróis.");
        return;
      }
      buildDialog(hero);
    } catch (error) {
      console.warn("[hero-random] falha ao carregar catálogo", error);
      toast("Não foi possível carregar o catálogo de heróis.");
    } finally {
      rollPending = false;
    }
  };

  document.addEventListener("click", (event) => {
    if (event.target.closest?.("#btnRandomHero")) {
      event.preventDefault();
      window.sortearHeroi();
    }
  });
})();
