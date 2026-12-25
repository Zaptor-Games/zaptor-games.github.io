/* Zaptor Games: de opdrachten van een evenement, per thema en per game. Gebruikt door evenement.js, winterweken.js en zaptorlevel.js.
   - Zaptor Winterweken (thema "kerst"): elke dag 3 DAGopdrachten (elk in een andere game) en elke week 5 WEEKopdrachten, zie
     dag_opdrachten / week_opdrachten in tools/evenement/evenement.gd. winterweken.js rekent precies hetzelfde.
   - Zaptor-taken (thema "altijd", buiten een evenement met opdrachten): elke dag ELKE game één dagopdracht (nr (dag + plek) % 3)
     en elke week elke game één weekopdracht (nr (week + plek) % 2). Beloning in Zaptor-punten (ZP) voor het Zaptor-level;
     zaptorlevel.js rekent precies hetzelfde. Zelfde teksten als "kerst", behalve Zombiewoud week nr 1 (geen Kerstnacht).
   - Per game: "dag" = 3 opdrachten (nr 0, 1, 2: klein, 1-3 potjes), "week" = 2 opdrachten (nr 0, 1: groter).
   - Een opdracht: { "tekst": "Scoor 3 goals" }. De game toont DEZELFDE tekst zelf. De beloning staat vast:
     dagopdracht +40, weekopdracht +150 (sneeuwkristallen of ZP; OPDR_DAG / OPDR_WEEK in evenement.gd).
   - Een lege tekst: de site toont dan "Speel <game>" (de echte opdracht staat in de game).
   Ids van de games: voetbal, race, zombiewoud, rit, springen, schaak, loper, kasteel, ruimte. */
