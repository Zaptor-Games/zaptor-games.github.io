/* Zaptor Games: Zaptor Winterweken op de site (winterweken.html + de strook op index.html).
   - Leest het evenement via evenement.js (ZAPTOR_EVENEMENT) en de kristallen uit localStorage "zaptor_winter", precies zoals
     het deel ZAPTOR WINTERWEKEN van tools/evenement/evenement.gd (zelfde opslag, zelfde dag- en weekopdrachten).
       {"ev": <id>, "k": <alle kristallen>, "d": {"<dag>": {"k": <uit spelen>, "g": [games]}}, "o": {"d<dag>_<game>_<nr>": 1, "w<week>_<game>_<nr>": 1},
        "pad": {"<stap>": 1}, "cad": {"<dag>": 1}}      (pad en cad schrijft alleen deze site)
   - Winterpad: 25 stappen, stap n vraagt n*120 kristallen in totaal. Elke beloning staat vooraf vast (PAD hieronder).
   - Cadeaurij: één vak per dag, beloning vooraf zichtbaar, op te halen als je die dag in een game speelde. Gemist = gemist.
   - Beloningen in een game gaan zoals codes via "zaptor_cadeau" ({id, s, m, f}); de game haalt ze op in zijn menu.
     Kristallen van de cadeaurij gaan meteen in zaptor_winter.k. Alles gratis, geen dozen, geen geluk. Er gaat niets naar buiten. */
