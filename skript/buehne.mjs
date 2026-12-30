// Scroll-Bühne: eine fixierte Zeichenfläche hinter den Texten zeigt die Kamerafahrt als Bildsequenz.
// Der Scrollfortschritt (fortschritt.mjs) wählt das Bild der Fahrt.
//
// - Natives Scrollen, nur passive scroll- und resize-Lauscher, kein Mausrad- oder Touch-Lauscher.
// - Laden je Abschnitt: aktueller, nächster und übernächster in Fahrtrichtung (rückwärts gescrollt die vorherigen),
//   nie mehr. Im aktuellen Abschnitt zuerst die acht Bilder ab der Lage in Fahrtrichtung, dann grob vor fein. Der
//   nächste startet bei halb geladenem aktuellem Abschnitt; beide teilen sich PARALLEL Anfragen, der aktuelle zuerst.
//   Der übernächste steht ab dem ersten Wisch in der Ladefolge (grob vor fein), bekommt aber nur Plätze, die
//   aktueller und nächster nicht mehr brauchen, und fragt mit niedriger Priorität an.
//   Die Ladereihenfolge ändert nur, wann ein Bild da ist, nie welches Bild an welcher Lage gezeigt wird.
// - Jedes Bild wird mit img.decode() decodiert, bevor es gezeigt wird. Fehlt ein Bild, bleibt das letzte stehen.
// - Reduzierte Bewegung, Save-Data, 2g oder slow-2g: keine Fahrtbilder, nur Überblendung der Schlüsselbilder.
//   Auf 3g läuft die Fahrt quer mit der kleineren Bildstufe. Im Hochformat wählt nur das Gerät die Stufe
//   (Bühnenbreite, waehleVariante), nie das Netz.
// - Fehlt ein Abschnitt im Manifest (oder das Manifest ganz): Überblendung der Schlüsselbilder, keine Anfrage.
// - Die Schlüsselbilder sind die <picture> der Abschnitte (HTML, ohne JavaScript sichtbar); die Bühne zeichnet
//   deren vom Browser gewählte Datei (currentSrc), lädt also nichts doppelt.
// - Zwischen zwei benachbarten Fahrtbildern wird weich gemischt (fahrtMischung), sobald beide geladen sind.
// - Durchgehende Fahrt ohne Stillstand: Anker sind der Seitenanfang und je Station der Moment, in dem ihre
//   Kopfkarte in der Bildschirmmitte steht. Zwischen zwei Ankern läuft die Fahrt mit jedem Pixel Scroll.
//   Nach der Chefetage fährt die Bühne in die Finalfahrt hinein (bis FINALE_VORLAUF), bis das Kapitel Ausbildung
//   den Bildschirm deckt; das Finale (finale.mjs) setzt an dieser Stelle fort.
// - Am Anfang zeichnet die Bühne genau dort, wo das Startbild im HTML liegt, und weitet sich mit dem ersten Stück
//   Fahrt auf den ganzen Bildschirm; das Startbild blendet im selben Stück aus. So springt beim Umschalten nichts.
// - Auf breiten Fenstern (BREIT_AB) zeichnet sie jedes Bild als Breitbild (breitbild.mjs, nur dort geladen), damit das
//   Motiv ganz im Bild bleibt. Die Zeichenfläche beginnt unter dem festen Kopf (buehne.css).
// - Ändert sich die Fenstergrösse, wählt die Bühne die passende Bildvariante neu; bis die neuen Bilder da sind,
//   zeigt sie die bisherigen. Ändert sich die Breite (Drehen, Fenster), bleibt die Stelle in der Fahrt erhalten.
//
// Prüfpunkte für Tests an der Zeichenfläche: data-abschnitt, data-index (-1 = Überblendung), data-bild,
// data-mischung (Anteil des Nachbarbilds), data-bild2 (Nachbarbild), data-fortschritt,
// data-geladen (vollständig geladene Abschnitte).
import { klemme, beiBewegung } from './fortschritt.mjs';

const BREIT_AB = '(min-width: 64rem) and (min-aspect-ratio: 8/5)'; // wie in breitbild.mjs
export const REIHE = ['start', 'buero', 'planung', 'werkstatt', 'lager', 'baustelle', 'dienstleistung', 'chefetage'];
// Gleichzeitige Anfragen der Bühne insgesamt (aktueller und nächster Abschnitt zusammen). Sechs statt vier
// verkürzen den Leerlauf der Leitung zwischen den Anfragen.
export const PARALLEL = 6;
// Der nächste Abschnitt startet, sobald dieser Anteil des aktuellen geladen ist (vorher erst bei 100 %).
export const NACHBAR_AB = 0.5;
// Plätze des nächsten Abschnitts, solange der aktuelle noch Bilder anzufragen hat: Der aktuelle behält den
// Grossteil der Leitung, weil seine Bilder beim Scrollen zuerst gebraucht werden.
export const NACHBAR_PLAETZE = 2;
// Anteil der Finalfahrt chefetage-finale, den die Bühne nach der Chefetage selbst fährt; das Finale beginnt dort.
export const FINALE_VORLAUF = 0.2;
const RAND = 0.06; // Anteil am Anfang und Ende einer Fahrt, in dem Schlüsselbild und Fahrt ineinander übergehen
const WENDE = 0.05; // Gegenbewegung in Bildschirmhöhen, ab der die Fahrtrichtung als gewechselt gilt
export const NACHLAUF = 0.1; // Anteil der Strecke zur Scrolllage, den die gezeichnete Lage je Bild aufholt
// Grund der Zeichenfläche, bis das erste Bild da ist: hell wie die Seite, im Modus «dunkel» die Nacht.
const GRUND = { hell: '#fbf7f2', dunkel: '#0b111b' };

