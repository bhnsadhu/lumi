(() => {
  const pages = document.querySelectorAll("article[lang]");
  const menu = document.querySelector("#language");
  const storageKey = "lumi-language";
  const labels = { en: "Language", es: "Idioma", fr: "Langue" };

  function show(language) {
    const code = Object.hasOwn(labels, language) ? language : "en";
    for (const page of pages) {
      page.hidden = page.lang !== code;
      if (!page.hidden) document.title = page.dataset.title + " · Lumi";
    }
    document.documentElement.lang = code;
    menu.value = code;
    menu.setAttribute("aria-label", labels[code]);
    menu.hidden = false;
  }

  function loadLanguage() {
    let choice;
    try {
      choice = localStorage.getItem(storageKey);
    } catch {
      // A blocked storage area should still allow switching languages.
    }
    show(choice || navigator.language.split("-")[0]);
  }

  menu.addEventListener("change", () => {
    show(menu.value);
    try {
      localStorage.setItem(storageKey, menu.value);
    } catch {
      // Keep the chosen language for this page visit.
    }
  });
  loadLanguage();
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) loadLanguage();
  });
})();