(function () {
	"use strict";
	if (window.ZAPTOR_WINTER) return;
	const W = "zaptor_winter", CADEAU = "zaptor_cadeau", DAG = 86400000;
	const DAG_MAX = 200, OPDR_DAG = 40, OPDR_WEEK = 150, DAG_AANTAL = 3, WEEK_AANTAL = 5, STAP = 120, STAPPEN = 25;
	const VOLGORDE = ["voetbal", "race", "zombiewoud", "rit", "springen", "schaak", "loper", "kasteel", "ruimte"];
	const SITE = { voetbal: "voetbal", race: "zapkart", zombiewoud: "zombiewoud", rit: "ziggyrit", springen: "zapjump", schaak: "ziggyschaak", loper: "rungame", kasteel: "kasteelwacht", ruimte: "sterrenjacht" };
	const NAAM = { voetbal: "The Football Game", race: "Zap Racing", zombiewoud: "Zombiewoud", rit: "Zap Rally", springen: "Zap Jump", schaak: "Ziggy Schaak", loper: "The Run Game", kasteel: "Kasteelwacht", ruimte: "Sterrenjacht" };
	// munten per game voor één stap (past bij wat je in die game verdient); Kasteelwacht geeft zijn eigen kristallen
	const BASIS = { voetbal: 300, race: 150, zombiewoud: 400, rit: 150, springen: 60, schaak: 150, loper: 250, kasteel: 10, ruimte: 200 };
	// op deze stappen ligt de winterlook van een game (één per game, in de vaste volgorde)
	const LOOK_STAP = [3, 5, 8, 10, 13, 15, 18, 21, 25];

	// ---------------------------------------------------------------- de vaste beloningen
	// {soort: "look"|"munten"|"kristal", game, m}
	const PAD = (function () {
		const l = []; let j = 0;
		for (let n = 1; n <= STAPPEN; n++) {
			const li = LOOK_STAP.indexOf(n);
			if (li >= 0) { l.push({ n: n, soort: "look", game: VOLGORDE[li], m: 0 }); continue; }
			const g = VOLGORDE[j % VOLGORDE.length]; j++;
			l.push({ n: n, soort: "munten", game: g, m: BASIS[g] * (1 + Math.floor((n - 1) / 8)) });
		}
		return l;
	})();
	function cadVan(i) {      // de beloning van dag i in de cadeaurij
		if (i % 7 === 6) return { soort: "kristal", m: 100 };
		if (i % 2 === 0) return { soort: "kristal", m: 50 };
		const g = VOLGORDE[Math.floor((i - 1) / 2) % VOLGORDE.length];
		return { soort: "munten", game: g, m: BASIS[g] };
	}

	// ---------------------------------------------------------------- rekenen (zoals evenement.gd)
	const E = function () { return window.ZAPTOR_EVENEMENT; };
	function ev() { return E() ? E().lees() : null; }
	function aan(d) { return !!d && d.opdr !== false; }
	function doetMee(d, g) { return !Array.isArray(d.games) || !d.games.length || d.games.indexOf(g) >= 0; }
	function mee(d) { return VOLGORDE.filter(function (g) { return doetMee(d, g); }); }
	function dag(d, nu) { return E().dag(d, nu === undefined ? Date.now() : nu); }
	function dagOpdr(d, nu) {
		const m = mee(d), dg = dag(d, nu), uit = [];
		if (!d || !m.length || dg < 0) return uit;
		for (let i = 0; i < Math.min(DAG_AANTAL, m.length); i++) uit.push({ game: m[(dg * DAG_AANTAL + i) % m.length], nr: Math.floor((dg * DAG_AANTAL + i) / m.length) % 3 });
		return uit;
	}
	function weekOpdr(d, nu) {
		const m = mee(d), dg = dag(d, nu), uit = [];
		if (!d || !m.length || dg < 0) return uit;
		const wk = Math.floor(dg / 7);
		for (let i = 0; i < Math.min(WEEK_AANTAL, m.length); i++) uit.push({ game: m[(wk * WEEK_AANTAL + i) % m.length], nr: Math.floor((wk * WEEK_AANTAL + i) / m.length) % 2 });
		return uit;
	}
	function aantalDagen(d) { return Math.max(1, dag(d, d.tot - 1) + 1); }
	function getal(x) { return typeof x === "number" && isFinite(x) ? x : 0; }
	function leesW(d) {
		let w = null;
		try { w = JSON.parse(localStorage.getItem(W) || "null"); } catch (e) { w = null; }
		if (!w || typeof w !== "object" || Array.isArray(w)) w = {};
		if (String(w.ev === undefined ? "" : w.ev) !== String(d.id || "")) w = { ev: String(d.id || ""), k: 0, d: {}, o: {} };
		["d", "o", "pad", "cad"].forEach(function (s) { if (!w[s] || typeof w[s] !== "object" || Array.isArray(w[s])) w[s] = {}; });
		w.k = getal(w.k);
		return w;
	}
	function schrijfW(w) { try { localStorage.setItem(W, JSON.stringify(w)); return true; } catch (e) { return false; } }
	function vandaag(w, dg) { const x = w.d[String(dg)]; return x && typeof x === "object" ? getal(x.k) : 0; }
	function speeldeOp(w, i) { const x = w.d[String(i)]; return !!x && Array.isArray(x.g) && x.g.length > 0; }
	function opdrAf(w, d, soort, o) {
		const dg = dag(d);
		return !!w.o[soort === "dag" ? "d" + dg + "_" + o.game + "_" + o.nr : "w" + Math.floor(dg / 7) + "_" + o.game + "_" + o.nr];
	}
	function tekst(d, soort, o) {
		const l = ((((window.ZAPTOR_EV_OPDRACHTEN || {})[d.thema] || {})[o.game] || {})[soort]);
		const t = Array.isArray(l) && l[o.nr] && typeof l[o.nr].tekst === "string" ? l[o.nr].tekst.trim() : "";
		return t || "Speel " + NAAM[o.game];
	}
	function geef(cad) {
		let l = [];
		try { l = JSON.parse(localStorage.getItem(CADEAU) || "[]"); } catch (e) { l = []; }
		if (!Array.isArray(l)) l = [];
		l.push(cad);
		try { localStorage.setItem(CADEAU, JSON.stringify(l)); return true; } catch (e) { return false; }
	}
	function cadeauVan(id, b) { return { id: id, s: SITE[b.game], m: b.soort === "munten" ? b.m : 0, f: b.soort === "look" ? "winter" : "" }; }
	// een stap van het Winterpad ophalen (één keer). Geeft een foutzin of ""
	function haalPad(n) {
		const d = ev(); if (!aan(d)) return "Er loopt nu geen evenement.";
		const b = PAD[n - 1]; if (!b) return "Die stap bestaat niet.";
		const w = leesW(d);
		if (w.pad[String(n)]) return "Die heb je al.";
		if (w.k < n * STAP) return "Nog niet genoeg kristallen.";
		w.pad[String(n)] = 1;
		if (!schrijfW(w)) return "Dat lukte niet.";
		if (!geef(cadeauVan("winter-pad-" + n, b))) { delete w.pad[String(n)]; schrijfW(w); return "Dat lukte niet."; }
		return "";
	}
	// het vak van dag i van de cadeaurij ophalen (alleen als je die dag speelde, één keer)
	function haalCad(i) {
		const d = ev(); if (!aan(d)) return "Er loopt nu geen evenement.";
		const nu = dag(d), w = leesW(d);
		if (i < 0 || i > nu || i >= aantalDagen(d)) return "Dat vak is nog dicht.";
		if (w.cad[String(i)]) return "Die heb je al.";
		if (!speeldeOp(w, i)) return "Op die dag speelde je niet.";
		const b = cadVan(i);
		w.cad[String(i)] = 1;
		if (b.soort === "kristal") { w.k += b.m; return schrijfW(w) ? "" : "Dat lukte niet."; }
		if (!schrijfW(w)) return "Dat lukte niet.";
		if (!geef(cadeauVan("winter-cad-" + i, b))) { delete w.cad[String(i)]; schrijfW(w); return "Dat lukte niet."; }
		return "";
	}

	// ---------------------------------------------------------------- tekenen
	const IC = {
		vlok: '<path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M9.5 4.5 12 7l2.5-2.5M9.5 19.5 12 17l2.5 2.5"/>',
		vink: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
		slot: '<rect x="5" y="10.5" width="14" height="10" rx="1.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
		munt: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5v9M9.5 10a2.5 2 0 0 1 5 0"/>',
		look: '<path d="M8 4l-5 3 2 4 3-1.5V20h8V9.5l3 1.5 2-4-5-3a4 4 0 0 1-8 0z"/>',
		speel: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none"/>',
		kal: '<rect x="3.5" y="5" width="17" height="15.5" rx="1.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
		pijl: '<path d="M5 12h14"/><path d="M13 6l6 6-6 6"/>'
	};
	function ic(n, kl) { return '<svg class="z-ic' + (kl ? " " + kl : "") + '" viewBox="0 0 24 24" aria-hidden="true">' + IC[n] + "</svg>"; }
	function el(tag, kl, t) { const e = document.createElement(tag); if (kl) e.className = kl; if (t !== undefined) e.textContent = t; return e; }
	function getalT(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "."); }
	function lokTest() { return E() && E().testQuery ? E().testQuery() : ""; }      // ("evenement=kerst&evdag=5", alleen op localhost)
	function speelLink(g) { return "speel.html?game=" + SITE[g] + (lokTest() ? "&" + lokTest() : ""); }
	function naamEv(d) { return d.naam && d.naam !== "Test" ? d.naam : "Zaptor Winterweken"; }
	function dagenT(d) { const n = Math.ceil((d.tot - Date.now()) / DAG); return n <= 1 ? "laatste dag" : "nog " + n + " dagen"; }
	function munt(g) { const c = (window.ZAPTOR_CADEAUS || {})[SITE[g]]; return c && c.munt ? c.munt : "munten"; }
	function lookNaam(g) { const c = (window.ZAPTOR_CADEAUS || {})[SITE[g]]; return c && c.fig && c.fig.winter ? c.fig.winter : "Winterlook"; }
	function belT(b) { return b.soort === "look" ? lookNaam(b.game) : b.soort === "kristal" ? getalT(b.m) + " kristallen" : getalT(b.m) + " " + munt(b.game); }
	function belSub(b) { return b.soort === "kristal" ? "Sneeuwkristallen" : (b.soort === "look" ? "Winterlook in " : "In ") + NAAM[b.game]; }

	const CSS = [
		// strook op index.html (de basis .ev-strook staat in evenement.js)
		".ev-strook.ww-strook{border-left-color:#8fd3ff}",
		".ww-strook .ww-k{display:flex;gap:6px 14px;flex-wrap:wrap;font-size:13px;color:var(--z-zacht,#aab2c5);font-variant-numeric:tabular-nums}",
		".ww-strook .ww-k b{font-size:13px;color:var(--z-tekst,#fff)}",
		".ww-strook .ev-o ul{list-style:none;margin:2px 0 0;padding:0;display:grid;gap:3px}",
		".ww-strook .ev-o li{display:flex;gap:8px;align-items:baseline;font-size:14px;color:var(--z-zacht,#aab2c5);min-width:0}",
		".ww-strook .ev-o li span{min-width:0;overflow-wrap:anywhere}",
		".ww-strook .ev-o li b{color:var(--z-tekst,#fff);font-weight:600}",
		".ww-strook .ev-o li em{margin-left:auto;font-style:normal;font-weight:700;color:#8fd3ff;white-space:nowrap}",
		".ww-strook .ev-o li.af{color:var(--z-stil,#6b748a)}.ww-strook .ev-o li.af em{color:var(--z-stil,#6b748a)}",
		".ww-strook .z-ic.k{width:14px;height:14px;color:#8fd3ff;flex:none;align-self:center}"
	].join("\n");
	let stijl = null;
	function zetStijl() { if (stijl) return; stijl = document.createElement("style"); stijl.textContent = CSS; document.head.appendChild(stijl); }

	// de strook op index.html (evenement.js roept dit op; d = null: weg)
	let strookEl = null, strookD = null;
	function strook(s, d) {
		strookEl = s; strookD = d;
		if (!d) return;
		zetStijl();
		s.classList.add("ww-strook"); s.setAttribute("aria-label", naamEv(d)); s.textContent = "";
		const t = el("div", "ev-t");
		const tag = el("span", "z-tag"); tag.innerHTML = ic("vlok").replace('class="z-ic"', 'class="z-ic" style="width:14px;height:14px"'); tag.appendChild(document.createTextNode("Winterweken"));
		t.appendChild(tag); t.appendChild(el("b", "", naamEv(d) + ": " + dagenT(d)));
		if (aan(d)) {
			const w = leesW(d), k = el("div", "ww-k");
			const a = el("span"); a.appendChild(el("b", "", getalT(w.k))); a.appendChild(document.createTextNode(" kristallen"));
			const b = el("span"); b.appendChild(document.createTextNode("vandaag ")); b.appendChild(el("b", "", Math.min(DAG_MAX, vandaag(w, dag(d))) + "/" + DAG_MAX));
			k.appendChild(a); k.appendChild(b); t.appendChild(k);
		}
		s.appendChild(t);
		if (aan(d)) {
			const w = leesW(d), v = el("div", "ev-o"), ul = el("ul");
			v.appendChild(el("small", "", "Dagopdrachten"));
			dagOpdr(d).forEach(function (o) {
				const af = opdrAf(w, d, "dag", o), li = el("li", af ? "af" : "");
				if (af) li.insertAdjacentHTML("beforeend", ic("vink", "k"));
				const sp = el("span"); sp.appendChild(el("b", "", NAAM[o.game] + ": ")); sp.appendChild(document.createTextNode(tekst(d, "dag", o)));
				li.appendChild(sp); li.appendChild(el("em", "", af ? "gehaald" : "+" + OPDR_DAG));
				ul.appendChild(li);
			});
			v.appendChild(ul); s.appendChild(v);
			const k = el("a", "z-knop klein"); k.href = "winterweken.html" + (lokTest() ? "?" + lokTest() : ""); k.textContent = "Naar de Winterweken";
			s.appendChild(k);
		}
		s.hidden = false;
	}

	// ---------------------------------------------------------------- de pagina winterweken.html (<div id="ww">)
	let melding = "", meldingT = 0;
	function pagina() {
		const vak = document.getElementById("ww");
		if (!vak) return;
		const d = ev(), oudY = window.scrollY;
		vak.textContent = "";
		if (!d) {
			const l = el("div", "ww-leeg z-blok"); l.innerHTML = ic("vlok");
			l.appendChild(el("h2", "", "Er loopt nu geen evenement"));
			l.appendChild(el("p", "", "Kom gauw terug: de maker van Zaptor Games kondigt evenementen aan op de startpagina."));
			const a = el("a", "z-knop tweede"); a.href = "index.html"; a.textContent = "Naar alle games"; l.appendChild(a);
			vak.appendChild(l); return;
		}
		const nu = dag(d), w = leesW(d), wk = Math.floor(nu / 7);
		// kop
		const kop = el("div", "ww-kop");
		const tag = el("span", "z-tag"); tag.innerHTML = ic("vlok"); tag.appendChild(document.createTextNode("Seizoensevenement · " + dagenT(d)));
		kop.appendChild(tag); kop.appendChild(el("h1", "", naamEv(d)));
		kop.appendChild(el("p", "", aan(d) ? "Speel de games en verdien sneeuwkristallen. Met kristallen ga je verder op het Winterpad. Je ziet altijd vooraf wat je krijgt, en alles is gratis." : "Bij dit evenement horen geen kristallen en opdrachten. Veel plezier met spelen!"));
		vak.appendChild(kop);
		if (!aan(d)) return;
		if (melding && Date.now() - meldingT < 6000) { const m = el("p", "ww-melding z-blok", melding); m.setAttribute("role", "status"); vak.appendChild(m); }
		// tegels
		const stand = el("div", "ww-tegels");
		const vnd = Math.min(DAG_MAX, vandaag(w, nu));
		const volg = PAD.filter(function (b) { return w.k < b.n * STAP; })[0];
		[["Sneeuwkristallen", getalT(w.k), "alles samen in dit evenement"], ["Vandaag uit spelen", vnd + "/" + DAG_MAX, vnd >= DAG_MAX ? "dagmaximum bereikt, opdrachten tellen nog" : "10 tot 30 per potje, in elke game"],
			["Volgende stap", volg ? "nog " + getalT(volg.n * STAP - w.k) : "klaar", volg ? "tot stap " + volg.n + ": " + belT(volg) : "je haalde het hele Winterpad"]].forEach(function (x, i) {
			const t = el("div", "ww-tegel z-blok"); t.appendChild(el("h3", "", x[0])); t.appendChild(el("b", "", x[1]));
			if (i === 1) { const bal = el("div", "ww-balk"), v = el("i"); v.style.width = Math.round(vnd / DAG_MAX * 100) + "%"; bal.appendChild(v); t.appendChild(bal); }
			t.appendChild(el("small", "", x[2])); stand.appendChild(t);
		});
		vak.appendChild(stand);
		// opdrachten
		const op = el("section", "ww-blok"); op.id = "opdrachten";
		op.appendChild(kopje("Opdrachten", "dagopdracht +" + OPDR_DAG + ", weekopdracht +" + OPDR_WEEK + " kristallen"));
		const rij = el("div", "ww-opdr");
		rij.appendChild(opdrLijst(d, w, "dag", dagOpdr(d), "Vandaag", "nieuw om middernacht"));
		const rest = 7 - (nu % 7);
		rij.appendChild(opdrLijst(d, w, "week", weekOpdr(d), "Deze week (week " + (wk + 1) + ")", rest <= 1 ? "laatste dag van deze week" : "nog " + rest + " dagen"));
		op.appendChild(rij); vak.appendChild(op);
		// winterpad
		const pad = el("section", "ww-blok"); pad.id = "winterpad";
		const gehaald = PAD.filter(function (b) { return w.k >= b.n * STAP; }).length;
		pad.appendChild(kopje("Winterpad", gehaald + " van " + STAPPEN + " stappen"));
		const bal = el("div", "ww-balk groot"), bv = el("i"); bv.style.width = Math.min(100, w.k / (STAPPEN * STAP) * 100).toFixed(1) + "%"; bal.appendChild(bv); pad.appendChild(bal);
		const rooster = el("div", "ww-rooster");
		PAD.forEach(function (b) {
			const nodig = b.n * STAP, klaar = w.k >= nodig, op = !!w.pad[String(b.n)];
			const c = el("div", "ww-stap z-blok" + (b.soort === "look" ? " look" : "") + (op ? " op" : klaar ? " klaar" : ""));
			c.dataset.stap = b.n;
			const k = el("div", "ww-sk"); k.appendChild(el("span", "", "Stap " + b.n)); k.appendChild(el("small", "", getalT(nodig))); c.appendChild(k);
			c.appendChild(beloning(b));
			if (op) { const s = el("p", "ww-st af"); s.innerHTML = ic("vink"); s.appendChild(document.createTextNode("Opgehaald")); c.appendChild(s); }
			else if (klaar) { const k2 = el("button", "z-knop klein"); k2.type = "button"; k2.textContent = "OPHALEN"; k2.addEventListener("click", function () { na(haalPad(b.n), b, "pad"); }); c.appendChild(k2); }
			else { const s = el("p", "ww-st"); s.innerHTML = ic("slot"); s.appendChild(document.createTextNode("nog " + getalT(nodig - w.k))); c.appendChild(s); }
			rooster.appendChild(c);
		});
		pad.appendChild(rooster); vak.appendChild(pad);
		// cadeaurij
		const cr = el("section", "ww-blok"); cr.id = "cadeaurij";
		cr.appendChild(kopje("Cadeaurij", "elke dag dat je speelt een vak"));
		const r2 = el("div", "ww-rooster dagen"), n = aantalDagen(d), van = new Date(d.van);
		for (let i = 0; i < n; i++) {
			const b = cadVan(i), op = !!w.cad[String(i)], sp = speeldeOp(w, i);
			const st = op ? "op" : i > nu ? "dicht" : sp ? "klaar" : i < nu ? "gemist" : "vandaag";
			const c = el("div", "ww-stap z-blok " + st); c.dataset.dag = i;
			const dt = new Date(van.getFullYear(), van.getMonth(), van.getDate() + i);
			const k = el("div", "ww-sk"); k.appendChild(el("span", "", i === nu ? "Vandaag" : "Dag " + (i + 1))); k.appendChild(el("small", "", dt.toLocaleDateString("nl-BE", { weekday: "short", day: "numeric", month: "short" }))); c.appendChild(k);
			c.appendChild(beloning(b));
			if (st === "op") { const s = el("p", "ww-st af"); s.innerHTML = ic("vink"); s.appendChild(document.createTextNode("Opgehaald")); c.appendChild(s); }
			else if (st === "klaar") { const k2 = el("button", "z-knop klein"); k2.type = "button"; k2.textContent = "OPHALEN"; k2.addEventListener("click", function () { na(haalCad(i), b, "cad"); }); c.appendChild(k2); }
			else c.appendChild(el("p", "ww-st", st === "gemist" ? "Gemist (niet gespeeld)" : st === "vandaag" ? "Speel vandaag een game" : "Nog dicht"));
			r2.appendChild(c);
		}
		cr.appendChild(r2); vak.appendChild(cr);
		// regels
		const rg = el("section", "ww-regels z-blok"); rg.appendChild(el("h3", "", "Zo werkt het"));
		const ul = el("ul");
		["Na elk potje krijg je 10 tot 30 sneeuwkristallen, hoogstens " + DAG_MAX + " per dag uit gewoon spelen. Opdrachten geven er altijd nog bij.",
			"Elke dag zijn er 3 dagopdrachten (+" + OPDR_DAG + ") en elke week 5 weekopdrachten (+" + OPDR_WEEK + "), elk in een andere game.",
			"Munten en winterlooks komen in de game zelf: open de game en ze komen binnen in het menu. Een winterlook kan je alleen hier krijgen, niet in de winkel.",
			"Geen pakjes en geen geluk: je ziet altijd vooraf wat je krijgt. Alles is gratis. Betaal nooit iemand voor iets van Zaptor Games.",
			"Je kristallen staan in deze browser, net als je saves van de games."].forEach(function (x) { ul.appendChild(el("li", "", x)); });
		rg.appendChild(ul); vak.appendChild(rg);
		window.scrollTo(0, oudY);
	}
	function kopje(t, sub) { const k = el("div", "z-kop"); k.appendChild(el("h2", "", t)); k.appendChild(el("small", "", sub)); return k; }
	function beloning(b) {
		const r = el("div", "ww-bel");
		if (b.soort === "look") {
			const im = el("img"); im.alt = ""; im.loading = "lazy"; im.src = "beelden/items/" + SITE[b.game] + "_winter.jpg";
			im.addEventListener("error", function () { const i = el("span", "ww-bic"); i.innerHTML = ic("look"); im.replaceWith(i); });
			r.appendChild(im);
		} else { const i = el("span", "ww-bic"); i.innerHTML = ic(b.soort === "kristal" ? "vlok" : "munt"); r.appendChild(i); }
		const t = el("div", "ww-bt"); t.appendChild(el("b", "", belT(b))); t.appendChild(el("small", "", belSub(b))); r.appendChild(t);
		return r;
	}
	function opdrLijst(d, w, soort, lijst, titel, sub) {
		const b = el("div", "ww-ol z-blok"), h = el("div", "ww-olk"); h.appendChild(el("h3", "", titel)); h.appendChild(el("small", "", sub)); b.appendChild(h);
		if (!lijst.length) { b.appendChild(el("p", "ww-st", "Geen opdrachten.")); return b; }
		lijst.forEach(function (o) {
			const af = opdrAf(w, d, soort, o), r = el("div", "ww-o" + (af ? " af" : ""));
			r.dataset.game = o.game; r.dataset.nr = o.nr;
			const t = el("div", "ww-ot"); t.appendChild(el("small", "", NAAM[o.game])); t.appendChild(el("span", "", tekst(d, soort, o))); r.appendChild(t);
			r.appendChild(el("em", "", "+" + (soort === "dag" ? OPDR_DAG : OPDR_WEEK)));
			if (af) { const s = el("span", "ww-vink"); s.innerHTML = ic("vink"); s.title = "Gehaald"; s.appendChild(el("span", "ww-vt", "Gehaald")); r.appendChild(s); }
			else { const a = el("a", "z-knop klein tweede"); a.href = speelLink(o.game); a.innerHTML = ic("speel"); a.appendChild(document.createTextNode("Speel")); a.setAttribute("aria-label", "Speel " + NAAM[o.game]); r.appendChild(a); }
			b.appendChild(r);
		});
		return b;
	}
	function na(fout, b, waar) {
		melding = fout ? fout : (b.soort === "kristal" ? "+" + b.m + " sneeuwkristallen erbij!" : belT(b) + " ligt klaar in " + NAAM[b.game] + ". Open de game en het komt binnen.");
		meldingT = Date.now(); merk = ""; teken();
	}

	let merk = "";
	function teken() {
		const d = ev(); let raw = "";
		try { raw = localStorage.getItem(W) || ""; } catch (e) {}
		const m = JSON.stringify(d) + "|" + raw + "|" + (d ? dag(d) : "") + "|" + (d ? dagenT(d) : "") + "|" + (melding && Date.now() - meldingT < 6000);
		if (m === merk) return; merk = m;
		pagina();
		if (strookEl && strookD && d) strook(strookEl, d);
	}

	window.ZAPTOR_WINTER = { PAD: PAD, cadVan: cadVan, STAP: STAP, dagOpdr: dagOpdr, weekOpdr: weekOpdr, leesW: leesW, haalPad: haalPad, haalCad: haalCad, aantalDagen: aantalDagen, strook: strook, teken: function () { merk = ""; teken(); } };
	// "Begin opnieuw" (blad Testen van Beheer): ?wis=1, ALLEEN op localhost/127.0.0.1. Wist de Winterweken van deze browser
	// (zaptor_winter) en de winter-cadeaus die nog niet in een game opgehaald zijn. Nooit saves van games of andere sleutels.
	function wisTest() {
		const h = location.hostname;
		if ((h !== "localhost" && h !== "127.0.0.1") || location.port === "47615" || window.zaptorLauncher) return;
		let q; try { q = new URLSearchParams(location.search); } catch (e) { return; }
		if (q.get("wis") !== "1") return;
		let n = 0;
		try {
			localStorage.removeItem(W);
			let l = JSON.parse(localStorage.getItem(CADEAU) || "[]");
			if (Array.isArray(l)) { const r = l.filter(function (c) { return !(c && typeof c.id === "string" && c.id.indexOf("winter-") === 0); }); n = l.length - r.length; localStorage.setItem(CADEAU, JSON.stringify(r)); }
		} catch (e) {}
		melding = "Opnieuw begonnen: de Winterweken van deze browser zijn gewist (kristallen, opdrachten, Winterpad, cadeaurij" + (n ? ", " + n + " cadeau" + (n === 1 ? "" : "s") + " die nog klaarlagen" : "") + "). Je saves van de games blijven.";
		meldingT = Date.now() + 54000;      // (een minuut zichtbaar)
		q.delete("wis");
		try { history.replaceState(null, "", location.pathname + (q.toString() ? "?" + q.toString() : "") + location.hash); } catch (e) {}
	}
	const start = function () {
		wisTest();
		teken();
		if (E() && E().vernieuw && document.getElementById("ev-strook")) E().vernieuw();
		if (window.ZAPTOR_BEHEER && window.ZAPTOR_BEHEER.opEvenement) window.ZAPTOR_BEHEER.opEvenement(function () { merk = ""; teken(); });
		addEventListener("storage", function (e) { if (e.key === W || e.key === "zaptor_evenement" || e.key === null) teken(); });
		addEventListener("focus", teken); document.addEventListener("visibilitychange", function () { if (!document.hidden) teken(); });
		setInterval(teken, 15000);
	};
	if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