// Ruhiger Modus nur bei Save-Data, 2g und slow-2g. 3g meldet Chrome schon bei zeitweise langsamer Leitung,
// dort läuft die Fahrt weiter, aber mit der kleineren Bildstufe (knappesNetz, waehleVariante).
export function langsamesNetz() {
  const c = globalThis.navigator?.connection;
  return !!c && (c.saveData === true || /^(slow-2g|2g)$/.test(c.effectiveType || ''));
}

export function knappesNetz() {
  return globalThis.navigator?.connection?.effectiveType === '3g';
}

export function reduziertGewuenscht() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches || langsamesNetz();
}

// Manifest aus data-fahrt (beim Bauen eingebettet). Die CSP verbietet das Nachladen von JSON.
export function leseManifest(wurzel) {
  const roh = wurzel?.dataset?.fahrt;
  if (!roh) return null;
  try {
    const m = JSON.parse(roh);
    return m && m.fassung === 1 && Array.isArray(m.abschnitte) ? m : null;
  } catch {
    return null;
  }
}

async function ladeManifest(option, wurzel) {
  if (option && typeof option === 'object') return { manifest: option, basis: '/bilder/fahrt/' };
  if (typeof option === 'string') {
    // Pfad zu einem Modul neben der JSON-Datei (fahrt.json -> fahrt.mjs mit "export default {...}").
    const pfad = option.replace(/\.json$/, '.mjs');
    try {
      return { manifest: (await import(pfad)).default, basis: pfad.replace(/[^/]*$/, '') };
    } catch {
      return { manifest: null, basis: '/bilder/fahrt/' };
    }
  }
  return { manifest: leseManifest(wurzel), basis: '/bilder/fahrt/' };
}

// Hochformat: kleinste Stufe hoch-<breite>, deren Breite für die Bühnenbreite in CSS-Pixeln mal min(DPR, HOCH_DICHTE)
// reicht, mit derselben Toleranz 0.8 wie quer. Handys bis 450 CSS-Pixel Breite nehmen so hoch-540, breitere Geräte
// hoch-720. Die Wahl hängt nur am Gerät, nie am Netz. Ohne hochBreiten im Manifest gibt es nur hoch-720.
export const HOCH_DICHTE = 1.5;
export function waehleVariante(abschnitt) {
  if (abschnitt.hoch && window.matchMedia('(orientation: portrait)').matches) {
    const stufen = [...(abschnitt.hochBreiten ?? [720])].sort((a, b) => a - b);
    const noetig = window.innerWidth * Math.min(window.devicePixelRatio || 1, HOCH_DICHTE);
    return `hoch-${stufen.find((b) => b >= noetig * 0.8) ?? stufen[stufen.length - 1]}`;
  }
  const noetig = Math.max(window.innerWidth, window.innerHeight * 1.5) * Math.min(window.devicePixelRatio || 1, 2);
  const breiten = [...abschnitt.breiten].sort((a, b) => a - b);
  if (knappesNetz()) return String(breiten[0]);
  return String(breiten.find((b) => b >= noetig * 0.8) ?? breiten[breiten.length - 1]);
}

// Mit "stand" im Manifest liegen die Bilder in einem eigenen Unterordner je Fassung (<id>/<stand>/<variante>/), damit
// ein Browser nach einer neuen Fassung nie Bilder aus beiden Fassungen mischt.
export function fahrtBilder(abschnitt, basis = '/bilder/fahrt/', variante = waehleVariante(abschnitt)) {
  const ordner = `${basis}${abschnitt.id}/${abschnitt.stand ? `${abschnitt.stand}/` : ''}${variante}/`;
  return Array.from({ length: Math.min(abschnitt.bilder, 90) }, (_, i) => `${ordner}${String(i + 1).padStart(3, '0')}.avif`);
}

// Lage zwischen zwei Fahrtbildern: unteres Bild i0, oberes i1, Anteil t von i1 (0 bis unter 1).
// Die Bühne zeichnet i0 deckend und i1 mit Deckkraft t darüber, so läuft die Fahrt auch bei wenigen Bildern weich.
export function fahrtMischung(q, n) {
  if (n <= 1) return { i0: 0, i1: 0, t: 0 };
  const f = klemme(q) * (n - 1);
  const i0 = Math.min(Math.floor(f), n - 1);
  const i1 = Math.min(i0 + 1, n - 1);
  return { i0, i1, t: i1 === i0 ? 0 : f - i0 };
}

