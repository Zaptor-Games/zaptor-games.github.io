/* Zaptor Games: alle games op één plek.
   Een nieuwe game toevoegen? Zet hem hieronder in de lijst: de startpagina en de speelpagina doen de rest.
   nieuw: true = bordje NIEUW · update: "SEIZOEN 1" = bordje UPDATE (een grote update van een game die er al was; haal het later gewoon weg).
   Wat je speelt en je favorieten worden alleen in je eigen browser bewaard (localStorage), nooit bij ons. */
window.ZAPTOR = (function () {
	var GAMES = [
		{ id: "voetbal", naam: "The Football Game", map: "voetbal", info: "voetbal.html", cat: "sport", kleur: "#c6ff3d", update: "SEIZOEN 1",
		  beeld: "beelden/gg_goal.jpg", icoon: "beelden/gg_icoon.png", banner: "beelden/gg_dakstadion.jpg",
		  kort: "Grote update: Seizoen 1! 150 spelers om te verzamelen, 10 divisies en een gratis seizoenspad.",
		  lang: "3D-voetbal: 4 tegen 4 op een groot veld. Nieuw in Seizoen 1: verzamel 150 eigen spelers (Gewoon, Zeldzaam, Episch en Legende) en train ze tot 99, klim op de Zaptor-ladder van Divisie 10 naar de Topdivisie, kies je opstelling, zoek spelers die goed samenpassen voor Teamgeest en gebruik de Trucjes-knop. Elke week een event, elke dag 3 opdrachten, een gratis seizoenspad en een online ranglijst met je vrienden, groep en klas. En natuurlijk nog altijd de Wereldbeker, de Kampioenenliga, kaarten, zelf keeper en met z'n tweeën op één toetsenbord.",
		  toetsen: "WASD lopen · Shift sprinten · Spatie schieten (lang = superschot) · E passen · F tackelen · C keeper · Ook met een controller (PlayStation, Xbox, ...)", tags: ["3D", "2 spelers", "competitie", "strafschoppen", "update", "seizoen", "spelers verzamelen", "online"] },
		{ id: "zombiewoud", naam: "Zombiewoud", map: "spel", info: "zombiewoud.html", cat: "actie", kleur: "#ff8d2a",
		  beeld: "beelden/spel.jpg", icoon: "beelden/icoon.png", banner: "beelden/zw_boerderij.jpg",
		  kort: "Overleef golven zombies in 11 mappen. Hoe lang hou jij het vol?",
		  lang: "Schiet je een weg door golven zombies in het bos, de stad, de sneeuw, het kerkhof, de woestijn en het ziekenhuis. Kies upgrades, speel helden en wapens vrij, of speel samen met z'n tweeën.",
		  toetsen: "WASD lopen · muis richten en schieten · R herladen · 1-9 wapens · Ook met een controller (PlayStation, Xbox, ...)", tags: ["2 spelers"] },
		{ id: "ziggyrit", naam: "Zap Rally", map: "rit", info: "rit.html", cat: "racen", kleur: "#1fa0ff", update: "ZAP RALLY",
		  beeld: "beelden/rit_spel.jpg", icoon: "beelden/rit_icoon.png", banner: "beelden/rit_bocht.jpg",
		  kort: "Grote update: Ziggy Rit wordt Zap Rally! Echte rallyauto's, crashes en elke dag een nieuw eiland.",
		  lang: "Elke dag een nieuw eiland in een andere wereld: van de woestijn en de sneeuwbergen tot het vulkaaneiland en Snoepland. Rij met een echte rallyauto over asfalt, grind, zand, sneeuw en modder en kies zelf je weg van de start naar de finish. Drift voor turbo, maak salto's en schroeven in de lucht en pas op: wie te hard tegen een rots knalt, crasht en verliest stukken. Rij door regen, sneeuw of zand, of 's nachts met je koplampen aan. In het Stuntpark wachten loopings en 5 uitdagingen met sterren, in de Speeltuin verborgen munten en geheime plekjes. Iedereen start met de Skarn B. Race tegen drie robots voor brons, zilver, goud of de Kroon, spaar voor de Basalt X4, de Strata GT of de Cinder R, kies je kleur in de garage, of race online met tot 6 spelers.",
		  toetsen: "Pijltjes, WASD of ZQSD rijden · S remmen · Spatie springen of truc · Shift driften · T terug · R opnieuw · Ook met een controller (PlayStation, Xbox, ...)", tags: ["3D", "update", "racen", "rally", "elke dag", "online", "stunts", "weer"] },
		{ id: "ziggyschaak", naam: "Ziggy Schaak", map: "schaak", info: "schaak.html", cat: "strategie", kleur: "#ffc93c", nieuw: true,
		  beeld: "beelden/schaak_spel.jpg", icoon: "beelden/schaak_icoon.png", banner: "beelden/schaak_giraf.jpg",
		  kort: "Schaak tegen Robo Ziggy of online. Elke dag een nieuwe puzzel!",
		  lang: "Leer schaken met Ziggy: speel tegen Robo Ziggy (8 niveaus), los elke dag de dagpuzzel op, volg de lesjes en verdien Ziggy-punten (Elo) online, zonder chat. Spaar munten voor 7 sets stukken, zoals de giraffenset, en 8 borden.",
		  toetsen: "Muis of vinger: klik een stuk en dan waar het heen moet (slepen mag ook) · Backspace zet terug · Esc pauze · Ook met een controller (PlayStation, Xbox, ...)", tags: ["2D", "nieuw", "schaak", "strategie", "elke dag", "online"] },
		{ id: "kasteelwacht", naam: "Kasteelwacht", map: "kasteel", info: "kasteel.html", cat: "strategie", kleur: "#ffc93c", nieuw: true,
		  beeld: "beelden/kasteel_spel.jpg", icoon: "beelden/kasteel_icoon.png", banner: "beelden/kasteel_bliksem.jpg",
		  kort: "Bouw bliksem- en vuurtorens en verdedig het kasteel van Ziggy tegen een draak en de Moerastrol!",
		  lang: "Torenverdediging: bouw 6 soorten torens (nieuw: Bliksemtoren en Drakenkop) op 8 kaarten, hou rotsgieren, schilddragers, draak Vurion en de Moerastrol buiten de poort, speel de Eindeloze belegering, maak je torens sterker in de smidse of verdedig samen met een vriend.",
		  toetsen: "Klik op een plek: toren bouwen · klik op een toren: verbeteren · 1-6 torens · Spatie volgende golf · Ook met een controller (PlayStation, Xbox, ...)", tags: ["2D", "nieuw", "torens", "strategie", "kasteel", "online"] },
		{ id: "sterrenjacht", naam: "Sterrenjacht", map: "ruimte", info: "ruimte.html", cat: "arcade", kleur: "#8a5cff", nieuw: true,
		  beeld: "beelden/ruimte_spel.jpg", icoon: "beelden/ruimte_icoon.png", banner: "beelden/ruimte_baas5.jpg",
		  kort: "Vlieg met Ziggy door 5 sectoren, ontwijk zwaartekolken en overleef zo lang je kan!",
		  lang: "Ruimte-arcade: vlieg met Ziggy door 5 sectoren en 20 levels vol ruimtewezens, versla 5 eindbazen (nieuw: de Sterrenkwal), speel de Overleef-modus, koop schepen zoals de Nova en de Straal in de hangar of speel samen met een vriend.",
		  toetsen: "Pijltjes, WASD of muis vliegen · schieten gaat vanzelf · Spatie Zap-bom · Ook met een controller (PlayStation, Xbox, ...)", tags: ["2D", "nieuw", "ruimte", "schieten", "online"] },
		{ id: "zapkart", naam: "Zap Racing", map: "race", info: "race.html", cat: "racen", kleur: "#ff3b30", update: "ZAP RACING",
		  beeld: "beelden/race_spel.jpg", icoon: "beelden/race_icoon.png", banner: "beelden/race_ostrand.jpg",
		  kort: "Grote update: Zap Kart wordt Zap Racing! Echte raceauto's, crashes en 8 lange circuits.",
		  lang: "Race met echte raceauto's tegen 5 robots over 8 lange circuits: Velmora Night Circuit, Monte Arduin, Kaldera Canyon, Port Ostrand, Costa Solera, Selva Tarani, Valdoro Heuvels en Ignara Vulkaan. Rem op tijd voor de bocht, drift voor een turbo en pas op: wie te hard in de muur knalt, crasht en verliest stukken. Iedereen start met de Ravel T. Spaar voor de Ardent S, de Meridian GT of de Talus R, kies je kleur en upgrades in de garage, win de Bliksembeker, de Stormbeker en de Vuurbeker, klim in het kampioenschap van klasse Brons tot Zaptor, en race online met tot 6 spelers.",
		  toetsen: "Pijltjes of WASD gas, remmen en sturen · Spatie of Shift driften (loslaten = turbo) · C achterom kijken · Esc pauze · Ook met een controller (PlayStation, Xbox, ...)", tags: ["3D", "update", "racen", "auto's", "circuits", "online"] },
		{ id: "zapjump", naam: "Zap Jump", map: "springen", info: "springen.html", cat: "avontuur", kleur: "#4fb3ff",
		  beeld: "beelden/springen_spel.jpg", icoon: "beelden/springen_icoon.png", banner: "beelden/springen_wereld4.jpg",
		  kort: "Spring door 4 werelden of ren zo ver je kan in Ziggy Zoef!",
		  lang: "Spring met Ziggy door de savanne, de jungle, de wolken en de vulkaan: 16 levels, 4 eindbazen en 3 sterren per level. Nieuw: Ziggy Zoef, een eindeloze renmodus die steeds sneller gaat, met elke dag een nieuwe Zoef van de dag. Race online tegen een vriend, nu ook in de Vulkaan.",
		  toetsen: "Pijltjes of WASD lopen · Spatie springen (langer = hoger) · Pijl omlaag bukken · Ook met een controller (PlayStation, Xbox, ...)", tags: ["2D", "renmodus"] },
		{ id: "rungame", naam: "The Run Game", map: "loper", info: "loper.html", cat: "rennen", kleur: "#ffc93c",
		  beeld: "beelden/loper_spel.jpg", icoon: "beelden/loper_icoon.png", banner: "beelden/loper_sprong.jpg",
		  kort: "Ziggy rent en rent. Spring hoog, glij en pak alle munten!",
		  lang: "Ren met Ziggy over 3 sporen, van de savanne naar de stad en de nacht. Hou springen vast om hoger te springen, hou glijden vast om te blijven glijden, pak power-ups en verbeter je record. Hoe verder, hoe sneller!",
		  toetsen: "Pijltjes of WASD: opzij, springen en glijden · Spatie springen (vasthouden = hoger) · Ook met een controller (PlayStation, Xbox, ...)", tags: ["3D"] }
	];
	var CATEGORIEEN = [
		{ id: "alles", naam: "Alle games", ic: "🎮" },
		{ id: "favoriet", naam: "Favorieten", ic: "❤️" },
		{ id: "actie", naam: "Actie", ic: "🧟" },
		{ id: "sport", naam: "Sport", ic: "⚽" },
		{ id: "racen", naam: "Racen", ic: "🏎️" },
		{ id: "avontuur", naam: "Avontuur", ic: "🦒" },
		{ id: "rennen", naam: "Rennen", ic: "🏃" },
		{ id: "arcade", naam: "Arcade", ic: "🚀" },
		{ id: "strategie", naam: "Strategie", ic: "🏰" }
	];

	function lees(sleutel, standaard) {
		try { var v = JSON.parse(localStorage.getItem(sleutel)); return v == null ? standaard : v; } catch (e) { return standaard; }
	}
	function schrijf(sleutel, waarde) {
		try { localStorage.setItem(sleutel, JSON.stringify(waarde)); } catch (e) {}
	}

	function dagNr(erbij) { var n = new Date(); n = new Date(n.getFullYear(), n.getMonth(), n.getDate() + erbij); return n.getFullYear() + "-" + (n.getMonth() + 1) + "-" + n.getDate(); }
	function dagStand() { var d = lees("zaptor_dagen", {}); return { laatst: String(d.laatst || ""), reeks: +d.reeks || 0, beste: +d.beste || 0 }; }

	return {
		games: GAMES,
		categorieen: CATEGORIEEN,
		game: function (id) { for (var i = 0; i < GAMES.length; i++) if (GAMES[i].id === id) return GAMES[i]; return null; },
		// laatst gespeeld (nieuwste eerst)
		recent: function () { return lees("zaptor_recent", []).map(this.game).filter(Boolean); },
		gespeeld: function (id) {
			var r = lees("zaptor_recent", []).filter(function (x) { return x !== id; });
			r.unshift(id);
			schrijf("zaptor_recent", r.slice(0, 8));
			var t = lees("zaptor_keer", {});
			t[id] = (t[id] || 0) + 1;
			schrijf("zaptor_keer", t);
			var d = dagStand(), nu = dagNr(0);
			if (d.laatst !== nu) {
				d.reeks = d.laatst === dagNr(-1) ? d.reeks + 1 : 1;
				d.laatst = nu;
				d.beste = Math.max(d.beste, d.reeks);
				schrijf("zaptor_dagen", d);
			}
		},
		// hoeveel dagen na elkaar gespeeld (reeks = nu, beste = de langste ooit)
		dagen: function () { var d = dagStand(); return { reeks: d.laatst === dagNr(0) || d.laatst === dagNr(-1) ? d.reeks : 0, beste: d.beste }; },
		keer: function (id) { return lees("zaptor_keer", {})[id] || 0; },
		favoriet: function (id) { return lees("zaptor_fav", []).indexOf(id) >= 0; },
		wisselFavoriet: function (id) {
			var f = lees("zaptor_fav", []);
			var i = f.indexOf(id);
			if (i >= 0) f.splice(i, 1); else f.push(id);
			schrijf("zaptor_fav", f);
			return i < 0;
		},
		// op een gsm spelen we het spel op een eigen pagina (heel het scherm)
		isGsm: function () { return window.matchMedia("(pointer: coarse)").matches && Math.min(window.innerWidth, window.innerHeight) < 600; },
		speelLink: function (g) { return "speel.html?game=" + g.id; }
	};
})();
