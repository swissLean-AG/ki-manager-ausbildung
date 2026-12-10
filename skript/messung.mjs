// Reichweiten- und Werbewirkungsmessung mit GA4 und dem Ads-Tag: ein Skript gtag/js nach dem Laden, kein Container.
// Regionsweiche in zwei Schichten: Nur ein Gerät mit der Zeitzone Europe/Zurich gilt als Schweizer Gerät. Dort lädt der
// Tag ohne Wahl mit Hinweis-Banner (Modell "hinweis"), vorher ein Regionsstandard "alles abgelehnt" für EWR und GB und
// danach der allgemeine Standard mit Messung erlaubt. Jedes andere Gerät und das Modell "zustimmung" laden vor der Wahl
// nichts und zeigen das Opt-in-Banner. ad_personalization bleibt in jedem Zustand abgelehnt, Signale aus.
// Die Wahl liegt im Cookie kima_wahl (messen oder nein, 12 Monate, auf der Stammdomain für beide Hosts). Der Altwert
// "kima-einwilligung" im localStorage wird einmal gelesen und entfernt: nein bleibt nein, ja wird verworfen.
// Ablehnen: update alles abgelehnt, Messcookies auf Host und Stammdomain gelöscht, Klick-ID und UTM aus Anmelde-Links
// entfernt; danach geht im selben Aufruf nichts mehr an gtag (Sendesperre) und ab dem nächsten lädt kein Tag.
// Links auf die Anmeldeseite tragen immer von, Klick-ID und UTM nur bei erlaubter Messung (kima_klick: 90 Tage).
// Der obere Teil sind reine Funktionen mit eingeschleuster Zone, Uhr, Cookie, Speicher und gtag (Unit-Tests); nur der
// untere Teil berührt die Seite. Ohne JavaScript bleiben Banner und Fussknopf versteckt und es wird nichts gemessen.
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
// <ads> vom Bau gesetzt, nicht von Hand ändern
export const ADS = {"tag_id":"AW-708044476","labels":{"anmeldung_selbst":"-p-vCOiSkskdELzNz9EC","anmeldung_fuer_andere":"sDD_COuSkskdELzNz9EC","anfrage_unterlagen":"QkGsCNbMl8kdELzNz9EC","anfrage_rueckruf":"pXYRCNnMl8kdELzNz9EC","frage":"osX2CNzMl8kdELzNz9EC","infogespraech_klick":"Gn6SCN_Ml8kdELzNz9EC","anmeldung_klick":"jd-oCOLMl8kdELzNz9EC"},"einwilligung_modell":"hinweis","aktiv":true};
// </ads>

const MESSCOOKIE = /^(_ga|_ga_.+|_gcl_(au|aw|gb|dc)|kima_klick)$/;
// Formate der Kennungen aus der Adresse, gleich wie auf der Anmeldeseite.
const FORM = {
  gclid: /^[A-Za-z0-9_-]{10,250}$/,
  gbraid: /^[A-Za-z0-9_.-]{10,250}$/,
  wbraid: /^[A-Za-z0-9_.-]{10,250}$/,
  ...Object.fromEntries(['source', 'medium', 'campaign', 'term', 'content'].map((k) => [`utm_${k}`, /^[\p{L}0-9 ._+:/|-]{1,100}$/u])),
};
const KLICK_ARTEN = ['gclid', 'gbraid', 'wbraid'];
const KLICK_UTM = ['utm_campaign', 'utm_term', 'utm_content'];
const MESSEN_ERLAUBT = new Set(['ch_ohne_widerspruch', 'opt_in']);
const SIGNALE_AUS = { allow_google_signals: false, allow_ad_personalization_signals: false };
const ERLAUBT = { analytics_storage: 'granted', ad_storage: 'granted', ad_user_data: 'granted' };
const ABGELEHNT = { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'denied' };

export const istSchweiz = (zone) => zone === 'Europe/Zurich';

// Wahl aus dem Cookie-Text; der reservierte Wert messen+personal und jeder unbekannte Wert gelten als keine Wahl.
export function liesWahl(cookieText = '') {
  for (const teil of String(cookieText).split(';')) {
    const i = teil.indexOf('=');
    if (i < 0 || teil.slice(0, i).trim() !== WAHL) continue;
    const wert = teil.slice(i + 1).trim();
    return wert === 'messen' || wert === 'nein' ? wert : null;
  }
  return null;
}

