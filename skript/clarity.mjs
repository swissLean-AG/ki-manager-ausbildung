// Microsoft Clarity: Lader, Wächter, Widerruf, Tags, Ereignisse und Alarm. Reine
// Funktionen mit eingeschleustem Fenster w und Dokument d, testbar wie messung.mjs; aufgerufen aus messung.mjs.
// Geladen wird nur mit gespeicherter Wahl messen oder statistik im obersten Fenster, nie vor der Wahl, auch nicht auf
// Schweizer Geräten (Rechtsmodell C). ad_Storage ist immer denied: consentv2 steht vor dem Tag in der Warteschlange,
// ein Wächter über metadata setzt ad_Storage sofort zurück, wenn ein fremder Einwilligungsstand es erteilt, und die
// CSP lässt kein Bild von c.clarity.ms oder c.bing.com zu (MUID-Abgleich). Nie identify, nie upgrade, nie Klick-IDs,
// nie Formularinhalte; Ereignisse und Tags nur aus den festen Listen unten.
export const CLARITY_ID = 'ztt1qiy1zw';
export const CLARITY_TAG = `https://www.clarity.ms/tag/${CLARITY_ID}`;
export const ZUSTIMMUNG = Object.freeze({ ad_Storage: 'denied', analytics_Storage: 'granted' });
export const WIDERRUF = Object.freeze({ ad_Storage: 'denied', analytics_Storage: 'denied' });
export const INTERN = 'kima_intern';
const ANMELDUNG = 'anmeldung.ki-manager-ausbildung.ch';
const BOOKINGS = 'bookings.cloud.microsoft';
const KLICK_ARTEN = ['gclid', 'gbraid', 'wbraid'];
// Wert des Tags ads_klick, einzige erlaubte Stelle dieses Worts im Modul (Veröffentlichungs-Gate, Ausnahme wörtlich).
export const ADS_KLICK_WERT = 'google';
// Aktive Lead-Magnete, gleich wie im Inhaltsverzeichnis der kostenlosen Unterlagen (ein Test hält beide gleich).
export const MAGNETE = Object.freeze(['ki-agenten-playbook', 'ki-trend-report-2027', 'ki-manager-playbook', 'ki-strategie-fuer-kmu', 'kursunterlagen']);
export const EREIGNISSE = Object.freeze(['haupt_klick_anmeldung', 'haupt_klick_infogespraech', 'haupt_klick_magnet', 'haupt_angebot_gesehen']);
export const TAGS = Object.freeze({
  wahl: ['messen', 'statistik'],
  ads_klick: [ADS_KLICK_WERT],
  intern: ['ja'],
  cta_ort: ['kopf', 'menue', 'einstieg', 'leiste', 'inhalt', 'fuss'],
  magnet: MAGNETE,
  technik: ['muid_blockiert'],
});
const erlaubterTag = (k, v) => Object.hasOwn(TAGS, k) && TAGS[k].includes(v);

// Nur eine gespeicherte Wahl mit Statistik zählt, nie messung.statistik (in der Schweiz vor der Wahl true).
export const darfLaden = (wahl, oben) => oben === true && (wahl === 'messen' || wahl === 'statistik');

// Unser Tag-Skript; data-clarity trägt den Stand "an" oder "widerrufen".
const skript = (d) => d.querySelector('script[data-clarity]');
export const geladen = (d) => Boolean(skript(d));
// Aktiv: selbst geladen und nicht widerrufen. Nur dann gehen Ereignisse und Tags an Clarity.
export const aktiv = (d) => skript(d)?.getAttribute('data-clarity') === 'an';

// ad_Storage erteilt, Schlüssel und Wert ohne Rücksicht auf Gross- und Kleinschreibung (Rückruf liefert je nach Fassung
// ad_Storage oder ad_storage, Werte klein oder gross).
export function adErteilt(einwilligung) {
  if (!einwilligung || typeof einwilligung !== 'object') return false;
  return Object.keys(einwilligung).some((k) => k.toLowerCase() === 'ad_storage' && String(einwilligung[k]).toLowerCase() === 'granted');
}

