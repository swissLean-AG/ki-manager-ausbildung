// Messung mit GA4 und dem Ads-Tag: ein Skript gtag/js nach dem Laden, kein Container. Schweizer Gerät heisst Zeitzone
// Europe/Zurich; dort misst der Tag schon ohne Wahl (Modelle "hinweis", "wall"), Regionsstandard "abgelehnt" für EWR
// und GB. Andere Geräte und das Modell "zustimmung" laden vor der Wahl nichts. ad_personalization abgelehnt, Signale aus.
// Wahl im Cookie kima_wahl (12 Monate, Stammdomain): messen, statistik, werbung oder nein; Altwert "kima-einwilligung"
// im localStorage: nein bleibt nein. Statistik ist GA4, Werbung Conversion, Klick-ID und UTM. Abschalten: update
// denied, Cookies gelöscht, Sendesperre, beim nächsten Laden kein config. Oben reine Funktionen, unten die Seite.
// Wall ("wall" Schweiz, "wall_alle" alle): ohne Wahl modaler Dialog, zweite Ebene mit Schaltern; Datenschutz und
// Impressum sperren nie. Microsoft Clarity (clarity.mjs, Feature ADS-clarity) lädt nur mit gespeicherter Wahl messen oder
// statistik im obersten Fenster; Widerruf hält es an, raeume() löscht _clck und _clsk mit.
import { alarmAnmelden, beobachteAngebot, darfLaden, ladeClarity, meldeKlick, merkeIntern, tagsBeimLaden, widerrufe } from './clarity.mjs';

