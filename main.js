(() => {
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const clamp = (value, min, max) => Math.min(Math.max(value, min), max);
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const root = document.documentElement;

  // Run `callback(element, index)` once per element, the first time it scrolls into view.
  // `index` is the element's position within the batch that entered together (used to stagger).
  const observeOnce = (elements, options, callback) => {
    const observer = new IntersectionObserver((entries) => {
      entries
        .filter((entry) => entry.isIntersecting)
        .forEach((entry, index) => {
          observer.unobserve(entry.target);
          callback(entry.target, index);
        });
    }, options);
    elements.forEach((el) => observer.observe(el));
  };

  // Splash: the head script flags the first visit of a session with .splash-on
  const splash = $(".splash");
  const skipSplash = () => {
    if (!splash?.isConnected) return;
    root.classList.add("splash-skip");
    splash.remove();
    // Replay the hero entrance now that its delay is gone.
    $(".hero").getAnimations({ subtree: true }).forEach((animation) => (animation.currentTime = 0));
  };
  if (root.classList.contains("splash-on")) {
    splash.addEventListener("click", skipSplash);
    splash.addEventListener("animationend", (event) => event.animationName === "curtain" && splash.remove());
  } else {
    splash?.remove();
  }

  // Navbar: mobile menu and active section link
  const navbar = $("#navbar");
  const menuToggle = $("#menu-toggle");
  const navLinks = $("#nav-links");
  const links = $$("a", navLinks);

  const setMenu = (open) => {
    navLinks.classList.toggle("open", open);
    menuToggle.classList.toggle("open", open);
    menuToggle.setAttribute("aria-expanded", String(open));
  };
  menuToggle.addEventListener("click", () => setMenu(!navLinks.classList.contains("open")));
  links.forEach((link) => link.addEventListener("click", () => setMenu(false)));
  addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    setMenu(false);
    skipSplash();
  });

  const sectionObserver = new IntersectionObserver(
    (entries) =>
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        links.forEach((a) => a.classList.toggle("active", a.hash === `#${entry.target.id}`));
      }),
    { rootMargin: "-45% 0px -50% 0px" }
  );
  links.forEach((a) => {
    const section = $(a.hash);
    if (section) sectionObserver.observe(section);
  });

  // Services: highlight the hovered, focused or clicked card
  const servicesGrid = $(".services-grid");
  const activateService = (event) => {
    const card = event.target.closest(".service-card");
    if (!card) return;
    $$(".service-card", servicesGrid).forEach((c) => c.classList.toggle("is-active", c === card));
  };
  ["pointerover", "focusin", "click"].forEach((type) => servicesGrid.addEventListener(type, activateService));

  // Counters: markup holds the final value, so the page is correct without JS
  if (!reduceMotion) {
    observeOnce($$("[data-count]"), { threshold: 0.6 }, (el) => {
      const target = Number(el.dataset.count);
      const duration = 1600;
      const start = performance.now();
      const step = (now) => {
        const progress = Math.min((now - start) / duration, 1);
        el.textContent = Math.round(target * (1 - (1 - progress) ** 3));
        if (progress < 1) requestAnimationFrame(step);
      };
      el.textContent = 0;
      requestAnimationFrame(step);
    });
  }

  // Reveal on scroll: items that enter together appear one after another,
  // and their classes are dropped once the animation ends
  if (!reduceMotion) {
    const targets = $$(".section-head, .service-card, .info-card, .tl-item, .project-mini, .stack-tile, .about-inner > *, .contact-info");
    targets.forEach((el) => el.classList.add("reveal"));
    observeOnce(targets, { threshold: 0.15 }, (el, index) => {
      el.style.animationDelay = `${Math.min(index, 5) * 80}ms`; // capped so big batches never feel slow
      el.classList.add("visible");
      el.addEventListener("animationend", function done(event) {
        if (event.target !== el) return; // ignore animations of child elements
        el.classList.remove("reveal", "visible");
        el.style.animationDelay = "";
        el.removeEventListener("animationend", done);
      });
    });
  }

  // Project cards tilt toward the pointer (fine pointers only)
  if (!reduceMotion && matchMedia("(hover: hover) and (pointer: fine)").matches) {
    $$(".project-mini").forEach((card) => {
      card.addEventListener("pointermove", (event) => {
        const rect = card.getBoundingClientRect();
        card.style.setProperty("--ry", `${((event.clientX - rect.left) / rect.width - 0.5) * 10}deg`);
        card.style.setProperty("--rx", `${-((event.clientY - rect.top) / rect.height - 0.5) * 10}deg`);
      });
      card.addEventListener("pointerleave", () => ["--rx", "--ry"].forEach((name) => card.style.removeProperty(name)));
    });
  }

  // Scroll pipeline: one rAF-throttled pass, layout reads first and writes after
  const progressBar = $(".scroll-progress");
  const watermarks = $$(".watermark");
  const timelines = $$(".tl-list");
  let frameQueued = false;

  const frame = () => {
    frameQueued = false;
    const viewport = innerHeight;
    const trigger = viewport * 0.6;
    const maxScroll = root.scrollHeight - viewport;

    const marks = reduceMotion
      ? []
      : watermarks.map((el) => {
          const rect = el.parentElement.getBoundingClientRect();
          return { el, visible: rect.bottom > 0 && rect.top < viewport, offset: rect.top + rect.height / 2 - viewport / 2 };
        });
    const lists = timelines.map((list) => ({
      list,
      rect: list.getBoundingClientRect(),
      dots: $$(".tl-item", list).map((item) => {
        const dot = $(".tl-dot", item).getBoundingClientRect();
        return { item, reached: dot.top + dot.height / 2 < trigger };
      }),
    }));

    navbar.classList.toggle("scrolled", scrollY > 10);
    progressBar.style.setProperty("--p", maxScroll > 0 ? clamp(scrollY / maxScroll, 0, 1) : 0);
    marks.forEach(({ el, visible, offset }) => visible && (el.style.translate = `0 ${clamp(-offset * 0.08, -40, 40)}px`));
    lists.forEach(({ list, rect, dots }) => {
      list.style.setProperty("--tl-progress", `${(clamp(trigger - rect.top, 0, rect.height) / rect.height) * 100}%`);
      dots.forEach(({ item, reached }) => item.classList.toggle("reached", reached));
    });
  };
  const queueFrame = () => {
    if (frameQueued) return;
    frameQueued = true;
    requestAnimationFrame(frame);
  };
  addEventListener("scroll", queueFrame, { passive: true });
  addEventListener("resize", queueFrame);
  frame();

  $("#year").textContent = new Date().getFullYear();
})();