// Wächter: Clarity ruft ihn bei jeder Einwilligungsänderung; bei erteiltem ad_Storage sofort zurücksetzen. Die
// Teilaktualisierung nur mit ad_Storage behält analytics_Storage.
export const waechter = (w) => (_daten, _upgrade, einwilligung) => {
  if (adErteilt(einwilligung)) w.clarity('consentv2', { ad_Storage: 'denied' });
};

// Lader: Warteschlange, consentv2, Wächter, Tags, erst dann das Tag-Skript, synchron auf jeder Seitenansicht
// (Folgeaufrufe starten aus _clck mit allem erteilt). Schon geladen (Widerruf und erneute Zustimmung ohne
// Neuladen): Clarity wieder starten, Zustimmung und Tags neu senden, kein zweites Skript.
export function ladeClarity(w, d, tags) {
  const da = skript(d);
  if (da) {
    if (da.getAttribute('data-clarity') === 'widerrufen') w.clarity('start');
    w.clarity('consentv2', { ...ZUSTIMMUNG });
    for (const [k, v] of tags) if (erlaubterTag(k, v)) w.clarity('set', k, v);
    da.setAttribute('data-clarity', 'an');
    return false;
  }
  w.clarity =
    w.clarity ||
    function () {
      (w.clarity.q = w.clarity.q || []).push(arguments);
    };
  w.clarity('consentv2', { ...ZUSTIMMUNG });
  w.clarity('metadata', waechter(w), false, true, true);
  for (const [k, v] of tags) if (erlaubterTag(k, v)) w.clarity('set', k, v);
  const s = d.createElement('script');
  s.async = true;
  s.src = CLARITY_TAG;
  s.setAttribute('data-clarity', 'an');
  d.head.appendChild(s);
  return true;
}

// Ereignisse und Tags nur, wenn Clarity aktiv ist; sonst nie eine Warteschlange anlegen; nur Namen und Werte aus den festen Listen.
export function ereignis(w, d, name) {
  if (!aktiv(d) || !EREIGNISSE.includes(name)) return false;
  w.clarity('event', name);
  return true;
}
export function setzeTag(w, d, k, v) {
  if (!aktiv(d) || !erlaubterTag(k, v)) return false;
  w.clarity('set', k, v);
  return true;
}

// Widerruf: Clarity anhalten, nur mit stop (gemessen mit clarity.js 0.8.82-beta): nach stop 0 Uploads in 8 s mit Mausbewegung und beim Seitenwechsel. consentv2 mit WIDERRUF
// startet nach 250 ms ohne Cookies neu und sendet weiter (4 Uploads), auch direkt vor stop (1 Beacon einer neuen Sitzung
// nach 267 ms). WIDERRUF bleibt als Konstante für die Prüfung. Die Cookies _clck und _clsk löscht raeume() in
// messung.mjs, _cltk diese Funktion.
export function widerrufe(w, d) {
  const da = skript(d);
  if (!da || da.getAttribute('data-clarity') !== 'an') return false;
  w.clarity('stop');
  da.setAttribute('data-clarity', 'widerrufen');
  try {
    w.sessionStorage?.removeItem('_cltk');
  } catch {
    // ohne Sitzungsspeicher nichts zu löschen
  }
  return true;
}

// Merker intern: ?intern=1 setzt ihn, ?intern=0 entfernt ihn; Rückgabe, ob er gesetzt ist.
export function merkeIntern(suche, speicher) {
  try {
    const wert = new URLSearchParams(String(suche)).get('intern');
    if (wert === '1') speicher?.setItem(INTERN, '1');
    else if (wert === '0') speicher?.removeItem(INTERN);
    return speicher?.getItem(INTERN) === '1';
  } catch {
    return false;
  }
}

