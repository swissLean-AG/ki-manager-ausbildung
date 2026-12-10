// Startmonate auf /ausbildung/. Im HTML steht ein Ersatztext ohne Monatsnamen, damit die gebaute Seite nicht vom Datum
// abhängt; nach dem Laden ersetzt dieses Skript den zweiten Satz durch die drei nächsten Starts. Die Regel rechnet in
// Europe/Zurich und ist Zeichen für Zeichen dieselbe wie auf der Anmeldeseite. Das Attribut data-startmonate trägt den
// Schalter des Baus: 1 heisst ab dem nächsten Monat, 0 ab dem laufenden. Ohne JavaScript bleibt der Ersatztext.
export function startOptionen(jetzt, ab = 1) {
  const monate = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  const teile = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Zurich', year: 'numeric', month: 'numeric' }).formatToParts(jetzt);
  const jahr = Number(teile.find((t) => t.type === 'year').value);
  const monat = Number(teile.find((t) => t.type === 'month').value);
  const optionen = [];
  for (let i = ab; i < ab + 3; i++) {
    const n = monat - 1 + i;
    const j = jahr + Math.floor(n / 12);
    optionen.push({ wert: j + '-' + String((n % 12) + 1).padStart(2, '0'), label: monate[n % 12] + ' ' + j });
  }
  optionen.push({ wert: 'eigener', label: 'Anderen Startmonat wählen' });
  return optionen;
}

// Text nach dem Laden: erster Satz wie im HTML, zweiter Satz mit den drei Monaten. Jeder andere Schalter als 0 gilt als 1.
export function startText(jetzt, ab) {
  const monate = startOptionen(jetzt, ab === 0 ? 0 : 1).filter((o) => o.wert !== 'eigener').map((o) => o.label);
  return `Start jeden Monat möglich. Nächste Starts: ${monate.join(', ')}.`;
}

if (typeof document !== 'undefined') {
  const element = document.querySelector('[data-startmonate]');
  if (element) element.textContent = startText(new Date(), Number(element.getAttribute('data-startmonate')));
}
