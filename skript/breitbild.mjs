// Breitbild: Die Bilder der Fahrt sind 3:2. Deckend auf ein breites Fenster gezeichnet, fielen oben und unten bis zu
// 45 % weg, die Rakete verlor ihre Spitze. Auf breiten Fenstern (BREIT_AB) zeichnet die Bühne deshalb ein gedachtes
// Breitbild: Die Mitte mit dem Motiv bleibt unverzerrt, nach aussen wächst die Breite weich (Berge, Himmel, Erde).
// Es ist dasselbe Bild wie sonst, nur anders aufgeteilt; geladen wird nichts zusätzlich. Auf Handys, im Hochformat und
// auf schmaleren Fenstern gilt weiter zeichneDeckend.
//
// Das Startbild im HTML gibt es für dieselbe Bedingung fertig gerechnet (start-breit-*, erzeugt mit genau diesen
// Funktionen). So liegt beim ersten Scrollen alles an derselben Stelle.
import { klemme } from './fortschritt.mjs';

// Dieselbe Bedingung steht am <source> des Startbilds in index.html, in buehne.css, seite.mjs und buehne.mjs,
// ein Test hält sie gleich. Handys und schmale Fenster laden dieses Modul nicht.
export const BREIT_AB = '(min-width: 64rem) and (min-aspect-ratio: 8/5)';
export const BILD = 1.5; // Seitenverhältnis der Fahrt- und Schlüsselbilder
const INNEN = 0.1; // bis zu diesem Anteil jeder Seite unverzerrt
const AUSSEN = 0.5; // ab hier gleichmässig gedehnt, dazwischen weicher Übergang
// Grenzen der Streifen im Übergang je Seite, dichter, wo sich die Dehnung am schnellsten ändert: Sechs genügen für weniger
// als einen Punkt Abweichung auf 1920 Punkten. Jeder Streifen kostet auf Geräten ohne Grafikkarte Zeit: Mit zwölf
// gleichen Streifen liefen dort ein Fünftel weniger Bilder je Sekunde.
const GRENZEN = [0, 0.2233, 0.3675, 0.5, 0.6325, 0.7767, 1];

// Je Station: Seitenverhältnis des Breitbilds, Lage der Bildmitte quer (Anteil der Breite) und Ausrichtung hoch
// (0 = oben anliegend, 1 = unten). Am Start steht die Rakete rechts der Mitte, frei zwischen Karte und Hausgrafik.
// In der Werkstatt liegt die Kapsel am unteren Bildrand. Ab der Baustelle füllt das Motiv die Mitte, dort bleibt der
// Ausschnitt wie auf schmalen Fenstern.
const WIE_BILD = { breit: BILD, quer: 0.5, hoch: 0.5 };
export const AUSSCHNITT = {
  start: { breit: 2.1, quer: 0.6, hoch: 0 },
  buero: { breit: 2.1, quer: 0.5, hoch: 0 },
  planung: { breit: 2.1, quer: 0.5, hoch: 0 },
  werkstatt: { breit: 2.1, quer: 0.5, hoch: 1 },
  lager: { breit: 2.1, quer: 0.5, hoch: 0.4 },
  baustelle: WIE_BILD,
  dienstleistung: WIE_BILD,
  chefetage: WIE_BILD,
  finale: WIE_BILD,
};

// Ausschnitt einer Station für ein Feld mit Seitenverhältnis feld: nie breiter gedehnt, als das Feld braucht. Der Start
// behält sein volles Breitbild, weil das Startbild im HTML fest gerechnet ist.
export function ausschnittVon(id, feld) {
  const a = AUSSCHNITT[id] ?? WIE_BILD;
  return id === 'start' ? a : { ...a, breit: Math.min(a.breit, Math.max(BILD, feld)) };
}

// Ausschnitt an der Stelle q der Fahrt von einer Station zur nächsten. In den Randzonen (rand), in denen Schlüsselbild
// und Fahrt ineinander übergehen, steht der Ausschnitt still, damit beide genau übereinander liegen.
export function ausschnittBei(von, nach, q, feld, rand = 0) {
  const a = ausschnittVon(von, feld);
  const b = ausschnittVon(nach, feld);
  const t = klemme((q - rand) / (1 - 2 * rand));
  const s = t * t * (3 - 2 * t);
  const mix = (x, y) => x + (y - x) * s;
  return { breit: mix(a.breit, b.breit), quer: mix(a.quer, b.quer), hoch: mix(a.hoch, b.hoch) };
}