// Tags beim Laden: Wahl, die Tatsache eines Anzeigenklicks (nie der Wert), intern.
export function tagsBeimLaden(wahl, paare, intern) {
  const tags = [['wahl', wahl]];
  if (paare.some(([k]) => KLICK_ARTEN.includes(k))) tags.push(['ads_klick', ADS_KLICK_WERT]);
  if (intern) tags.push(['intern', 'ja']);
  return tags.filter(([k, v]) => erlaubterTag(k, v));
}

// Ort des Knopfs: erste passende Zeile gewinnt, Selektor gilt für das Element selbst und seine Vorfahren.
export const CTA_ORTE = Object.freeze([
  ['menue', ['.menue-buchen', '.menue-panel']],
  ['kopf', ['header']],
  ['einstieg', ['.hero', '.unterseite-kopf', '.kurs .titel']],
  ['leiste', ['.anmelde-knopf', '.leiste-buchung']],
  ['fuss', ['footer']],
]);
export function ctaOrt(a) {
  for (const [ort, selektoren] of CTA_ORTE) if (selektoren.some((s) => a.closest(s))) return ort;
  return 'inhalt';
}

// Klickziel: Ereignisname und Tags davor, sonst null. Erfahrungsbericht, der Link zu den Kosten (#eckdaten) und fremde
// Ziele zählen nicht.
export function klickZiel(href, basis, a) {
  let u;
  try {
    u = new URL(href, basis);
  } catch {
    return null;
  }
  if (u.hostname === ANMELDUNG) {
    if (u.searchParams.has('magnet')) {
      const slug = u.searchParams.get('magnet');
      return { name: 'haupt_klick_magnet', tags: MAGNETE.includes(slug) ? [['magnet', slug]] : [] };
    }
    if (u.pathname.startsWith('/erfahrungsbericht/') || u.hash === '#eckdaten') return null;
    return { name: 'haupt_klick_anmeldung', tags: [['cta_ort', ctaOrt(a)]] };
  }
  if (u.hostname === BOOKINGS) return { name: 'haupt_klick_infogespraech', tags: [['cta_ort', ctaOrt(a)]] };
  return null;
}

// Klick an Clarity: Tags, dann Ereignis; nur bei aktivem Clarity.
export function meldeKlick(w, d, href, a) {
  const z = aktiv(d) ? klickZiel(href, d.baseURI, a) : null;
  if (!z) return false;
  for (const [k, v] of z.tags) setzeTag(w, d, k, v);
  return ereignis(w, d, z.name);
}

// Angebot gesehen: nur auf der Startseite, #ausbildung zu 25 % sichtbar, einmal je Seitenansicht. Ist Clarity
// beim ersten Sichtkontakt noch aus, bleibt der Beobachter für einen späteren Sichtkontakt mit Clarity an.
export function beobachteAngebot(w, d, pfad) {
  if (pfad !== '/' || typeof w.IntersectionObserver !== 'function') return null;
  const ziel = d.getElementById('ausbildung');
  if (!ziel) return null;
  const o = new w.IntersectionObserver(
    (eintraege) => {
      if (eintraege.some((e) => e.isIntersecting && e.intersectionRatio >= 0.25) && ereignis(w, d, 'haupt_angebot_gesehen')) o.disconnect();
    },
    { threshold: 0.25 },
  );
  o.observe(ziel);
  return o;
}

// Produktionsalarm: ein an der CSP gescheiterter MUID-Abruf heisst, der Wächter hat versagt. Einmal anmelden;
// setzeTag sendet nur bei aktivem Clarity, Tag statt Ereignis (Budget der Smart Events bleibt unberührt).
const MUID_ZIEL = /^https:\/\/c\.(clarity\.ms|bing\.com)(\/|$)/;
export function alarmAnmelden(w, d) {
  d.addEventListener('securitypolicyviolation', (e) => {
    if (MUID_ZIEL.test(String(e?.blockedURI || ''))) setzeTag(w, d, 'technik', 'muid_blockiert');
  });
}