// Stammdomain nur auf ihr selbst und ihren Unterhosts, sonst (Testserver) Cookie ohne Domain.
export const cookieDomain = (host, stamm = STAMM) => (host === stamm || String(host).endsWith(`.${stamm}`) ? stamm : null);

function cookieZeile(name, wert, sekunden, host, stamm) {
  const d = cookieDomain(host, stamm);
  return `${name}=${wert}; Path=/; Max-Age=${sekunden}; SameSite=Lax; Secure${d ? `; Domain=${d}` : ''}`;
}
export const wahlCookie = (wert, host, stamm = STAMM) => cookieZeile(WAHL, wert, ZWOELF_MONATE, host, stamm);

// Gültige Klick-IDs und UTM-Werte aus der Adresse als Paare: je Schlüssel genau einmal vorhanden, nach NFC im Format.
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

// Cookie kima_klick als URL-kodierte Query: erste gültige Klick-ID (gclid vor gbraid vor wbraid), dazu utm_campaign,
// utm_term, utm_content und die Zeit t. Rohwert höchstens 600 Zeichen, sonst ohne UTM.
export function klickCookie(paare, zeit, host, stamm = STAMM) {
  const k = KLICK_ARTEN.map((a) => paare.find(([n]) => n === a)).find(Boolean);
  const utm = paare.filter(([n]) => KLICK_UTM.includes(n));
  const wert = k && [[k, ...utm], [k]].map((p) => `${new URLSearchParams([...p, ['t', zeit]])}`).find((w) => w.length <= 600);
  return wert ? cookieZeile('kima_klick', wert, NEUNZIG_TAGE, host, stamm) : null;
}

// Löschzeilen für alle Messcookies im Cookie-Text, je ohne Domain, auf dem Host und auf der Stammdomain.
export function loeschZeilen(cookieText, host, stamm = STAMM) {
  const namen = new Set(String(cookieText).split(';').map((t) => t.split('=')[0].trim()).filter((n) => MESSCOOKIE.test(n)));
  const d = cookieDomain(host, stamm);
  const domains = ['', `; Domain=${host}`, `; Domain=.${host}`, ...(d && d !== host ? [`; Domain=${d}`, `; Domain=.${d}`] : [])];
  return [...namen].flatMap((n) => domains.map((x) => `${n}=; Max-Age=0; Path=/${x}`));
}

// Einwilligungsstatus: abgelehnt, opt_in, ch_ohne_widerspruch oder offen.
export function status(wahl, zone, modell) {
  if (wahl === 'nein') return 'abgelehnt';
  if (wahl === 'messen') return 'opt_in';
  return modell === 'hinweis' && istSchweiz(zone) ? 'ch_ohne_widerspruch' : 'offen';
}

// Aufrufe an gtag beim Start: Regionsstandard zuerst, dann allgemeiner Standard, bei Wahl messen das update.
function startAufrufe(zugestimmt, ads, jetzt) {
  const a = [
    ['consent', 'default', { ...ABGELEHNT, region: STRENG }],
    ['consent', 'default', { ...ERLAUBT, ad_personalization: 'denied', wait_for_update: 500 }],
  ];
  if (zugestimmt) a.push(['consent', 'update', { ...ERLAUBT }]);
  a.push(['set', 'ads_data_redaction', true], ['js', jetzt], ['config', MESS_ID, { ...SIGNALE_AUS }]);
  if (ads.aktiv && ads.tag_id) a.push(['config', ads.tag_id, { ...SIGNALE_AUS }]);
  return a;
}

// Klick-ID- und UTM-Parameter aus einem Link auf die Anmeldeseite entfernen; alles andere bleibt unverändert.
export function ohneKennungen(href) {
  if (!String(href).startsWith(`https://${ANMELDUNG}/`)) return href;
  const u = new URL(href);
  const weg = [...u.searchParams.keys()].filter((k) => Object.hasOwn(FORM, k));
  if (!weg.length) return href;
  for (const k of weg) u.searchParams.delete(k);
  return u.toString();
}

// Paare an einen Link auf die Anmeldeseite anhängen; vorhandene Parameter und Anker bleiben, gleichnamige nicht doppelt.
export function mitParametern(href, paare) {
  if (!String(href).startsWith(`https://${ANMELDUNG}/`)) return href;
  const u = new URL(href);
  const dazu = paare.filter(([k]) => !u.searchParams.has(k));
  if (!dazu.length) return href;
  for (const [k, w] of dazu) u.searchParams.append(k, w);
  return u.toString();
}