// Abstand d von der Bildmitte (0 bis 1 der Seitenbreite) auf den Abstand in der Quelle (0 bis 1 der halben Bildbreite).
// e: wie viel breiter die Seite ist als die unverzerrte halbe Bildbreite. Bis e = 1 bleibt alles unverzerrt, aussen
// fällt dann Bild weg. Innen Steigung e (unverzerrt), aussen Steigung m, dazwischen weich; bei d = 1 genau 1.
export function quelleBei(d, e) {
  if (e <= 1) return d * e;
  const b = AUSSEN - INNEN;
  const m = (1 - e * INNEN - (b * e) / 2) / (b / 2 + 1 - AUSSEN);
  if (d <= INNEN) return d * e;
  if (d >= AUSSEN) return e * INNEN + (b * (e + m)) / 2 + (d - AUSSEN) * m;
  const t = (d - INNEN) / b;
  return e * INNEN + b * (e * t - (e - m) * (t ** 3 - t ** 4 / 2));
}

// Zerlegt das Breitbild in senkrechte Streifen: je Streifen Lage im Ziel (x, w, ganze Gerätepixel ohne Lücke) und in der
// Quelle (sx, sw). r: Zielrechteck in Gerätepixeln.
export function streifen(iw, ih, r, a) {
  const s = Math.max(r.w / (ih * a.breit), r.h / ih);
  const breite = ih * a.breit * s;
  const h = ih * s;
  const x0 = r.x + (r.w - breite) * a.quer;
  const y = r.y + (r.h - h) * a.hoch;
  const mitte = x0 + breite * a.quer;
  const halb = (iw * s) / 2;
  const links = breite * a.quer;
  const rechts = breite - links;
  const quelle = (x) => {
    const q = x < mitte ? -quelleBei((mitte - x) / links, links / halb) : quelleBei((x - mitte) / rechts, rechts / halb);
    return klemme(((q + 1) / 2) * iw, 0, iw);
  };
  const grenzen = [x0];
  for (const g of GRENZEN) {
    const d = INNEN + (AUSSEN - INNEN) * g;
    if (links > halb) grenzen.push(mitte - links * d);
    if (rechts > halb) grenzen.push(mitte + rechts * d);
  }
  grenzen.push(x0 + breite);
  const px = [...new Set(grenzen.map(Math.round))].sort((m, n) => m - n);
  const teile = [];
  for (let i = 0; i < px.length - 1; i++) {
    // Was ganz neben dem Ziel liegt, wird nicht gezeichnet.
    if (px[i + 1] <= r.x || px[i] >= r.x + r.w) continue;
    const sx = quelle(px[i]);
    teile.push({ x: px[i], w: px[i + 1] - px[i], sx, sw: quelle(px[i + 1]) - sx });
  }
  return { teile, y, h };
}

// Breite in echten Bildpunkten: In ihnen zählt drawImage die Quelle. naturalWidth ist bei Bildern mit Grössenstufen
// (srcset) auf die Anzeige umgerechnet, aus 2400 Punkten werden auf einem 1920 breiten Fenster 1920. Die echte Breite steht im
// Dateinamen (<station>-<breite>.avif). Fahrtbilder haben keine Stufen, dort stimmt naturalWidth.
export function echteBreite(bild) {
  return Number(/-(\d+)\.\w+$/.exec(bild.currentSrc || bild.src || '')?.[1]) || bild.naturalWidth;
}

// Zeichnet ein Bild im Ausschnitt a. Drei Fälle: Breitbild fertig gerechnet (Startbild start-breit-*): deckend an
// derselben Lage. 3:2: in Streifen. Hochformat (Ersatz nach dem Drehen): deckend und mittig wie auf schmalen Fenstern.
export function zeichneBreit(ctx, bild, alpha, rahmen, a) {
  const cw = ctx.canvas.width;
  const ch = ctx.canvas.height;
  if (!bild.naturalWidth || !bild.naturalHeight || !cw || !ch) return false;
  const v = bild.naturalWidth / bild.naturalHeight;
  const iw = echteBreite(bild);
  const ih = iw / v;
  const r = rahmen ?? { x: 0, y: 0, w: cw, h: ch };
  ctx.globalAlpha = alpha;
  if (rahmen) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(r.x, r.y, r.w, r.h);
    ctx.clip();
  }
  if (v > 1.8 || v < 1.4) {
    const s = Math.max(r.w / iw, r.h / ih);
    const quer = v > 1.8 ? a.quer : 0.5;
    const hoch = v > 1.8 ? a.hoch : 0.5;
    ctx.drawImage(bild, r.x + (r.w - iw * s) * quer, r.y + (r.h - ih * s) * hoch, iw * s, ih * s);
  } else {
    const { teile, y, h } = streifen(iw, ih, r, a);
    for (const t of teile) ctx.drawImage(bild, t.sx, 0, t.sw, ih, t.x, y, t.w, h);
  }
  if (rahmen) ctx.restore();
  ctx.globalAlpha = 1;
  return true;
}