// Abschnitt k und Anteil p aus der Scrollposition y und den Ankern (aufsteigend). Zwischen dem ersten und dem
// letzten Anker gibt es keinen Bereich ohne Bewegung; danach steht der letzte Zustand.
export function lageAus(y, anker) {
  for (let k = 0; k < anker.length - 1; k++) {
    if (y < anker[k + 1]) {
      const weg = anker[k + 1] - anker[k];
      return { k, p: weg > 0 ? Math.max(0, y - anker[k]) / weg : 1 };
    }
  }
  return { k: anker.length - 1, p: 1 };
}

// Anker der Fahrt als Scrolllagen: Seitenanfang, je Station der Moment, in dem ihre Kopfkarte in der Bildschirmmitte
// steht, zuletzt die Lage, in der das Kapitel Ausbildung den Bildschirm deckt (Ende der Fahrt). Mit festem Kopf deckt es
// ihn, sobald es dessen Unterkante erreicht; genau dort landet auch der Sprung #ausbildung (scroll-padding-top der Seite
// plus scroll-margin-top des Kapitels, ohne festen Kopf zusammen 0). Eine Quelle für Bühne, Halte und Gleitfahrt.
export function fahrtAnker(stationen = REIHE.map((id) => document.getElementById(id)), abdeckung = document.getElementById('ausbildung')) {
  const y = window.scrollY;
  const halb = window.innerHeight * 0.5;
  const a = [0];
  for (let k = 1; k < stationen.length; k++) {
    const s = stationen[k];
    a.push(Math.max(a[k - 1], s.getBoundingClientRect().top + y + (parseFloat(getComputedStyle(s).paddingTop) || 0) - halb));
  }
  if (abdeckung) a.push(Math.max(a[a.length - 1], abdeckung.getBoundingClientRect().top + y - landung(abdeckung)));
  return a;
}

const landung = (ziel) =>
  (parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0) + (parseFloat(getComputedStyle(ziel).scrollMarginTop) || 0);

// Scrollposition zu Abschnitt k und Anteil p (Umkehrung von lageAus).
export function yAus(k, p, anker) {
  if (k >= anker.length - 1) return anker[anker.length - 1];
  return anker[k] + klemme(p) * (anker[k + 1] - anker[k]);
}

// Ladereihenfolge grob vor fein: Anfang, Ende, dann jedes 8., 4., 2. und zuletzt jedes Bild.
// Mit Lage "ab": zuerst die acht Bilder ab dort in Fahrtrichtung (richtung 1 vorwärts, -1 rückwärts),
// damit beim Scrollen nichts hängt. Rückwärts ohne Lage beginnt die Reihenfolge am Ende.
export function ladeReihenfolge(n, ab = null, richtung = 1) {
  const r = [];
  const gesehen = new Set();
  const dazu = (i) => {
    if (i >= 0 && i < n && !gesehen.has(i)) {
      gesehen.add(i);
      r.push(i);
    }
  };
  const schritt1 = richtung < 0 ? -1 : 1;
  if (ab !== null && ab !== undefined) {
    for (let j = 0; j < 8; j++) dazu(ab + schritt1 * j);
  } else if (schritt1 < 0) {
    dazu(n - 1);
    dazu(0);
  } else {
    dazu(0);
    dazu(n - 1);
  }
  for (const schritt of [8, 4, 2, 1]) for (let i = 0; i < n; i += schritt) dazu(i);
  return r;
}

// Zeichnet das Bild deckend (wie object-fit: cover, mittig). Mit rahmen nur in diesem Rechteck (Gerätepixel).
export function zeichneDeckend(ctx, bild, alpha = 1, rahmen = null) {
  const cw = ctx.canvas.width;
  const ch = ctx.canvas.height;
  const iw = bild.naturalWidth;
  const ih = bild.naturalHeight;
  if (!iw || !ih || !cw || !ch) return false;
  const r = rahmen ?? { x: 0, y: 0, w: cw, h: ch };
  const s = Math.max(r.w / iw, r.h / ih);
  const w = iw * s;
  const h = ih * s;
  ctx.globalAlpha = alpha;
  if (rahmen) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(r.x, r.y, r.w, r.h);
    ctx.clip();
  }
  ctx.drawImage(bild, r.x + (r.w - w) / 2, r.y + (r.h - h) / 2, w, h);
  if (rahmen) ctx.restore();
  ctx.globalAlpha = 1;
  return true;
}