// Aufrufe an gtag für einen Klick. Infogespräch (Bookings) und Anmeldung: generate_lead nur an GA4 und eine
// Ads-Conversion mit dem Label der Aktion; ein leeres Label heisst nur GA4. Telefon und Erfahrungsbericht wie bisher.
// Nur Art, Zieldomain und Herkunftspfad, nie die ganze Adresse (der Bookings-Link enthält eine Mailadresse).
export function klickAufrufe(href, basis, pfad, ads = ADS) {
  if (href.startsWith('tel:')) return [['event', 'generate_lead', { lead_art: 'Anruf-Klick' }]];
  let a;
  try {
    a = new URL(href, basis);
  } catch {
    return [];
  }
  let art;
  if (a.hostname === ANMELDUNG) {
    if (a.pathname.startsWith('/erfahrungsbericht/')) return [['event', 'erfahrungsbericht_klick', { von: a.searchParams.get('von') ?? '' }]];
    art = { lead_art: 'Anmeldung-Klick', aktion: 'anmeldung_klick' };
  } else if (a.hostname === BOOKINGS) art = { lead_art: 'Infogespräch-Klick', aktion: 'infogespraech_klick' };
  else return [];
  const von = vonPfad(pfad);
  const aufrufe = [['event', 'generate_lead', { send_to: MESS_ID, lead_art: art.lead_art, link_domain: a.hostname, ...(von && { von }), transport_type: 'beacon' }]];
  const label = ads.labels?.[art.aktion];
  if (ads.aktiv && ads.tag_id && label) aufrufe.push(['event', 'conversion', { send_to: `${ads.tag_id}/${label}`, transport_type: 'beacon' }]);
  return aufrufe;
}

function liesAltwert(speicher) {
  try {
    const w = speicher?.getItem(ALTWERT) ?? null;
    if (w !== null) speicher.removeItem(ALTWERT);
    return w;
  } catch {
    return null;
  }
}

