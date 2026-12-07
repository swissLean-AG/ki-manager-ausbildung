// Reichweitenmessung mit GA4 und Banner zur Einwilligung.
// Consent Mode v2 erweitert: Der Tag lädt nach dem Laden der Seite mit allen Speicherarten abgelehnt und sendet ohne
// Einwilligung nur cookielose Signale. Erst "Akzeptieren" erlaubt analytics_storage; Werbespeicher und
// Personalisierung bleiben immer abgelehnt, Signale aus. Die Wahl liegt im localStorage des Browsers, nicht in
// einem Cookie. Ohne JavaScript bleibt das Banner versteckt und es wird nichts gemessen.
// Ereignisse: generate_lead mit lead_art "Infogespräch-Klick" (Bookings und Anmeldeseite) und "Anruf-Klick" (tel:),
// erfahrungsbericht_klick für den Kasten Erfahrungsbericht. Gesendet wird nur die Art und die Zieldomain, nie die
// ganze Adresse (der Bookings-Link enthält eine Mailadresse).
const MESS_ID = 'G-RG1ER1HSRR';
const TAG = 'https://www.googletagmanager.com/gtag/js?id=G-RG1ER1HSRR';
const SCHLUESSEL = 'kima-einwilligung';
const INFOGESPRAECH = new Set(['bookings.cloud.microsoft', 'anmeldung.ki-manager-ausbildung.ch']);

const fenster = window;
fenster.dataLayer = fenster.dataLayer || [];
function gtag() {
  // Der Tag erwartet das arguments-Objekt, kein Array.
  fenster.dataLayer.push(arguments);
}
fenster.gtag = gtag;

function liesWahl() {
  try {
    return localStorage.getItem(SCHLUESSEL);
  } catch {
    return null;
  }
}
function schreibeWahl(wert) {
  try {
    localStorage.setItem(SCHLUESSEL, wert);
  } catch {
    // Speicher gesperrt: die Wahl gilt dann nur für diesen Seitenaufruf.
  }
}

const wahl = liesWahl();
gtag('consent', 'default', {
  ad_storage: 'denied',
  ad_user_data: 'denied',
  ad_personalization: 'denied',
  analytics_storage: wahl === 'ja' ? 'granted' : 'denied',
  wait_for_update: 500,
});
gtag('set', 'ads_data_redaction', true);
gtag('js', new Date());
gtag('config', MESS_ID, { allow_google_signals: false, allow_ad_personalization_signals: false });

function ladeTag() {
  if (document.querySelector('script[data-messung]')) return;
  const s = document.createElement('script');
  s.async = true;
  s.src = TAG;
  s.setAttribute('data-messung', '');
  document.head.appendChild(s);
}
// Erst nach dem Laden der Seite, damit der Tag den ersten Bildschirm nicht bremst.
if (document.readyState === 'complete') setTimeout(ladeTag, 0);
else fenster.addEventListener('load', () => setTimeout(ladeTag, 0), { once: true });

// Analytics-Cookies dieser Domain entfernen (nach Ablehnen, auch wenn vorher zugestimmt war).
function entferneAnalyseCookies() {
  const host = document.location.hostname;
  for (const teil of document.cookie.split(';')) {
    const name = teil.split('=')[0].trim();
    if (name !== '_ga' && !name.startsWith('_ga_')) continue;
    for (const domain of ['', `; domain=${host}`, `; domain=.${host}`]) {
      document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${domain}`;
    }
  }
}

// Banner als beschriftete Region (role="region", tabindex="-1"): Beim ersten Besuch nimmt es keinen Fokus. So bleibt
// die Seite samt Kamerafahrt per Tastatur bedienbar (Leertaste, Bild-ab, Pfeile), und keine Taste trifft eine Wahl,
// solange der Nutzer nicht selbst einen Knopf im Banner fokussiert. Die Knöpfe sind per Tab
// erreichbar. Öffnet der Nutzer das Banner über "Cookie-Einstellungen", geht der Fokus auf die Region, nicht auf einen
// Knopf; nach der Wahl kehrt er zum Fussknopf zurück.
// Solange das Banner offen ist, trägt <html> die Klasse einwilligung-offen und die Höhe in --einwilligung-hoehe: basis.css
// hält damit Platz frei (Abstand beim Scrollen zum Fokus, Raum am Seitenende), das Banner verdeckt kein fokussiertes
// Element (WCAG, Fokus nicht verdeckt).
const banner = document.getElementById('einwilligung');
const wurzel = document.documentElement;
let letzterOeffner = null;
function merkeHoehe() {
  if (banner && !banner.hidden) wurzel.style.setProperty('--einwilligung-hoehe', `${Math.ceil(banner.getBoundingClientRect().height)}px`);
}
function zeige(oeffner = null) {
  if (!banner) return;
  banner.hidden = false;
  wurzel.classList.add('einwilligung-offen');
  merkeHoehe();
  if (oeffner) {
    letzterOeffner = oeffner;
    banner.focus({ preventScroll: true });
  }
}
function entscheide(ja) {
  schreibeWahl(ja ? 'ja' : 'nein');
  gtag('consent', 'update', { analytics_storage: ja ? 'granted' : 'denied' });
  if (!ja) entferneAnalyseCookies();
  if (!banner) return;
  const fokusImBanner = banner.contains(document.activeElement);
  banner.hidden = true;
  wurzel.classList.remove('einwilligung-offen');
  wurzel.style.removeProperty('--einwilligung-hoehe');
  if (fokusImBanner && letzterOeffner) letzterOeffner.focus();
}
if (banner) {
  for (const knopf of banner.querySelectorAll('[data-einwilligung]')) {
    knopf.addEventListener('click', () => entscheide(knopf.getAttribute('data-einwilligung') === 'ja'));
  }
  fenster.addEventListener('resize', merkeHoehe, { passive: true });
}
for (const oeffner of document.querySelectorAll('[data-einwilligung-oeffnen]')) {
  oeffner.hidden = false;
  oeffner.addEventListener('click', () => zeige(oeffner));
}
if (wahl !== 'ja' && wahl !== 'nein') zeige();

// Klicks auf Infogespräch, Anmeldung, Telefon und Erfahrungsbericht als Ereignis.
document.addEventListener(
  'click',
  (ereignis) => {
    const ziel = ereignis.target instanceof Element ? ereignis.target.closest('a[href]') : null;
    if (!ziel) return;
    const href = ziel.getAttribute('href') ?? '';
    if (href.startsWith('tel:')) {
      gtag('event', 'generate_lead', { lead_art: 'Anruf-Klick' });
      return;
    }
    let adresse;
    try {
      adresse = new URL(href, document.baseURI);
    } catch {
      return;
    }
    if (!INFOGESPRAECH.has(adresse.hostname)) return;
    if (adresse.pathname.startsWith('/erfahrungsbericht/')) {
      gtag('event', 'erfahrungsbericht_klick', { von: adresse.searchParams.get('von') ?? '' });
      return;
    }
    gtag('event', 'generate_lead', { lead_art: 'Infogespräch-Klick', link_domain: adresse.hostname });
  },
  { capture: true },
);
