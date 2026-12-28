// Kursstarts auf /ausbildung/ und der Startseite. Im HTML stehen alle fixierten Starts, unabhängig vom Datum, an dem die
// Seite gebaut wurde. Dieses Skript blendet jeden Start aus, sobald sein Tag in Europe/Zurich
// erreicht ist, rückt den nächsten nach und füllt auf drei Zeilen auf: Fehlt ein fixiertes Datum, steht dort der
// folgende Monat (dieselbe Regel wie auf der Anmeldeseite, startmonate.mjs). Ohne JavaScript bleiben die Daten stehen.
import { startOptionen } from './startmonate.mjs';

export const ANZAHL = 3;
const TAGE = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const DATUM = /^\d{4}-\d{2}-\d{2}$/;

export function heuteZuerich(jetzt) {
  const teile = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Zurich', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(jetzt);
  const t = (art) => teile.find((x) => x.type === art).value;
  return `${t('year')}-${t('month')}-${t('day')}`;
}

export const wochentag = (iso) => TAGE[new Date(`${iso}T12:00:00Z`).getUTCDay()];
export const datumCh = (iso) => iso.split('-').reverse().join('.');

// Genau drei Einträge: { datum } für fixierte Starts nach heute, { monat } für die Monate danach.
export function naechsteStarts(jetzt, starts, anzahl = ANZAHL) {
  const heute = heuteZuerich(jetzt);
  const liste = [...new Set(starts)].filter((s) => DATUM.test(s) && s > heute).sort().slice(0, anzahl).map((datum) => ({ datum }));
  const basis = liste.length ? liste[liste.length - 1].datum : heute;
  const monate = startOptionen(new Date(`${basis}T12:00:00Z`), 1).filter((o) => o.wert !== 'eigener');
  for (let i = 0; liste.length < anzahl; i++) liste.push({ monat: monate[i].label });
  return liste;
}

export const naechsterText = (e) => (e.datum ? `Nächster Start: ${wochentag(e.datum)}, ${datumCh(e.datum)}` : `Nächster Start: ${e.monat}`);

// «Danach am TT.MM. und TT.MM.JJJJ.», «Danach am TT.MM. und im April JJJJ.», «Danach im Mai und Juni JJJJ.»
export function danachText([a, b]) {
  const jahr = (e) => (e.datum ? e.datum.slice(0, 4) : e.monat.slice(-4));
  const gleich = jahr(a) === jahr(b);
  const wort = (e, kurz) => (e.datum ? datumCh(e.datum).slice(0, kurz ? 6 : 10) : kurz ? e.monat.slice(0, -5) : e.monat);
  const vor = (e) => (e.datum ? 'am' : 'im');
  return `Danach ${vor(a)} ${wort(a, gleich)} und ${vor(a) === vor(b) ? '' : `${vor(b)} `}${wort(b, false)}.`;
}

export const kurzText = (e) => (e.datum ? `${wochentag(e.datum).slice(0, 2)}, ${datumCh(e.datum)}` : e.monat);

function neu(name, klasse, text) {
  const el = document.createElement(name);
  if (klasse) el.className = klasse;
  if (text) el.textContent = text;
  return el;
}

function monatsKarte(monat) {
  const li = neu('li');
  const datum = neu('p', 'datum');
  datum.append(neu('span', '', 'Im Laufe des Monats'), ` ${monat}`);
  li.append(neu('p', 'start-marke', 'Danach'), datum, neu('p', '', 'Genaues Datum folgt.'), neu('p', 'bis', 'Du erfährst es im Infogespräch.'));
  return li;
}

export function setzeStarts(wurzel, jetzt) {
  for (const p of wurzel.querySelectorAll('[data-kursstarts]')) {
    const plan = naechsteStarts(jetzt, p.dataset.kursstarts.split(' '));
    p.querySelector('[data-teil="erster"]').textContent = naechsterText(plan[0]);
    // Auf der Startseite steht nur der nächste Start, der zweite Teil fehlt dort.
    const danach = p.querySelector('[data-teil="danach"]');
    if (danach) danach.textContent = danachText(plan.slice(1));
  }
  const liste = wurzel.querySelector('[data-kursstart-liste]');
  if (!liste) return;
  const karten = [...liste.querySelectorAll('[data-start]')];
  const plan = naechsteStarts(jetzt, karten.map((k) => k.dataset.start));
  const fix = plan.filter((e) => e.datum).map((e) => e.datum);
  for (const k of karten) k.hidden = !fix.includes(k.dataset.start);
  liste.append(...plan.filter((e) => e.monat).map((e) => monatsKarte(e.monat)));
  [...liste.children].filter((k) => !k.hidden).forEach((k, i) => {
    k.classList.toggle('zuerst', i === 0);
    k.querySelector('.start-marke').textContent = i === 0 ? 'Nächster Start' : 'Danach';
  });
  for (const d of wurzel.querySelectorAll('[data-start-detail]')) d.hidden = d.dataset.startDetail !== fix[0];
  const offen = wurzel.querySelector('[data-start-offen]');
  if (offen) offen.hidden = fix.length > 0;
  const reihe = wurzel.querySelector('[data-start-reihe]');
  if (reihe) reihe.replaceChildren(...plan.map((e) => neu('span', '', kurzText(e))));
}

if (typeof document !== 'undefined') setzeStarts(document, new Date());