// Messobjekt: start() setzt die Aufrufe nach der Regionsweiche, sende() ist der einzige Weg zu gtag nach dem Start
// (Sendesperre), waehle() setzt die Wahl, link() bringt einen Link auf die Anmeldeseite auf den Stand der Wahl.
// cookie = { lies, setze } wie document.cookie, ladeTag lädt gtag/js, suche und pfad stammen aus der Adresse.
export function erstelleMessung({ zone = '', host = '', suche = '', pfad = '', cookie, speicher = null, gtag, ladeTag, jetzt = () => new Date(), ads = ADS, stamm = STAMM }) {
  const modell = ads.einwilligung_modell === 'zustimmung' ? 'zustimmung' : 'hinweis';
  let wahl = liesWahl(cookie.lies());
  if (liesAltwert(speicher) === 'nein' && wahl === null) {
    wahl = 'nein';
    cookie.setze(wahlCookie('nein', host, stamm));
  }
  let begonnen = false;
  let gemerkt = false;
  const paare = kennungen(suche);
  const von = vonPfad(pfad);
  // Klick-ID aus der Adresse merken, einmal je Aufruf und nur, wenn gemessen werden darf.
  function merke() {
    if (gemerkt || !MESSEN_ERLAUBT.has(m.status)) return;
    gemerkt = true;
    const z = klickCookie(paare, jetzt().toISOString(), host, stamm);
    if (z) cookie.setze(z);
  }
  const m = {
    get wahl() {
      return wahl;
    },
    get status() {
      return status(wahl, zone, modell);
    },
    get banner() {
      if (wahl) return null;
      return m.status === 'ch_ohne_widerspruch' ? 'hinweis' : 'optin';
    },
    get fassung() {
      return modell === 'hinweis' && istSchweiz(zone) ? 'hinweis' : 'optin';
    },
    start() {
      const s = m.status;
      if (!MESSEN_ERLAUBT.has(s)) return;
      for (const a of startAufrufe(s === 'opt_in', ads, jetzt())) gtag(...a);
      begonnen = true;
      merke();
      ladeTag();
    },
    link(href) {
      const frei = MESSEN_ERLAUBT.has(m.status);
      return mitParametern(frei ? href : ohneKennungen(href), [...(von ? [['von', von]] : []), ...(frei ? paare : [])]);
    },
    sende(...args) {
      if (wahl === 'nein' || !begonnen) return false;
      gtag(...args);
      return true;
    },
    waehle(neu) {
      if (neu !== 'messen' && neu !== 'nein') return;
      wahl = neu;
      cookie.setze(wahlCookie(neu, host, stamm));
      if (neu === 'messen') {
        if (begonnen) gtag('consent', 'update', { ...ERLAUBT });
        else m.start();
        merke();
        return;
      }
      if (begonnen) gtag('consent', 'update', { ...ABGELEHNT });
      gemerkt = false;
      for (const z of loeschZeilen(cookie.lies(), host, stamm)) cookie.setze(z);
    },
  };
  return m;
}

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
  // Erst nach dem Laden der Seite, damit der Tag den ersten Bildschirm nicht bremst.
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
  messung.start();
  // Links auf die Anmeldeseite auf den Stand der Wahl bringen: beim Laden, nach jeder Wahl und beim Klick.
  function nachfuehren(a) {
    const alt = a.getAttribute('href') ?? '';
    const neu = messung.link(alt);
    if (neu !== alt) a.setAttribute('href', neu);
    return neu;
  }
  const alleNachfuehren = () => document.querySelectorAll('a[href]').forEach(nachfuehren);
  alleNachfuehren();

  // Banner als Region mit tabindex="-1": beim ersten Besuch kein Fokus, so bleiben Seite und Kamerafahrt per Tastatur
  // bedienbar und keine Taste trifft eine Wahl. Über "Cookie-Einstellungen" geöffnet, geht der Fokus auf die Region mit
  // offenen Einstellungen, nach der Wahl zurück zum Fussknopf. Solange es offen ist, trägt <html> die Klasse
  // einwilligung-offen und die Höhe in --einwilligung-hoehe: das Banner verdeckt kein fokussiertes Element.
  const banner = document.getElementById('einwilligung');
  const feld = document.getElementById('einwilligung-einstellungen');
  const kasten = feld?.querySelector('[data-messen]');
  const einstellen = banner?.querySelector('[data-einstellungen]');
  const wurzel = document.documentElement;
  let letzterOeffner = null;
  function merkeHoehe() {
    if (banner && !banner.hidden) wurzel.style.setProperty('--einwilligung-hoehe', `${Math.ceil(banner.getBoundingClientRect().height)}px`);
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
    }
  }
  function entscheide(wert) {
    messung.waehle(wert);
    // Sendesperre: Ein schon geladener Tag sendet sonst eigene Signale weiter (etwa beim Verlassen der Seite); der dokumentierte
    // Abschalter je Mess-ID stoppt ihn im laufenden Aufruf.
    fenster[`ga-disable-${MESS_ID}`] = wert === 'nein';
    alleNachfuehren();
    if (!banner) return;
    const fokusImBanner = banner.contains(document.activeElement);
    banner.hidden = true;
    einstellungen(false);
    wurzel.classList.remove('einwilligung-offen');
    wurzel.style.removeProperty('--einwilligung-hoehe');
    if (fokusImBanner && letzterOeffner) letzterOeffner.focus();
  }
  if (banner) {
    for (const knopf of banner.querySelectorAll('[data-einwilligung]')) {
      knopf.addEventListener('click', () => entscheide(knopf.getAttribute('data-einwilligung')));
    }
    einstellen?.addEventListener('click', () => einstellungen(Boolean(feld?.hidden)));
    feld?.querySelector('[data-speichern]')?.addEventListener('click', () => entscheide(kasten?.checked ? 'messen' : 'nein'));
    fenster.addEventListener('resize', merkeHoehe, { passive: true });
  }
  for (const oeffner of document.querySelectorAll('[data-einwilligung-oeffnen]')) {
    oeffner.hidden = false;
    oeffner.addEventListener('click', () => zeige(oeffner));
  }
  if (messung.banner) zeige();

  // Klicks auf Infogespräch, Anmeldung, Telefon und Erfahrungsbericht als Ereignis, nur über messung.sende und vor dem
  // Seitenwechsel (Einfangphase, synchron).
  document.addEventListener(
    'click',
    (ereignis) => {
      const ziel = ereignis.target instanceof Element ? ereignis.target.closest('a[href]') : null;
      if (!ziel) return;
      for (const a of klickAufrufe(nachfuehren(ziel), document.baseURI, document.location.pathname)) messung.sende(...a);
    },
    { capture: true },
  );
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') seite();
