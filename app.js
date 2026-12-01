/* Radio MonteVerde — mockup statico.
   Nessun elemento <audio>, nessun fetch/XHR, nessuna connessione a una stazione reale. */

(() => {
  "use strict";

  /* Menu mobile */
  const menuButton = document.querySelector(".menu-toggle");
  const siteNav = document.getElementById("site-nav");

  if (menuButton && siteNav) {
    const setMenuOpen = (open) => {
      menuButton.setAttribute("aria-expanded", String(open));
      siteNav.classList.toggle("is-open", open);
    };

    menuButton.addEventListener("click", () => {
      const isOpen = menuButton.getAttribute("aria-expanded") === "true";
      setMenuOpen(!isOpen);
    });

    siteNav.addEventListener("click", (event) => {
      const target = event.target;
      if (target instanceof Element && target.closest("a")) {
        setMenuOpen(false);
      }
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && menuButton.getAttribute("aria-expanded") === "true") {
        setMenuOpen(false);
        menuButton.focus();
      }
    });

    const desktopView = window.matchMedia("(min-width: 721px)");
    const closeOnDesktop = (event) => {
      if (event.matches) setMenuOpen(false);
    };
    if (typeof desktopView.addEventListener === "function") {
      desktopView.addEventListener("change", closeOnDesktop);
    } else {
      desktopView.addListener(closeOnDesktop);
    }
  }

  /* Demo player: cambia solo lo stato visibile e annunciato, senza avviare audio. */
  const player = document.getElementById("demoPlayer");
  const demoToggle = document.getElementById("demoToggle");
  const playerStatus = document.getElementById("playerStatus");

  if (player && demoToggle && playerStatus) {
    demoToggle.addEventListener("click", () => {
      const isPlaying = demoToggle.getAttribute("aria-pressed") !== "true";
      demoToggle.setAttribute("aria-pressed", String(isPlaying));
      demoToggle.setAttribute("aria-label", isPlaying ? "Metti in pausa anteprima" : "Avvia anteprima");
      player.classList.toggle("is-playing", isPlaying);
      playerStatus.textContent = isPlaying
        ? "Demo attiva: riproduzione simulata."
        : "Anteprima in pausa. Nessun audio.";
    });
  }

  /* Palinsesto dimostrativo calcolato sull'orario locale del browser. */
  const scheduleItems = Array.from(document.querySelectorAll(".schedule-item"));
  const clock = document.getElementById("localClock");
  const currentTitle = document.getElementById("currentTitle");
  const currentWindow = document.getElementById("currentWindow");
  const currentNote = document.getElementById("currentNote");
  const timeFormatter = new Intl.DateTimeFormat("it-IT", { hour: "2-digit", minute: "2-digit" });

  function toMinutes(value, isEnd) {
    const parts = value.split(":").map(Number);
    const minutes = (parts[0] || 0) * 60 + (parts[1] || 0);
    return isEnd && minutes === 0 ? 24 * 60 : minutes;
  }

  function isActive(item, nowMinutes) {
    const start = toMinutes(item.dataset.start, false);
    let end = toMinutes(item.dataset.end, true);
    if (end <= start) end += 24 * 60;
    return [nowMinutes, nowMinutes + 24 * 60].some((moment) => moment >= start && moment < end);
  }

  function updateSchedule(date) {
    const nowMinutes = date.getHours() * 60 + date.getMinutes();
    const active = scheduleItems.find((item) => isActive(item, nowMinutes)) || null;

    scheduleItems.forEach((item) => {
      const isCurrent = item === active;
      const badge = item.querySelector(".current-badge");
      item.classList.toggle("is-current", isCurrent);
      if (isCurrent) {
        item.setAttribute("aria-current", "true");
      } else {
        item.removeAttribute("aria-current");
      }
      if (badge) badge.hidden = !isCurrent;
    });

    if (clock) {
      const hours = String(date.getHours()).padStart(2, "0");
      const minutes = String(date.getMinutes()).padStart(2, "0");
      clock.textContent = timeFormatter.format(date);
      clock.setAttribute("datetime", `${hours}:${minutes}`);
    }

    if (currentTitle && currentWindow) {
      if (active) {
        const title = active.querySelector(".schedule-title");
        const times = active.querySelectorAll("time");
        const windowText = times.length >= 2
          ? `${times[0].textContent.trim()}–${times[1].textContent.trim()}`
          : "—";
        currentTitle.textContent = title ? title.textContent.trim() : "Programma demo";
        currentWindow.textContent = `Fascia oraria demo: ${windowText}`;
      } else {
        currentTitle.textContent = "Nessun programma demo in questa fascia";
        currentWindow.textContent = "Fascia oraria demo: —";
      }
    }

    if (currentNote) {
      currentNote.textContent = "Simulazione locale: nessuna chiamata di rete, nessun dato da AzuraCast o API reali.";
    }
  }

  if (scheduleItems.length > 0) {
    updateSchedule(new Date());
    window.setInterval(() => updateSchedule(new Date()), 30000);
  }

  /* Navigazione a scene: aggiorna link attivo e aria-current senza toccare player o palinsesto. */
  const sceneLinks = Array.from(document.querySelectorAll(".scene-nav__link"));
  const sceneSections = sceneLinks
    .map((link) => {
      const href = link.getAttribute("href");
      return href && href.startsWith("#") ? document.querySelector(href) : null;
    })
    .filter((section) => section instanceof HTMLElement);
  let activeSceneIndex = -1;

  function setActiveScene(index) {
    if (index === activeSceneIndex || !sceneLinks[index]) return;
    activeSceneIndex = index;
    sceneLinks.forEach((link, linkIndex) => {
      const isActive = linkIndex === index;
      link.classList.toggle("is-active", isActive);
      if (isActive) {
        link.setAttribute("aria-current", "location");
      } else {
        link.removeAttribute("aria-current");
      }
    });
  }

  function syncActiveSceneFromPosition() {
    const anchor = window.innerHeight * 0.45;
    let current = 0;
    sceneSections.forEach((section, index) => {
      if (section.getBoundingClientRect().top <= anchor) current = index;
    });
    setActiveScene(current);
  }

  if (sceneLinks.length > 0 && sceneSections.length === sceneLinks.length) {
    syncActiveSceneFromPosition();

    if ("IntersectionObserver" in window) {
      const sceneObserver = new IntersectionObserver(
        () => syncActiveSceneFromPosition(),
        { root: null, rootMargin: "-45% 0px -45% 0px", threshold: 0 }
      );
      sceneSections.forEach((section) => sceneObserver.observe(section));
    } else {
      window.addEventListener("scroll", syncActiveSceneFromPosition, { passive: true });
    }

    window.addEventListener("hashchange", () => {
      const id = window.location.hash.replace(/^#/, "");
      const index = sceneSections.findIndex((section) => section.id === id);
      if (index >= 0) setActiveScene(index);
    });
  }
})();