window.ZAPTOR_EV_OPDRACHTEN = {
	"kerst": {
		"voetbal": {
			"dag": [{ "tekst": "Speel een match" }, { "tekst": "Scoor 3 goals (in 1 of meer matchen)" }, { "tekst": "Win een match" }],
			"week": [{ "tekst": "Speel 6 matchen" }, { "tekst": "Win 4 matchen" }]
		},
		"race": {
			"dag": [{ "tekst": "Rij 2 races tegen de computer" }, { "tekst": "Raap 15 munten op tijdens het racen" }, { "tekst": "Eindig in de top 3 van een race" }],
			"week": [{ "tekst": "Rij 8 races tegen de computer" }, { "tekst": "Win 3 races tegen de computer" }]
		},
		"zombiewoud": {
			"dag": [{ "tekst": "Versla 60 zombies" }, { "tekst": "Haal golf 3 in een potje" }, { "tekst": "Speel 2 potjes" }],
			"week": [{ "tekst": "Versla 500 zombies" }, { "tekst": "Speel 5 potjes op Kerstnacht" }]
		},
		"rit": {
			"dag": [{ "tekst": "Rij een rit tot aan de finish" }, { "tekst": "Haal een medaille (brons of beter)" }, { "tekst": "Spring 6 keer met je auto" }],
			"week": [{ "tekst": "Rij 6 ritten tot aan de finish" }, { "tekst": "Haal 3 keer goud of beter" }]
		},
		"springen": {
			"dag": [{ "tekst": "Haal een level (met of zonder sterren)" }, { "tekst": "Raap 30 munten op in de levels" }, { "tekst": "Haal 300 punten in Ziggy Zoef" }],
			"week": [{ "tekst": "Haal 6 levels" }, { "tekst": "Raap 150 munten op in de levels" }]
		},
		"schaak": {
			"dag": [{ "tekst": "Los een puzzel op zonder tip" }, { "tekst": "Speel een hele partij (Robo Ziggy of online)" }, { "tekst": "Win van Robo Ziggy (elk niveau telt)" }],
			"week": [{ "tekst": "Los 5 puzzels op zonder tip" }, { "tekst": "Win 3 keer van Robo Ziggy" }]
		},
		"loper": {
			"dag": [{ "tekst": "Ren 3 keer" }, { "tekst": "Raap 100 munten op tijdens het rennen" }, { "tekst": "Ren 500 meter in één run" }],
			"week": [{ "tekst": "Ren 10 keer" }, { "tekst": "Ren 4000 meter (alle runs samen)" }]
		},
		"kasteel": {
			"dag": [{ "tekst": "Win een kaart (elke moeilijkheid telt)" }, { "tekst": "Bouw 6 torens" }, { "tekst": "Haal golf 5 op een kaart" }],
			"week": [{ "tekst": "Win 4 kaarten" }, { "tekst": "Bouw 30 torens" }]
		},
		"ruimte": {
			"dag": [{ "tekst": "Schiet 40 vijanden neer" }, { "tekst": "Haal een level (met of zonder sterren)" }, { "tekst": "Vang 3 power-ups" }],
			"week": [{ "tekst": "Schiet 300 vijanden neer" }, { "tekst": "Haal 5 levels" }]
		}
	},
	"altijd": {
		"voetbal": {
			"dag": [{ "tekst": "Speel een match" }, { "tekst": "Scoor 3 goals (in 1 of meer matchen)" }, { "tekst": "Win een match" }],
			"week": [{ "tekst": "Speel 6 matchen" }, { "tekst": "Win 4 matchen" }]
		},
		"race": {
			"dag": [{ "tekst": "Rij 2 races tegen de computer" }, { "tekst": "Raap 15 munten op tijdens het racen" }, { "tekst": "Eindig in de top 3 van een race" }],
			"week": [{ "tekst": "Rij 8 races tegen de computer" }, { "tekst": "Win 3 races tegen de computer" }]
		},
		"zombiewoud": {
			"dag": [{ "tekst": "Versla 60 zombies" }, { "tekst": "Haal golf 3 in een potje" }, { "tekst": "Speel 2 potjes" }],
			"week": [{ "tekst": "Versla 500 zombies" }, { "tekst": "Speel 5 potjes" }]
		},
		"rit": {
			"dag": [{ "tekst": "Rij een rit tot aan de finish" }, { "tekst": "Haal een medaille (brons of beter)" }, { "tekst": "Spring 6 keer met je auto" }],
			"week": [{ "tekst": "Rij 6 ritten tot aan de finish" }, { "tekst": "Haal 3 keer goud of beter" }]
		},
		"springen": {
			"dag": [{ "tekst": "Haal een level (met of zonder sterren)" }, { "tekst": "Raap 30 munten op in de levels" }, { "tekst": "Haal 300 punten in Ziggy Zoef" }],
			"week": [{ "tekst": "Haal 6 levels" }, { "tekst": "Raap 150 munten op in de levels" }]
		},
		"schaak": {
			"dag": [{ "tekst": "Los een puzzel op zonder tip" }, { "tekst": "Speel een hele partij (Robo Ziggy of online)" }, { "tekst": "Win van Robo Ziggy (elk niveau telt)" }],
			"week": [{ "tekst": "Los 5 puzzels op zonder tip" }, { "tekst": "Win 3 keer van Robo Ziggy" }]
		},
		"loper": {
			"dag": [{ "tekst": "Ren 3 keer" }, { "tekst": "Raap 100 munten op tijdens het rennen" }, { "tekst": "Ren 500 meter in één run" }],
			"week": [{ "tekst": "Ren 10 keer" }, { "tekst": "Ren 4000 meter (alle runs samen)" }]
		},
		"kasteel": {
			"dag": [{ "tekst": "Win een kaart (elke moeilijkheid telt)" }, { "tekst": "Bouw 6 torens" }, { "tekst": "Haal golf 5 op een kaart" }],
			"week": [{ "tekst": "Win 4 kaarten" }, { "tekst": "Bouw 30 torens" }]
		},
		"ruimte": {
			"dag": [{ "tekst": "Schiet 40 vijanden neer" }, { "tekst": "Haal een level (met of zonder sterren)" }, { "tekst": "Vang 3 power-ups" }],
			"week": [{ "tekst": "Schiet 300 vijanden neer" }, { "tekst": "Haal 5 levels" }]
		}
	}
};
