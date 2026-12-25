/* Zaptor Games: de vaste lijst met toernooi-uitdagingen per game. Deze lijst gebruiken de site (toernooi.js, toernooi.html)
   EN het programma Zaptor Beheer (Toernooi.cs leest de JSON tussen de haakjes). Enkel geldige JSON tussen de haakjes.
   - laag: 1 = hoe kleiner hoe beter (een tijd), 0 = hoe groter hoe beter.
   - soort: "beste" = je beste ene uitslag telt; "som" = alles wat je tijdens het toernooi haalt, telt op.
   - sc = altijd een geheel getal (tijden in duizendsten van een seconde, afstanden in meter).
   - min/max: wat daarbuiten ligt, telt niet. verdacht: vanaf hier (of daaronder, bij laag) kijkt de eigenaar het na.
   - dagMax (alleen bij som): zoveel telt hoogstens per dag (een zelf gemelde score kan niemand nakijken).
   - bewijs: "spook" (Zap Rally: je rit als spoor), "schaak" of "voetbal" (uitslagen ondertekend door allebei), "" = zelf gemeld.
   - p: "dag" = de eigenaar kiest een eiland (Rit #), "baan" = een baan (0-4), "" = niets te kiezen.
   woordA + woordB: de naam van een toernooi komt ALTIJD uit deze stukjes (geen vrije tekst), bv. "Gouden Bliksembeker". */
window.ZAPTOR_TOERNOOI_UITDAGINGEN = {
	"woordA": ["Gouden", "Zilveren", "Snelle", "Grote", "Kleine", "Wilde", "Vrolijke", "Dappere", "Sterke", "Slimme", "Supersnelle", "Glimmende", "Zonnige", "Winterse", "Stormachtige", "Koele"],
	"woordB": ["Bliksembeker", "Zaterdagstrijd", "Ziggybeker", "Sterrenrace", "Kampioenendag", "Turbotoernooi", "Giraffenbeker", "Weekendcup", "Vuurproef", "Supertoernooi", "Racefeest", "Spelletjesdag", "Topstrijd", "Lentecup", "Wintercup", "Zomercup", "Kerstbeker"],
	"uitdagingen": {
	"rit_dag": { "spel": "ziggyrit", "naam": "Snelste rit", "uitleg": "Rij zo snel mogelijk van START naar FINISH op het toernooi-eiland. Je beste rit telt.", "eenheid": "tijd", "laag": 1, "soort": "beste", "p": "dag", "min": 30000, "max": 900000, "verdacht": 45000, "bewijs": "spook" },
	"kart_baan": { "spel": "zapkart", "naam": "Snelste race", "uitleg": "Rij een race op het toernooicircuit tegen de robots. Je snelste tijd telt.", "eenheid": "tijd", "laag": 1, "soort": "beste", "p": "baan", "min": 20000, "max": 600000, "verdacht": 35000, "bewijs": "" },
	"kart_beker": { "spel": "zapkart", "naam": "Snelste beker", "uitleg": "Rij een hele beker. De tijd van alle races samen telt.", "eenheid": "tijd", "laag": 1, "soort": "beste", "p": "", "min": 60000, "max": 3000000, "verdacht": 150000, "bewijs": "" },
	"voetbal_robot": { "spel": "voetbal", "naam": "Zeges tegen Robo Ziggy", "uitleg": "Win zoveel mogelijk matchen tegen Robo Ziggy. Elke zege telt.", "eenheid": "zeges", "laag": 0, "soort": "som", "p": "", "min": 1, "max": 400, "verdacht": 60, "dagMax": 30, "bewijs": "" },
	"voetbal_online": { "spel": "voetbal", "naam": "Zeges in ranglijstmatchen", "uitleg": "Win ranglijstmatchen tegen echte spelers. Tegen dezelfde speler tellen er hoogstens 3.", "eenheid": "zeges", "laag": 0, "soort": "som", "p": "", "min": 1, "max": 60, "verdacht": 30, "dagMax": 20, "bewijs": "voetbal" },
	"loper_afstand": { "spel": "rungame", "naam": "Verste run", "uitleg": "Ren zo ver mogelijk in één run. Je verste run telt.", "eenheid": "meter", "laag": 0, "soort": "beste", "p": "", "min": 1, "max": 200000, "verdacht": 20000, "bewijs": "" },
	"schaak_online": { "spel": "ziggyschaak", "naam": "Gewonnen online partijen", "uitleg": "Win online partijen die meetellen voor je Ziggy-punten. Tegen dezelfde speler tellen er hoogstens 3.", "eenheid": "zeges", "laag": 0, "soort": "som", "p": "", "min": 1, "max": 60, "verdacht": 30, "dagMax": 20, "bewijs": "schaak" },
	"schaak_puzzel": { "spel": "ziggyschaak", "naam": "Opgeloste puzzels", "uitleg": "Los zoveel mogelijk schaakpuzzels op. Elke opgeloste puzzel telt.", "eenheid": "puzzels", "laag": 0, "soort": "som", "p": "", "min": 1, "max": 1000, "verdacht": 120, "dagMax": 60, "bewijs": "" },
	"jump_sprint": { "spel": "zapjump", "naam": "Hoogste sprintscore", "uitleg": "Speel de sprint. Je hoogste score telt.", "eenheid": "punten", "laag": 0, "soort": "beste", "p": "", "min": 1, "max": 1000000, "verdacht": 50000, "bewijs": "" },
	"kerst_voetbal": { "spel": "voetbal", "naam": "Kerstzeges", "uitleg": "Kersttoernooi: win ranglijstmatchen tegen echte spelers. Tegen dezelfde speler tellen er hoogstens 3.", "eenheid": "zeges", "laag": 0, "soort": "som", "p": "", "min": 1, "max": 60, "verdacht": 30, "dagMax": 20, "bewijs": "voetbal" },
	"kerst_schaak": { "spel": "ziggyschaak", "naam": "Kerstpartijen", "uitleg": "Kersttoernooi: win online partijen die meetellen voor je Ziggy-punten. Tegen dezelfde speler tellen er hoogstens 3.", "eenheid": "zeges", "laag": 0, "soort": "som", "p": "", "min": 1, "max": 60, "verdacht": 30, "dagMax": 20, "bewijs": "schaak" }
	}
};