export function starteBuehne(wurzel, optionen = {}) {
  const html = document.documentElement;
  const reduziert = optionen.reduziert ?? reduziertGewuenscht();
  const stationen = REIHE.map((id) => document.getElementById(id));
  if (stationen.some((s) => !s)) return { stoppe() {} };

  const huelle = document.createElement('div');
  huelle.className = 'buehne';
  huelle.setAttribute('aria-hidden', 'true');
  const canvas = document.createElement('canvas');
  canvas.className = 'buehne-flaeche';
  huelle.append(canvas);
  document.body.prepend(huelle);
  const ctx = canvas.getContext('2d', { alpha: false });
  html.classList.add('buehne-an');
  html.classList.toggle('buehne-ruhig', reduziert);

  let manifest = null;
  let basis = '/bilder/fahrt/';
  let gestoppt = false;
  let letzterZustand = '';
  const cache = new Map(); // Abschnitt-ID -> { variante, urls, bilder, ersatz, fertig, abgebrochen, fehler, laufend }
  const ersatz = new Map(); // Abschnitt-ID -> Bilder der vorherigen Variante, bis die neue geladen ist

  // Fahrtrichtung mit Schwelle: Eine kleine Gegenbewegung (Nachfedern beim Wischen) wechselt sie nicht.
  let richtung = 1;
  let wendeY = window.scrollY;
  const merkeRichtung = () => {
    const y = window.scrollY;
    const schwelle = window.innerHeight * WENDE;
    if (richtung > 0) {
      if (y > wendeY) wendeY = y;
      else if (wendeY - y > schwelle) {
        richtung = -1;
        wendeY = y;
      }
    } else if (y < wendeY) wendeY = y;
    else if (y - wendeY > schwelle) {
      richtung = 1;
      wendeY = y;
    }
  };

  // Schlüsselbilder: <img> der Abschnitte. Bereit, sobald geladen und decodiert.
  const schluessel = stationen.map((s) => s.querySelector('.ebenen img'));
  const startEbenen = stationen[0].querySelector('.ebenen');
  const bereit = new WeakSet();
  const decodiere = (img) => {
    if (!img || bereit.has(img) || img.dataset.decodiert === 'laeuft') return;
    if (img.loading === 'lazy') img.loading = 'eager';
    img.dataset.decodiert = 'laeuft';
    const fertig = () => {
      if (img.naturalWidth > 0) {
        bereit.add(img);
        plan.plane();
      }
      delete img.dataset.decodiert;
    };
    const versuch = () => img.decode().then(fertig, fertig);
    if (img.complete) versuch();
    else img.addEventListener('load', versuch, { once: true });
  };

  const LETZTE = REIHE.length - 1;
  const idFuer = (k) => (k < 0 ? '' : k < LETZTE ? `${REIHE[k]}-${REIHE[k + 1]}` : k === LETZTE ? `${REIHE[LETZTE]}-finale` : '');
  const abschnittFuer = (k) => manifest?.abschnitte.find((a) => a.id === idFuer(k)) ?? null;
  const abdeckung = document.getElementById('ausbildung');
  // Anteil der Fahrt im Abschnitt k: beim Vorlauf in das Finale nur bis FINALE_VORLAUF.
  const anteil = (k, p) => (k === LETZTE ? FINALE_VORLAUF * klemme(p) : klemme(p));
  const bildAus = (e, i) => e.bilder[i] || e.ersatz?.[i] || null;
  const breit = window.matchMedia(BREIT_AB);
  let breitbild = optionen.breitbild ?? null;
  // Wird das Fenster erst später breit, kommt das Modul nach; bis dahin zeichnet die Bühne wie auf schmalen Fenstern.
  const holeBreitbild = () => {
    if (!breit.matches || breitbild) return;
    import('./breitbild.mjs').then((m) => {
      breitbild = m;
      letzterZustand = '';
      if (!gestoppt) plan.plane();
    }, () => {});
  };

  // Ein Bild an der Stelle q des Abschnitts k: auf breiten Fenstern als Breitbild, sonst deckend und mittig.
  function male(bild, alpha, rahmen, k, q) {
    if (!breit.matches || !breitbild) return zeichneDeckend(ctx, bild, alpha, rahmen);
    const feld = rahmen ? rahmen.w / rahmen.h : canvas.width / canvas.height;
    const ausschnitt = breitbild.ausschnittBei(REIHE[k], REIHE[k + 1] ?? 'finale', q, feld, RAND);
    return breitbild.zeichneBreit(ctx, bild, alpha, rahmen, ausschnitt);
  }

  function miss() {
    const breite = Math.round(canvas.clientWidth * Math.min(window.devicePixelRatio || 1, 2));
    const hoehe = Math.round(canvas.clientHeight * Math.min(window.devicePixelRatio || 1, 2));
    if (canvas.width !== breite || canvas.height !== hoehe) {
      canvas.width = breite;
      canvas.height = hoehe;
      letzterZustand = '';
    }
  }

  function anker() {
    return fahrtAnker(stationen, abdeckung);
  }

  // Aktueller Abschnitt k und sein Fortschritt p. Nach dem letzten Anker: Ende des letzten Abschnitts.
  function lage(y = window.scrollY) {
    const a = anker();
    const l = lageAus(y, a);
    return l.k >= a.length - 1 ? { k: a.length - 2, p: 1 } : l;
  }

  // Nachlauf: Die gezeichnete Lage folgt der Scrolllage weich, Anteil NACHLAUF je Bild bei 60 Bildern pro Sekunde
  // (über die Zeit gerechnet, gleich schnell bei jeder Bildrate). Das Scrollen selbst bleibt unberührt. Grosse Sprünge
  // (Sprungmarke, Drehen, Fenstergrösse) und reduzierte Bewegung folgen sofort. Nur das Zeichnen nutzt diese Lage;
  // Nachladen und Positionsmerker rechnen mit der echten Scrolllage.
  let yBild = window.scrollY;
  let letzteZeit = 0;
  function folgeLage() {
    const ziel = window.scrollY;
    const jetzt = performance.now();
    if (reduziert || Math.abs(ziel - yBild) > window.innerHeight * 0.5) yBild = ziel;
    else if (yBild !== ziel) {
      const dt = letzteZeit ? Math.min(50, jetzt - letzteZeit) : 1000 / 60;
      yBild += (ziel - yBild) * (1 - (1 - NACHLAUF) ** (dt / (1000 / 60)));
      if (Math.abs(ziel - yBild) < 0.5) yBild = ziel;
    }
    const laeuft = yBild !== ziel;
    letzteZeit = laeuft ? jetzt : 0;
    return laeuft;
  }

  // Laufende Anfragen aller behaltenen Abschnitte; verworfene zählen nicht mehr (verwirf leert ihr laufend).
  function offenAlle() {
    let n = 0;
    for (const e of cache.values()) n += e.laufend.size;
    return n;
  }

  // Freie Plätze verteilen: zuerst an den aktuellen Abschnitt, dann an den nächsten, zuletzt an den übernächsten.
  function verteile() {
    if (gestoppt) return;
    const { k } = lage();
    const reihe = [...cache.values()].filter((e) => e.weiter && !e.fertig && !e.abgebrochen);
    reihe.sort((x, y) => Math.abs(x.k - k) - Math.abs(y.k - k));
    for (const e of reihe) e.weiter();
  }

  // Höchstzahl eigener Anfragen eines Abschnitts, solange aktueller und nächster noch unangefragte Bilder haben: der
  // nächste NACHBAR_PLAETZE, der aktuelle den Rest. Hat nur einer noch Bilder offen, bekommt er alle Plätze. Der
  // übernächste bekommt erst Plätze, wenn der nächste läuft und beide davor alles angefragt haben.
  function plaetzeFuer(eintrag) {
    const { k } = lage();
    const vorne = [...cache.values()].some(
      (e) => e !== eintrag && Math.abs(e.k - k) < 2 && !e.abgebrochen && !e.fertig && e.offen(),
    );
    if (Math.abs(eintrag.k - k) >= 2) {
      const naechster = abschnittFuer(k + richtung);
      if (vorne || (naechster && !cache.has(naechster.id))) return 0;
      return PARALLEL;
    }
    if (!vorne) return PARALLEL;
    return eintrag.k === k ? PARALLEL - NACHBAR_PLAETZE : NACHBAR_PLAETZE;
  }

  function ladeAbschnitt(k) {
    const a = abschnittFuer(k);
    if (!a || reduziert || cache.has(a.id)) return;
    const variante = waehleVariante(a);
    const urls = fahrtBilder(a, basis, variante);
    const eintrag = {
      k,
      variante,
      urls,
      bilder: new Array(urls.length).fill(null),
      ersatz: ersatz.get(a.id) ?? null,
      fertig: false,
      abgebrochen: false,
      fehler: 0,
      geladen: 0,
      laufend: new Set(),
      weiter: null,
      offen: () => false,
    };
    ersatz.delete(a.id);
    cache.set(a.id, eintrag);
    const jetzt = lage();
    let ab = null;
    if (jetzt.k === k) ab = Math.floor(anteil(k, jetzt.p) * (urls.length - 1));
    else if (k < jetzt.k) ab = urls.length - 1; // rückwärts betritt man den Abschnitt an seinem Ende
    const folge = ladeReihenfolge(urls.length, ab, jetzt.k === k ? richtung : k < jetzt.k ? -1 : 1);
    let naechster = 0;
    let offen = 0;
    eintrag.offen = () => naechster < folge.length;
    const weiter = () => {
      if (eintrag.abgebrochen || eintrag.fertig) return;
      if (naechster >= folge.length && offen === 0) {
        eintrag.fertig = true;
        eintrag.ersatz = null;
        meldeGeladen();
        nachladen();
        verteile();
        return;
      }
      const plaetze = plaetzeFuer(eintrag);
      const niedrig = plaetze > 0 && Math.abs(eintrag.k - lage().k) >= 2;
      while (offen < plaetze && offenAlle() < PARALLEL && naechster < folge.length) {
        const i = folge[naechster++];
        offen++;
        const img = new Image();
        eintrag.laufend.add(img);
        img.decoding = 'async';
        if (niedrig) img.fetchPriority = 'low';
        img.src = urls[i];
        img.decode().then(
          () => {
            if (!eintrag.abgebrochen) {
              eintrag.bilder[i] = img;
              eintrag.geladen++;
              plan.plane();
            }
          },
          () => {
            eintrag.fehler++;
          },
        ).finally(() => {
          eintrag.laufend.delete(img);
          offen--;
          if (!eintrag.abgebrochen) weiter();
          verteile();
        });
      }
    };
    eintrag.weiter = weiter;
    weiter();
  }

  // Verworfener Abschnitt: laufende Anfragen abbrechen, damit sie nicht zu Ende laden und decodieren.
  function verwirf(e) {
    e.abgebrochen = true;
    for (const img of e.laufend) img.removeAttribute('src');
    e.laufend.clear();
  }

  function meldeGeladen() {
    canvas.dataset.geladen = [...cache].filter(([, e]) => e.fertig && e.fehler < e.urls.length).map(([id]) => id).join(',');
  }

  // Nur der aktuelle, der nächste und der übernächste Abschnitt in Fahrtrichtung bleiben im Speicher; geladen wird
  // der Nachbar, sobald der aktuelle zu NACHBAR_AB geladen ist (mit NACHBAR_PLAETZE, bis der aktuelle alles angefragt
  // hat). Der übernächste steht sofort in der Ladefolge, Plätze bekommt er erst nach den beiden (plaetzeFuer).
  function nachladen() {
    if (gestoppt || !manifest || reduziert) return;
    const { k } = lage();
    const nachbar = richtung < 0 ? k - 1 : k + 1;
    const uebernaechster = richtung < 0 ? k - 2 : k + 2;
    const behalten = new Set([abschnittFuer(k)?.id, abschnittFuer(nachbar)?.id, abschnittFuer(uebernaechster)?.id].filter(Boolean));
    for (const [id, e] of cache) {
      if (!behalten.has(id)) {
        verwirf(e);
        cache.delete(id);
      }
    }
    for (const id of ersatz.keys()) if (!behalten.has(id)) ersatz.delete(id);
    meldeGeladen();
    const aktuell = abschnittFuer(k);
    if (aktuell && !cache.has(aktuell.id)) ladeAbschnitt(k);
    else {
      const e = aktuell ? cache.get(aktuell.id) : null;
      if (!e || e.fertig || e.geladen >= e.urls.length * NACHBAR_AB) ladeAbschnitt(nachbar);
    }
    ladeAbschnitt(uebernaechster);
  }

  // Passt die geladene Variante nicht mehr zur Fenstergrösse, wird der Abschnitt neu geladen. Die bisherigen
  // Bilder bleiben als Ersatz sichtbar, bis die neuen da sind.
  function pruefeVarianten() {
    if (!manifest) return;
    let geaendert = false;
    for (const [id, e] of cache) {
      const a = manifest.abschnitte.find((x) => x.id === id);
      if (!a || waehleVariante(a) === e.variante) continue;
      verwirf(e);
      cache.delete(id);
      const alt = e.bilder.map((b, i) => b || e.ersatz?.[i] || null);
      if (alt.some(Boolean)) ersatz.set(id, alt);
      geaendert = true;
    }
    if (geaendert) {
      meldeGeladen();
      letzterZustand = '';
      plan.plane();
    }
  }

  function naechstesBild(eintrag, ziel) {
    for (let d = 0; d < eintrag.bilder.length; d++) {
      if (bildAus(eintrag, ziel - d)) return ziel - d;
      if (bildAus(eintrag, ziel + d)) return ziel + d;
    }
    return -1;
  }

  // Am Anfang der ersten Fahrt: Rechteck, in dem die Bühne zeichnet. Bei q = 0 genau die Lage des Startbilds im
  // HTML, bis q = RAND aufgeweitet auf den ganzen Bildschirm. Danach null (ganze Fläche).
  function startRahmen(k, q) {
    if (k !== 0 || !startEbenen) return null;
    const s = klemme(q / RAND);
    if (s >= 1) return null;
    const r = startEbenen.getBoundingClientRect();
    const oben = canvas.getBoundingClientRect().top; // unter dem festen Kopf beginnt die Zeichenfläche tiefer
    const f = canvas.width / (canvas.clientWidth || 1);
    const vw = canvas.clientWidth;
    const vh = canvas.clientHeight;
    const mix = (a, b) => (a * (1 - s) + b * s) * f;
    return { x: mix(r.left, 0), y: mix(r.top - oben, 0), w: mix(r.width, vw), h: mix(r.height, vh) };
  }

  // Füllt das Startbild die Zeichenfläche genau (breites Fenster mit festem Kopf), ersetzt die Bühne es sofort und bleibt
  // stehen; Karte und Hausgrafik scrollen darüber weg. Mitgescrollt lägen beim Ausblenden zwei Raketen übereinander.
  const startFuellt = (k, q) =>
    k === 0 && q < RAND && breit.matches && !!breitbild && !!startEbenen && Math.abs(startEbenen.offsetHeight - canvas.clientHeight) <= 1;

  let deckung = '';
  function setzeStartDeckung(wert) {
    if (!startEbenen || wert === deckung) return;
    deckung = wert;
    startEbenen.style.setProperty('--start-deckung', wert);
  }

  function zeichne() {
    if (gestoppt) return;
    const { k, p } = lage(yBild);
    const a = schluessel[k];
    const b = schluessel[k + 1] ?? null;
    decodiere(a);
    if (b) decodiere(b);
    if (schluessel[k + 2]) decodiere(schluessel[k + 2]);
    const abschnitt = abschnittFuer(k);
    const eintrag = abschnitt ? cache.get(abschnitt.id) : null;
    const q = klemme(p);
    const f = anteil(k, p); // Lage in der Fahrt (beim Vorlauf in das Finale nur bis FINALE_VORLAUF)
    let index = -1;
    let haupt = null;
    let neben = null;
    let t = 0;
    if (eintrag && q > 0 && (q < 1 || k === LETZTE)) {
      const m = fahrtMischung(f, eintrag.urls.length);
      if (bildAus(eintrag, m.i0) && bildAus(eintrag, m.i1)) {
        // Beide Nachbarn da: weich mischen.
        index = m.i0;
        haupt = bildAus(eintrag, m.i0);
        if (m.t > 0) {
          neben = bildAus(eintrag, m.i1);
          t = m.t;
        }
      } else {
        // Noch nicht alles geladen (grob vor fein): nächstes vorhandenes Bild ohne Mischung.
        index = naechstesBild(eintrag, Math.round(f * (eintrag.urls.length - 1)));
        if (index >= 0) haupt = bildAus(eintrag, index);
      }
    }
    const fuellt = startFuellt(k, q);
    const rahmen = fuellt ? null : startRahmen(k, q);
    const id = idFuer(k);
    const zustand = `${id}|${index}|${haupt?.src ?? ''}|${neben ? 1 : 0}|${q.toFixed(3)}|${bereit.has(a)}|${b ? bereit.has(b) : ''}|${canvas.width}x${canvas.height}|${rahmen ? Math.round(rahmen.y) : ''}|${breit.matches && !!breitbild}`;
    if (zustand === letzterZustand) return;
    // Im Startrahmen bleibt Fläche frei: dort Grund, aber nur wenn danach wirklich ein Bild gezeichnet wird
    // (der Rahmen besteht nur am Anfang der ersten Fahrt, gezeichnet wird dann das Fahrtbild oder das Startbild).
    if (rahmen && (haupt || bereit.has(a))) {
      ctx.fillStyle = document.documentElement.dataset.farbmodus === 'dunkel' ? GRUND.dunkel : GRUND.hell;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    let gezeichnet = false;
    let quelle = '';
    if (haupt) {
      gezeichnet = male(haupt, 1, rahmen, k, q);
      quelle = haupt.src;
      if (neben) male(neben, t, rahmen, k, q);
      const alphaA = klemme(1 - q / RAND);
      const alphaB = klemme((q - (1 - RAND)) / RAND);
      if (alphaA > 0 && bereit.has(a)) male(a, alphaA, rahmen, k, 0);
      if (alphaB > 0 && b && bereit.has(b)) male(b, alphaB, null, k, 1);
    } else {
      // Überblendung der Schlüsselbilder (reduziert, fehlender Abschnitt, Fahrtbilder noch nicht da). Auf breiten Fenstern
      // steht die Rakete am Start rechts der Mitte, im Büro in der Mitte: Überblendet wären es zwei nebeneinander, darum
      // wechselt das Bild dort auf halbem Weg.
      const aOk = bereit.has(a);
      const bOk = !!b && bereit.has(b);
      const wechselt = k === 0 && breit.matches && bOk;
      if (aOk && (q < 1 || !bOk) && !(wechselt && q >= 0.5)) {
        gezeichnet = male(a, 1, rahmen, k, 0);
        quelle = a.currentSrc || a.src;
        if (bOk && q > 0 && !wechselt) {
          male(b, q, rahmen, k, 1);
          if (q >= 0.5) quelle = b.currentSrc || b.src;
        }
      } else if (bOk && q >= 0.5) {
        gezeichnet = male(b, 1, rahmen, k, 1);
        quelle = b.currentSrc || b.src;
      }
    }
    if (!gezeichnet) return; // nichts Fertiges: letztes Bild bleibt stehen, kein Flackern
    letzterZustand = zustand;
    canvas.dataset.abschnitt = id;
    canvas.dataset.index = String(index);
    canvas.dataset.bild = quelle.replace(location.origin, '');
    canvas.dataset.mischung = t.toFixed(3);
    canvas.dataset.bild2 = neben ? neben.src.replace(location.origin, '') : '';
    canvas.dataset.fortschritt = q.toFixed(3);
    // Das Startbild im HTML blendet erst aus, wenn die Bühne an seiner Stelle dasselbe zeigt.
    setzeStartDeckung(k === 0 && !fuellt ? klemme(1 - q / RAND).toFixed(3) : '0');
    if (!html.classList.contains('buehne-bereit')) html.classList.add('buehne-bereit');
  }

  // Stelle, zuletzt beim Scrollen gemessen, mit der Fenstergrösse dazu (clientWidth bleibt beim Zoomen mit zwei Fingern
  // gleich). Unterhalb der Fahrt zählt das Kapitel am oberen Rand und die Tiefe darin, sonst spränge die Seite zurück.
  let stelle = null;
  const danach = [];
  for (let e = abdeckung; e; e = e.nextElementSibling) danach.push(e);
  const merkeStelle = () => {
    const a = anker();
    stelle = { ...lage(), kapitel: null, breite: html.clientWidth, hoehe: html.clientHeight };
    if (window.scrollY <= a[a.length - 1]) return;
    for (const e of danach) {
      const { top, height } = e.getBoundingClientRect();
      if (stelle.kapitel && top > 0) break;
      if (height) Object.assign(stelle, { kapitel: e, tiefe: -top, anteil: -top / height });
    }
  };
  // Fenster geändert (Drehen, Grösse): Die Fahrstrecke hängt an der Bildschirmhöhe, dieselbe Scrollposition läge sonst in
  // einem anderen Abschnitt. Vor dem nächsten Bild zur gemerkten Stelle zurück. Die Höhe zählt nur mit Maus: Am Handy
  // ändert sie sich beim Scrollen ständig mit der Adresszeile.
  const maus = window.matchMedia('(hover: hover) and (pointer: fine)');
  const haltStelle = () => {
    if (!stelle || (stelle.breite === html.clientWidth && (!maus.matches || stelle.hoehe === html.clientHeight))) return;
    // Neue Breite: Texte brechen anders um, dort zählt der Anteil am Kapitel, sonst die Tiefe in Pixeln.
    const r = stelle.kapitel?.getBoundingClientRect();
    if (r && stelle.breite !== html.clientWidth) stelle.tiefe = stelle.anteil * r.height;
    const ziel = r ? window.scrollY + r.top + stelle.tiefe : yAus(stelle.k, stelle.p, anker());
    if (Math.abs(ziel - window.scrollY) > 1) window.scrollTo({ top: ziel, behavior: 'instant' });
    wendeY = window.scrollY;
    stelle = { ...stelle, breite: html.clientWidth, hoehe: html.clientHeight };
  };

  const plan = beiBewegung(() => {
    haltStelle(); // Safari meldet das Scrollen vor der neuen Grösse
    merkeRichtung();
    miss();
    const laeuft = folgeLage();
    canvas.dataset.lageY = String(Math.round(yBild));
    zeichne();
    nachladen();
    merkeStelle();
    if (laeuft) plan.plane();
  });

  const groesse = () => {
    haltStelle();
    clearTimeout(varianteZeit);
    varianteZeit = setTimeout(pruefeVarianten, 150);
  };
  let varianteZeit = 0;
  window.addEventListener('resize', groesse, { passive: true });
  const hochformat = window.matchMedia('(orientation: portrait)');
  const wechsel = () => {
    pruefeVarianten();
    miss();
    plan.plane();
  };
  hochformat.addEventListener('change', wechsel);
  breit.addEventListener('change', holeBreitbild);
  holeBreitbild();
  // Wechselt das Startbild mit dem Fenster zwischen 3:2 und Breitbild, neu zeichnen, sobald es da ist.
  const startNeu = () => {
    letzterZustand = '';
    plan.plane();
  };
  schluessel[0]?.addEventListener('load', startNeu);

  // Das Startbild ist beim Umschalten schon sichtbar, also geladen und decodiert: sofort zeichnen, ohne auf
  // ein weiteres decode() zu warten, damit die Bühne im selben Durchlauf steht.
  if (schluessel[0]?.complete && schluessel[0].naturalWidth > 0) bereit.add(schluessel[0]);
  miss();
  zeichne();
  merkeStelle();
  ladeManifest(optionen.manifest, wurzel).then((r) => {
    if (gestoppt) return;
    manifest = r.manifest;
    basis = r.basis;
    canvas.dataset.geladen = '';
    // Fahrtbilder erst nach dem Laden der Seite, damit das Startbild (LCP) Vorrang hat; danach sofort, ohne Leerlauf
    // abzuwarten, weil die Bühne erst bei der ersten Absicht (Scroll, Taste, Zeiger) startet.
    if (document.readyState === 'complete') nachladen();
    else window.addEventListener('load', () => nachladen(), { once: true });
  });

  return {
    stoppe() {
      gestoppt = true;
      plan.stoppe();
      clearTimeout(varianteZeit);
      window.removeEventListener('resize', groesse);
      hochformat.removeEventListener('change', wechsel);
      breit.removeEventListener('change', holeBreitbild);
      schluessel[0]?.removeEventListener('load', startNeu);
      for (const e of cache.values()) verwirf(e);
      cache.clear();
      ersatz.clear();
      huelle.remove();
      startEbenen?.style.removeProperty('--start-deckung');
      html.classList.remove('buehne-an', 'buehne-bereit', 'buehne-ruhig');
    },
  };
}
