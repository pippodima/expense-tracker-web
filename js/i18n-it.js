/* The Italian texts: English as it stands in the code → Italian. Grouped by the file that
   uses a text first; one entry serves every place with the same English.

   House style: "tu", short sentences, plain words. movimento = transaction, spesa / entrata,
   conto = account, saldo = balance, viaggio = trip, rimborso = refund, copia = snapshot.
   Keep every {param}, and the <strong> or <span> tags. tests/i18n.test.js fails on a text
   with no entry here, an entry nothing uses, or a param that doesn't match. */
'use strict';

I18N.IT = {
  /* ---- index.html, manifest ---- */
  'Expense Tracker': 'Expense Tracker',
  'Expenses|app name': 'Spese',
  'Add transaction': 'Aggiungi movimento',
  'Home': 'Home',
  'Stats': 'Statistiche',
  'Activity': 'Movimenti',
  'Accounts': 'Conti',
  'Settings': 'Impostazioni',

  /* ---- js/db.js ---- */
  'Groceries': 'Supermercato',
  'Dining': 'Ristoranti',
  'Transport': 'Trasporti',
  'Shopping': 'Shopping',
  'Bills': 'Bollette',
  'Health': 'Salute',
  'Entertainment': 'Svago',
  'Salary': 'Stipendio',
  'Other': 'Altro',
  'Checking': 'Conto corrente',
  'Cash': 'Contanti',

  /* ---- core/state.js ---- */
  'Undo': 'Annulla',

  /* ---- core/sheets.js ---- */
  'Close': 'Chiudi',
  'Are you sure?': 'Confermi?',
  'Confirm': 'Conferma',
  'Cancel': 'Annulla',

  /* ---- boot.js ---- */
  'The app couldn’t open your data. Nothing has been deleted.':
    'L’app non è riuscita ad aprire i tuoi dati. Non è stato cancellato nulla.',
  'Try again': 'Riprova',
  'Not saved: the connection to your data was lost.': 'Non salvato: connessione ai dati persa.',
  'Reload': 'Ricarica',
  'Not saved: this phone may be out of space.': 'Non salvato: il telefono potrebbe essere pieno.',

  /* ---- core/icons.js ---- */
  'Icon': 'Icona',
  'Tap the box and use your emoji keyboard — any emoji works. Or pick a common one below.':
    'Tocca il riquadro e usa la tastiera emoji: vanno bene tutte. Oppure scegline una qui sotto.',

  /* ---- core/blocks.js ---- */
  'Active trip': 'Viaggio in corso',
  'Budget': 'Budget',
  'Top spending': 'Spese principali',
  'Income / expenses / net': 'Entrate / uscite / saldo',
  'Comparison with last period': 'Confronto col periodo precedente',
  'Income vs expenses': 'Entrate e uscite',
  'Net over time': 'Saldo nel tempo',
  'Spending by category': 'Spese per categoria',
  'Categories over time': 'Categorie nel tempo',
  'What changed': 'Cosa è cambiato',
  'Pace this month': 'Ritmo del mese',
  'Fixed vs one-off': 'Fisse e occasionali',
  'Savings rate': 'Quanto risparmi',
  'Weekday rhythm': 'Giorni della settimana',
  'The year': 'L’anno',
  'Arrange blocks': 'Riordina i blocchi',
  'Arrange': 'Riordina',
  'Drag by the handle, or use the arrows. Hiding a block only removes it from this screen — nothing is deleted, and you can bring it back here any time.':
    'Trascina dalla maniglia o usa le frecce. Nascondere un blocco lo toglie solo da questa schermata: non si cancella niente e puoi rimetterlo da qui quando vuoi.',
  'Move up': 'Sposta su',
  'Move down': 'Sposta giù',
  'Show': 'Mostra',
  'Hide': 'Nascondi',
  'Reset to default order': 'Ripristina l’ordine iniziale',

  /* ---- privacy.js ---- */
  'Amounts hidden': 'Importi nascosti',
  'Amounts visible': 'Importi visibili',

  /* ---- onboarding.js ---- */
  'Add your first expense': 'Aggiungi la tua prima spesa',
  'Tap + anywhere. The note field suggests a category as you type.':
    'Tocca + da qualsiasi schermata. Mentre scrivi la nota, l’app ti suggerisce la categoria.',
  'Import your bank history': 'Importa i movimenti della banca',
  'A bank export, Excel or CSV — the app works out what it is. Optional.':
    'Un file della banca, Excel o CSV: l’app capisce da sola cos’è. Facoltativo.',
  'Getting started': 'Per iniziare',
  'Dismiss': 'Chiudi',
  'Skip': 'Salta',
  'Everything here stays on your phone.': 'Tutto resta sul tuo telefono.',
  'Tip: swipe a row right to edit, left to delete.':
    'Scorri una riga verso destra per modificarla, verso sinistra per eliminarla.',

  /* ---- budget.js ---- */
  '{n} month planned': '{n} mese pianificato',
  '{n} months planned': '{n} mesi pianificati',
  'No default': 'Nessun budget di base',
  '{amount} a day': '{amount} al giorno',
  '{amount} a month': '{amount} al mese',
  'spread per day': 'diviso per giorno',
  'monthly cap': 'tetto mensile',
  'Category limits': 'Limiti per categoria',
  'Optional monthly limit per category, on top of the overall budget. Leave a field empty for no limit.':
    'Un limite mensile facoltativo per categoria, oltre al budget generale. Lascia vuoto per non avere limiti.',
  'Save limits': 'Salva i limiti',
  'Category limits saved': 'Limiti salvati',
  'Not daily spending': 'Spese non quotidiane',
  'Spending kept out of the daily allowance, so one heavy month doesn\'t leave you with nothing to spend for three weeks. It still counts in your balance, Net and every stat — it just doesn\'t shape the per-day figure.':
    'Spese tenute fuori dal budget giornaliero, così un mese pesante non ti lascia a zero per tre settimane. Contano comunque nel saldo e in tutte le statistiche: solo la cifra al giorno non ne tiene conto.',
  'Categories that aren\'t daily spending': 'Categorie che non sono spese quotidiane',
  'Keywords in the note': 'Parole chiave nella nota',
  'Any expense whose note contains one of these stays out of the daily budget. Case doesn\'t matter. Useful for things like TASSE, ASSICURAZIONE or DENTISTA.':
    'Le spese con una di queste parole nella nota restano fuori dal budget giornaliero. Maiuscole e minuscole non contano. Utile per cose come TASSE, ASSICURAZIONE o DENTISTA.',
  'No keywords yet.': 'Ancora nessuna parola chiave.',
  'Remove': 'Togli',
  'e.g. ASSICURAZIONE': 'es. ASSICURAZIONE',
  'Already there': 'C’è già',
  'Add': 'Aggiungi',
  'Save': 'Salva',
  'Saved': 'Salvato',
  '{before} spent earlier and {ahead} booked ahead': '{before} già spesi e {ahead} già impegnati',
  '{before} spent earlier': '{before} già spesi',
  '{ahead} booked ahead': '{ahead} già impegnati',
  'nothing spent so far this month': 'ancora nessuna spesa questo mese',
  '▲ {shift} above the {base} base: {why}, spread over the {n} day left.':
    '▲ {shift} in più della base di {base}: {why}, e oggi è l’ultimo giorno.',
  '▲ {shift} above the {base} base: {why}, spread over the {n} days left.':
    '▲ {shift} in più della base di {base}: {why}, divisi sui {n} giorni rimasti.',
  '▼ {shift} below the {base} base: {why}, spread over the {n} day left.':
    '▼ {shift} in meno della base di {base}: {why}, e oggi è l’ultimo giorno.',
  '▼ {shift} below the {base} base: {why}, spread over the {n} days left.':
    '▼ {shift} in meno della base di {base}: {why}, divisi sui {n} giorni rimasti.',
  'Left out of the daily budget': 'Lasciata fuori dal budget giornaliero',
  'Uncategorized': 'Senza categoria',
  '{times}× your usual {amount} — leave it out of the daily budget?':
    '{times} volte i tuoi soliti {amount}: la lasci fuori dal budget giornaliero?',
  'Keep': 'Tieni',
  'Leave out': 'Lascia fuori',
  'last day': 'ultimo giorno',
  '{n} days left': '{n} giorni rimasti',
  'Left to spend today': 'Puoi spendere oggi',
  'Over budget today': 'Oltre il budget di oggi',
  'Left this month': 'Ti restano questo mese',
  'Over budget this month': 'Oltre il budget del mese',
  'Why this amount ›': 'Perché questa cifra ›',
  'Details ›': 'Dettagli ›',
  '{spent} spent of {total}': '{spent} spesi su {total}',
  'This month’s budget is used up': 'Il budget del mese è finito',
  'Tomorrow {amount}': 'Domani {amount}',
  'Last day of the month': 'Ultimo giorno del mese',
  'Planned month': 'Mese pianificato',
  'This month': 'Questo mese',
  '{spent} of {total}': '{spent} su {total}',
  '{amount} left': 'restano {amount}',
  '{amount} over': '{amount} di troppo',
  'planned': 'pianificato',
  'Today’s budget': 'Budget di oggi',
  'This month’s budget': 'Budget del mese',
  'Today is exactly the daily base: nothing has moved it yet.':
    'Oggi vale esattamente la base giornaliera: niente l’ha ancora spostata.',
  'Daily base': 'Base giornaliera',
  '{base} ({amount} ÷ {days} days)': '{base} ({amount} ÷ {days} giorni)',
  'Today’s allowance': 'Budget di oggi',
  'Spent today': 'Spesi oggi',
  'Tomorrow': 'Domani',
  'Whatever you don’t spend today is shared over the days left, so tomorrow grows. Spend more and the days left shrink.':
    'Quello che non spendi oggi si divide sui giorni rimasti, quindi domani cresce. Se spendi di più, i giorni rimasti si riducono.',
  'Planned for this month': 'Pianificato per questo mese',
  '{amount} instead of {usual}': '{amount} invece di {usual}',
  'Spent this month': 'Spesi questo mese',
  'Over this month': 'Oltre il budget del mese',
  'Booked on later days': 'Già impegnati nei prossimi giorni',
  'Kept out of the budget': 'Fuori dal budget',
  'What’s kept out': 'Cosa resta fuori',
  'Edit budget': 'Modifica budget',
  'Budget amount': 'Importo del budget',
  'A day': 'Al giorno',
  'A month': 'Al mese',
  'Spread per day': 'Diviso per giorno',
  'One monthly cap': 'Tetto unico',
  'A monthly amount is': 'La cifra mensile è',
  'What you can spend on an ordinary day.': 'Quanto puoi spendere in un giorno normale.',
  'Your limit for the whole month.': 'Il tuo limite per tutto il mese.',
  '≈ {amount} this month ({days} days)': '≈ {amount} questo mese ({days} giorni)',
  '≈ {amount} a day this month': '≈ {amount} al giorno questo mese',
  'One limit for the whole month, with no daily figure':
    'Un solo limite per tutto il mese, senza cifra al giorno',
  'Suggested from what you usually spent in your last months':
    'Suggerito in base a quanto hai speso di solito negli ultimi mesi',
  'How much can you spend a day?': 'Quanto puoi spendere al giorno?',
  'Leave out fixed costs': 'Lascia fuori le spese fisse',
  '{names} and {n} more': '{names} e altre {n}',
  'Not now': 'Non ora',
  'Start': 'Inizia',
  'Enter an amount': 'Scrivi un importo',
  'Budget set': 'Budget impostato',
  'Set a budget': 'Imposta un budget',
  'What you can spend on an ordinary day, or in the whole month. Whatever is left is spread over the days remaining, so spending less today gives you more tomorrow.':
    'Quanto puoi spendere in un giorno normale o in tutto il mese. Quello che avanza si divide sui giorni rimasti: se oggi spendi meno, domani hai di più.',
  'Plan by month': 'Pianifica per mese',
  'Save budget': 'Salva budget',
  'Budget saved': 'Budget salvato',
  'Remove budget': 'Togli il budget',
  'Budget removed': 'Budget tolto',

  /* ---- plan.js ---- */
  'no budget': 'nessun budget',
  'Months you don’t change use the default: {budget}. Tap a month to give it its own budget, like a holiday month or one with a big bill.':
    'I mesi che non cambi usano il budget di base: {budget}. Tocca un mese per dargli un budget suo, per esempio quello delle vacanze o di una grossa bolletta.',
  '{n} category limit': '{n} limite per categoria',
  '{n} category limits': '{n} limiti per categoria',
  'e.g. 2.000': 'es. 2.000',
  'Usual monthly income': 'Entrate mensili abituali',
  'Income planned': 'Entrate pianificate',
  'Planned income removed': 'Entrate pianificate tolte',
  'A category': 'Una categoria',
  'Income {amount}': 'Entrate {amount}',
  'Own budget': 'Budget suo',
  'Planned spending in {year}: {amount}': 'Spese pianificate nel {year}: {amount}',
  'planned saving: {amount}': 'risparmio previsto: {amount}',
  'Import a plan from a file': 'Importa un piano da un file',
  'Budget for the month': 'Budget del mese',
  'Leave it empty for the default, {amount}. Whatever you set is still spread over the days, as usual.':
    'Lascia vuoto per usare il budget di base, {amount}. La cifra che scegli si divide comunque sui giorni, come sempre.',
  'There’s no default budget, so leave it empty for no budget this month.':
    'Non c’è un budget di base: se lasci vuoto, questo mese non ha budget.',
  '{month} cost {amount} in the budget': '{month}: {amount} spesi nel budget',
  'Use it': 'Usa',
  'Income this month': 'Entrate di questo mese',
  'Empty uses your usual {amount}. Put the whole amount in a bonus month.':
    'Se lasci vuoto valgono i soliti {amount}. In un mese con un bonus scrivi la cifra intera.',
  'What you expect to earn this month, to see what it leaves to save. Optional.':
    'Quanto pensi di guadagnare questo mese, per vedere quanto resta da risparmiare. Facoltativo.',
  'e.g. Holidays, car insurance': 'es. Vacanze, assicurazione auto',
  'Note': 'Nota',
  'Add a limit for…': 'Aggiungi un limite per…',
  'So the daily allowance has room for it too.': 'Così anche il budget giornaliero ne tiene conto.',
  'Also raise the month’s budget by {amount} (to {total})':
    'Alza anche il budget del mese di {amount} (a {total})',
  'Empty uses the usual limit. Only the ones you change are kept for this month.':
    'Vuoto usa il limite abituale. Per questo mese si salvano solo quelli che cambi.',
  'No category has a limit yet. Add one just for this month if it needs it.':
    'Nessuna categoria ha ancora un limite. Se serve, aggiungine uno solo per questo mese.',
  '✈️ {trip} has its own {amount} budget, and spending on it comes out of that, not this month. Raising this month for the same trip would plan the money twice.':
    '✈️ {trip} ha un budget suo di {amount}: le sue spese escono da lì, non da questo mese. Se alzi il mese per lo stesso viaggio, conti quei soldi due volte.',
  '{month} planned': '{month} pianificato',
  '{month} uses the default': '{month} usa il budget di base',
  'Same as default': 'Come il budget di base',
  'No plan in that file: it needs a Mese or Month column with a row per month':
    'Nessun piano in quel file: serve una colonna Mese o Month con una riga per mese',
  'Import a plan': 'Importa un piano',
  '{n} month from {file}. Check what each column becomes. Nothing is added to your transactions.':
    '{n} mese da {file}. Controlla cosa diventa ogni colonna. Ai tuoi movimenti non si aggiunge niente.',
  '{n} months from {file}. Check what each column becomes. Nothing is added to your transactions.':
    '{n} mesi da {file}. Controlla cosa diventa ogni colonna. Ai tuoi movimenti non si aggiunge niente.',
  '“{sheet}” in {file}': '“{sheet}” in {file}',
  'Year (from the file)': 'Anno (dal file)',
  'Year': 'Anno',
  '{amount} in the year': '{amount} nell’anno',
  'a limit only: the budget keeps this category out':
    'solo un limite: questa categoria resta fuori dal budget',
  'Income': 'Entrate',
  'Spending': 'Spese',
  'In the budget': 'Nel budget',
  'A category’s column becomes its limit for the month and counts in the budget. “In the budget” adds to the budget alone.':
    'La colonna di una categoria diventa il suo limite del mese e conta nel budget. “Nel budget” si aggiunge solo al budget.',
  'What it plans': 'Cosa pianifica',
  'income {amount}': 'entrate {amount}',
  '{year} already has {n} planned month: their budget, income and limits are replaced, notes stay.':
    'Il {year} ha già {n} mese pianificato: budget, entrate e limiti vengono sostituiti, le note restano.',
  '{year} already has {n} planned months: their budget, income and limits are replaced, notes stay.':
    'Il {year} ha già {n} mesi pianificati: budget, entrate e limiti vengono sostituiti, le note restano.',
  'Your usual monthly income becomes {amount}.': 'Le tue entrate mensili abituali diventano {amount}.',
  'Months that match your default budget stay plain.': 'I mesi uguali al budget di base restano come sono.',
  'Import the plan for {year}': 'Importa il piano per il {year}',
  'Plan for {year} imported': 'Piano per il {year} importato',
  'Import it as spending instead': 'Importalo come spese',

  /* ---- refunds.js ---- */
  '↩ Fully refunded · {date}': '↩ Rimborsata del tutto · {date}',
  '↩ Refunded {amount} · {date} · net {net}': '↩ Rimborsati {amount} · {date} · netto {net}',
  '↩ Refund of {what} · {date}': '↩ Rimborso di {what} · {date}',
  'an expense': 'una spesa',
  'Refund of…': 'Rimborso di…',
  'Search expenses…': 'Cerca una spesa…',
  'No expense matches': 'Nessuna spesa trovata',
  'Expense': 'Spesa',
  '{amount} left to refund': 'restano {amount} da rimborsare',
  'The refund comes off this expense: its category and month show what it really cost, and the refund stops counting as income.':
    'Il rimborso si toglie da questa spesa: categoria e mese mostrano quanto è costata davvero, e il rimborso non conta più come entrata.',

  /* ---- trips.js ---- */
  'Travel & bookings': 'Trasporti e prenotazioni',
  'Attached': 'Collegate',
  'Around the trip': 'Intorno al viaggio',
  'During the trip': 'Durante il viaggio',
  'The cost of getting there and back. Anything paid before you left is added to what the trip cost and stays in the month you paid it; anything bought during the trip already counts, and is listed here for the record.':
    'Quanto costa andare e tornare. Quello che hai pagato prima di partire si aggiunge al costo del viaggio e resta nel mese in cui l’hai pagato. Quello comprato durante il viaggio conta già: qui è solo per promemoria.',
  'Search by note, category or amount…': 'Cerca per nota, categoria o importo…',
  '…and {n} more — search to find them': '…e altre {n}: cerca per trovarle',
  'Nothing matches.': 'Nessun risultato.',
  'during the trip, already counted': 'durante il viaggio, già contata',
  'during the trip, outside its budget': 'durante il viaggio, fuori dal suo budget',
  '{n} item': '{n} voce',
  '{n} items': '{n} voci',
  'Nothing selected yet': 'Ancora niente di selezionato',
  'Unsaved changes': 'Modifiche da salvare',
  '{n} attached to {trip}': 'Collegate a {trip}: {n}',
  'Nothing attached': 'Niente di collegato',
  'Looks like a trip': 'Sembra un viaggio',
  '{n} transaction': '{n} movimento',
  '{n} transactions': '{n} movimenti',
  'No': 'No',
  'Trips': 'Viaggi',
  '+ New|trip': '+ Nuovo',
  'No trips yet — save one to track a holiday separately':
    'Ancora nessun viaggio: salvane uno per seguire una vacanza a parte',
  '{n} day': '{n} giorno',
  '{n} days': '{n} giorni',
  'of {amount}': 'su {amount}',
  'Total across trips: {amount}': 'Totale dei viaggi: {amount}',
  'Edit trip': 'Modifica viaggio',
  'New trip': 'Nuovo viaggio',
  'e.g. Lyon': 'es. Lione',
  'No budget': 'Nessun budget',
  'Exchange rate': 'Cambio',
  'Enter the rate you see on the board.': 'Scrivi il cambio che vedi esposto.',
  '{n} transaction in range': '{n} movimento in queste date',
  '{n} transactions in range': '{n} movimenti in queste date',
  'Name': 'Nome',
  'From': 'Dal',
  'To': 'Al',
  'Currency': 'Valuta',
  'Trip budget (€, optional)': 'Budget del viaggio (€, facoltativo)',
  'With a budget set, this trip spends from its own pot instead of your monthly budget. Subscriptions charged during the trip still count as normal.':
    'Se imposti un budget, il viaggio spende da quello e non dal budget del mese. Gli abbonamenti addebitati durante il viaggio contano come sempre.',
  'Save changes': 'Salva',
  'Save trip': 'Salva viaggio',
  'Name the trip': 'Dai un nome al viaggio',
  'Invalid dates': 'Date non valide',
  'Enter the rate for {currency}': 'Scrivi il cambio per {currency}',
  'Trip saved': 'Viaggio salvato',
  'Delete trip': 'Elimina viaggio',
  'Trip deleted': 'Viaggio eliminato',
  'Recalculate {n} transaction entered in {currency} at the new rate (1 {currency} = {rate})?':
    'Ricalcolare {n} movimento inserito in {currency} con il nuovo cambio (1 {currency} = {rate})?',
  'Recalculate {n} transactions entered in {currency} at the new rate (1 {currency} = {rate})?':
    'Ricalcolare {n} movimenti inseriti in {currency} con il nuovo cambio (1 {currency} = {rate})?',
  'Recalculate': 'Ricalcola',
  '{n} amount updated': '{n} importo aggiornato',
  '{n} amounts updated': '{n} importi aggiornati',
  '{spent} on the trip · + {ahead} booked ahead': '{spent} in viaggio · + {ahead} prenotati prima',
  '{amount} per day': '{amount} al giorno',
  'Trip budget': 'Budget del viaggio',
  '{amount} for today': '{amount} per oggi',
  'Amounts converted at 1 {currency} = {rate} · {local} spent locally':
    'Importi convertiti a 1 {currency} = {rate} · {local} spesi sul posto',
  '+ Add': '+ Aggiungi',
  'Flights, hotels, insurance, the bus home — the cost of getting there and back. Anything paid before you left is added to what the trip cost, and stays in the month you actually paid it.':
    'Voli, hotel, assicurazione, il pullman per tornare: quanto costa andare e tornare. Quello che hai pagato prima di partire si aggiunge al costo del viaggio e resta nel mese in cui l’hai pagato.',
  'booked ahead': 'prenotata prima',
  'during the trip': 'durante il viaggio',
  'during the trip · outside its budget': 'durante il viaggio · fuori dal suo budget',
  '{ahead} was paid before the trip and is added to its total, outside the trip budget. {during} was spent during the trip and already counts in both.':
    '{ahead} pagati prima del viaggio: si aggiungono al totale, fuori dal budget del viaggio. {during} spesi durante il viaggio: contano già in entrambi.',
  'Counted in the trip total, not in the trip budget — this money already came out of the month you paid it.':
    'Conta nel totale del viaggio, non nel suo budget: questi soldi sono già usciti nel mese in cui li hai pagati.',
  'Places': 'Luoghi',
  '{n} charge': '{n} addebito',
  '{n} charges': '{n} addebiti',
  'No spending recorded on this trip yet': 'Ancora nessuna spesa in questo viaggio',
  'Day by day': 'Giorno per giorno',
  '{amount} avg': '{amount} in media',
  'Day 1 to {n} · tap a day to see what you bought.':
    'Dal giorno 1 al {n} · tocca un giorno per vedere cosa hai comprato.',
  'daily pace': 'ritmo al giorno',
  'Other|categories': 'Altre',
  'Where it went': 'Dove sono andati',
  '{n} category': '{n} categoria',
  '{n} categories': '{n} categorie',
  'Spent': 'Spesi',
  'Day {n}': 'Giorno {n}',
  'Pace': 'Ritmo',
  'day {n} of {total}': 'giorno {n} di {total}',
  'On budget': 'Secondo budget',
  '{amount} ahead of': '{amount} in più di',
  '{amount} behind': '{amount} in meno di',
  'an even spend by day {n}.': 'una spesa costante, al giorno {n}.',
  'Not counted as travel: {what}, charged during these dates but part of normal life rather than the trip.':
    'Non contati nel viaggio: {what}. Sono addebiti di quei giorni, ma fanno parte della vita di sempre e non del viaggio.',
  '{amount} of confirmed subscriptions': '{amount} di abbonamenti confermati',
  '{amount} you kept out of the budget': '{amount} che hai tenuto fuori dal budget',
  ' and ': ' e ',

  /* ---- categories.js ---- */
  'Pick a category': 'Scegli una categoria',
  'Search categories…': 'Cerca una categoria…',
  'No category matches': 'Nessuna categoria trovata',
  'Edit category': 'Modifica categoria',
  'New category': 'Nuova categoria',
  'e.g. Groceries': 'es. Spesa',
  'Color': 'Colore',
  'Add category': 'Aggiungi categoria',
  'Enter a name': 'Scrivi un nome',
  'Delete category': 'Elimina categoria',
  'Keep at least one category': 'Deve restare almeno una categoria',
  'Delete "{name}"? Its {n} transaction will move to "{other}".':
    'Eliminare "{name}"? Il suo movimento passerà a "{other}".',
  'Delete "{name}"? Its {n} transactions will move to "{other}".':
    'Eliminare "{name}"? I suoi {n} movimenti passeranno a "{other}".',
  'Delete "{name}"?': 'Eliminare "{name}"?',
  'Delete': 'Elimina',
  'Edit rule': 'Modifica regola',
  'New rule': 'Nuova regola',
  'e.g. ESSELUNGA': 'es. ESSELUNGA',
  'If the note contains…': 'Se la nota contiene…',
  'Treat as regular expression (e.g. ^POS.*MILANO)': 'È un’espressione regolare (es. ^POS.*MILANO)',
  'Suggest category': 'Suggerisci la categoria',
  'Add rule': 'Aggiungi regola',
  'Enter a keyword': 'Scrivi una parola chiave',
  'Invalid regular expression': 'Espressione regolare non valida',
  'Delete rule': 'Elimina regola',
  'blue': 'blu',
  'green': 'verde',
  'magenta': 'magenta',
  'yellow': 'giallo',
  'aqua': 'verde acqua',
  'orange': 'arancione',
  'violet': 'viola',
  'red': 'rosso',

  /* ---- groups.js ---- */
  'Category groups': 'Gruppi di categorie',
  'Optional. A group gathers categories under one heading, like Casa for Affitto, Condominio and Bollette. Stats can then total by group. Nothing else changes: you still pick a category when adding, and limits stay per category.':
    'Facoltativi. Un gruppo riunisce più categorie sotto un titolo, come Casa per Affitto, Condominio e Bollette. Le statistiche possono poi sommare per gruppo. Il resto non cambia: quando aggiungi una spesa scegli sempre una categoria, e i limiti restano per categoria.',
  '+ New group': '+ Nuovo gruppo',
  'Edit group': 'Modifica gruppo',
  'New group': 'Nuovo gruppo',
  'e.g. Casa': 'es. Casa',
  '· in {group}': '· in {group}',
  'Categories in this group': 'Categorie in questo gruppo',
  'Add group': 'Aggiungi gruppo',
  'There is already a group called {name}': 'C’è già un gruppo che si chiama {name}',
  'Group saved': 'Gruppo salvato',
  'Group added': 'Gruppo aggiunto',
  'Delete group': 'Elimina gruppo',
  'Delete "{name}"? Its {n} category stays, just ungrouped.':
    'Eliminare "{name}"? La sua categoria resta, solo senza gruppo.',
  'Delete "{name}"? Its {n} categories stay, just ungrouped.':
    'Eliminare "{name}"? Le sue {n} categorie restano, solo senza gruppo.',
  'Group deleted': 'Gruppo eliminato',
  'None|group': 'Nessuno',
  'Group': 'Gruppo',

  /* ---- subscriptions.js ---- */
  'Recurring': 'Ricorrenti',
  '{amount} / month': '{amount} al mese',
  'No monthly patterns spotted yet': 'Ancora nessuna spesa mensile ricorrente',
  '▲ up from {amount}': '▲ prima {amount}',
  '▼ down from {amount}': '▼ prima {amount}',
  'not charged since {date}': 'nessun addebito dal {date}',
  'next ~{date}': 'prossimo ~{date}',
  'Looks recurring — confirm?': 'Sembrano ricorrenti: confermi?',
  'every ~{days} days · {count} charges': 'ogni {days} giorni circa · {count} addebiti',
  'Not this': 'No',
  'Yes': 'Sì',
  'Price changed': 'Il prezzo è cambiato',
  'From {from} to {to}.': 'Da {from} a {to}.',
  'Possibly cancelled': 'Forse disdetto',
  'Expected around {date} but nothing charged yet.':
    'Previsto intorno al {date}, ma non c’è ancora nessun addebito.',
  'Not a subscription': 'Non è un abbonamento',

  /* ---- views/dashboard.js ---- */
  'Balance across accounts': 'Saldo di tutti i conti',
  'Import notifications': 'Importa le notifiche',
  'More': 'Altro',
  'Temporary storage': 'Memoria temporanea',
  'IndexedDB is unavailable — data lives in memory and is lost when the app closes. Export a backup before leaving.':
    'IndexedDB non è disponibile: i dati restano in memoria e si perdono quando chiudi l’app. Esporta un backup prima di uscire.',
  'Left for today on {trip}': '{trip}: restano per oggi',
  'Over {trip}’s daily pace': '{trip}: oltre il ritmo di oggi',
  '{n} day left': '{n} giorno rimasto',
  'Net this month': 'Saldo del mese',
  'Details': 'Dettagli',
  'Left for today on this trip': 'Restano per oggi in questo viaggio',
  'Over the trip’s daily pace': 'Oltre il ritmo giornaliero del viaggio',
  'Today': 'Oggi',
  'not counted in your monthly budget': 'fuori dal budget del mese',
  '{amount} already booked on later days': '{amount} già impegnati nei prossimi giorni',
  'All stats ›': 'Statistiche ›',
  'Nothing spent yet this month': 'Ancora nessuna spesa questo mese',
  '{n} imported transaction needs a category': '{n} movimento importato è senza categoria',
  '{n} imported transactions need a category': '{n} movimenti importati sono senza categoria',
  '{n} import question waiting for you': '{n} domanda sulle importazioni ti aspetta',
  '{n} import questions waiting for you': '{n} domande sulle importazioni ti aspettano',
  'Review': 'Rivedi',
  'Not backed up yet': 'Ancora nessun backup',
  '{n} change since your last backup': '{n} modifica dall’ultimo backup',
  '{n} changes since your last backup': '{n} modifiche dall’ultimo backup',
  'Back up': 'Fai un backup',
  '{pct}% of spending': '{pct}% delle spese',
  'Monthly limit': 'Limite mensile',
  '{amount} over the limit': '{amount} oltre il limite',
  '{amount} left this month': 'restano {amount} questo mese',
  'Average': 'Media',
  'Biggest ›': 'La più alta ›',
  'Date': 'Data',
  'Amount': 'Importo',
  'By place': 'Per luogo',
  'Transaction': 'Movimento',
  'Open in Activity ›': 'Apri in Movimenti ›',
  'Search': 'Cerca',
  'Show amounts': 'Mostra gli importi',
  'Hide amounts': 'Nascondi gli importi',
  'Arrange Home': 'Riordina la Home',

  /* ---- views/search.js ---- */
  'Note, place, category, account or amount…': 'Nota, luogo, categoria, conto o importo…',
  'Type at least two characters': 'Scrivi almeno due caratteri',
  'Nothing found for “{query}”': 'Nessun risultato per “{query}”',
  'Categories': 'Categorie',
  'Matches': 'Risultati',
  '{amount} spent in total': '{amount} spesi in totale',
  'and {n} more…': 'e altri {n}…',

  /* ---- views/stats.js ---- */
  'All time': 'Da sempre',
  'Custom': 'Personalizzato',
  'Overview': 'Panoramica',
  'Trends': 'Andamento',
  'Calendar': 'Calendario',
  'Expenses': 'Spese',
  'Net': 'Saldo',
  'Avg spend / day': 'Spesa media / giorno',
  '📅 Only monthly totals in {period}, so there are no day-by-day charts. The figures above include them.':
    '📅 {period}: ci sono solo totali mensili, quindi niente grafici giorno per giorno. Le cifre qui sopra li comprendono.',
  '📅 Not in the bars: monthly totals of {what}': '📅 Fuori dalle barre: totali mensili di {what}',
  '{amount} spent': '{amount} spesi',
  '{amount} earned': '{amount} guadagnati',
  'In': 'Entrate',
  'Out': 'Uscite',
  'Other ({n})': 'Altre ({n})',
  'Spending by group': 'Spese per gruppo',
  '{n} group': '{n} gruppo',
  '{n} groups': '{n} gruppi',
  '{n} ungrouped': '{n} senza gruppo',
  'Groups': 'Gruppi',
  'No expenses in this period': 'Nessuna spesa in questo periodo',
  'It’s all trip spending': 'Sono tutte spese di viaggio',
  '{amount} across {n} transaction here belong to {trip}. Trips are kept out of monthly stats on purpose, so a holiday doesn’t skew your normal baseline.':
    '{amount} in {n} movimento, tutto da {trip}. I viaggi restano apposta fuori dalle statistiche mensili, così una vacanza non falsa la tua spesa normale.',
  '{amount} across {n} transactions here belong to {trip}. Trips are kept out of monthly stats on purpose, so a holiday doesn’t skew your normal baseline.':
    '{amount} in {n} movimenti, tutti da {trip}. I viaggi restano apposta fuori dalle statistiche mensili, così una vacanza non falsa la tua spesa normale.',
  'a trip': 'un viaggio',
  'See the trip': 'Vedi il viaggio',
  'Count trips in stats instead': 'Conta i viaggi nelle statistiche',
  'Only transfers here': 'Qui ci sono solo trasferimenti',
  '{n} movement in this period, all between your own accounts. Transfers never count as income or expense — the money didn’t leave your pocket.':
    '{n} movimento in questo periodo, tra i tuoi conti. I trasferimenti non contano mai come entrate o spese: i soldi sono rimasti a te.',
  '{n} movements in this period, all between your own accounts. Transfers never count as income or expense — the money didn’t leave your pocket.':
    '{n} movimenti in questo periodo, tutti tra i tuoi conti. I trasferimenti non contano mai come entrate o spese: i soldi sono rimasti a te.',
  'See them in Activity': 'Vedili in Movimenti',
  'Nothing in {period} yet': '{period}: ancora niente',
  'A new period starts empty. Add something, or look back at the last month that has data.':
    'Un periodo nuovo parte vuoto. Aggiungi qualcosa, oppure torna all’ultimo mese con dei dati.',
  'Go to {month}': 'Vai a {month}',
  'No transactions in this period': 'Nessun movimento in questo periodo',
  'Try a different period from the pill above.': 'Scegli un altro periodo dal pulsante in alto.',
  'Add your first transaction with the + button and this fills in.':
    'Aggiungi il tuo primo movimento con il tasto + e qui compaiono i dati.',
  'previous {n} days': '{n} giorni precedenti',
  'vs {period}': 'Confronto: {period}',
  'no comparison data': 'nessun dato da confrontare',
  '+{pct}% more spent': '+{pct}% di spese',
  '{pct}% less spent': '{pct}% di spese',
  'Biggest changes': 'Differenze maggiori',
  'Period': 'Periodo',
  'One month at a time': 'Un mese alla volta',
  'A whole year, month by month': 'Un anno intero, mese per mese',
  'Everything you have recorded': 'Tutto quello che hai registrato',
  'Custom range': 'Date a scelta',
  'Pick your own dates': 'Scegli tu le date',

  /* ---- views/stats-trends.js ---- */
  '{n} months': '{n} mesi',
  'No spending in the last {n} months. The year below can step back to earlier years.':
    'Nessuna spesa negli ultimi {n} mesi. Con la tabella dell’anno, qui sotto, puoi tornare agli anni prima.',
  'No spending in the last {n} months': 'Nessuna spesa negli ultimi {n} mesi',
  'avg {amount}/mo': 'media {amount}/mese',
  '{amount} this month vs {avg} average': '{amount} questo mese, {avg} in media',
  'Tap a category to see it on its own.': 'Tocca una categoria per vederla da sola.',
  '{month} vs its own average': '{month} e la media dei mesi prima',
  '{avg} avg → {now}': 'media {avg} → {now}',
  'day {n}': 'giorno {n}',
  '{month} at the same day': '{month} allo stesso giorno',
  '{pct}% fixed this month': '{pct}% fisse questo mese',
  'Subscriptions': 'Abbonamenti',
  'Everything else': 'Tutto il resto',
  'Fixed': 'Fisse',
  'One-off': 'Occasionali',
  '{pct}% average': '{pct}% in media',
  'Share of income you kept each month.': 'Quanta parte delle entrate hai tenuto ogni mese.',
  'Kept': 'Tenuto',
  'Mon': 'Lun',
  'Tue': 'Mar',
  'Wed': 'Mer',
  'Thu': 'Gio',
  'Fri': 'Ven',
  'Sat': 'Sab',
  'Sun': 'Dom',
  '{day} is heaviest': '{day} è il più caro',
  'Average spend per day of the week.': 'Spesa media per giorno della settimana.',

  /* ---- views/stats-year.js ---- */
  'Planned to save {amount} in {year}.': 'Nel {year} pensavi di risparmiare {amount}.',
  'Saved {amount}.': 'Hai risparmiato {amount}.',
  'Spent {amount} more than came in.': 'Hai speso {amount} più di quanto è entrato.',
  'By the end of {month}: {amount} saved, against {planned} planned.':
    'A fine {month}: {amount} risparmiati, contro {planned} previsti.',
  'By the end of {month}: {amount} more spent than came in, against {planned} planned.':
    'A fine {month}: spesi {amount} più di quanto è entrato, contro {planned} da risparmiare.',
  'Previous year': 'Anno precedente',
  'Next year': 'Anno successivo',
  'Nothing recorded in {year}': 'Niente di registrato nel {year}',
  'End-of-month balance': 'Saldo a fine mese',
  'Ø/mo': 'Ø/mese',
  'Summary': 'Riepilogo',
  'Balance': 'Sui conti',
  'Plan': 'Piano',
  'Planned': 'Previste',
  'Spent|expenses': 'Spese',
  'trips': 'viaggi',
  'kept out': 'fuori budget',
  'To save': 'Da risparmiare',
  'Saved|money': 'Risparmiati',
  '“Kept out”: spending left out of the budget. It isn’t in the plan, but it still comes out of what you save.':
    '“Fuori budget”: spese lasciate fuori dal budget. Non sono nel piano, ma riducono comunque quello che risparmi.',
  'Ø/mo over the {n} month so far.': 'Ø/mese sul {n} mese trascorso.',
  'Ø/mo over the {n} months so far.': 'Ø/mese sui {n} mesi trascorsi.',
  'Ø/mo is the total ÷ 12.': 'Ø/mese è il totale ÷ 12.',
  'Trips: spending kept out of Stats, counted here so the balance adds up.':
    'Viaggi: spese fuori dalle statistiche, contate qui perché il saldo torni.',
  'Edit plan': 'Modifica piano',
  'Plan {year}': 'Pianifica {year}',
  'Export CSV': 'Esporta CSV',
  'Nothing to export': 'Niente da esportare',
  '{year} exported': '{year} esportato',
  'Total': 'Totale',

  /* ---- views/stats-calendar.js ---- */
  'Spending calendar': 'Calendario delle spese',
  'Less': 'Meno',
  'More|than less': 'Più',
  '□ over {amount}': '□ oltre {amount}',
  '📅 Monthly totals: {amount}, not on any day': '📅 Totali mensili: {amount}, senza un giorno preciso',
  'Days with spending': 'Giorni con spese',
  'No-spend days': 'Giorni senza spese',
  'Busiest day ›': 'Giorno più caro ›',
  'No spending — nice': 'Nessuna spesa, bene così',

  /* ---- views/stats-places.js ---- */
  'Top places': 'Dove spendi di più',
  '{n} total': '{n} in tutto',
  'Search a place…': 'Cerca un luogo…',
  'No places match': 'Nessun luogo trovato',
  '{n} visit': '{n} volta',
  '{n} visits': '{n} volte',
  'All time: {amount} across {n} visit': 'Da sempre: {amount} in {n} volta',
  'All time: {amount} across {n} visits': 'Da sempre: {amount} in {n} volte',

  /* ---- views/transactions.js ---- */
  'Transactions': 'Movimenti',
  'Search note, category, account…': 'Cerca nota, categoria, conto…',
  'Account': 'Conto',
  'Category': 'Categoria',
  'Oldest first': 'Dal più vecchio',
  'Newest first': 'Dal più recente',
  'Amount ↓': 'Importo ↓',
  'Amount ↑': 'Importo ↑',
  'Filter': 'Filtra',
  'All accounts': 'Tutti i conti',
  'All categories': 'Tutte le categorie',
  'Export all {n} as CSV': 'Esporta tutto in CSV ({n})',
  'Export these {n} as CSV': 'Esporta questi in CSV ({n})',
  'Order': 'Ordine',
  'Reset all': 'Azzera tutto',
  'Done': 'Fatto',
  'No transactions match': 'Nessun movimento trovato',
  '{n} monthly total': '{n} totale mensile',
  '{n} monthly totals': '{n} totali mensili',
  'Show more ({n} left)': 'Mostra altri (ne restano {n})',
  'Transfer': 'Trasferimento',
  'Monthly total': 'Totale mensile',
  'Deleted': 'Eliminato',
  'Edit': 'Modifica',

  /* ---- views/tx-sheet.js ---- */
  'Create an account first': 'Prima crea un conto',
  'Edit transaction': 'Modifica movimento',
  'New transaction': 'Nuovo movimento',
  'Income|one': 'Entrata',
  'Note (optional)': 'Nota (facoltativa)',
  'From account': 'Dal conto',
  'Entering euro directly': 'Stai scrivendo in euro',
  'Use {currency}': 'Usa {currency}',
  'Give it a date instead': 'Dagli una data precisa',
  'All {n} ›': 'Tutte ({n}) ›',
  'Note (e.g. ESSELUNGA)': 'Nota (es. ESSELUNGA)',
  '💡 Suggested: {category}': '💡 Suggerita: {category}',
  'Pick an account': 'Scegli un conto',
  'Pick a date': 'Scegli una data',
  'Pick the destination account': 'Scegli il conto di destinazione',
  'Pick two different accounts': 'Scegli due conti diversi',
  'Only {amount} left to refund on this expense': 'Su questa spesa restano solo {amount} da rimborsare',
  'That expense is already fully refunded': 'Quella spesa è già rimborsata del tutto',
  'Refund of {amount} linked': 'Rimborso di {amount} collegato',
  'Added {amount}': 'Aggiunti {amount}',
  'To account': 'Al conto',
  '↩ It’s a refund of an expense ›': '↩ È il rimborso di una spesa ›',
  'Refund · {what}': 'Rimborso · {what}',
  'expense': 'spesa',
  'Refund of': 'Rimborso di',
  'Unlink': 'Scollega',
  'Refunds': 'Rimborsi',
  'Refund': 'Rimborso',
  '↩ Record a refund': '↩ Registra un rimborso',
  'This category is set to stay out of the daily budget.':
    'Questa categoria resta fuori dal budget giornaliero.',
  'A keyword in the note keeps this out of the daily budget.':
    'Una parola chiave nella nota la tiene fuori dal budget giornaliero.',
  'Kept out of the daily budget — it still counts everywhere else.':
    'Fuori dal budget giornaliero, ma conta in tutto il resto.',
  'Counts toward the daily budget': 'Conta nel budget giornaliero',
  'Repeat a frequent one': 'Ripeti una spesa frequente',
  'This transaction was deleted': 'Questo movimento è stato eliminato',
  'Delete transaction': 'Elimina movimento',

  /* ---- views/accounts.js ---- */
  'Savings': 'Risparmi',
  'Credit card': 'Carta di credito',
  'Combined balance': 'Saldo totale',
  'No accounts yet': 'Ancora nessun conto',
  'Edit account': 'Modifica conto',
  'New account': 'Nuovo conto',
  'e.g. Revolut': 'es. Revolut',
  'Type': 'Tipo',
  'Starting balance (€)': 'Saldo iniziale (€)',
  'Add account': 'Aggiungi conto',
  'Reconcile balance': 'Allinea il saldo',
  'Merge into another account': 'Unisci a un altro conto',
  'Delete account': 'Elimina conto',
  'Delete "{name}" and its {n} transaction? The other accounts keep their balance.':
    'Eliminare "{name}" e {n} movimento? Gli altri conti mantengono il loro saldo.',
  'Delete "{name}" and its {n} transactions? The other accounts keep their balance.':
    'Eliminare "{name}" e {n} movimenti? Gli altri conti mantengono il loro saldo.',
  'Account deleted': 'Conto eliminato',
  'You need two accounts to merge': 'Per unire servono due conti',
  'Merge accounts': 'Unisci conti',
  'Merge': 'Unisci',
  'Merged into {name}': 'Unito a {name}',
  'Pick two different accounts.': 'Scegli due conti diversi.',
  'Moves {n} transaction and the starting balance to {to}, and removes {from}.':
    'Sposta {n} movimento e il saldo iniziale su {to}, ed elimina {from}.',
  'Moves {n} transactions and the starting balance to {to}, and removes {from}.':
    'Sposta {n} movimenti e il saldo iniziale su {to}, ed elimina {from}.',
  '{n} transfer between the two is removed: it’s one account now.':
    '{n} trasferimento tra i due sparisce: ora sono un conto solo.',
  '{n} transfers between the two are removed: it’s one account now.':
    '{n} trasferimenti tra i due spariscono: ora sono un conto solo.',
  'What you import for {from} goes to {to} from now on.':
    'Da ora in poi quello che importi per {from} va su {to}.',
  'Move everything from': 'Sposta tutto da',
  'Into': 'A',
  'App notifications': 'Notifiche dell’app',
  'Card in Wallet': 'Carta in Wallet',
  'Apple Wallet card': 'Carta in Apple Wallet',
  'Bank statement': 'Estratto conto',
  'Bank …{digits}': 'Banca …{digits}',
  'Where imported payments go': 'Dove vanno i pagamenti importati',
  'Nothing yet. Once you import your notifications or a statement, each app and card shows up here, and you choose the account it goes to.':
    'Ancora niente. Quando importi le notifiche o un estratto conto, qui compaiono app e carte, e scegli tu il conto di ognuna.',
  'Pick the same account for two cards to keep them together. This is for what you import from now on; to move what’s already here too, merge the accounts.':
    'Per tenere insieme due carte, scegli lo stesso conto. Vale per quello che importi da ora in poi: per spostare anche quello che c’è già, unisci i conti.',
  '{name}: saved': '{name}: salvato',
  'Reconcile {name}': 'Allinea {name}',
  'Book the difference as': 'Registra la differenza come',
  'You have {amount} less than recorded — that becomes one expense.':
    'Hai {amount} in meno di quanto registrato: diventano una spesa.',
  'You have {amount} more than recorded — that becomes income.':
    'Hai {amount} in più di quanto registrato: diventano un’entrata.',
  'Everything already matches.': 'Torna già tutto.',
  'Recorded balance is {amount}. Enter what you actually have and the gap (untracked spending) is recorded in one go.':
    'Il saldo registrato è {amount}. Scrivi quanto hai davvero: la differenza, cioè le spese non segnate, si registra in un colpo solo.',
  'Actual balance (€)': 'Saldo reale (€)',
  'Adjust': 'Correggi',
  'Enter the actual balance': 'Scrivi il saldo reale',
  'Already up to date': 'È già a posto',
  'Cash spending (reconciled)': 'Spese in contanti (saldo allineato)',
  'Cash adjustment (reconciled)': 'Correzione contanti (saldo allineato)',
  'Balance reconciled': 'Saldo allineato',

  /* ---- views/settings.js ---- */
  'How it works': 'Come funziona',
  'Budgets, trips, gestures, privacy': 'Budget, viaggi, gesti, privacy',
  'The daily allowance': 'Quanto puoi spendere al giorno',
  'A monthly budget can be spread per day. Whatever is left is shared across the days still to come, so underspending today raises tomorrow and overspending lowers it. The big number on Home is what is left for today.':
    'Un budget mensile si può dividere per giorno. Quello che resta si spalma sui giorni che mancano: se oggi spendi meno, domani hai di più, e viceversa. Il numero grande nella Home è quanto ti resta per oggi.',
  'Set one under Settings → Budget. "Monthly cap" is the simpler alternative: one flat limit, no daily maths.':
    'Lo imposti in Impostazioni → Budget. "Tetto unico" è l’alternativa semplice: un solo limite, senza conti giornalieri.',
  'Spending that should not count': 'Spese da non contare',
  'A car repair would flatten the daily figure for weeks, so it can be left out of the allowance while still counting in your balance, Net and every stat. Toggle it on the transaction itself, or set whole categories and note keywords under Budget → What’s kept out.':
    'La riparazione dell’auto azzererebbe la cifra del giorno per settimane. Puoi tenerla fuori dal budget: continua a contare nei saldi e in tutte le statistiche. Lo scegli sul singolo movimento, oppure per categorie intere e parole nelle note in Budget → Cosa resta fuori.',
  'When one charge is far bigger than that category usually sees, Home offers to leave it out for you.':
    'Se una spesa è molto più alta del solito per la sua categoria, la Home ti propone di lasciarla fuori.',
  'Gestures': 'Gesti',
  'Swipe a transaction right to edit, left to delete — a short swipe reveals the action, a long one fires it. Deletes can be undone from the toast.':
    'Scorri un movimento verso destra per modificarlo, verso sinistra per eliminarlo: se scorri poco compare il pulsante, se scorri fino in fondo lo fai subito. Se elimini per sbaglio, puoi annullare dal messaggio in basso.',
  'Any bottom sheet can be dragged downwards to dismiss, not just closed by button.':
    'Ogni finestra che sale dal basso si chiude anche trascinandola giù.',
  'A trip is a named date range. Give it a budget and its spending comes out of that pot instead of your monthly one, with its own daily allowance while you are away.':
    'Un viaggio è un periodo con un nome. Se gli dai un budget, le sue spese escono da lì e non da quello mensile, e mentre sei via hai una cifra al giorno tutta sua.',
  'A trip can carry a foreign currency and a rate you enter yourself: prices are typed in the local currency and shown back in it, while euro stays the stored amount. The app makes no network calls, so it cannot fetch rates for you.':
    'Un viaggio può avere una valuta straniera, con il cambio che inserisci tu: scrivi e rivedi i prezzi nella valuta del posto, mentre l’importo salvato resta in euro. L’app non usa mai la rete, quindi non può cercare il cambio da sola.',
  'Importing': 'Importare',
  'Settings → Import → Import a file takes an Excel, CSV or JSON export from almost any bank or money app, your Wallet notifications, a yearly budget sheet or a backup, and works out which it is. Columns are detected from their names and their contents, so unnamed or unusual files usually still work — you confirm before anything is added.':
    'Impostazioni → Importa → Importa un file accetta file Excel, CSV o JSON di quasi ogni banca o app di spese, le notifiche di Wallet, un foglio annuale o un backup, e capisce da sola cos’è. Riconosce le colonne dal nome e dal contenuto, quindi di solito funzionano anche i file insoliti. Prima di aggiungere qualcosa ti chiede sempre conferma.',
  'If the file has its own category column, matching names are reused and the rest can be created in one step. Re-importing the same file is safe: duplicates are skipped, what you changed stays as you left it, and what you deleted stays deleted.':
    'Se il file ha una colonna con le categorie, i nomi uguali vengono riusati e gli altri li crei in un colpo solo. Puoi importare di nuovo lo stesso file senza problemi: i doppioni vengono saltati, quello che hai modificato resta com’è e quello che hai eliminato resta eliminato.',
  'Private mode': 'Modalità privata',
  'The eye in the Home header blurs your balances, or every amount if you set level 2 in Settings. Tap a blurred figure to peek at it for a few seconds.':
    'L’occhio in alto nella Home sfoca i saldi, o tutti gli importi se lo scegli in Impostazioni. Tocca una cifra sfocata per vederla qualche secondo.',
  'This hides numbers from someone glancing at your screen. It is not encryption.':
    'Serve a nascondere i numeri a chi ti guarda lo schermo. Non è una cifratura.',
  'Your data': 'I tuoi dati',
  'Everything is stored on this phone and the app never makes a network request. Data leaves only as a file you export yourself.':
    'Tutto resta su questo telefono e l’app non usa mai la rete. I dati escono solo nei file che esporti tu.',
  'That also means nobody else has a copy. iOS can clear website storage, so export a JSON backup now and then — the app will remind you.':
    'Vuol dire anche che nessun altro ne ha una copia. iOS può cancellare i dati dei siti, quindi ogni tanto esporta un backup JSON: te lo ricorda l’app.',
  'Adding from the Home Screen': 'Aggiungere dalla schermata Home',
  'Settings → Home / Lock Screen quick-add explains how to place a button that opens the app straight into a new transaction.':
    'Impostazioni → Aggiungi da Home / blocco schermo spiega come mettere un pulsante che apre l’app direttamente su un nuovo movimento.',
  'Not set': 'Non impostato',
  'Home shows what you can still spend today. Whatever is left is spread over the days remaining and rebalances as you spend.':
    'La Home ti mostra quanto puoi ancora spendere oggi. Quello che resta si divide sui giorni che mancano e si aggiorna man mano che spendi.',
  'Set what you can spend a day (or a month), and Home shows what’s left to spend today.':
    'Imposta quanto puoi spendere al giorno (o al mese) e la Home ti mostra quanto resta per oggi.',
  '{n} account · merge, cards and apps': '{n} conto · unione, carte e app',
  '{n} accounts · merge, cards and apps': '{n} conti · unione, carte e app',
  'Two cards can share one account: send both to it, and their payments land together.':
    'Due carte possono usare lo stesso conto: mandacele tutte e due e i pagamenti finiscono insieme.',
  'Merge two accounts': 'Unisci due conti',
  'See all accounts': 'Vedi tutti i conti',
  '{n} rule': '{n} regola',
  '{n} rules': '{n} regole',
  '{n} tx': '{n} mov.',
  'Not grouped': 'Senza gruppo',
  '+ Add category': '+ Categoria',
  'Groups ({n})': 'Gruppi ({n})',
  'Groups…': 'Gruppi…',
  'Category rules': 'Regole per le categorie',
  'A note or imported description that matches gets its category automatically.':
    'Se la nota o la descrizione importata corrisponde, la categoria arriva da sola.',
  'Import': 'Importa',
  '{n} waiting in Review': '{n} da rivedere',
  'Bank exports · Wallet · Excel · CSV': 'File della banca · Wallet · Excel · CSV',
  'A bank or card export, your Wallet notifications, a yearly budget sheet or a backup, as Excel, CSV or JSON. The app works out what the file is, and importing the same file again never makes duplicates.':
    'Un file della banca o della carta, le notifiche di Wallet, un foglio annuale o un backup, in Excel, CSV o JSON. L’app capisce da sola che file è, e se lo importi di nuovo non crea doppioni.',
  'Import a file': 'Importa un file',
  'Wallet notifications last imported {date}. The sync button on Home does it in one tap.':
    'Notifiche di Wallet importate l’ultima volta il {date}. Il pulsante di sincronizzazione nella Home lo fa con un tocco.',
  'What can I import?': 'Cosa posso importare?',
  'Review queue ({n})': 'Da rivedere ({n})',
  'Saved presets:': 'Schemi salvati:',
  'Backup': 'Backup',
  'Auto-saved {date}': 'Copia automatica: {date}',
  'Last export: {date}': 'Ultima esportazione: {date}',
  'No backup yet': 'Ancora nessun backup',
  'Saved on this phone {date}.': 'Salvato su questo telefono il {date}.',
  'Last file exported {date}.': 'Ultimo file esportato il {date}.',
  'No file exported yet.': 'Ancora nessun file esportato.',
  'Copies on this phone can’t survive losing it, so export a file now and then.':
    'Se perdi il telefono perdi anche le copie che contiene: ogni tanto esporta un file.',
  'Export backup': 'Esporta backup',
  'Restore a backup': 'Ripristina un backup',
  'More options': 'Altre opzioni',
  '{n} saved|trip': '{n} salvato',
  '{n} saved|trips': '{n} salvati',
  'Keep trips out of monthly stats': 'Viaggi fuori dalle statistiche mensili',
  'Charts and averages ignore trip spending, so a holiday doesn’t skew your baseline.':
    'Grafici e medie ignorano le spese in viaggio, così una vacanza non li falsa.',
  'Confirmed subscriptions charged during a trip always count as normal spending. Give a trip its own budget (in the Trips tab) and its spending also leaves your monthly budget — otherwise the money still comes out of it.':
    'Gli abbonamenti confermati addebitati durante un viaggio contano sempre come spese normali. Se dai al viaggio un suo budget (nella scheda Viaggi), le sue spese escono anche dal budget mensile; altrimenti restano lì.',
  'Open trips': 'Apri i viaggi',
  'All amounts hidden': 'Tutti gli importi nascosti',
  'Balances hidden': 'Saldi nascosti',
  'Off': 'Spenta',
  'Blurs the figures that reveal how much money you have, so a glance over your shoulder shows nothing. Tap any blurred number to peek at it for a few seconds.':
    'Sfoca le cifre che dicono quanti soldi hai, così chi sbircia non vede niente. Tocca un numero sfocato per vederlo qualche secondo.',
  'Also toggleable from the eye button on Home.': 'Puoi farlo anche con l’occhio nella Home.',
  'Balances, income and net': 'Saldi ed entrate',
  'Every amount, including transactions': 'Tutti gli importi, anche dei movimenti',
  'What to hide': 'Cosa nascondere',
  'Re-hide when I close the app': 'Nascondi di nuovo quando chiudo l’app',
  'Turns hiding back on every time you leave.': 'Si riattiva ogni volta che esci.',
  'Your daily allowance stays visible either way — it says nothing about your balance. This hides figures on screen; it is not encryption.':
    'Quanto puoi spendere oggi resta sempre visibile: non dice niente del tuo saldo. Così nascondi le cifre sullo schermo, ma non è una cifratura.',
  'Home / Lock Screen quick-add': 'Aggiungi da Home / blocco schermo',
  'One-tap “Add expense” button': 'Un pulsante “Aggiungi spesa”',
  'Opens straight into a new transaction. iOS can’t set this up automatically, so pick the spot you want:':
    'Apre subito un nuovo movimento. iOS non può configurarlo da solo, quindi scegli dove lo vuoi:',
  'Copy quick-add link': 'Copia il link per aggiungere',
  '🏠 Home Screen — no Shortcut needed': '🏠 Schermata Home: senza Comandi Rapidi',
  'Copy the link above, then open <strong>Safari</strong> and paste it into the address bar and go.':
    'Copia il link qui sopra, apri <strong>Safari</strong>, incollalo nella barra degli indirizzi e vai.',
  'Tap the <strong>Share</strong> button, then <strong>Add to Home Screen</strong>.':
    'Tocca <strong>Condividi</strong>, poi <strong>Aggiungi alla schermata Home</strong>.',
  'Name it “Add expense” and tap <strong>Add</strong>.':
    'Chiamalo “Aggiungi spesa” e tocca <strong>Aggiungi</strong>.',
  'That icon opens the app right on the new-transaction form — and shares the same data as your main icon. (Do this in Safari, not inside the installed app.)':
    'Quell’icona apre l’app direttamente su un nuovo movimento, con gli stessi dati dell’icona principale. (Fallo in Safari, non dentro l’app installata.)',
  '🔒 Lock Screen — needs a Shortcut': '🔒 Schermata di blocco: serve un comando rapido',
  'Open the <strong>Shortcuts</strong> app → tap <strong>+</strong> → <strong>Add Action</strong> → search <strong>“Open URLs”</strong>.':
    'Apri l’app <strong>Comandi Rapidi</strong> → tocca <strong>+</strong> → <strong>Aggiungi azione</strong> → cerca <strong>“Apri URL”</strong>.',
  'Paste the quick-add link into it, then name the shortcut “Add expense”.':
    'Incollaci il link, poi chiama il comando “Aggiungi spesa”.',
  'Touch and hold your Lock Screen → <strong>Customise</strong> → add a <strong>Shortcuts</strong> widget → pick “Add expense”.':
    'Tieni premuta la schermata di blocco → <strong>Personalizza</strong> → aggiungi un widget <strong>Comandi Rapidi</strong> → scegli “Aggiungi spesa”.',
  'The Lock Screen only accepts widgets, so this one spot needs a Shortcut wrapping the link. A website can’t create the Shortcut for you — this is the one-time manual setup.':
    'La schermata di blocco accetta solo widget, quindi qui serve un comando rapido con il link dentro. Un sito non può crearlo per te: va fatto a mano, una volta sola.',
  'Delete all data': 'Elimina tutti i dati',
  'Permanently delete everything on this device ({n} transaction, all accounts, categories and rules)? Automatic snapshots are deleted too, so export a backup first if you might need it.':
    'Eliminare per sempre tutto da questo dispositivo ({n} movimento, tutti i conti, le categorie e le regole)? Spariscono anche le copie automatiche: se può servirti, prima esporta un backup.',
  'Permanently delete everything on this device ({n} transactions, all accounts, categories and rules)? Automatic snapshots are deleted too, so export a backup first if you might need it.':
    'Eliminare per sempre tutto da questo dispositivo ({n} movimenti, tutti i conti, le categorie e le regole)? Spariscono anche le copie automatiche: se può servirti, prima esporta un backup.',
  'Delete everything': 'Elimina tutto',
  'Really delete all data? There is no undo.': 'Vuoi davvero eliminare tutti i dati? Non si può annullare.',
  'Yes, delete it all': 'Sì, elimina tutto',
  'Automatic|language': 'Automatica',
  'Language': 'Lingua',
  'Automatic follows your phone. Your categories, accounts and notes keep the names you gave them.':
    'Automatica segue la lingua del telefono. Categorie, conti e note restano con i nomi che hai dato tu.',
  'Money': 'Soldi',
  'Data': 'Dati',
  'App': 'App',
  'Expense Tracker · offline PWA · data stays on your device':
    'Expense Tracker · funziona offline · i dati restano sul tuo dispositivo',
  'When a note or imported description matches, the category is applied automatically.':
    'Quando la nota o la descrizione importata corrisponde, la categoria si applica da sola.',
  'Search rules or categories…': 'Cerca regole o categorie…',
  'No rules match': 'Nessuna regola trovata',
  'No rules yet': 'Ancora nessuna regola',
  'Unknown category': 'Categoria sconosciuta',
  '+ Add rule': '+ Aggiungi regola',
  'Backup options': 'Opzioni di backup',
  'Snapshots on this phone': 'Copie su questo telefono',
  'Save a snapshot automatically': 'Salva una copia in automatico',
  'A full copy after every change and when you close the app.':
    'Una copia completa dopo ogni modifica e quando chiudi l’app.',
  'Last snapshot: {date} · keeping the latest, one a day for a week and one a week for a month.':
    'Ultima copia: {date} · si tengono le più recenti, una al giorno per una settimana e una a settimana per un mese.',
  'No snapshot yet — one is taken shortly after your next change.':
    'Ancora nessuna copia: la prima arriva poco dopo la prossima modifica.',
  'Restore a snapshot': 'Ripristina una copia',
  'Encrypted export': 'Esportazione con password',
  'Safe to keep in iCloud or email, but the password is never stored: forget it and the backup is gone for good.':
    'Puoi tenerlo tranquillamente su iCloud o nella posta, ma la password non si salva da nessuna parte: se la dimentichi, il backup è perso.',
  'Export encrypted': 'Esporta con password',
  'File name': 'Nome del file',
  'Exports are called “{file}”.': 'I file si chiamano “{file}”.',
  'Choose Save to Files and pick the same folder every time — because the name never changes, iOS offers Replace instead of leaving you another copy.':
    'Scegli Salva su File e sempre la stessa cartella: il nome non cambia, quindi iOS ti propone di sostituire il file invece di lasciarti un’altra copia.',
  'Keeping the name fixed means each export overwrites the last one instead of piling up a new file.':
    'Con il nome fisso ogni esportazione sovrascrive la precedente, invece di accumulare file.',
  'Add the date to the file name': 'Aggiungi la data al nome del file',
  'On: every export is a separate, dated file. Off: one file you keep replacing.':
    'Attivo: ogni esportazione è un file a sé, con la data. Spento: un solo file che sostituisci ogni volta.',
  'Auto-save to a file': 'Salvataggio automatico su file',
  'Every change is written to “{file}” automatically.': 'Ogni modifica si salva da sola in “{file}”.',
  'Re-enable after restart': 'Riattiva dopo il riavvio',
  'Unlink file': 'Scollega il file',
  'Pick a file once — the app then overwrites it silently on every change.':
    'Scegli un file una volta: l’app lo aggiorna da sola a ogni modifica.',
  'Link a backup file': 'Collega un file di backup',

  /* ---- data/reminders.js ---- */
  'You haven’t saved a backup yet. Your data lives only on this phone — save a copy so an app or storage reset can never wipe it.':
    'Non hai ancora salvato un backup. I tuoi dati sono solo su questo telefono: salvane una copia, così non li perdi se l’app o la memoria vengono azzerate.',
  'it’s been {n} day': '{n} giorno',
  'it’s been {n} days': '{n} giorni',
  '{n} change': '{n} modifica',
  '{n} changes': '{n} modifiche',
  'Quick reminder — {what} since your last backup. Save a new copy so nothing gets lost.':
    'Promemoria: {what} dall’ultimo backup. Salva una nuova copia, così non perdi niente.',
  'Quick reminder — time for a fresh backup. Save a new copy so nothing gets lost.':
    'Promemoria: è ora di un nuovo backup. Salva una nuova copia, così non perdi niente.',
  'Back up your data': 'Fai un backup dei dati',
  'Export backup now': 'Esporta il backup ora',
  'Remind me later': 'Ricordamelo più tardi',
  'Okay — I’ll remind you in 3 days': 'Va bene, te lo ricordo tra 3 giorni',
  'Reminder settings': 'Impostazioni promemoria',
  'Backup reminders': 'Promemoria per il backup',
  'Remind me to back up': 'Ricordami di fare il backup',
  'A friendly popup when you open the app and a backup is due.':
    'Un avviso quando apri l’app ed è ora di fare un backup.',
  'Every 3 days': 'Ogni 3 giorni',
  'Every week': 'Ogni settimana',
  'Every 2 weeks': 'Ogni 2 settimane',
  'Every month': 'Ogni mese',
  'After 10 changes': 'Dopo 10 modifiche',
  'After 25 changes': 'Dopo 25 modifiche',
  'After 50 changes': 'Dopo 50 modifiche',
  'Ignore change count': 'Non contare le modifiche',
  'Whichever comes first triggers the reminder.': 'Il promemoria arriva con la prima delle due.',
  'By time': 'Per tempo',
  'By activity': 'Per modifiche',
  '{n} change since your last backup ({date}).': '{n} modifica dall’ultimo backup ({date}).',
  '{n} changes since your last backup ({date}).': '{n} modifiche dall’ultimo backup ({date}).',
  '{n} change since you started.': '{n} modifica da quando hai iniziato.',
  '{n} changes since you started.': '{n} modifiche da quando hai iniziato.',
  'Preview reminder': 'Prova il promemoria',

  /* ---- data/autosave.js ---- */
  'This browser can’t write files automatically': 'Questo browser non può scrivere file da solo',
  'JSON backup': 'Backup JSON',
  'Auto-saving to {file}': 'Salvataggio automatico su {file}',
  'Could not link that file': 'Non riesco a collegare quel file',
  'Auto-save file unlinked': 'File del salvataggio automatico scollegato',
  'Auto-save re-enabled': 'Salvataggio automatico riattivato',
  'Permission denied': 'Permesso negato',
  'Could not re-enable auto-save': 'Non riesco a riattivare il salvataggio automatico',
  'Automatic snapshots': 'Copie automatiche',
  'Saved automatically on this device after changes and when you close the app. They protect against mistakes — but not against losing the phone, so keep exporting files too.':
    'Si salvano da sole su questo dispositivo dopo le modifiche e quando chiudi l’app. Ti proteggono dagli errori, ma non se perdi il telefono: continua a esportare anche i file.',
  'No snapshots yet': 'Ancora nessuna copia',
  'Restore': 'Ripristina',
  'Snapshot unreadable': 'Copia illeggibile',
  'Restore the snapshot from {date}? It replaces the current data ({now} transactions) with {then}. A new snapshot of the current state is taken first.':
    'Ripristinare la copia del {date}? Sostituisce i dati attuali (movimenti: {now}) con quelli della copia ({then}). Prima si salva una copia di come sono adesso.',
  'A copy of the current data couldn’t be saved. If you go on, what’s on this device now is lost.':
    'Non è stato possibile salvare una copia dei dati attuali. Se vai avanti, quelli che hai adesso su questo dispositivo andranno persi.',
  'Restore anyway': 'Ripristina lo stesso',
  'Snapshot restored': 'Copia ripristinata',

  /* ---- data/encryption.js ---- */
  'Password': 'Password',
  'Repeat password': 'Ripeti la password',
  'Repeat': 'Ripeti',
  'Enter a password': 'Scrivi una password',
  'Passwords don’t match': 'Le password non coincidono',
  'Use at least 8 characters': 'Usa almeno 8 caratteri',
  'Encrypted backup': 'Backup protetto da password',
  'The file is scrambled with this password. It is never stored anywhere — if you forget it, the backup cannot be opened by anyone, including you.':
    'Il file viene cifrato con questa password, che non si salva da nessuna parte. Se la dimentichi, il backup non può aprirlo più nessuno, nemmeno tu.',
  'Encrypt & export': 'Cifra ed esporta',
  'Encrypted backup exported ✓': 'Backup protetto esportato ✓',
  'Encryption failed': 'Cifratura non riuscita',

  /* ---- data/backup.js ---- */
  'Backup exported ✓': 'Backup esportato ✓',
  'Not a valid JSON file': 'Non è un file JSON valido',
  'This file is password-protected. Enter the password you used when exporting it.':
    'Questo file è protetto da password. Scrivi quella che hai usato per esportarlo.',
  'Decrypt': 'Apri',
  'Wrong password, or the file is damaged': 'Password sbagliata, o file danneggiato',
  'That’s a bank sync file — importing it the right way':
    'È un file con i movimenti della banca: lo importo nel modo giusto',
  'Not an Expense Tracker backup': 'Non è un backup di Expense Tracker',
  'This backup comes from a newer version of the app. Update the app first.':
    'Questo backup viene da una versione più recente dell’app. Prima aggiorna l’app.',
  '{n} row can’t be read and will be left out.': '{n} riga illeggibile resterà fuori.',
  '{n} rows can’t be read and will be left out.': '{n} righe illeggibili resteranno fuori.',
  'Import backup': 'Importa backup',
  'This file has {what}. Combine it with what’s already on this device, or replace everything?':
    'Questo file contiene {what}. Vuoi unirlo a quello che c’è già su questo dispositivo, o sostituire tutto?',
  '{n} account': '{n} conto',
  '{n} accounts': '{n} conti',
  'Merge with current data': 'Unisci ai dati attuali',
  'Backup merged': 'Backup unito',
  '{n} new transaction added': '{n} nuovo movimento aggiunto',
  '{n} new transactions added': '{n} nuovi movimenti aggiunti',
  '{n} already present (skipped)': '{n} già presenti (saltati)',
  '{n} new category': '{n} nuova categoria',
  '{n} new categories': '{n} nuove categorie',
  '{n} new account': '{n} nuovo conto',
  '{n} new accounts': '{n} nuovi conti',
  '{n} new rule': '{n} nuova regola',
  '{n} new rules': '{n} nuove regole',
  'No new rules': 'Nessuna nuova regola',
  'Merge keeps both sets, matches categories & accounts by name, and skips duplicate transactions.':
    'Unire tiene tutti e due, abbina categorie e conti per nome e salta i movimenti doppi.',
  'Replace everything': 'Sostituisci tutto',
  'Replace ALL data on this device with the backup? Your current data here is lost.':
    'Sostituire TUTTI i dati di questo dispositivo con il backup? Quelli attuali andranno persi.',
  'Replace all data': 'Sostituisci tutti i dati',
  'Backup restored': 'Backup ripristinato',
  '{n} transaction exported': '{n} movimento esportato',
  '{n} transactions exported': '{n} movimenti esportati',
  'Quick-add link copied': 'Link per aggiungere copiato',
  'Copy this link:': 'Copia questo link:',

  /* ---- data/statement-import.js ---- */
  'Only foreign-currency payments in this file': 'In questo file ci sono solo pagamenti in altre valute',
  'No Wallet payments found in this file': 'Nessun pagamento di Wallet in questo file',
  'New account: {names} — created for a card seen for the first time.':
    'Nuovo conto: {names}, creato per una carta vista per la prima volta.',
  'New accounts: {names} — created for a card seen for the first time.':
    'Nuovi conti: {names}, creati per carte viste per la prima volta.',
  '{n} payment in another currency skipped — add it by hand.':
    '{n} pagamento in un’altra valuta saltato: aggiungilo a mano.',
  '{n} payments in another currency skipped — add them by hand.':
    '{n} pagamenti in un’altra valuta saltati: aggiungili a mano.',
  '{n} incomplete notification ignored.': '{n} notifica incompleta ignorata.',
  '{n} incomplete notifications ignored.': '{n} notifiche incomplete ignorate.',
  '{n} notification that wasn\'t a payment skipped (stamps, passes, payment approval requests…).':
    '{n} notifica che non era un pagamento saltata (timbri, tessere, richieste di approvazione…).',
  '{n} notifications that weren\'t payments skipped (stamps, passes, payment approval requests…).':
    '{n} notifiche che non erano pagamenti saltate (timbri, tessere, richieste di approvazione…).',
  '{n} repeat notification for a payment already counted (Wallet + bank app) merged into one.':
    '{n} notifica doppia di un pagamento già contato (Wallet + app della banca) unita in uno solo.',
  '{n} repeat notifications for a payment already counted (Wallet + bank app) merged into one.':
    '{n} notifiche doppie di pagamenti già contati (Wallet + app della banca) unite in uno solo.',
  'Wallet payments imported': 'Pagamenti di Wallet importati',
  'No payments found in this file': 'Nessun pagamento in questo file',
  '{n} notification for a payment already counted (the same payment from two apps, or written twice) merged into one.':
    '{n} notifica di un pagamento già contato (lo stesso da due app, o scritto due volte) unita in uno solo.',
  '{n} notifications for a payment already counted (the same payment from two apps, or written twice) merged into one.':
    '{n} notifiche di pagamenti già contati (gli stessi da due app, o scritti due volte) unite in uno solo.',
  '{n} pair that might be one payment announced twice — Review asks you.':
    '{n} coppia che forse è un solo pagamento annunciato due volte: te lo chiede Da rivedere.',
  '{n} pairs that might be one payment announced twice — Review asks you.':
    '{n} coppie che forse sono un solo pagamento annunciato due volte: te lo chiede Da rivedere.',
  '{n} move between your own accounts (top-ups, to the bank) skipped — add it by hand.':
    '{n} spostamento tra i tuoi conti (ricariche, verso la banca) saltato: aggiungilo a mano.',
  '{n} moves between your own accounts (top-ups, to the bank) skipped — add them by hand.':
    '{n} spostamenti tra i tuoi conti (ricariche, verso la banca) saltati: aggiungili a mano.',
  '{n} payment with no euro amount skipped — add it by hand.':
    '{n} pagamento senza importo in euro saltato: aggiungilo a mano.',
  '{n} payments with no euro amount skipped — add them by hand.':
    '{n} pagamenti senza importo in euro saltati: aggiungili a mano.',
  '{n} notification that wasn\'t a payment skipped (requests, codes, pending, shared group expenses…).':
    '{n} notifica che non era un pagamento saltata (richieste, codici, in attesa, spese di gruppo…).',
  '{n} notifications that weren\'t payments skipped (requests, codes, pending, shared group expenses…).':
    '{n} notifiche che non erano pagamenti saltate (richieste, codici, in attesa, spese di gruppo…).',
  'Notifications imported': 'Notifiche importate',
  '“{name}” isn’t a real account and is empty now: you can delete it in Accounts.':
    '“{name}” non è un vero conto e ora è vuoto: puoi eliminarlo in Conti.',
  '🔗 Same as {name}': '🔗 Come {name}',
  '➕ New account “{name}”': '➕ Nuovo conto “{name}”',
  'Which account is this?': 'Che conto è?',
  'New in this file. If it’s an account you already have, pick it and the payments go there. You’re asked once; change it any time in Settings → Accounts.':
    'Novità in questo file. Se è un conto che hai già, sceglilo e i pagamenti andranno lì. Te lo chiedo una volta sola: puoi cambiarlo quando vuoi in Impostazioni → Conti.',
  'card in Wallet': 'carta in Wallet',
  'app': 'app',
  'It paid the same amount at the same time as {name}.':
    'Ha pagato lo stesso importo nello stesso momento di {name}.',
  'that app': 'quell’app',
  'Continue': 'Continua',
  'Not a statement file — create one with sync/paste_to_sync.py':
    'Non è un estratto conto: creane uno con sync/paste_to_sync.py',
  'Match bank accounts': 'Abbina i conti della banca',
  'Pick which account in this app each bank account belongs to. Saved once, reused on every sync.':
    'Scegli a quale conto dell’app corrisponde ogni conto della banca. Lo salvi una volta e vale per tutte le importazioni.',
  '➕ Create a new account': '➕ Crea un nuovo conto',
  'Bank account {number}': 'Conto della banca {number}',
  'Bank sync imported': 'Movimenti della banca importati',
  '{n} new transaction': '{n} nuovo movimento',
  '{n} new transactions': '{n} nuovi movimenti',
  '{n} merged with entries you already had': '{n} uniti a quelli che avevi già',
  '{n} that was in twice, now one': '{n} era doppio, ora è uno solo',
  '{n} that were in twice, now one': '{n} erano doppi, ora sono uno solo',
  '{n} updated from the file': '{n} aggiornati dal file',
  '{n} already up to date': '{n} già a posto',
  '{n} row skipped (invalid)': '{n} riga saltata (non valida)',
  '{n} rows skipped (invalid)': '{n} righe saltate (non valide)',
  '<strong>{n} needs a category</strong> — it’s in the review queue':
    '<strong>{n} senza categoria</strong>: lo trovi in Da rivedere',
  '<strong>{n} need a category</strong> — they’re in the review queue':
    '<strong>{n} senza categoria</strong>: li trovi in Da rivedere',
  'All categorized by your rules ✓': 'Le tue regole hanno dato una categoria a tutti ✓',
  '{n} payment you had deleted stays deleted.': '{n} pagamento che avevi eliminato resta eliminato.',
  '{n} payments you had deleted stay deleted.': '{n} pagamenti che avevi eliminato restano eliminati.',
  'Add it back': 'Rimettilo',
  'Add them back': 'Rimettili',
  'Review them now': 'Rivedili ora',

  /* ---- data/review.js ---- */
  'Same payment?': 'È lo stesso pagamento?',
  'Two notifications with the same amount. If it was one payment, keep it on the account the money left.':
    'Due notifiche con lo stesso importo. Se il pagamento era uno, tienilo sul conto da cui sono usciti i soldi.',
  'One payment': 'Uno solo',
  'One · keep on {account}': 'Uno · tieni su {account}',
  'this|account': 'questo',
  'Merged into one': 'Uniti in uno',
  'Two payments': 'Due pagamenti',
  'Money back?': 'Ti hanno reso dei soldi?',
  'Link it to the expense it pays back: that expense then shows what it really cost you.':
    'Collegalo alla spesa che ti rimborsa: così vedi quanto ti è costata davvero.',
  'Link to an expense': 'Collega a una spesa',
  'Linked': 'Collegato',
  'Not a refund': 'Non è un rimborso',
  'Apply this rule to {n} past transaction? They’ll be set to {category}.':
    'Applicare questa regola a {n} movimento già registrato? Passerà a {category}.',
  'Apply this rule to {n} past transactions? They’ll be set to {category}.':
    'Applicare questa regola a {n} movimenti già registrati? Passeranno a {category}.',
  'this category': 'questa categoria',
  'Apply to past': 'Applica',
  '{n} transaction updated': '{n} movimento aggiornato',
  '{n} transactions updated': '{n} movimenti aggiornati',
  'Review imported': 'Da rivedere',
  'All caught up': 'Tutto a posto',
  '{n} imported transaction didn’t match any rule. Tap one to give it a category — and optionally teach a rule for next time.':
    '{n} movimento importato non corrisponde a nessuna regola. Toccalo per dargli una categoria e, se vuoi, crea una regola per la prossima volta.',
  '{n} imported transactions didn’t match any rule. Tap one to give it a category — and optionally teach a rule for next time.':
    '{n} movimenti importati non corrispondono a nessuna regola. Toccane uno per dargli una categoria e, se vuoi, crea una regola per la prossima volta.',
  'Apply existing rules to all': 'Applica le regole a tutti',
  '{n} categorized by rules': 'Sistemati dalle regole: {n}',
  'No rules matched these yet': 'Nessuna regola vale ancora per questi',
  'Categorize a whole place at once': 'Dai una categoria a tutto un luogo',
  '{n} transaction from this place, {amount} in total. Pick one category for all of them.':
    '{n} movimento da questo luogo, {amount} in totale. Scegli una categoria.',
  '{n} transactions from this place, {amount} in total. Pick one category for all of them.':
    '{n} movimenti da questo luogo, {amount} in totale. Scegli una categoria per tutti.',
  'Also create a rule for “{text}”': 'Crea anche una regola per “{text}”',
  'Assign all {n}': 'Assegna a tutti ({n})',
  '{n} categorized': 'Categoria assegnata a {n}',
  'Also create a rule so this is automatic next time':
    'Crea anche una regola, così la prossima volta è automatico',
  'When the description contains…': 'Quando la descrizione contiene…',
  'Treat as regular expression': 'È un’espressione regolare',
  'Assign': 'Assegna',
  'Rule applied to {n} transactions': 'Regola applicata a {n} movimenti',

  /* ---- data/csv-wizard.js ---- */
  'Any bank or app export': 'Esportazione di una banca o di un’app',
  'A CSV, Excel or JSON file from almost any bank or money app. The columns are recognised for you; check them once and save the mapping for next time. Rows you already have are skipped.':
    'Un file CSV, Excel o JSON di quasi ogni banca o app di spese. Le colonne vengono riconosciute da sole: controllale una volta e salva lo schema per la prossima. Le righe che hai già vengono saltate.',
  'Wallet notifications': 'Notifiche di Wallet',
  'The text file your Wallet notifications are saved to. Only new payments are added, so import the same file as often as you like. Each card goes to the account with its name, created the first time a card shows up.':
    'Il file di testo in cui salvi le notifiche di Wallet. Si aggiungono solo i pagamenti nuovi, quindi puoi importare lo stesso file quante volte vuoi. Ogni carta va nel conto con il suo nome, creato la prima volta che compare.',
  'Phone notifications (MacroDroid)': 'Notifiche del telefono (MacroDroid)',
  'The text file MacroDroid writes your payment notifications to, one line each: App ~ ticker ~ text ~ sub text ~ title ~ text lines ~ date. Each app goes to an account; Google Wallet isn’t one, so its payments go to the card that paid. A payment announced twice (Wallet and the bank, PayPal and the card) is added once; if that isn’t certain, Review asks you.':
    'Il file di testo in cui MacroDroid scrive le notifiche dei pagamenti, una per riga: App ~ ticker ~ testo ~ sottotesto ~ titolo ~ righe di testo ~ data. Ogni app va in un conto; Google Wallet non è un conto, quindi i suoi pagamenti vanno alla carta che ha pagato. Un pagamento annunciato due volte (Wallet e banca, PayPal e carta) si aggiunge una volta sola; se non è sicuro, te lo chiede Da rivedere.',
  'A yearly budget sheet': 'Un foglio annuale delle spese',
  'A spreadsheet with your categories down the side and the months across: an Excel workbook, a sheet saved as CSV, or a year exported from Stats. Each amount becomes a month’s total.':
    'Un foglio con le categorie in verticale e i mesi in orizzontale: un file Excel, un foglio salvato come CSV o un anno esportato da Statistiche. Ogni importo diventa il totale di un mese.',
  'A year’s plan': 'Il piano di un anno',
  'A spreadsheet with a row per month (a Mese or Month column) and your planned income and spending across, as a budget planner makes it. It becomes your plan by month; nothing is added to your transactions.':
    'Un foglio con una riga per mese (una colonna Mese o Month) e, in orizzontale, le entrate e le spese previste. Diventa il tuo piano mese per mese; ai movimenti non si aggiunge niente.',
  'A statement file': 'Un estratto conto',
  'Your bank statement pasted into a text file and converted with sync/paste_to_sync.py (it runs on this phone in a-Shell; see sync/README.md). Re-imports merge, never duplicate.':
    'L’estratto conto incollato in un file di testo e convertito con sync/paste_to_sync.py (funziona su questo telefono con a-Shell; vedi sync/README.md). Se lo importi di nuovo si unisce, senza doppioni.',
  'A backup': 'Un backup',
  'A backup exported from this app, plain or encrypted. You choose whether to merge it with what’s here or replace everything.':
    'Un backup esportato da questa app, con o senza password. Scegli tu se unirlo a quello che c’è qui o sostituire tutto.',
  'That JSON could not be read': 'Non riesco a leggere quel JSON',
  'That workbook has no rows to import': 'In quel file non ci sono righe da importare',
  'Column {n}': 'Colonna {n}',
  'No transactions found in that JSON': 'Nessun movimento in quel JSON',
  'Could not read that file': 'Non riesco a leggere quel file',
  'Could not find columns in that file': 'Non trovo colonne in quel file',
  'Check the columns': 'Controlla le colonne',
  '(column {n})': '(colonna {n})',
  'Bank preset…': 'Schema salvato…',
  'None — use my keyword rules': 'Nessuna: usa le mie regole',
  'Signed amount': 'Con segno',
  'Debit + credit': 'Dare + avere',
  'Amount + type': 'Importo + tipo',
  'Amount column (negative = expense)': 'Colonna importo (negativo = spesa)',
  'Invert sign (positive numbers are expenses)': 'Inverti il segno (i numeri positivi sono spese)',
  'Amount column (always positive)': 'Colonna importo (sempre positivo)',
  'Expense / income column': 'Colonna spesa / entrata',
  'What each label means': 'Cosa vuol dire ogni voce',
  '(empty)': '(vuoto)',
  'Debit (expenses)': 'Dare (spese)',
  'Credit (income)': 'Avere (entrate)',
  'e.g. Intesa, Fineco (optional)': 'es. Intesa, Fineco (facoltativo)',
  'Date format': 'Formato data',
  'Day/Month/Year (31/12/2026)': 'Giorno/Mese/Anno (31/12/2026)',
  'Month/Day/Year (12/31/2026)': 'Mese/Giorno/Anno (12/31/2026)',
  'Year-Month-Day (2026-12-31)': 'Anno-Mese-Giorno (2026-12-31)',
  'With month name (3 luglio 2026)': 'Con il nome del mese (3 luglio 2026)',
  'Every date fits both readings (no day above 12), so check this is right.':
    'Ogni data si può leggere in due modi (nessun giorno oltre il 12): controlla che sia giusto.',
  '{n} row': '{n} riga',
  '{n} rows': '{n} righe',
  'detected debit/credit columns': 'trovate le colonne dare/avere',
  'detected an amount column plus an expense/income column':
    'trovate una colonna importo e una spesa/entrata',
  'detected a single signed amount column': 'trovata una sola colonna importo con il segno',
  ', {example} numbers': ', numeri come {example}',
  'First row is a header': 'La prima riga è l’intestazione',
  'Date column': 'Colonna data',
  'Description column': 'Colonna descrizione',
  'Category column (optional)': 'Colonna categoria (facoltativa)',
  'Names matching your categories are reused; the rest can be created in the next step. Leave as None to categorize from your keyword rules instead.':
    'I nomi uguali alle tue categorie vengono riusati; gli altri puoi crearli nel prossimo passaggio. Lascia Nessuna per usare le tue regole.',
  'Amount layout': 'Come sono scritti gli importi',
  'Import into account': 'Importa nel conto',
  'Save mapping as preset': 'Salva lo schema con un nome',
  'Preview import': 'Anteprima',
  '{category} · new': '{category} · nuova',
  'Confirm import': 'Conferma importazione',
  '<span class="ok">{n} new transaction</span> ready to import':
    '<span class="ok">{n} nuovo movimento</span> da importare',
  '<span class="ok">{n} new transactions</span> ready to import':
    '<span class="ok">{n} nuovi movimenti</span> da importare',
  'Import {n} repeated row': 'Importa {n} riga ripetuta',
  'Import {n} repeated rows': 'Importa {n} righe ripetute',
  'Same date, amount and description: usually separate payments.':
    'Stessa data, importo e descrizione: di solito sono pagamenti distinti.',
  '{n} duplicate skipped (same date + amount + description)':
    '{n} doppione saltato (stessa data, importo e descrizione)',
  '{n} duplicates skipped (same date + amount + description)':
    '{n} doppioni saltati (stessa data, importo e descrizione)',
  '{n} row skipped (no valid date/amount)': '{n} riga saltata (data o importo non validi)',
  '{n} rows skipped (no valid date/amount)': '{n} righe saltate (data o importo non validi)',
  '{n} transfer left out: a CSV doesn’t say where it went. Use a backup to move everything.':
    '{n} giroconto escluso: il CSV non dice dove è andato. Per spostare tutto usa un backup.',
  '{n} transfers left out: a CSV doesn’t say where they went. Use a backup to move everything.':
    '{n} giroconti esclusi: il CSV non dice dove sono andati. Per spostare tutto usa un backup.',
  '{n} categorized from the file': '{n} con la categoria del file',
  '{n} auto-categorized by your rules': '{n} con la categoria delle tue regole',
  '{n} you had deleted is left out.': '{n} che avevi eliminato resta fuori.',
  '{n} you had deleted are left out.': '{n} che avevi eliminato restano fuori.',
  'Include it': 'Includilo',
  'Include them': 'Includili',
  'Cash withdrawals': 'Prelievi',
  '{n} found': 'trovati: {n}',
  'These look like cash coming out of the bank rather than money spent. Booking them as transfers keeps your balances right and avoids counting the same money twice when you log what the cash was spent on.':
    'Sembrano contanti presi dalla banca, non soldi spesi. Se li registri come trasferimenti i saldi restano giusti e non conti due volte gli stessi soldi quando segni come hai speso i contanti.',
  'Transfer to cash': 'Trasferimento',
  'Treat as expense': 'Conta come spesa',
  'Cash goes to': 'I contanti vanno in',
  'Withdrawal': 'Prelievo',
  'Description': 'Descrizione',
  '…and {n} more': '…e altri {n}',
  'New categories': 'Nuove categorie',
  '{n} found|categories': 'trovate: {n}',
  'The file files these transactions under names you don\'t have yet{matched}. Create them and the history keeps its own categories; leave one off and those rows fall back to your keyword rules. You can rename or re-icon any of them later in Settings.':
    'Nel file questi movimenti hanno categorie che non hai ancora{matched}. Se le crei, lo storico mantiene le sue; se ne togli una, quelle righe seguono le tue regole. Nome e icona puoi cambiarli dopo in Impostazioni.',
  '{n} other name already matched your categories': '{n} altra corrisponde già a una delle tue',
  '{n} other names already matched your categories': 'altre {n} corrispondono già alle tue',
  'Import {n} transaction': 'Importa {n} movimento',
  'Import {n} transactions': 'Importa {n} movimenti',
  'Nothing to import': 'Niente da importare',
  '{n} transaction imported': '{n} movimento importato',
  '{n} transactions imported': '{n} movimenti importati',

  /* ---- data/grid-import.js ---- */
  'Monthly total · {month}': 'Totale del mese · {month}',
  'This iPhone can\'t open Excel files (it needs iOS 16.4). Save the sheets as CSV instead':
    'Questo iPhone non apre i file Excel (serve iOS 16.4). Salva i fogli come CSV',
  'That file can\'t be read. Save it as .xlsx (Excel 2007 or later) or as CSV':
    'Non riesco a leggere quel file. Salvalo come .xlsx (Excel 2007 o successivo) o come CSV',
  'Only .xlsx and CSV can be read. Save it in one of those':
    'Si leggono solo .xlsx e CSV. Salvalo in uno di questi formati',
  'That looks like a summary sheet. Import the expenses and income sheets instead':
    'Sembra un foglio di riepilogo. Importa quelli delle spese e delle entrate',
  'The sheet has months but no amounts': 'Il foglio ha i mesi ma nessun importo',
  'Import a yearly sheet': 'Importa un foglio annuale',
  '{n} line with amounts': '{n} riga con importi',
  '{n} lines with amounts': '{n} righe con importi',
  '{n} empty line left out': '{n} riga vuota esclusa',
  '{n} empty lines left out': '{n} righe vuote escluse',
  '{n} minus cell imported as money back': '{n} cella negativa importata come rimborso',
  '{n} minus cells imported as money back': '{n} celle negative importate come rimborsi',
  '{n} minus cell on income left out': '{n} cella negativa nelle entrate esclusa',
  '{n} minus cells on income left out': '{n} celle negative nelle entrate escluse',
  '{sheet}: a summary of the others, left out': '{sheet}: riassume gli altri, escluso',
  '{sheet}: no months, left out': '{sheet}: senza mesi, escluso',
  'The file doesn\'t say which year. Pick the one these amounts belong to.':
    'Il file non dice l’anno. Scegli quello di questi importi.',
  'From the file name. Check it: the file only says which months.':
    'Preso dal nome del file. Controllalo: nel file ci sono solo i mesi.',
  'From the headers. Check it: the file only says which months.':
    'Preso dalle intestazioni. Controllalo: nel file ci sono solo i mesi.',
  'Sheet': 'Foglio',
  '{n} line': '{n} riga',
  '{n} lines': '{n} righe',
  'type not stated in the file': 'tipo non indicato nel file',
  'A month\'s total': 'Totale del mese',
  'One payment|cell': 'Un pagamento',
  'Each amount is': 'Ogni importo è',
  'The sum of many payments. It counts in every monthly total and is left out of anything that works by day, like the calendar or the weekday rhythm.':
    'La somma di tanti pagamenti. Conta in tutti i totali del mese, ma non dove si ragiona per giorno, come il calendario o i giorni della settimana.',
  'A single payment, like rent. It appears on that day like any other transaction.':
    'Un pagamento solo, come l’affitto. Compare in quel giorno come ogni altro movimento.',
  'Day of the month': 'Giorno del mese',
  'Months you already track': 'Mesi che hai già registrato',
  'These months already hold transactions. Importing their totals too would count the same money twice, so they\'re skipped. Tick one to import it anyway.':
    'In questi mesi ci sono già dei movimenti. Importando anche i totali conteresti due volte gli stessi soldi, quindi li salto. Spuntane uno per importarlo comunque.',
  'income': 'entrate',
  'expenses': 'spese',
  'Set {account}\'s starting balance to {amount}': 'Imposta il saldo iniziale di {account} a {amount}',
  'The file\'s starting balance. Now {amount}.': 'È il saldo iniziale del file. Ora è {amount}.',
  'Next: categories': 'Avanti: categorie',
  'Each line becomes a category in its group, so the year reads like your sheet. Tap a line to send it to a category you already have instead; its name is kept as the note.':
    'Ogni riga diventa una categoria nel suo gruppo, così l’anno si legge come il tuo foglio. Tocca una riga per mandarla in una categoria che hai già: il suo nome resta come nota.',
  '{n} to add': '{n} da aggiungere',
  '{n} to update': '{n} da aggiornare',
  '{n} to remove (now empty)': '{n} da togliere (ora vuoti)',
  '{n} unchanged': '{n} invariati',
  'Creates {what}': 'Crea {what}',
  'Uses only categories you have': 'Usa solo categorie che hai già',
  '{n} month skipped: already tracked': '{n} mese saltato: già registrato',
  '{n} months skipped: already tracked': '{n} mesi saltati: già registrati',
  '{n} you had deleted left out': '{n} che avevi eliminato, lasciati fuori',
  'Include': 'Includi',
  'Nothing to change': 'Niente da cambiare',
  'Payment': 'Pagamento',
  'Switch between a month\'s total and one payment': 'Passa da totale del mese a un pagamento',
  'Back to its own category': 'Torna alla sua categoria',
  'all → {category}': 'tutte → {category}',
  'your group': 'gruppo tuo',
  'new group': 'gruppo nuovo',
  'Split': 'Separa',
  'Combine': 'Unisci',
  '{n} added': '{n} aggiunti',
  '{n} updated': '{n} aggiornati',
  '{n} removed': '{n} tolti'
};