export const MESS_ID = 'G-RG1ER1HSRR';
export const TAG = 'https://www.googletagmanager.com/gtag/js?id=G-RG1ER1HSRR';
export const STAMM = 'ki-manager-ausbildung.ch';
export const ANMELDUNG = 'anmeldung.ki-manager-ausbildung.ch';
export const BOOKINGS = 'bookings.cloud.microsoft';
export const WAHL = 'kima_wahl';
export const ALTWERT = 'kima-einwilligung';
export const ZWOELF_MONATE = 31536000;
export const NEUNZIG_TAGE = 7776000;
// Regionsstandard: EWR (EU, IS, LI, NO) und GB, 31 Codes.
export const STRENG = ['AT', 'BE', 'BG', 'CY', 'CZ', 'DE', 'DK', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR', 'HU', 'IE', 'IS', 'IT', 'LI', 'LT', 'LU', 'LV', 'MT', 'NL', 'NO', 'PL', 'PT', 'RO', 'SE', 'SI', 'SK', 'GB'];
// Modelle mit Hinweis auf Schweizer Geräten und Modelle mit Wall; Seiten, die nie sperren.
export const HINWEIS_MODELLE = ['hinweis', 'wall', 'wall_alle'];
export const WALL_MODELLE = ['wall', 'wall_alle'];
export const WALL_FREI = /^\/(datenschutz|impressum)(\/|$)/;
// Die vier Werte der Wahl mit [Statistik, Werbung].
export const KATEGORIEN = { messen: [true, true], statistik: [true, false], werbung: [false, true], nein: [false, false] };
// <ads> vom Bau gesetzt, nicht von Hand ändern
export const ADS = {"tag_id":"AW-708044476","labels":{"anmeldung_selbst":"-p-vCOiSkskdELzNz9EC","anmeldung_fuer_andere":"sDD_COuSkskdELzNz9EC","anfrage_unterlagen":"QkGsCNbMl8kdELzNz9EC","anfrage_rueckruf":"pXYRCNnMl8kdELzNz9EC","frage":"osX2CNzMl8kdELzNz9EC","infogespraech_klick":"Gn6SCN_Ml8kdELzNz9EC","anmeldung_klick":"jd-oCOLMl8kdELzNz9EC"},"einwilligung_modell":"wall","aktiv":true};
// </ads>

const MESSCOOKIE = { statistik: /^(_ga(_.+)?|_clck|_clsk)$/, werbung: /^(_gcl_(au|aw|gb|dc)|kima_klick)$/ };
// Formate der Kennungen aus der Adresse, gleich wie auf der Anmeldeseite.
const FORM = {
  gclid: /^[A-Za-z0-9_-]{10,250}$/,
  gbraid: /^[A-Za-z0-9_.-]{10,250}$/,
  wbraid: /^[A-Za-z0-9_.-]{10,250}$/,
  ...Object.fromEntries(['source', 'medium', 'campaign', 'term', 'content'].map((k) => [`utm_${k}`, /^[\p{L}0-9 ._+:/|-]{1,100}$/u])),
};
const KLICK_ARTEN = ['gclid', 'gbraid', 'wbraid'];
const KLICK_UTM = ['utm_campaign', 'utm_term', 'utm_content'];
const SIGNALE_AUS = { allow_google_signals: false, allow_ad_personalization_signals: false };
const ERLAUBT = { analytics_storage: 'granted', ad_storage: 'granted', ad_user_data: 'granted' };
const ABGELEHNT = { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'denied' };

export const istSchweiz = (zone) => zone === 'Europe/Zurich';

// Wahl aus dem Cookie-Text; jeder Wert ausser den vier gilt als keine Wahl.
export function liesWahl(cookieText = '') {
  for (const teil of String(cookieText).split(';')) {
    const i = teil.indexOf('=');
    if (i < 0 || teil.slice(0, i).trim() !== WAHL) continue;
    const wert = teil.slice(i + 1).trim();
    return Object.hasOwn(KATEGORIEN, wert) ? wert : null;
  }
  return null;
}

// Wert der Wahl aus den zwei Schaltern.
export const wahlAus = (statistik, werbung) => Object.keys(KATEGORIEN).find((k) => KATEGORIEN[k][0] === statistik && KATEGORIEN[k][1] === werbung);

// Consent-Einstellung je Kategorie; ad_personalization ist nie granted.
export function einstellung(statistik, werbung) {
  if (statistik && werbung) return { ...ERLAUBT };
  const g = (an) => (an ? 'granted' : 'denied');
  return { ...ABGELEHNT, analytics_storage: g(statistik), ad_storage: g(werbung), ad_user_data: g(werbung) };
}

// Stammdomain nur auf ihr selbst und ihren Unterhosts, sonst (Testserver) Cookie ohne Domain.
export const cookieDomain = (host, stamm = STAMM) => (host === stamm || String(host).endsWith(`.${stamm}`) ? stamm : null);

function cookieZeile(name, wert, sekunden, host, stamm) {
  const d = cookieDomain(host, stamm);
  return `${name}=${wert}; Path=/; Max-Age=${sekunden}; SameSite=Lax; Secure${d ? `; Domain=${d}` : ''}`;
}
export const wahlCookie = (wert, host, stamm = STAMM) => cookieZeile(WAHL, wert, ZWOELF_MONATE, host, stamm);

// Gültige Klick-IDs und UTM-Werte aus der Adresse als Paare: je Schlüssel genau einmal, nach NFC im Format.
export function kennungen(suche) {
  const p = new URLSearchParams(String(suche));
  return Object.keys(FORM)
    .map((k) => {
      const alle = p.getAll(k);
      const w = alle.length === 1 ? alle[0].normalize('NFC') : '';
      return [k, FORM[k].test(w) ? w : null];
    })
    .filter(([, w]) => w !== null);
}

// Herkunftspfad der Seite, nur Kleinbuchstaben, Ziffern, Schrägstrich und Bindestrich, höchstens 81 Zeichen.
export const vonPfad = (pfad) => (/^\/[a-z0-9/-]{0,80}$/.test(pfad) ? pfad : null);

// Cookie kima_klick: erste gültige Klick-ID, dazu UTM und Zeit t; höchstens 600 Zeichen, sonst ohne UTM.
export function klickCookie(paare, zeit, host, stamm = STAMM) {
  const k = KLICK_ARTEN.map((a) => paare.find(([n]) => n === a)).find(Boolean);
  const utm = paare.filter(([n]) => KLICK_UTM.includes(n));
  const wert = k && [[k, ...utm], [k]].map((p) => `${new URLSearchParams([...p, ['t', zeit]])}`).find((w) => w.length <= 600);
  return wert ? cookieZeile('kima_klick', wert, NEUNZIG_TAGE, host, stamm) : null;
}

// Löschzeilen für die Messcookies der Kategorien, ohne Domain, auf Host und Stammdomain.
export function loeschZeilen(cookieText, host, stamm = STAMM, arten = ['statistik', 'werbung']) {
  const namen = new Set(String(cookieText).split(';').map((t) => t.split('=')[0].trim()).filter((n) => arten.some((a) => MESSCOOKIE[a].test(n))));
  const d = cookieDomain(host, stamm);
  const domains = ['', `; Domain=${host}`, `; Domain=.${host}`, ...(d && d !== host ? [`; Domain=${d}`, `; Domain=.${d}`] : [])];
  return [...namen].flatMap((n) => domains.map((x) => `${n}=; Max-Age=0; Path=/${x}`));
}

// Status: mit Wahl opt_in bei Werbung an, sonst abgelehnt; ohne Wahl ch_ohne_widerspruch oder offen.
export function status(wahl, zone, modell) {
  if (wahl) return KATEGORIEN[wahl]?.[1] ? 'opt_in' : 'abgelehnt';
  return HINWEIS_MODELLE.includes(modell) && istSchweiz(zone) ? 'ch_ohne_widerspruch' : 'offen';
}

// Gerät mit Wall: Modell wall auf einem Schweizer Gerät oder wall_alle.
export const wallGeraet = (zone, modell) => modell === 'wall_alle' || (modell === 'wall' && istSchweiz(zone));

// Wall sichtbar und sperrend: Gerät mit Wall, keine Wahl, keine freie Seite.
export function wallAktiv(wahl, zone, modell, pfad = '') {
  return !wahl && wallGeraet(zone, modell) && !WALL_FREI.test(String(pfad));
}

// Klick-ID- und UTM-Parameter aus einem Link auf die Anmeldeseite entfernen; sonst bleibt alles.
export function ohneKennungen(href) {
  if (!String(href).startsWith(`https://${ANMELDUNG}/`)) return href;
  const u = new URL(href);
  const weg = [...u.searchParams.keys()].filter((k) => Object.hasOwn(FORM, k));
  if (!weg.length) return href;
  for (const k of weg) u.searchParams.delete(k);
  return u.toString();
}

// Paare an Anmelde-Links hängen; vorhandene Parameter und Anker bleiben, keine doppelten Namen.
export function mitParametern(href, paare) {
  if (!String(href).startsWith(`https://${ANMELDUNG}/`)) return href;
  const u = new URL(href);
  const dazu = paare.filter(([k]) => !u.searchParams.has(k));
  if (!dazu.length) return href;
  for (const [k, w] of dazu) u.searchParams.append(k, w);
  return u.toString();
}

// Aufrufe an gtag für einen Klick: generate_lead an GA4, Conversion mit dem Label der Aktion, immer mit Ziel. Nur Art,
// Zieldomain und Herkunftspfad, nie die ganze Adresse.
export function klickAufrufe(href, basis, pfad, ads = ADS) {
  if (href.startsWith('tel:')) return [['event', 'generate_lead', { send_to: MESS_ID, lead_art: 'Anruf-Klick' }]];
  let a;
  try {
    a = new URL(href, basis);
  } catch {
    return [];
  }
  let art;
  if (a.hostname === ANMELDUNG) {
    if (a.pathname.startsWith('/erfahrungsbericht/')) return [['event', 'erfahrungsbericht_klick', { send_to: MESS_ID, von: a.searchParams.get('von') ?? '' }]];
    // Magnet-Links misst die Anmeldeseite. Wer nur die Kosten nachschlägt (#eckdaten), meldet sich noch nicht an.
    if (a.searchParams.has('magnet') || a.hash === '#eckdaten') return [];
    art = { lead_art: 'Anmeldung-Klick', aktion: 'anmeldung_klick' };
  } else if (a.hostname === BOOKINGS) art = { lead_art: 'Infogespräch-Klick', aktion: 'infogespraech_klick' };
  else return [];
  const von = vonPfad(pfad);
  const aufrufe = [['event', 'generate_lead', { send_to: MESS_ID, lead_art: art.lead_art, link_domain: a.hostname, ...(von && { von }), transport_type: 'beacon' }]];
  const label = ads.labels?.[art.aktion];
  if (ads.aktiv && ads.tag_id && label) aufrufe.push(['event', 'conversion', { send_to: `${ads.tag_id}/${label}`, transport_type: 'beacon' }]);
  return aufrufe;
}

// Kategorie eines Aufrufs: Conversion und alles an das Ads-Konto ist Werbung, der Rest Statistik.
const kategorieVon = (a) => (a[1] === 'conversion' || /^AW-/.test(String(a[0] === 'config' ? a[1] : a[2]?.send_to)) ? 'werbung' : 'statistik');

function liesAltwert(speicher) {
  try {
    const w = speicher?.getItem(ALTWERT) ?? null;
    if (w !== null) speicher.removeItem(ALTWERT);
    return w;
  } catch {
    return null;
  }
}

// Messobjekt: sende() ist der einzige Weg zu gtag (Sendesperre je Kategorie). cookie = { lies, setze }.
export function erstelleMessung({ zone = '', host = '', suche = '', pfad = '', cookie, speicher = null, gtag, ladeTag, jetzt = () => new Date(), ads = ADS, stamm = STAMM }) {
  const modell = ['zustimmung', ...WALL_MODELLE].includes(ads.einwilligung_modell) ? ads.einwilligung_modell : 'hinweis';
  let wahl = liesWahl(cookie.lies());
  if (liesAltwert(speicher) === 'nein' && wahl === null) {
    wahl = 'nein';
    cookie.setze(wahlCookie('nein', host, stamm));
  }
  let begonnen = false;
  let gemerkt = false;
  const gesendet = new Set();
  const paare = kennungen(suche);
  const von = vonPfad(pfad);
  // Ohne Wahl misst ein Schweizer Gerät im Hinweis- oder Wall-Modell beides, jedes andere nichts.
  const an = (i) => (wahl ? KATEGORIEN[wahl][i] : m.status === 'ch_ohne_widerspruch');
  // Klick-ID aus der Adresse merken, einmal je Aufruf und nur mit Werbung.
  function merke() {
    if (gemerkt || !m.werbung) return;
    gemerkt = true;
    const z = klickCookie(paare, jetzt().toISOString(), host, stamm);
    if (z) cookie.setze(z);
  }
  // config je eingeschalteter Kategorie, je Ziel höchstens einmal.
  function konfiguriere() {
    for (const [ja, id] of [[m.statistik, MESS_ID], [m.werbung && ads.aktiv, ads.tag_id]]) {
      if (ja && id && !gesendet.has(id)) {
        gesendet.add(id);
        gtag('config', id, { ...SIGNALE_AUS });
      }
    }
  }
  const m = {
    get wahl() {
      return wahl;
    },
    get status() {
      return status(wahl, zone, modell);
    },
    get statistik() {
      return an(0);
    },
    get werbung() {
      return an(1);
    },
    get wallGeraet() {
      return wallGeraet(zone, modell);
    },
    get wall() {
      return wallAktiv(wahl, zone, modell, pfad);
    },
    get wallFrei() {
      return !wahl && m.wallGeraet && WALL_FREI.test(pfad);
    },
    get banner() {
      if (wahl || m.wallGeraet) return null;
      return m.status === 'ch_ohne_widerspruch' ? 'hinweis' : 'optin';
    },
    get fassung() {
      return HINWEIS_MODELLE.includes(modell) && istSchweiz(zone) ? 'hinweis' : 'optin';
    },
    // Regionsstandard, allgemeiner Standard, mit Wahl das update; config nur je eingeschalteter Kategorie.
    start() {
      if (!m.statistik && !m.werbung) return;
      gtag('consent', 'default', { ...ABGELEHNT, region: STRENG });
      gtag('consent', 'default', { ...ERLAUBT, ad_personalization: 'denied', wait_for_update: 500 });
      if (wahl) gtag('consent', 'update', einstellung(m.statistik, m.werbung));
      gtag('set', 'ads_data_redaction', true);
      gtag('js', jetzt());
      begonnen = true;
      konfiguriere();
      merke();
      ladeTag();
    },
    link(href) {
      const frei = m.werbung;
      return mitParametern(frei ? href : ohneKennungen(href), [...(von ? [['von', von]] : []), ...(frei ? paare : [])]);
    },
    sende(...args) {
      if (!begonnen || !m[kategorieVon(args)]) return false;
      gtag(...args);
      return true;
    },
    waehle(neu) {
      if (!Object.hasOwn(KATEGORIEN, neu)) return;
      wahl = neu;
      cookie.setze(wahlCookie(neu, host, stamm));
      if (begonnen) {
        gtag('consent', 'update', einstellung(m.statistik, m.werbung));
        konfiguriere();
      } else m.start();
      if (!m.werbung) gemerkt = false;
      m.raeume();
      merke();
    },
    // Cookies abgeschalteter Kategorien löschen (Wahl, Laden).
    raeume() {
      const aus = ['statistik', 'werbung'].filter((k) => wahl && !m[k]);
      if (aus.length) for (const z of loeschZeilen(cookie.lies(), host, stamm, aus)) cookie.setze(z);
    },
  };
  return m;
}

// Wortlaut der Wall, nur mit Rechtsprüfung ändern. Links absolut, damit sie überall gleich sind.
export const WALL = {
  titel: 'Kurz zu Cookies',
  text: 'Wir nutzen Google Analytics, Google Ads und Microsoft Clarity, um zu messen, wie du auf diese Seite kommst und wie du sie nutzt. Microsoft nutzt die Clarity-Daten auch für eigene Zwecke, einschliesslich Werbung. Google und Microsoft setzen dafür Cookies.',
  zusatz: 'Unter «Mehr Informationen» kannst du Statistik und Werbung einzeln abschalten.',
  knopf: 'Akzeptieren',
  mehr: 'Mehr Informationen',
  satz: ['Mehr dazu unter ', 'Datenschutz', '. ', 'Impressum', ''],
  datenschutz: `https://${STAMM}/datenschutz/#reichweitenmessung`,
  impressum: `https://${STAMM}/impressum/`,
  titel2: 'Cookie-Einstellungen',
  einleitung: 'Notwendige Cookies brauchen wir für den Betrieb der Seite. Statistik und Werbung kannst du hier abschalten. Deine Wahl gilt zwölf Monate und lässt sich unten auf jeder Seite unter «Cookie-Einstellungen» ändern.',
  kategorien: [
    ['notwendig', 'Notwendig', 'Speichert deine Wahl, damit wir dich nicht bei jedem Aufruf neu fragen. Cookie kima_wahl, von uns gesetzt, zwölf Monate.'],
    ['statistik', 'Statistik', 'Google Analytics 4 zählt Aufrufe und Herkunft, Microsoft Clarity Klicks und Scrollen ohne Eingaben; Microsoft nutzt die Clarity-Daten auch für eigene Zwecke, einschliesslich Werbung. Cookies _ga, _ga_<Kennung> 2 Jahre, _clck 1 Jahr, _clsk 1 Tag.'],
    ['werbung', 'Werbung', 'Google Ads misst, ob eine Anzeige zu einer Anmeldung oder Anfrage führt; personalisierte Werbung setzen wir nicht ein. Cookies _gcl_au und _gcl_aw, Anbieter Google, 90 Tage, dazu unser Cookie kima_klick mit der Klickkennung der Anzeige, 90 Tage.'],
  ],
  immer: 'immer aktiv',
  speichern: 'Auswahl speichern',
  alle: 'Alle akzeptieren',
};

// ---------- Seite ----------
function seite() {
  const fenster = window;
  fenster.dataLayer = fenster.dataLayer || [];
  function gtag() {
    // Der Tag erwartet das arguments-Objekt, kein Array.
    fenster.dataLayer.push(arguments);
  }
  function lade() {
    if (document.querySelector('script[data-messung]')) return;
    const s = document.createElement('script');
    s.async = true;
    s.src = TAG;
    s.setAttribute('data-messung', '');
    document.head.appendChild(s);
  }
  // Erst nach dem Laden, damit der Tag den ersten Bildschirm nicht bremst.
  function ladeTag() {
    if (document.readyState === 'complete') setTimeout(lade, 0);
    else fenster.addEventListener('load', () => setTimeout(lade, 0), { once: true });
  }
  let zone = '';
  try {
    zone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch {
    zone = '';
  }
  let speicher = null;
  try {
    speicher = fenster.localStorage;
  } catch {
    speicher = null;
  }
  // Clarity: Merker intern aus der Adresse, Produktionsalarm einmal anmelden (sendet nur bei aktivem Clarity).
  const intern = merkeIntern(document.location.search, speicher);
  alarmAnmelden(fenster, document);
  const messung = erstelleMessung({
    zone,
    host: document.location.hostname,
    suche: document.location.search,
    pfad: document.location.pathname,
    cookie: { lies: () => document.cookie, setze: (zeile) => (document.cookie = zeile) },
    speicher,
    gtag,
    ladeTag,
  });
  // Im fremden Rahmen fehlt kima_wahl (SameSite=Lax): dort keine Messung.
  const oben = fenster.top === fenster.self;
  if (oben) messung.start();
  // Clarity nur mit gespeicherter Wahl mit Statistik, im obersten Fenster, synchron vor allem anderen.
  const clarityTags = (wahl) => tagsBeimLaden(wahl, kennungen(document.location.search), intern);
  if (darfLaden(messung.wahl, oben)) ladeClarity(fenster, document, clarityTags(messung.wahl));
  messung.raeume();
  beobachteAngebot(fenster, document, document.location.pathname);
  // Sendesperre für GA4: der Abschalter hält einen geladenen Tag ab.
  const abschalten = () => {
    fenster[`ga-disable-${MESS_ID}`] = !messung.statistik;
  };
  abschalten();
  // Anmelde-Links nach der Wahl: beim Laden, nach Wahl und Klick.
  function nachfuehren(a) {
    const alt = a.getAttribute('href') ?? '';
    const neu = messung.link(alt);
    if (neu !== alt) a.setAttribute('href', neu);
    return neu;
  }
  const alleNachfuehren = () => document.querySelectorAll('a[href]').forEach(nachfuehren);
  alleNachfuehren();

  // Banner: erster Besuch ohne Fokus, Fussknopf fokussiert; offen setzt <html> Klasse und Höhe.
  const banner = document.getElementById('einwilligung');
  const feld = document.getElementById('einwilligung-einstellungen');
  const kasten = feld?.querySelector('[data-messen]');
  const einstellen = banner?.querySelector('[data-einstellungen]');
  const wurzel = document.documentElement;
  // Doppeltipp und jeder Wechsel unter dem Finger: 400 ms ohne Zeiger, erneut von vorn; zu hält sie.
  const zu = new Set();
  const sperre = (e) => {
    clearTimeout(e.uhr);
    zu.add(e);
    e.style.pointerEvents = 'none';
    e.uhr = setTimeout(() => (zu.delete(e), (e.style.pointerEvents = '')), 400);
  };
  // Mehrfachklick, gehaltener Tipp, Druck in einer Sperre: der Klick wählt und schaltet nichts.
  let frueh = false;
  document.addEventListener('pointerdown', () => (frueh = zu.size > 0), true);
  const einmal = (e) => {
    if (e.detail > 1 || (frueh && e.detail)) e.preventDefault(), e.stopImmediatePropagation();
    frueh = false;
  };
  let letzterOeffner = null;
  let wall = null;
  let modal = false;
  function merkeHoehe() {
    const offen = banner && !banner.hidden ? banner : wall?.open && !modal ? wall : null;
    if (offen) wurzel.style.setProperty('--einwilligung-hoehe', `${Math.ceil(offen.getBoundingClientRect().height)}px`);
  }
  function einstellungen(offen) {
    if (!feld) return;
    feld.hidden = !offen;
    einstellen?.setAttribute('aria-expanded', String(offen));
    // Vorwahl: getroffene Wahl, sonst Schweiz an, übrige aus.
    if (offen && kasten) kasten.checked = messung.wahl ? messung.wahl === 'messen' : messung.status === 'ch_ohne_widerspruch';
    merkeHoehe();
  }
  function zeige(oeffner = null) {
    if (!banner) return;
    for (const p of banner.querySelectorAll('[data-fassung]')) p.hidden = p.getAttribute('data-fassung') !== messung.fassung;
    banner.hidden = false;
    wurzel.classList.add('einwilligung-offen');
    einstellungen(Boolean(oeffner));
    if (oeffner) {
      letzterOeffner = oeffner;
      banner.focus({ preventScroll: true });
      sperre(banner.firstElementChild);
    }
  }
  // Wall ohne Wahl: Escape schliesst nicht, Zurück führt zur Vorseite; Rad, Wischen, Tasten nicht zur Fahrt.
  const stoppe = (e) => {
    if (modal && wall?.open) e.stopPropagation();
  };
  for (const t of ['wheel', 'touchmove', 'keydown']) document.addEventListener(t, stoppe, { passive: true });
  function element(tag, klasse, text, attribute = {}) {
    const e = document.createElement(tag);
    if (klasse) e.className = klasse;
    if (text) e.textContent = text;
    for (const [k, w] of Object.entries(attribute)) e.setAttribute(k, w);
    return e;
  }
  function knopf(klasse, text, tun) {
    const k = element('button', klasse, text, { type: 'button' });
    k.addEventListener('click', tun);
    return k;
  }
  function reihe(...knoepfe) {
    const r = element('div', 'wall-knoepfe');
    r.append(...knoepfe);
    return r;
  }
  const schalter = () => wall.querySelectorAll('[role="switch"]:not([aria-disabled])');
  function baueWall() {
    const d = element('dialog', 'wall', '', { id: 'einwilligung-wall', tabindex: '-1' });
    d.addEventListener('click', einmal, true);
    const eins = element('div', '', '', { 'data-ebene': '1' });
    const zwei = element('div', '', '', { 'data-ebene': '2', hidden: '' });
    eins.append(
      element('h2', 'wall-titel', WALL.titel, { id: 'wall-titel' }),
      element('p', 'wall-text', WALL.text, { id: 'wall-text' }),
      element('p', 'wall-text', WALL.zusatz),
      reihe(knopf('knopf', WALL.knopf, () => entscheide('messen')), knopf('knopf knopf-leise', WALL.mehr, () => ebene(2))),
    );
    zwei.append(element('h2', 'wall-titel', WALL.titel2, { id: 'wall-titel-2', tabindex: '-1' }), element('p', 'wall-text', WALL.einleitung, { id: 'wall-einleitung' }));
    // Schalter: Notwendig an und nicht bedienbar, Statistik und Werbung als role="switch".
    for (const [art, name, beschreibung] of WALL.kategorien) {
      const kopf = element('h3', '', name, { id: `wall-${art}` });
      const s = element('button', 'schalter', '', { type: 'button', role: 'switch', 'aria-labelledby': kopf.id, 'data-kategorie': art, 'aria-checked': 'true' });
      if (art === 'notwendig') {
        s.setAttribute('aria-disabled', 'true');
        kopf.append(' ', element('span', 'wall-immer', WALL.immer));
      } else s.addEventListener('click', () => s.setAttribute('aria-checked', String(s.getAttribute('aria-checked') !== 'true')));
      const kat = element('div', 'wall-kategorie');
      kat.append(kopf, s, element('p', '', beschreibung));
      zwei.append(kat);
    }
    const speichere = () => {
      const [statistik, werbung] = [...schalter()].map((s) => s.getAttribute('aria-checked') === 'true');
      entscheide(wahlAus(statistik, werbung));
    };
    zwei.append(reihe(knopf('knopf knopf-leise', WALL.speichern, speichere), knopf('knopf', WALL.alle, () => entscheide('messen'))));
    const satz = element('p', 'wall-satz');
    const [a, ds, b, im, c] = WALL.satz;
    const link = (t, href) => Object.assign(element('a', '', t), { href });
    satz.append(a, link(ds, WALL.datenschutz), b, link(im, WALL.impressum), c);
    d.append(eins, zwei, satz);
    d.addEventListener('cancel', (e) => messung.wall && e.preventDefault());
    d.addEventListener('close', () => {
      if (messung.wall && d.isConnected) {
        d.showModal();
        d.focus();
        history.back();
      } else schliesseWall();
    });
    return d;
  }
  // Ebene 1 oder 2; die zweite zeigt den Stand (ohne Wahl alles an), Fokus auf den Titel.
  function ebene(n) {
    for (const e of wall.querySelectorAll('[data-ebene]')) e.hidden = e.getAttribute('data-ebene') !== String(n);
    wall.setAttribute('aria-labelledby', n === 2 ? 'wall-titel-2' : 'wall-titel');
    wall.setAttribute('aria-describedby', n === 2 ? 'wall-einleitung' : 'wall-text');
    if (n === 2) {
      for (const s of schalter()) s.setAttribute('aria-checked', String(!messung.wahl || messung[s.getAttribute('data-kategorie')]));
      wall.querySelector('#wall-titel-2').focus();
      sperre(wall);
    }
    merkeHoehe();
  }
  // Dialog: sperrend mit showModal, auf freien Seiten show() ohne Hintergrund und Fokus.
  function oeffne(sperren) {
    if (!wall.isConnected) document.body.append(wall);
    if (!wall.open) {
      modal = sperren;
      wall.classList.toggle('wall-frei', !sperren);
      wurzel.classList.add(sperren ? 'wall-offen' : 'einwilligung-offen');
      if (sperren) wall.showModal();
      else {
        // show() holt den Fokus in den Dialog, hier bleibt er auf der Seite.
        wall.show();
        if (wall.contains(document.activeElement)) document.activeElement.blur();
      }
    }
    if (modal) wall.focus();
  }
  // Ohne showModal: keine Sperre, Banner wie im Hinweis-Modell.
  function bereit() {
    if (!wall) wall = baueWall();
    return typeof wall.showModal === 'function';
  }
  function zeigeWall() {
    if (!messung.wall && !messung.wallFrei) return;
    if (!bereit()) {
      if (!messung.wahl) zeige();
      return;
    }
    oeffne(messung.wall);
    ebene(1);
  }
  // Fussknopf: mit Wall die zweite Ebene, sonst Banner mit offenen Einstellungen.
  function oeffneEinstellungen(oeffner) {
    if (!messung.wallGeraet || !bereit()) return zeige(oeffner);
    letzterOeffner = oeffner;
    oeffne(true);
    ebene(2);
  }
  // Fokus auf dem Dialog, nicht auf dem Knopf (Leertaste nimmt nicht an), auch nach Sprungmarken.
  const halteFokus = () => {
    if (modal && wall?.open && !wall.contains(document.activeElement)) wall.focus();
  };
  for (const t of ['load', 'hashchange', 'scroll']) fenster.addEventListener(t, () => setTimeout(halteFokus, 0), { passive: true });
  // Aus dem Seiten-Cache mit anderer Wahl: neu laden.
  fenster.addEventListener('pageshow', (e) => {
    if (e.persisted && liesWahl(document.cookie) !== messung.wahl) fenster.location.reload();
  });
  function schliesseWall() {
    if (!wall || messung.wall) return;
    const zurueck = wall.contains(document.activeElement) ? letzterOeffner : null;
    modal = false;
    wurzel.classList.remove('wall-offen', 'einwilligung-offen');
    if (wall.open) wall.close();
    wall.remove();
    // Doppeltipp: der zweite Tipp trifft nicht die Seite.
    sperre(wurzel);
    zurueck?.focus();
  }

  function entscheide(wert) {
    fenster[`ga-disable-${MESS_ID}`] = !KATEGORIEN[wert][0];
    messung.waehle(wert);
    // Clarity nach der neuen Wahl: laden (auch erneut ohne Neuladen) oder widerrufen; danach Cookies noch einmal räumen.
    if (darfLaden(messung.wahl, oben)) ladeClarity(fenster, document, clarityTags(messung.wahl));
    else if (widerrufe(fenster, document)) messung.raeume();
    abschalten();
    alleNachfuehren();
    schliesseWall();
    if (banner) {
      const fokusImBanner = banner.contains(document.activeElement);
      banner.hidden = true;
      einstellungen(false);
      wurzel.classList.remove('einwilligung-offen');
      wurzel.style.removeProperty('--einwilligung-hoehe');
      if (fokusImBanner && letzterOeffner) letzterOeffner.focus();
    }
  }
  if (banner) {
    banner.addEventListener('click', einmal, true);
    for (const knopf of banner.querySelectorAll('[data-einwilligung]')) {
      knopf.addEventListener('click', () => entscheide(knopf.getAttribute('data-einwilligung')));
    }
    einstellen?.addEventListener('click', () => (einstellungen(Boolean(feld?.hidden)), sperre(banner.firstElementChild)));
    feld?.querySelector('[data-speichern]')?.addEventListener('click', () => entscheide(kasten?.checked ? 'messen' : 'nein'));
    fenster.addEventListener('resize', merkeHoehe, { passive: true });
  }
  for (const oeffner of document.querySelectorAll('[data-einwilligung-oeffnen]')) {
    oeffner.hidden = false;
    oeffner.addEventListener('click', () => oeffneEinstellungen(oeffner));
  }
  if (messung.banner) zeige();
  zeigeWall();
  // Wahl aus anderem Tab: vor Klick und bei Tabwechsel, nie im Rahmen.
  function nachlesen() {
    const w = liesWahl(document.cookie);
    if (oben && w && w !== messung.wahl) entscheide(w);
  }
  document.addEventListener('visibilitychange', nachlesen);

  // Klicks auf Infogespräch, Anmeldung, Telefon, Erfahrungsbericht: Ereignis nur über messung.sende.
  document.addEventListener(
    'click',
    (ereignis) => {
      const ziel = ereignis.target instanceof Element ? ereignis.target.closest('a[href]') : null;
      if (!ziel) return;
      nachlesen();
      const href = nachfuehren(ziel);
      for (const a of klickAufrufe(href, document.baseURI, document.location.pathname)) messung.sende(...a);
      // Clarity: cta_ort oder magnet, dann haupt_klick_* (nur bei aktivem Clarity).
      meldeKlick(fenster, document, href, ziel);
    },
    { capture: true },
  );
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') seite();
