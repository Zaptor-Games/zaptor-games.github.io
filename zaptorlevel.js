/* Zaptor Games: Zaptor-taken en Zaptor-level op de site (zaptorlevel.html + het kaartje op profiel.html).
   - Buiten een evenement met opdrachten lopen de dag- en weekopdrachten ALTIJD, in elke game ("altijd"-modus). Ze geven
     Zaptor-punten (ZP). Precies zoals het deel ZAPTOR-TAKEN EN ZAPTOR-LEVEL van tools/evenement/evenement.gd:
       localStorage "zaptor_taken" = {"ev": "altijd", "k": <alle ZP ooit>, "d": {"<dag>": {"k": <uit spelen>, "g": [games]}},
                                      "o": {"d<dag>_<game>_<nr>": 1, "w<week>_<game>_<nr>": 1}, "lv": {"<level>": 1}}
       (k, d, o schrijven de games; "lv" = opgehaalde levelbeloningen, schrijft alleen deze site. k/d/o nooit wissen.)
     Dag 0 = maandag 5 januari 1970 (ALTIJD.van), een nieuwe dag om middernacht (lokale klok), een week begint op maandag.
     Elke game i (plek in VOLGORDE) heeft vandaag dagopdracht nr (dag + i) % 3 en deze week weekopdracht nr (week + i) % 2.
     +40 ZP per dagopdracht, +150 per weekopdracht, hoogstens 200 per dag uit gewoon spelen (10-30 per potje).
   - Tijdens een evenement met opdrachten (Winterweken) staan de opdrachten in zaptor_winter (winterweken.js); de kristallen
     tellen dan ook als ZP (de games tellen ze bij zaptor_taken.k).
   - Level: start op 1, van level l naar l + 1 kost 100 + 20*l ZP, hoogstens level 99. Rang (alleen een naam en kleur).
   - Zaptor-pad: level 2 t.e.m. 50, elke beloning staat vooraf vast (munten in een game). Ophalen gaat zoals codes via
     "zaptor_cadeau" ({id: "level-<n>", s, m, f: ""}); de game haalt ze op in zijn menu. Alles gratis, geen dozen, geen geluk.
   - Er gaat niets naar buiten. De pagina tekent alleen waar <div id="zl"> staat; <a id="zl-mini"> (profiel.html) krijgt een klein kaartje. */
