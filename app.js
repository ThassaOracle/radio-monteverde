/* Radio MonteVerde — sito statico senza build né dipendenze.
   Player audio reale dopo interazione utente; metadati in onda via API now-playing. */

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

  /* Player reale: usa HTMLAudioElement solo dopo interazione utente (niente autoplay).
     Lo stato UI (pulsanti, classi is-playing, messaggi) deriva dagli eventi audio. */
  const player = document.getElementById("demoPlayer");
  const demoToggle = document.getElementById("demoToggle");
  const playerStatus = document.getElementById("playerStatus");
  const demoLabel = document.getElementById("demoToggleText");
  const miniPlayer = document.getElementById("miniPlayer");
  const miniToggle = document.getElementById("miniToggle");
  const miniLabel = document.getElementById("miniToggleText");
  const demoVolume = document.getElementById("demoVolume");

  if (player && demoToggle && playerStatus) {
    const STREAM_URL = "http://80.211.90.225/listen/radio_monteverde/radio.mp3";
    const PUBLIC_URL = "http://80.211.90.225/public/radio_monteverde";
    const NOWPLAYING_URL = "http://80.211.90.225/api/nowplaying/radio_monteverde";
    const NOWPLAYING_INTERVAL_MS = 60000;
    const NOWPLAYING_TIMEOUT_MS = 8000;
    const NOWPLAYING_FALLBACK = "In onda: informazioni non disponibili al momento.";
    /* In pagina HTTPS una risorsa HTTP viene bloccata dal browser (mixed content): non la richiediamo. */
    const blockedByMixedContent = window.location.protocol === "https:" && STREAM_URL.startsWith("http://");

    let audio = null;
    let wantsPlay = false; // intenzione utente: distingue pausa manuale da buffering/attesa rete

    const getAudio = () => {
      if (!audio) {
        audio = new Audio();
        audio.preload = "none";
        // Volume iniziale allineato allo slider (default 70) prima di qualsiasi riproduzione.
        const initialVolume = demoVolume ? Number(demoVolume.value) / 100 : 0.7;
        audio.volume = Number.isFinite(initialVolume) ? Math.min(1, Math.max(0, initialVolume)) : 0.7;
        bindAudioEvents(audio);
      }
      return audio;
    };

    const setStatus = (message) => {
      playerStatus.textContent = message;
    };

    const syncPlayingUI = (playing) => {
      const shortLabel = playing ? "Pausa" : "Avvia";
      const announcedLabel = playing ? "Metti in pausa la radio" : "Avvia la radio";

      demoToggle.setAttribute("aria-pressed", String(playing));
      demoToggle.setAttribute("aria-label", announcedLabel);
      if (demoLabel) demoLabel.textContent = shortLabel;

      if (miniToggle) {
        miniToggle.setAttribute("aria-pressed", String(playing));
        miniToggle.setAttribute("aria-label", announcedLabel);
      }
      if (miniLabel) miniLabel.textContent = shortLabel;

      player.classList.toggle("is-playing", playing);
      if (miniPlayer) miniPlayer.classList.toggle("is-playing", playing);
      document.body.classList.toggle("is-playing", playing);
    };

    const showMixedContentMessage = () => {
      // Messaggio esplicito con link pubblico; nessun elemento audio creato/avviato.
      playerStatus.textContent = "";
      const prefix = document.createTextNode(
        "Questa pagina è in HTTPS e lo stream è HTTP: il browser blocca l'audio misto. Apri il player pubblico: "
      );
      const link = document.createElement("a");
      link.href = PUBLIC_URL;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.textContent = PUBLIC_URL;
      playerStatus.append(prefix, link);
    };

    const bindAudioEvents = (media) => {
      // Gli eventi del media element sono la fonte di verità per lo stato visivo.
      media.addEventListener("playing", () => {
        syncPlayingUI(true);
        setStatus("In ascolto: Radio MonteVerde.");
      });

      media.addEventListener("pause", () => {
        syncPlayingUI(false);
        // Se la pausa non è stata richiesta dall'utente, manteniamo un messaggio neutro.
        if (!wantsPlay) {
          setStatus("Riproduzione in pausa.");
        }
      });

      media.addEventListener("waiting", () => {
        if (wantsPlay) {
          syncPlayingUI(true);
          setStatus("Buffering in corso...");
        }
      });

      media.addEventListener("stalled", () => {
        if (wantsPlay) {
          setStatus("Connessione lenta: buffering in corso...");
        }
      });

      media.addEventListener("canplay", () => {
        // Se l'utente ha chiesto play e il buffer è pronto, il browser proseguirà verso "playing".
        if (wantsPlay && media.paused) {
          setStatus("Pronto alla riproduzione...");
        }
      });

      media.addEventListener("error", () => {
        wantsPlay = false;
        syncPlayingUI(false);
        // Errore di rete/stream: messaggio chiaro e link pubblico come alternativa.
        playerStatus.textContent = "";
        const prefix = document.createTextNode("Impossibile riprodurre lo stream in questo momento. ");
        const link = document.createElement("a");
        link.href = PUBLIC_URL;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = "Apri il player pubblico";
        playerStatus.append(prefix, link, document.createTextNode("."));
      });
    };

    const startPlayback = () => {
      if (blockedByMixedContent) {
        showMixedContentMessage();
        return;
      }
      const media = getAudio();
      wantsPlay = true;
      syncPlayingUI(true); // feedback immediato al click, poi confermato da "playing"/"error"
      setStatus("Connessione allo stream...");
      // Imposta la sorgente solo al primo avvio reale (click), evitando richieste automatiche.
      if (!media.src) {
        media.src = STREAM_URL;
        media.load();
      }
      const playPromise = media.play();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch(() => {
          // play() rifiutata (es. blocco browser/policy): riportiamo stato coerente.
          wantsPlay = false;
          syncPlayingUI(false);
          setStatus("Riproduzione non avviata. Premi Avvia per riprovare.");
        });
      }
    };

    const stopPlayback = () => {
      wantsPlay = false;
      if (audio) {
        audio.pause();
      } else {
        syncPlayingUI(false);
        setStatus("Riproduzione in pausa.");
      }
    };

    const togglePlayback = () => {
      const isPlaying = audio ? !audio.paused : false;
      if (isPlaying || wantsPlay) {
        stopPlayback();
      } else {
        startPlayback();
      }
    };

    // Controlli volume: attivi sull'elemento audio reale.
    if (demoVolume) {
      demoVolume.disabled = false;
      demoVolume.addEventListener("input", () => {
        const value = Number(demoVolume.value) / 100;
        if (audio && Number.isFinite(value)) {
          audio.volume = Math.min(1, Math.max(0, value));
        } else if (!audio) {
          // Nessun audio ancora creato: il valore sarà applicato alla creazione.
        }
      });
    }

    demoToggle.addEventListener("click", togglePlayback);
    if (miniToggle) miniToggle.addEventListener("click", togglePlayback);

    // Stato iniziale esplicito: nessun avvio automatico, nessuna connessione.
    syncPlayingUI(false);
    if (blockedByMixedContent) {
      showMixedContentMessage();
    } else {
      setStatus("Pronto all'ascolto. Premi Avvia per partire.");
    }

    if (miniPlayer && "IntersectionObserver" in window) {
      const miniObserver = new IntersectionObserver((entries) => {
        const entry = entries[entries.length - 1];
        miniPlayer.hidden = entry.isIntersecting;
      }, { threshold: 0 });
      miniObserver.observe(player);
    }

    /* Metadati in onda: una richiesta alla volta, timeout e fallback neutro.
       Scrittura con textContent: i dati remote restano sempre testo semplice. */
    const programme = player.querySelector(".player-deck__programme");
    if (programme) {
      const nowPlayingBlockedByMixedContent = window.location.protocol === "https:"
        && NOWPLAYING_URL.startsWith("http://");
      const setNowPlayingText = (text) => {
        programme.textContent = text;
      };
      const readNowPlayingText = (payload) => {
        const song = payload && payload.now_playing && payload.now_playing.song;
        if (!song || typeof song !== "object") return null;
        const title = typeof song.title === "string" ? song.title.trim() : "";
        const artist = typeof song.artist === "string" ? song.artist.trim() : "";
        if (!title && !artist) return null;
        return title && artist ? `${title} — ${artist}` : (title || artist);
      };

      if (nowPlayingBlockedByMixedContent || typeof fetch !== "function"
          || typeof AbortController !== "function") {
        setNowPlayingText(NOWPLAYING_FALLBACK);
      } else {
        let nowPlayingInFlight = false;

        const refreshNowPlaying = () => {
          if (nowPlayingInFlight) return; // nessuna sovrapposizione tra richieste
          if (typeof navigator !== "undefined" && navigator.onLine === false) {
            setNowPlayingText(NOWPLAYING_FALLBACK);
            return;
          }
          nowPlayingInFlight = true;
          const controller = new AbortController();
          const timeoutId = window.setTimeout(() => controller.abort(), NOWPLAYING_TIMEOUT_MS);
          Promise.resolve()
            .then(() => fetch(NOWPLAYING_URL, {
              method: "GET",
              signal: controller.signal,
              cache: "no-store"
            }))
            .then((response) => {
              if (!response.ok) throw new Error("Risposta non valida");
              return response.json();
            })
            .then((payload) => {
              setNowPlayingText(readNowPlayingText(payload) || NOWPLAYING_FALLBACK);
            })
            .catch(() => {
              setNowPlayingText(NOWPLAYING_FALLBACK);
            })
            .finally(() => {
              window.clearTimeout(timeoutId);
              nowPlayingInFlight = false;
            });
        };

        refreshNowPlaying();
        window.setInterval(refreshNowPlaying, NOWPLAYING_INTERVAL_MS);
      }
    }
  }

  /* Palinsesto dimostrativo calcolato sull'orario locale del browser. */
  const scheduleItems = Array.from(document.querySelectorAll(".schedule-item"));
  const clock = document.getElementById("localClock");
  const currentTitle = document.getElementById("currentTitle");
  const currentWindow = document.getElementById("currentWindow");
  const currentNote = document.getElementById("currentNote");
  const nextTitle = document.getElementById("nextTitle");
  const nextWindow = document.getElementById("nextWindow");
  const timeFormatter = new Intl.DateTimeFormat("it-IT", { hour: "2-digit", minute: "2-digit" });

  /* Bozza locale della redazione: stessa chiave e stesse regole di admin.html. */
  const STORAGE_KEY = "rmv.schedule.v1";
  const SLOT_COUNT = 7;
  const TITLE_MAX = 80;
  const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;

  function normalizeTime(value) {
    if (typeof value !== "string") return null;
    const match = TIME_PATTERN.exec(value.trim());
    return match ? `${match[1]}:${match[2]}` : null;
  }

  /* Ritorna il piano valido oppure null: i titoli restano sempre testo semplice. */
  function validatePlan(input) {
    if (!input || typeof input !== "object") return null;
    if (input.version !== 1 || !Array.isArray(input.slots) || input.slots.length !== SLOT_COUNT) return null;

    const slots = [];
    for (let index = 0; index < input.slots.length; index += 1) {
      const raw = input.slots[index];
      if (!raw || typeof raw !== "object") return null;
      const title = typeof raw.title === "string" ? raw.title.trim() : "";
      if (!title || title.length > TITLE_MAX) return null;
      const start = normalizeTime(raw.start);
      const end = normalizeTime(raw.end);
      if (!start || !end) return null;
      slots.push({ title, start, end });
    }

    if (slots[0].start !== "00:00") return null;
    for (let index = 0; index < slots.length - 1; index += 1) {
      if (slots[index].start >= slots[index + 1].start) return null;
      if (slots[index].end !== slots[index + 1].start) return null;
    }
    if (slots[slots.length - 1].end !== "00:00") return null;

    return { version: 1, slots };
  }

  function readStoredPlan() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      let parsed = null;
      try {
        parsed = JSON.parse(raw);
      } catch (error) {
        return null;
      }
      return validatePlan(parsed);
    } catch (error) {
      return null;
    }
  }

  /* I predefiniti sono quelli già nel DOM, catturati prima di ogni piano salvato. */
  const defaultSlots = scheduleItems.map((item) => {
    const title = item.querySelector(".schedule-title");
    return {
      title: title ? title.textContent.trim() : "",
      start: item.dataset.start || "",
      end: item.dataset.end || ""
    };
  });

  function applyPlan(plan) {
    if (!plan || !Array.isArray(plan.slots) || plan.slots.length !== scheduleItems.length) return;
    scheduleItems.forEach((item, index) => {
      const slot = plan.slots[index];
      if (!slot) return;
      const title = item.querySelector(".schedule-title");
      const times = item.querySelectorAll("time");
      item.dataset.start = slot.start;
      item.dataset.end = slot.end;
      if (title) title.textContent = slot.title;
      if (times[0]) {
        times[0].textContent = slot.start;
        times[0].setAttribute("datetime", slot.start);
      }
      if (times[1]) {
        times[1].textContent = slot.end;
        times[1].setAttribute("datetime", slot.end);
      }
    });
  }

  /* Valid piano salvato prima del primo aggiornamento; dati non validi lasciano i predefiniti. */
  applyPlan(readStoredPlan() || { version: 1, slots: defaultSlots });

  window.addEventListener("storage", (event) => {
    if (event.key !== STORAGE_KEY && event.key !== null) return;
    applyPlan(readStoredPlan() || { version: 1, slots: defaultSlots });
    if (scheduleItems.length > 0) updateSchedule(new Date());
  });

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
    /* Ultima fascia → prima: il giorno riparte da 00:00. */
    const nextItem = active
      ? scheduleItems[(scheduleItems.indexOf(active) + 1) % scheduleItems.length]
      : null;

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

    if (nextTitle && nextWindow) {
      if (nextItem) {
        const title = nextItem.querySelector(".schedule-title");
        const times = nextItem.querySelectorAll("time");
        const windowText = times.length >= 2
          ? `${times[0].textContent.trim()}–${times[1].textContent.trim()}`
          : "—";
        nextTitle.textContent = title ? title.textContent.trim() : "Programma demo";
        nextWindow.textContent = `Fascia oraria demo: ${windowText}`;
      } else {
        nextTitle.textContent = "Nessun programma demo in questa fascia";
        nextWindow.textContent = "Fascia oraria demo: —";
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

  /* Reveal progressivo: solo potenziamento. Senza JS o con movimento ridotto
     il contenuto resta visibile; nessun scroll viene intercettato. */
  const prefersReducedMotion = typeof window.matchMedia === "function"
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  if ("IntersectionObserver" in window && !prefersReducedMotion) {
    const revealTargets = Array.from(document.querySelectorAll(
      ".hero-copy, .player-deck, .section-heading, .now-card, .schedule-item, .identity-art, .identity-copy, .contact-card"
    ));

    if (revealTargets.length > 0) {
      const revealObserver = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-revealed");
          revealObserver.unobserve(entry.target);
        });
      }, { root: null, rootMargin: "0px 0px -8% 0px", threshold: 0.05 });

      revealTargets.forEach((target) => {
        target.classList.add("reveal");
        revealObserver.observe(target);
      });
      document.documentElement.classList.add("has-reveal");
    }
  }
})();
