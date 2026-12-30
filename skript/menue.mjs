// Menü: Ohne dieses Skript funktioniert es über details und summary vollständig. Das Skript schliesst nur:
// Escape schliesst das innerste offene Menü und setzt den Fokus auf seinen Knopf zurück, ein Klick daneben und ein
// Fokus ausserhalb des Menüs schliessen alles, damit das offene Menü nie etwas Fokussiertes verdeckt.
// Öffnet sich ein Untermenü, schliessen die anderen.

const nav = document.querySelector('.menue');

if (nav) {
  document.documentElement.classList.add('menue-js');
  const offene = () => [...nav.querySelectorAll('details[open]')];
  const schliesseAlle = () => {
    for (const d of offene()) d.open = false;
  };

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const liste = offene();
    if (!liste.length) return;
    const innerstes = liste[liste.length - 1];
    const fokusImMenue = nav.contains(document.activeElement);
    innerstes.open = false;
    if (fokusImMenue) innerstes.querySelector(':scope > summary')?.focus();
  });

  document.addEventListener('pointerdown', (e) => {
    if (!nav.contains(e.target)) schliesseAlle();
  });

  nav.addEventListener('focusout', (e) => {
    if (e.relatedTarget && !nav.contains(e.relatedTarget)) schliesseAlle();
  });

  for (const d of nav.querySelectorAll('.menue-unter')) {
    d.addEventListener('toggle', () => {
      if (!d.open) return;
      for (const andere of nav.querySelectorAll('.menue-unter[open]')) if (andere !== d) andere.open = false;
    });
  }
}

// Kopf auf Handys und auf niedrigen Fenstern: Er scrollt wie immer mit der Seite hinaus und kommt zurück, sobald jemand
// hochscrollt. So ist das Menü von überall mit einem Wisch da und nimmt beim Lesen keinen Platz. Auf breiten Fenstern
// steht er allein über den Stil fest (--kopf-fest in basis.css), dort tut dieser Teil nichts.
// Klassen an html: kopf-mit (haftet oben, hinausgeschoben), kopf-da (steht im Bild), kopf-weich (Übergang an).
const html = document.documentElement;
const kopf = document.querySelector('.kopf');

if (kopf) {
  const WEG = 8; // so viele Pixel hinunter, bis er geht
  const DA = 24; // so viele hinauf, bis er kommt; das Nachfedern beim Wischen holt ihn nicht
  const ANLAUF_MS = 1500; // so lange wartet ein Sprung auf sein erstes Scrollen
  const RUHE_MS = 200; // so lange ohne Scrollen, dann ist er gelandet
  // Startseite: In der Fahrt ist der Gebäudeplan die Navigation, der Kopf läge dort über den Tafeln.
  const fahrtEnde = document.querySelector('main[data-fahrt] #ausbildung');
  // Beide erst beim ersten Scrollen und nach einer Grössenänderung gelesen: kein Layout beim Laden und keins je Bild.
  let ruht = null; // nichts zu tun: Er steht über den Stil fest, oder er nähme mit sehr grosser Schrift ein Drittel des Bildes ein
  let hoehe = 0; // Höhe des Kopfs mit geschlossenem Menü
  let y = 0;
  let wende = 0; // Scrolllage beim letzten Richtungswechsel
  let abwaerts = true;
  let springt = false;
  let frist = 0;
  let geplant = false;

  const hat = (k) => html.classList.contains(k);
  const menueOffen = () => !!kopf.querySelector('details[open]');
  const mitTastatur = () => kopf.contains(document.activeElement) && document.activeElement.matches(':focus-visible');
  const inFahrt = () => !!fahrtEnde && fahrtEnde.getBoundingClientRect().top > 1;
  // Beim Überziehen am Seitenende (iOS) läuft die Lage von allein zurück: Es zählt nur der Weg ab dem wirklichen Ende.
  const wirklichHoch = () => Math.min(wende, html.scrollHeight - window.innerHeight) - y >= DA;
  const loese = () => html.classList.remove('kopf-mit', 'kopf-da', 'kopf-weich');
  const zeige = () => html.classList.add('kopf-weich', 'kopf-da');
  const verberge = () => html.classList.remove('kopf-da');

  function pruefe() {
    geplant = false;
    if (ruht || menueOffen()) return; // nie unter einem offenen Menü umbauen
    if (ruht === null) {
      hoehe = kopf.offsetHeight;
      ruht = parseFloat(getComputedStyle(html).getPropertyValue('--kopf-fest')) > 0 || hoehe > window.innerHeight * 0.3;
      if (ruht) return loese();
    }
    const neu = Math.max(0, window.scrollY);
    if (neu !== y && neu > y !== abwaerts) {
      abwaerts = neu > y;
      wende = y;
    }
    y = neu;
    if (!hat('kopf-mit')) {
      if (y >= hoehe) html.classList.add('kopf-mit');
      return;
    }
    if (!hat('kopf-da')) {
      // Kurz vor dem Seitenanfang steht er ohnehin an seinem Platz.
      if (y < hoehe) loese();
      else if (!abwaerts && wende - y >= DA && !springt && !inFahrt() && wirklichHoch()) zeige();
      return;
    }
    if (y <= 0) loese();
    else if ((springt || inFahrt()) && !mitTastatur()) verberge();
    else if (abwaerts && y - wende >= WEG && y >= hoehe && !mitTastatur()) verberge();
  }

  const plane = () => {
    if (geplant) return;
    geplant = true;
    requestAnimationFrame(pruefe);
  };
  window.addEventListener('scroll', () => {
    if (springt) warte(RUHE_MS);
    plane();
  }, { passive: true });
  window.addEventListener('resize', () => {
    ruht = null;
    plane();
  }, { passive: true });
  kopf.addEventListener('toggle', plane, { capture: true });

  // Sprünge innerhalb der Seite: Das Ziel landet oben, der Kopf läge darüber.
  const gelandet = () => {
    springt = false;
    y = wende = Math.max(0, window.scrollY);
  };
  const warte = (ms) => {
    clearTimeout(frist);
    frist = setTimeout(gelandet, ms);
  };
  const springe = () => {
    // Ein offenes Menü läge über dem Ziel und hielte den Kopf fest: zuerst zu.
    for (const d of kopf.querySelectorAll('details[open]')) d.open = false;
    springt = true;
    verberge();
    warte(ANLAUF_MS);
  };
  window.addEventListener('popstate', springe);
  document.addEventListener('click', (e) => {
    const a = e.target.closest?.('a[href*="#"]');
    if (a && a.pathname === location.pathname && a.host === location.host) springe();
  });

  // Tastatur: Der Kopf kommt, wenn der Fokus in ihn wandert, und geht, wenn er sonst etwas Fokussiertes verdeckte. Rückwärts
  // scrollt der Browser zum Fokussierten hoch: Das ist kein Hochscrollen von Hand, der Kopf bleibt weg wie bei einem Sprung.
  document.addEventListener('focusin', (e) => {
    if (!hat('kopf-mit')) return;
    if (kopf.contains(e.target)) zeige();
    else if (e.target.matches?.(':focus-visible')) {
      springt = true;
      verberge();
      warte(ANLAUF_MS);
    }
  });
}