(function () {
	"use strict";
	if (window.ZAPTOR_LEVEL) return;
	const T = "zaptor_taken", CADEAU = "zaptor_cadeau", DAG = 86400000;
	const DAG_MAX = 200, OPDR_DAG = 40, OPDR_WEEK = 150, LEVEL_MAX = 99, PAD_TOT = 50;
	const ALTIJD = { id: "altijd", thema: "altijd", naam: "Zaptor-taken", van: 388800000, tot: 9e15, games: [], opdr: true, altijd: true };
	const VOLGORDE = ["voetbal", "race", "zombiewoud", "rit", "springen", "schaak", "loper", "kasteel", "ruimte"];
	const SITE = { voetbal: "voetbal", race: "zapkart", zombiewoud: "zombiewoud", rit: "ziggyrit", springen: "zapjump", schaak: "ziggyschaak", loper: "rungame", kasteel: "kasteelwacht", ruimte: "sterrenjacht" };
	const NAAM = { voetbal: "The Football Game", race: "Zap Racing", zombiewoud: "Zombiewoud", rit: "Zap Rally", springen: "Zap Jump", schaak: "Ziggy Schaak", loper: "The Run Game", kasteel: "Kasteelwacht", ruimte: "Sterrenjacht" };
	// munten per game (zoals winterweken.js); Kasteelwacht geeft zijn eigen kristallen
	const BASIS = { voetbal: 300, race: 150, zombiewoud: 400, rit: 150, springen: 60, schaak: 150, loper: 250, kasteel: 10, ruimte: 200 };
	// rangen: alleen een naam en een kleur, vanzelf (niets op te halen)
	const RANGEN = [{ van: 1, naam: "Brons", kleur: "#d4925e" }, { van: 10, naam: "Zilver", kleur: "#c5cedb" }, { van: 20, naam: "Goud", kleur: "#f2c14e" },
		{ van: 30, naam: "Diamant", kleur: "#7fe3ff" }, { van: 40, naam: "Zaptor", kleur: "#b08cff" }];

	// ---------------------------------------------------------------- rekenen (zoals evenement.gd)
	const E = function () { return window.ZAPTOR_EVENEMENT; };
	// het evenement met opdrachten dat nu loopt (dan staan de opdrachten op de Winterweken-pagina), of null
	function evOpdr() { const d = E() && E().lees ? E().lees() : null; return d && d.opdr ? d : null; }
	// dagen sinds dag 0 (lokale middernacht), zoals dag_nummer in evenement.gd en dag() in evenement.js
	function dag(nu) {
		if (nu === undefined) nu = Date.now();
		if (E() && E().dag) return E().dag(ALTIJD, nu);
		const bias = -new Date(nu).getTimezoneOffset() * 60000;
		return Math.floor((nu + bias) / DAG) - Math.floor((ALTIJD.van + bias) / DAG);
	}
	function week(nu) { return Math.floor(dag(nu) / 7); }
	function dagOpdr(nu) { const dg = dag(nu); return dg < 0 ? [] : VOLGORDE.map(function (g, i) { return { game: g, nr: (dg + i) % 3 }; }); }
	function weekOpdr(nu) { const wk = week(nu); return wk < 0 ? [] : VOLGORDE.map(function (g, i) { return { game: g, nr: (wk + i) % 2 }; }); }
	function getal(x) { return typeof x === "number" && isFinite(x) ? x : 0; }
	function lees() {
		let w = null;
		try { w = JSON.parse(localStorage.getItem(T) || "null"); } catch (e) { w = null; }
		if (!w || typeof w !== "object" || Array.isArray(w)) w = {};
		if (String(w.ev === undefined ? "" : w.ev) !== "altijd") w = { ev: "altijd", k: 0, d: {}, o: {} };
		["d", "o", "lv"].forEach(function (s) { if (!w[s] || typeof w[s] !== "object" || Array.isArray(w[s])) w[s] = {}; });
		w.k = Math.max(0, getal(w.k));
		return w;
	}
	function schrijf(w) { try { localStorage.setItem(T, JSON.stringify(w)); return true; } catch (e) { return false; } }
	function stap(l) { return 100 + 20 * l; }
	// ZP die je in totaal nodig hebt voor level n
	function totaalVoor(n) { return 100 * (n - 1) + 10 * (n - 1) * n; }
	function rang(l) { let r = RANGEN[0]; RANGEN.forEach(function (x) { if (l >= x.van) r = x; }); return r; }
	// {level, in: ZP in dit level, nodig: ZP voor het volgende level, rang: {naam, kleur}, k}
	function info(k) {
		if (k === undefined) k = lees().k;
		k = Math.max(0, Math.floor(getal(k)));
		let l = 1, rest = k;
		while (l < LEVEL_MAX && rest >= stap(l)) { rest -= stap(l); l++; }
		return { level: l, in: rest, nodig: stap(l), rang: rang(l), k: k, max: l >= LEVEL_MAX };
	}
	function vandaag(w, nu) { const x = w.d[String(dag(nu))]; return x && typeof x === "object" ? Math.min(DAG_MAX, getal(x.k)) : 0; }
	function opdrAf(w, soort, o, nu) { return !!w.o[soort === "dag" ? "d" + dag(nu) + "_" + o.game + "_" + o.nr : "w" + week(nu) + "_" + o.game + "_" + o.nr]; }
	function tekst(soort, o) {
		const l = ((((window.ZAPTOR_EV_OPDRACHTEN || {}).altijd || {})[o.game] || {})[soort]);
		const t = Array.isArray(l) && l[o.nr] && typeof l[o.nr].tekst === "string" ? l[o.nr].tekst.trim() : "";
		return t || "Speel " + NAAM[o.game];
	}
	// de vaste beloning van level n (2 t.e.m. 50): munten in een game
	function beloning(n) {
		if (!(n >= 2 && n <= PAD_TOT && Math.floor(n) === n)) return null;
		const g = VOLGORDE[(n - 2) % VOLGORDE.length];
		return { n: n, game: g, m: BASIS[g] * (1 + Math.floor((n - 2) / VOLGORDE.length)) };
	}
	function geef(cad) {
		let l = [];
		try { l = JSON.parse(localStorage.getItem(CADEAU) || "[]"); } catch (e) { l = []; }
		if (!Array.isArray(l)) l = [];
		l.push(cad);
		try { localStorage.setItem(CADEAU, JSON.stringify(l)); return true; } catch (e) { return false; }
	}
	// de beloning van level n ophalen (één keer). Geeft een foutzin of ""
	function haal(n) {
		const b = beloning(n); if (!b) return "Die beloning bestaat niet.";
		const w = lees();
		if (w.lv[String(n)]) return "Die heb je al.";
		if (info(w.k).level < n) return "Je level is nog te laag.";
		w.lv[String(n)] = 1;
		if (!schrijf(w)) return "Dat lukte niet.";
		if (!geef({ id: "level-" + n, s: SITE[b.game], m: b.m, f: "" })) { delete w.lv[String(n)]; schrijf(w); return "Dat lukte niet."; }
		return "";
	}

	// ---------------------------------------------------------------- tekenen
	const IC = {
		ster: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.9z"/>',
		vink: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
		slot: '<rect x="5" y="10.5" width="14" height="10" rx="1.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
		munt: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v9M9.5 10a2.5 2 0 0 1 5 0"/>',
		speel: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none"/>',
		schild: '<path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/>',
		pijl: '<path d="M5 12h14"/><path d="M13 6l6 6-6 6"/>'
	};
	function ic(n, kl) { return '<svg class="z-ic' + (kl ? " " + kl : "") + '" viewBox="0 0 24 24" aria-hidden="true">' + IC[n] + "</svg>"; }
	function el(tag, kl, t) { const e = document.createElement(tag); if (kl) e.className = kl; if (t !== undefined) e.textContent = t; return e; }
	function getalT(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "."); }
	function lokTest() { return E() && E().testQuery ? E().testQuery() : ""; }
	function munt(g) { const c = (window.ZAPTOR_CADEAUS || {})[SITE[g]]; return c && c.munt ? c.munt : "munten"; }
	function belT(b) { return getalT(b.m) + " " + munt(b.game); }
	function kopje(t, sub) { const k = el("div", "z-kop"); k.appendChild(el("h2", "", t)); k.appendChild(el("small", "", sub)); return k; }
	function balk(deel, kl) { const b = el("div", "zl-balk" + (kl ? " " + kl : "")), i = el("i"); i.style.width = Math.max(0, Math.min(100, deel * 100)).toFixed(1) + "%"; b.appendChild(i); return b; }
	function rangTag(r) { const t = el("span", "zl-rang"); t.style.setProperty("--zl-r", r.kleur); t.innerHTML = ic("schild"); t.appendChild(document.createTextNode(r.naam)); return t; }

	// het kleine kaartje (profiel.html: <a id="zl-mini">); de stijl zet dit bestand zelf
	const CSS_MINI = [
		"#zl-mini{display:flex;align-items:center;gap:12px;margin-top:16px;padding:12px 14px;border-radius:var(--z-hoek,8px);background:var(--z-vlak2,#1c2030);border:1px solid var(--z-rand,#232a3b);text-decoration:none;text-align:left;color:var(--z-zacht,#aab2c5);min-width:0;transition:border-color .15s}",
		"#zl-mini:hover{border-color:var(--z-rand2,#2c3448)}",
		"#zl-mini .zl-mn{flex:none;display:grid;place-items:center;width:44px;height:44px;border-radius:50%;border:2px solid var(--zl-r,#d4925e);color:var(--z-tekst,#fff);font-size:18px;font-weight:800;font-variant-numeric:tabular-nums}",
		"#zl-mini .zl-mt{flex:1;min-width:0;display:flex;flex-direction:column;gap:4px;font-size:13px}",
		"#zl-mini .zl-mt b{color:var(--z-tekst,#fff);font-size:14px;font-weight:700;overflow-wrap:anywhere}",
		"#zl-mini .zl-mt b span{color:var(--zl-r,#d4925e)}",
		"#zl-mini .zl-balk{height:5px;border-radius:3px;background:var(--z-vlak,#151925);overflow:hidden}#zl-mini .zl-balk i{display:block;height:100%;background:var(--zl-r,#d4925e);border-radius:3px}",
		"#zl-mini small{font-variant-numeric:tabular-nums}#zl-mini>.z-ic{flex:none;width:18px;height:18px;color:var(--z-stil,#6b748a)}"
	].join("\n");
	let stijl = null;
	function mini() {
		const a = document.getElementById("zl-mini");
		if (!a) return;
		if (!stijl) { stijl = document.createElement("style"); stijl.textContent = CSS_MINI; document.head.appendChild(stijl); }
		const i = info();
		a.href = "zaptorlevel.html" + (lokTest() ? "?" + lokTest() : "");
		a.style.setProperty("--zl-r", i.rang.kleur);
		a.setAttribute("aria-label", "Zaptor-level " + i.level + ", rang " + i.rang.naam + ". Naar je Zaptor-level");
		a.textContent = "";
		a.appendChild(el("span", "zl-mn", String(i.level)));
		const t = el("span", "zl-mt"), b = el("b", "", "Zaptor-level " + i.level + " · "); b.appendChild(el("span", "", i.rang.naam)); t.appendChild(b);
		t.appendChild(balk(i.max ? 1 : i.in / i.nodig));
		t.appendChild(el("small", "", i.max ? "Hoogste level!" : getalT(i.in) + " / " + getalT(i.nodig) + " ZP naar level " + (i.level + 1)));
		a.appendChild(t);
		a.insertAdjacentHTML("beforeend", ic("pijl"));
		a.hidden = false;
	}

	// ---------------------------------------------------------------- de pagina zaptorlevel.html (<div id="zl">)
	let melding = "", meldingT = 0;
	function pagina() {
		const vak = document.getElementById("zl");
		if (!vak) return;
		const oudY = window.scrollY, w = lees(), i = info(w.k), nu = Date.now(), ev = evOpdr();
		vak.textContent = "";
		// kop
		const kop = el("div", "zl-kop");
		const tag = el("span", "z-tag"); tag.innerHTML = ic("ster"); tag.appendChild(document.createTextNode("Altijd in elke game"));
		kop.appendChild(tag); kop.appendChild(el("h1", "", "Zaptor-level"));
		kop.appendChild(el("p", "", "Speel de games, haal opdrachten en verdien Zaptor-punten (ZP). Met ZP ga je een level hoger en haal je beloningen op het Zaptor-pad. Je ziet altijd vooraf wat je krijgt, en alles is gratis."));
		vak.appendChild(kop);
		if (melding && Date.now() - meldingT < 6000) { const m = el("p", "zl-melding z-blok", melding); m.setAttribute("role", "status"); vak.appendChild(m); }
		// grote kaart
		const kaart = el("div", "zl-kaart z-blok"); kaart.style.setProperty("--zl-r", i.rang.kleur);
		const links = el("div", "zl-lv");
		links.appendChild(el("span", "zl-cirkel", String(i.level)));
		const lt = el("div", "zl-lvt");
		lt.appendChild(el("h3", "", "Jouw level"));
		const naam = el("b", "", "Level " + i.level); lt.appendChild(naam);
		lt.appendChild(rangTag(i.rang));
		links.appendChild(lt); kaart.appendChild(links);
		const midden = el("div", "zl-voort");
		const mk = el("div", "zl-mk"); mk.appendChild(el("span", "", i.max ? "Hoogste level bereikt" : "Naar level " + (i.level + 1))); mk.appendChild(el("b", "", i.max ? getalT(w.k) + " ZP" : getalT(i.in) + " / " + getalT(i.nodig) + " ZP"));
		midden.appendChild(mk); midden.appendChild(balk(i.max ? 1 : i.in / i.nodig, "groot"));
		midden.appendChild(el("small", "", i.max ? "Knap gedaan! Je hebt " + getalT(w.k) + " Zaptor-punten." : "Nog " + getalT(i.nodig - i.in) + " ZP. Alles samen: " + getalT(w.k) + " ZP."));
		const vnd = vandaag(w, nu);
		const vd = el("div", "zl-mk"); vd.appendChild(el("span", "", "Vandaag uit spelen")); vd.appendChild(el("b", "", vnd + " / " + DAG_MAX));
		midden.appendChild(vd); midden.appendChild(balk(vnd / DAG_MAX, "dun"));
		midden.appendChild(el("small", "", vnd >= DAG_MAX ? "Dagmaximum bereikt. Opdrachten geven nog altijd ZP." : "10 tot 30 ZP per potje, in elke game."));
		kaart.appendChild(midden);
		vak.appendChild(kaart);
		// opdrachten
		const op = el("section", "zl-blok"); op.id = "opdrachten";
		if (ev) {
			op.appendChild(kopje("Opdrachten", "tijdens het evenement"));
			const p = el("p", "zl-ev z-blok");
			p.appendChild(document.createTextNode("Tijdens de Winterweken staan de opdrachten op de "));
			const a = el("a", "", "Winterweken-pagina"); a.href = "winterweken.html" + (lokTest() ? "?" + lokTest() : ""); p.appendChild(a);
			p.appendChild(document.createTextNode(". Je sneeuwkristallen tellen ook als Zaptor-punten."));
			op.appendChild(p);
		} else {
			const dl = dagOpdr(nu), wl = weekOpdr(nu);
			const nd = dl.filter(function (o) { return opdrAf(w, "dag", o, nu); }).length, nw = wl.filter(function (o) { return opdrAf(w, "week", o, nu); }).length;
			op.appendChild(kopje("Opdrachten", "dagopdracht +" + OPDR_DAG + " ZP, weekopdracht +" + OPDR_WEEK + " ZP"));
			const rij = el("div", "zl-opdr");
			rij.appendChild(opdrLijst(w, "dag", dl, "Vandaag", nd + " van " + dl.length + " gehaald · nieuw om middernacht", nu));
			const rest = 7 - (dag(nu) % 7);
			rij.appendChild(opdrLijst(w, "week", wl, "Deze week", nw + " van " + wl.length + " gehaald · " + (rest <= 1 ? "laatste dag van deze week" : "nog " + rest + " dagen"), nu));
			op.appendChild(rij);
		}
		vak.appendChild(op);
		// Zaptor-pad
		const pad = el("section", "zl-blok"); pad.id = "zaptorpad";
		let gehaald = 0; for (let n = 2; n <= PAD_TOT; n++) if (i.level >= n) gehaald++;
		pad.appendChild(kopje("Zaptor-pad", gehaald + " van " + (PAD_TOT - 1) + " beloningen gehaald"));
		const rooster = el("div", "zl-rooster");
		for (let n = 2; n <= PAD_TOT; n++) {
			const b = beloning(n), klaar = i.level >= n, isOp = !!w.lv[String(n)], nodig = totaalVoor(n);
			const c = el("div", "zl-stap z-blok" + (isOp ? " op" : klaar ? " klaar" : ""));
			c.dataset.level = n; c.style.setProperty("--zl-r", rang(n).kleur);
			const k = el("div", "zl-sk"); k.appendChild(el("span", "", "Level " + n)); k.appendChild(el("small", "", getalT(nodig) + " ZP")); c.appendChild(k);
			const r = el("div", "zl-bel"), ib = el("span", "zl-bic"); ib.innerHTML = ic("munt"); r.appendChild(ib);
			const bt = el("div", "zl-bt"); bt.appendChild(el("b", "", belT(b))); bt.appendChild(el("small", "", "In " + NAAM[b.game])); r.appendChild(bt); c.appendChild(r);
			if (isOp) { const s = el("p", "zl-st af"); s.innerHTML = ic("vink"); s.appendChild(document.createTextNode("Opgehaald")); c.appendChild(s); }
			else if (klaar) { const k2 = el("button", "z-knop klein"); k2.type = "button"; k2.textContent = "OPHALEN"; k2.setAttribute("aria-label", "Haal " + belT(b) + " op (level " + n + ")"); k2.addEventListener("click", function () { na(haal(n), b); }); c.appendChild(k2); }
			else { const s = el("p", "zl-st"); s.innerHTML = ic("slot"); s.appendChild(document.createTextNode("nog " + getalT(nodig - w.k) + " ZP")); c.appendChild(s); }
			rooster.appendChild(c);
		}
		pad.appendChild(rooster); vak.appendChild(pad);
		// rangen
		const rg = el("section", "zl-blok"); rg.id = "rangen";
		rg.appendChild(kopje("Rangen", "vanzelf, bij je level"));
		const rr = el("div", "zl-rangen");
		RANGEN.forEach(function (x, j) {
			const tot = RANGEN[j + 1] ? RANGEN[j + 1].van - 1 : 0;
			const c = el("div", "zl-rk z-blok" + (x === i.rang ? " nu" : i.level > (tot || LEVEL_MAX) ? " voorbij" : "")); c.style.setProperty("--zl-r", x.kleur);
			c.appendChild(rangTag(x)); c.appendChild(el("small", "", tot ? "level " + x.van + " tot " + tot : "level " + x.van + " en hoger"));
			if (x === i.rang) c.appendChild(el("em", "", "jouw rang"));
			rr.appendChild(c);
		});
		rg.appendChild(rr); vak.appendChild(rg);
		// regels
		const rl = el("section", "zl-regels z-blok"); rl.appendChild(el("h3", "", "Zo werkt het"));
		const ul = el("ul");
		["Na elk potje krijg je 10 tot 30 Zaptor-punten (ZP), hoogstens " + DAG_MAX + " per dag uit gewoon spelen. Opdrachten geven er altijd nog bij.",
			"Elke game heeft elke dag een dagopdracht (+" + OPDR_DAG + " ZP) en elke week een weekopdracht (+" + OPDR_WEEK + " ZP). Een nieuwe dag begint om middernacht, een nieuwe week op maandag.",
			"Tijdens een evenement zoals de Winterweken tellen je sneeuwkristallen ook als ZP.",
			"Op elk level van 2 tot " + PAD_TOT + " ligt een beloning klaar. Munten komen in de game zelf: open de game en ze komen binnen in het menu.",
			"Geen pakjes en geen geluk: je ziet altijd vooraf wat je krijgt. Alles is gratis. Betaal nooit iemand voor iets van Zaptor Games.",
			"Je punten staan in deze browser, net als je saves van de games."].forEach(function (x) { ul.appendChild(el("li", "", x)); });
		rl.appendChild(ul); vak.appendChild(rl);
		window.scrollTo(0, oudY);
	}
	function opdrLijst(w, soort, lijst, titel, sub, nu) {
		const b = el("div", "zl-ol z-blok"), h = el("div", "zl-olk"); h.appendChild(el("h3", "", titel)); h.appendChild(el("small", "", sub)); b.appendChild(h);
		if (!lijst.length) { b.appendChild(el("p", "zl-st", "Geen opdrachten.")); return b; }
		lijst.forEach(function (o) {
			const af = opdrAf(w, soort, o, nu), r = el("div", "zl-o" + (af ? " af" : ""));
			r.dataset.game = o.game; r.dataset.nr = o.nr;
			const t = el("div", "zl-ot"); t.appendChild(el("small", "", NAAM[o.game])); t.appendChild(el("span", "", tekst(soort, o))); r.appendChild(t);
			r.appendChild(el("em", "", "+" + (soort === "dag" ? OPDR_DAG : OPDR_WEEK)));
			if (af) { const s = el("span", "zl-vink"); s.innerHTML = ic("vink"); s.title = "Gehaald"; s.appendChild(el("span", "", "Gehaald")); r.appendChild(s); }
			else { const a = el("a", "z-knop klein tweede"); a.href = "speel.html?game=" + SITE[o.game]; a.innerHTML = ic("speel"); a.appendChild(document.createTextNode("Speel")); a.setAttribute("aria-label", "Speel " + NAAM[o.game]); r.appendChild(a); }
			b.appendChild(r);
		});
		return b;
	}
	function na(fout, b) {
		melding = fout ? fout : belT(b) + " ligt klaar in " + NAAM[b.game] + ". Open de game en het komt binnen.";
		meldingT = Date.now(); merk = ""; teken();
	}

	let merk = "";
	function teken() {
		let raw = "";
		try { raw = localStorage.getItem(T) || ""; } catch (e) {}
		const ev = evOpdr();
		const m = raw + "|" + dag() + "|" + (ev ? ev.id : "") + "|" + (melding && Date.now() - meldingT < 6000) + "|" + !!window.ZAPTOR_CADEAUS;
		if (m === merk) return; merk = m;
		pagina();
		mini();
	}

	window.ZAPTOR_LEVEL = { info: info, lees: lees, dagOpdr: dagOpdr, weekOpdr: weekOpdr, haal: haal, beloning: beloning, totaalVoor: totaalVoor, rang: rang, dag: dag, week: week,
		ALTIJD: ALTIJD, RANGEN: RANGEN, LEVEL_MAX: LEVEL_MAX, teken: function () { merk = ""; teken(); } };
	const start = function () {
		if (!document.getElementById("zl") && !document.getElementById("zl-mini")) return;      // (alleen als bibliotheek)
		teken();
		if (window.ZAPTOR_BEHEER && window.ZAPTOR_BEHEER.opEvenement) window.ZAPTOR_BEHEER.opEvenement(function () { merk = ""; teken(); });
		addEventListener("storage", function (e) { if (e.key === T || e.key === "zaptor_evenement" || e.key === null) teken(); });
		addEventListener("focus", teken); document.addEventListener("visibilitychange", function () { if (!document.hidden) teken(); });
		setInterval(teken, 15000);
	};
	if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
