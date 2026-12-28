// Kursseite /ausbildung/: markiert in der Sprungleiste den Abschnitt, der gerade gelesen wird, und öffnet für den Ausdruck
// alle eingeklappten Teile. Ohne JavaScript bleiben die Sprunglinks normale Links, der Druckknopf bleibt verborgen.
const nav = document.querySelector('.kurs .inhalt');
const wege = nav ? [...nav.querySelectorAll('a')] : [];
const ziele = wege.map((a) => document.getElementById(a.hash.slice(1)));

if (nav && ziele.every(Boolean)) {
  const liste = nav.querySelector('ol');
  let aktiv = -1;
  let gezeigt = -1;
  let wartet = false;
  let uhr = 0;
  // Die Leiste rückt erst nach, wenn die Seite ruht, und ohne weichen Lauf: Bewegt sie sich, während ein Sprunglink
  // startet, verwirft Chromium den Sprung, und der Tipp bliebe ohne Wirkung.
  const rueckeNach = (ms) => {
    clearTimeout(uhr);
    uhr = setTimeout(() => {
      if (aktiv === gezeigt || liste.scrollWidth <= liste.clientWidth) return;
      gezeigt = aktiv;
      liste.scrollTo({ left: wege[aktiv].parentElement.offsetLeft - 24, behavior: 'instant' });
    }, ms);
  };
  const markiere = () => {
    wartet = false;
    // Höchstens 240 px: Sonst passt ein kurzer Abschnitt auf hohen Bildschirmen ganz darüber, und der nächste wäre markiert.
    const grenze = Math.min(innerHeight * 0.33, 240);
    let neu = 0;
    ziele.forEach((z, i) => { if (z.getBoundingClientRect().top <= grenze) neu = i; });
    if (neu === aktiv) return;
    aktiv = neu;
    wege.forEach((a, i) => { if (i === neu) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
  };
  const plane = () => {
    if (!wartet) { wartet = true; requestAnimationFrame(markiere); }
    rueckeNach(160);
  };
  document.addEventListener('click', () => rueckeNach(500), true);
  addEventListener('scroll', plane, { passive: true });
  addEventListener('resize', plane);
  plane();
}

let klappen = [];
addEventListener('beforeprint', () => {
  klappen = [...document.querySelectorAll('.kurs details:not([open])')];
  klappen.forEach((d) => { d.open = true; });
});
addEventListener('afterprint', () => {
  klappen.forEach((d) => { d.open = false; });
  klappen = [];
});
const drucken = document.querySelector('[data-drucken]');
if (drucken) {
  drucken.hidden = false;
  drucken.addEventListener('click', () => print());
}
