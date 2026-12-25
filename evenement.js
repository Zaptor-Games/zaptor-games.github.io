/* Zaptor Games: de look van een evenement op de site (nu alleen "kerst").
   - Welk evenement loopt, zet beheer.js in localStorage "zaptor_evenement" (ondertekend door Zaptor Beheer, zie beheer.js).
     Testen zonder Beheer: ?evenement=kerst in de url, maar alleen op localhost / 127.0.0.1 (zoals scripts/evenement.gd).
     Met &evdag=N (blad Testen van Beheer) is vandaag dag N van dat nep-evenement (1 = startdag); links geven het door (testQuery).
   - Kerst: lichte sneeuw (een canvas met een paar tientallen vlokjes, niet bij "minder beweging", minder in de lichte stand),
     Ziggy met een kerstmuts, en op index.html een strook met de naam en "nog X dagen". Is winterweken.js geladen, dan tekent
     die de strook (Zaptor Winterweken: kristallen, de 3 dagopdrachten, knop naar winterweken.html).
   - De opdrachten van vandaag rekenen we PRECIES zoals tools/evenement/evenement.gd (zelfde volgorde, dag om lokale middernacht):
     de strook toont de eerste dagopdracht van dag_opdrachten(); reken() = de oude opdracht_game/opdracht_nummer (voor de test).
   - Buiten een evenement doet dit bestand niets. Het stuurt nooit iets. */
(function () {
	"use strict";
	if (window.ZAPTOR_EVENEMENT) return;
	const SLEUTEL = "zaptor_evenement", DAG = 86400000;
	const VOLGORDE = ["voetbal", "race", "zombiewoud", "rit", "springen", "schaak", "loper", "kasteel", "ruimte"];
	// game-id van het evenement -> id op de site (games.js) en naam
	const SITE = { voetbal: "voetbal", race: "zapkart", zombiewoud: "zombiewoud", rit: "ziggyrit", springen: "zapjump", schaak: "ziggyschaak", loper: "rungame", kasteel: "kasteelwacht", ruimte: "sterrenjacht" };
	const NAAM = { voetbal: "The Football Game", race: "Zap Racing", zombiewoud: "Zombiewoud", rit: "Zap Rally", springen: "Zap Jump", schaak: "Ziggy Schaak", loper: "The Run Game", kasteel: "Kasteelwacht", ruimte: "Sterrenjacht" };
	const THEMAS = ["kerst"];
	// nooit in de Zaptor Launcher (127.0.0.1:47615): daar spelen echte spelers
	const lokaal = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && location.port !== "47615" && !window.zaptorLauncher;

	function testThema() {
		if (!lokaal) return "";
		try { const t = new URLSearchParams(location.search).get("evenement") || ""; return /^[a-z]{1,20}$/.test(t) ? t : ""; } catch (e) { return ""; }
	}
	// ?evdag=N (alleen localhost, samen met ?evenement=): het nep-evenement start zo dat vandaag dag N is (1 = startdag), zoals _test_dag in evenement.gd
	function testDag() {
		if (!lokaal) return 0;
		try { const t = new URLSearchParams(location.search).get("evdag") || ""; const n = /^\d{1,2}$/.test(t) ? parseInt(t, 10) : 0; return n >= 1 && n <= 60 ? n : 0; } catch (e) { return 0; }
	}
	// wat een link naar een andere pagina of game moet meekrijgen om dezelfde test te houden ("evenement=kerst&evdag=5" of "")
	function testQuery() { const t = testThema(); if (!t) return ""; const n = testDag(); return "evenement=" + t + (n ? "&evdag=" + n : ""); }
	// het evenement dat nu loopt, of null
	function lees() {
		const n = Date.now(), t = testThema();
		// (start om middernacht, lokale klok, N-1 dagen geleden: precies max(24, N) dagen, zoals evenement.gd)
		if (t && testDag()) { const b = -new Date(n).getTimezoneOffset() * 60000, v = Math.floor((n + b) / DAG) * DAG - b - (testDag() - 1) * DAG; return { id: "test_" + t, thema: t, naam: "Test", van: v, tot: v + Math.max(24, testDag()) * DAG, games: [], opdr: true }; }
		if (t) return { id: "test_" + t, thema: t, naam: "Test", van: n - DAG, tot: n + 20 * DAG, games: [], opdr: true };
		let d = null;
		try { d = JSON.parse(localStorage.getItem(SLEUTEL)); } catch (e) { return null; }
		if (!d || typeof d !== "object" || typeof d.thema !== "string" || typeof d.van !== "number" || typeof d.tot !== "number") return null;
		if (n < d.van || n >= d.tot) return null;
		return d;
	}
	function doetMee(d, g) { return !Array.isArray(d.games) || !d.games.length || d.games.indexOf(g) >= 0; }
	// dag 0 = de eerste dag; een nieuwe dag begint om middernacht (lokale klok), zoals dag_nummer in evenement.gd
	function dagNummer(d, nu) {
		const bias = -new Date(nu).getTimezoneOffset() * 60000;
		return Math.floor((nu + bias) / DAG) - Math.floor((d.van + bias) / DAG);
	}
	function opdrachtGame(d, nu) {
		if (!d || !d.opdr) return "";
		const mee = VOLGORDE.filter(function (g) { return doetMee(d, g); });
		const dag = dagNummer(d, nu);
		return mee.length && dag >= 0 ? mee[dag % mee.length] : "";
	}
	function opdrachtNummer(d, g, nu) {
		if (!g || opdrachtGame(d, nu) !== g) return -1;
		const mee = VOLGORDE.filter(function (x) { return doetMee(d, x); }).length;
		return Math.floor(dagNummer(d, nu) / Math.max(mee, 1)) % 3;
	}
	// de eerste van de 3 dagopdrachten van vandaag, PRECIES zoals dag_opdrachten() in evenement.gd en dagOpdr in winterweken.js
	// (game = mee[(dag*3+i) % n], nr = floor((dag*3+i)/n) % 3, met i = 0). Alleen voor de strook als winterweken.js ontbreekt.
	// (opdrachtGame/opdrachtNummer hierboven = de oude kerstopdracht, gelijk aan opdracht_game/opdracht_nummer in evenement.gd.)
	function eersteDagOpdracht(d, nu) {
		if (!d) return null;
		const mee = VOLGORDE.filter(function (g) { return doetMee(d, g); }), dag = dagNummer(d, nu);
		if (!mee.length || dag < 0) return null;
		return { game: mee[(dag * 3) % mee.length], nr: Math.floor((dag * 3) / mee.length) % 3 };
	}
	// de opdracht van vandaag: { game, site, naam, nr, tekst, beloning } of null
	function vandaag(d) {
		const nu = Date.now(), e = eersteDagOpdracht(d, nu);
		if (!e) return null;
		const g = e.game, nr = e.nr, lijst = (((window.ZAPTOR_EV_OPDRACHTEN || {})[d.thema] || {})[g] || {}).dag;
		const o = Array.isArray(lijst) && lijst[nr] && typeof lijst[nr].tekst === "string" ? lijst[nr] : null;
		return { game: g, site: SITE[g], naam: NAAM[g], nr: nr, tekst: o ? o.tekst : "", beloning: "" };
	}

	// ---------------------------------------------------------------- de look
	// (strakke Zaptor-stijl, zaptor.css: zelfde vlak als de andere stroken, één dun ijsblauw accent, lijnicoon, geen felle kleuren)
	const CSS = [
		".ev-sneeuw{position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:25}",
		".ev-strook{display:flex;align-items:center;gap:12px 24px;flex-wrap:wrap;margin:16px 0 0;padding:14px 18px;background:var(--z-vlak,#151925);border:1px solid var(--z-rand,#232a3b);border-left:2px solid #8fd3ff;border-radius:var(--z-hoek,8px);font-family:var(--z-letter)}",
		".ev-strook[hidden]{display:none}",
		".ev-strook .ev-t{display:flex;flex-direction:column;gap:2px;min-width:0}",
		".ev-strook .z-tag{color:#8fd3ff}",
		".ev-strook .ev-t b{font-size:16px;font-weight:700;color:var(--z-tekst,#fff)}",
		".ev-strook .ev-o{flex:1 1 300px;min-width:0;display:flex;flex-direction:column;gap:2px;padding-left:24px;border-left:1px solid var(--z-rand,#232a3b)}",
		".ev-strook .ev-o small{font-size:12px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:var(--z-stil,#6b748a)}",
		".ev-strook .ev-o span{color:var(--z-zacht,#aab2c5);font-size:14px;overflow-wrap:anywhere}",
		".ev-strook .ev-o span b{color:var(--z-tekst,#fff);font-weight:600}",
		".ev-strook .ev-o em{font-style:normal;font-weight:700;color:var(--z-tekst,#fff);white-space:nowrap}",
		".ev-strook .z-knop{flex:none}",
		"@media (max-width:700px){.ev-strook{padding:12px 14px;gap:10px}.ev-strook .ev-o{flex-basis:100%;padding-left:0;border-left:0;border-top:1px solid var(--z-rand,#232a3b);padding-top:10px}.ev-strook .z-knop{width:100%}}"
	].join("\n");
	let stijl = null, sneeuw = null, d0 = null;

	function zetStijl(aan) {
		if (aan && !stijl) { stijl = document.createElement("style"); stijl.textContent = CSS; document.head.appendChild(stijl); }
		document.documentElement.classList.toggle("ev-kerst", aan);
	}
	// een kerstmuts op elke Ziggy-tekening van de site (dezelfde svg met viewBox "110 0 200 200")
	function muts(aan) {
		document.querySelectorAll('svg#ziggy, svg.ziggy').forEach(function (s) {
			let m = s.querySelector(".ev-muts");
			if (!aan) { if (m) m.remove(); return; }
			if (m) return;
			const ns = "http://www.w3.org/2000/svg";
			m = document.createElementNS(ns, "g"); m.setAttribute("class", "ev-muts"); m.setAttribute("aria-hidden", "true");
			const deel = function (naam, a) { const e = document.createElementNS(ns, naam); for (const k in a) e.setAttribute(k, a[k]); m.appendChild(e); };
			deel("path", { d: "M176 52 Q184 20 222 12 Q244 8 254 22 Q236 24 232 50 Z", fill: "#b8434a" });
			deel("rect", { x: "170", y: "45", width: "68", height: "11", rx: "5.5", fill: "#e8edf4" });
			deel("circle", { cx: "255", cy: "23", r: "6", fill: "#e8edf4" });
			s.appendChild(m);
		});
	}
	function lichteStand() { try { const o = JSON.parse(localStorage.getItem("zaptor_instellingen")); return !!o && o.grafiek === "licht"; } catch (e) { return false; } }
	// lichte sneeuw: één canvas, een paar tientallen vlokjes, ~30 beelden per seconde, stil als het tabblad verborgen is
	function maakSneeuw() {
		if (sneeuw || !window.requestAnimationFrame) return;
		if (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) return;
		const c = document.createElement("canvas"); c.className = "ev-sneeuw"; c.setAttribute("aria-hidden", "true");
		const ctx = c.getContext("2d"); if (!ctx) return;
		document.body.appendChild(c);
		let w = 0, h = 0, vlok = [], vorig = 0, af = false, rf = 0;
		const maat = function () {
			w = c.width = Math.max(1, innerWidth); h = c.height = Math.max(1, innerHeight);
			const n = Math.round((lichteStand() ? 12 : 24) * Math.min(1, Math.max(0.5, w / 1280)));
			while (vlok.length < n) vlok.push({ x: Math.random() * w, y: Math.random() * h, r: 0.6 + Math.random() * 1.1, v: 8 + Math.random() * 14, f: Math.random() * 6.28, a: 0.15 + Math.random() * 0.3 });
			vlok.length = n;
		};
		const teken = function (t) {
			if (af) return;
			rf = requestAnimationFrame(teken);
			if (t - vorig < 33) return;
			const dt = Math.min(0.1, (t - vorig) / 1000); vorig = t;
			ctx.clearRect(0, 0, w, h);
			for (const v of vlok) {
				v.y += v.v * dt; v.f += dt; v.x += Math.sin(v.f * 0.6) * 6 * dt;
				if (v.y > h + 4) { v.y = -4; v.x = Math.random() * w; }
				ctx.globalAlpha = v.a; ctx.beginPath(); ctx.arc(v.x, v.y, v.r, 0, 6.2832); ctx.fillStyle = "#fff"; ctx.fill();
			}
		};
		const zicht = function () { cancelAnimationFrame(rf); if (!document.hidden && !af) { vorig = performance.now(); rf = requestAnimationFrame(teken); } };
		addEventListener("resize", maat); document.addEventListener("visibilitychange", zicht);
		maat(); zicht();
		sneeuw = { weg: function () { af = true; cancelAnimationFrame(rf); removeEventListener("resize", maat); document.removeEventListener("visibilitychange", zicht); c.remove(); sneeuw = null; } };
	}
	function dagenTekst(d) {
		const n = Math.ceil((d.tot - Date.now()) / DAG);
		return n <= 1 ? "laatste dag" : "nog " + n + " dagen";
	}
	// de strook op index.html (alleen waar <div id="ev-strook"> staat)
	function strook(d) {
		const s = document.getElementById("ev-strook");
		if (!s) return;
		if (!d) { s.hidden = true; s.textContent = ""; if (window.ZAPTOR_WINTER) window.ZAPTOR_WINTER.strook(s, null); return; }
		// Zaptor Winterweken (winterweken.js): kristallen + de 3 dagopdrachten + knop naar de pagina
		if (window.ZAPTOR_WINTER) { s.className = "ev-strook"; window.ZAPTOR_WINTER.strook(s, d); return; }
		s.className = "ev-strook"; s.setAttribute("aria-label", d.naam || "Evenement"); s.textContent = "";
		const t = document.createElement("div"); t.className = "ev-t";
		const tag = document.createElement("span"); tag.className = "z-tag"; tag.innerHTML = '<svg class="z-ic" viewBox="0 0 24 24" aria-hidden="true" style="width:14px;height:14px"><path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M9.5 4.5 12 7l2.5-2.5M9.5 19.5 12 17l2.5 2.5"/></svg>'; tag.appendChild(document.createTextNode("Kerst"));
		const b = document.createElement("b"); b.textContent = (d.naam && d.naam !== "Test" ? d.naam : "Kerstevenement") + ": " + dagenTekst(d);
		t.appendChild(tag); t.appendChild(b); s.appendChild(t);
		const o = vandaag(d);
		if (o) {
			const v = document.createElement("div"); v.className = "ev-o";
			const k = document.createElement("small"); k.textContent = "Kerstopdracht van vandaag";
			const p = document.createElement("span"), g = document.createElement("b"); g.textContent = o.naam + ": ";
			p.appendChild(g); p.appendChild(document.createTextNode(o.tekst || "kijk in het hoofdmenu van de game."));
			if (o.beloning) { p.appendChild(document.createTextNode(" ")); const e = document.createElement("em"); e.textContent = o.beloning; p.appendChild(e); }
			v.appendChild(k); v.appendChild(p); s.appendChild(v);
			const a = document.createElement("a"); a.className = "z-knop klein"; a.textContent = "Speel " + o.naam;
			a.href = "speel.html?game=" + o.site + (testQuery() ? "&" + testQuery() : "");
			s.appendChild(a);
		}
		s.hidden = false;
	}
	function toon() {
		const d = lees(), kerst = !!d && d.thema === "kerst" && THEMAS.indexOf(d.thema) >= 0;
		const sleutel = d ? JSON.stringify(d) + "|" + new Date().toDateString() : "";
		if (sleutel === d0) return; d0 = sleutel;
		zetStijl(kerst); muts(kerst); strook(kerst ? d : null);
		if (kerst) maakSneeuw(); else if (sneeuw) sneeuw.weg();
	}

	window.ZAPTOR_EVENEMENT = { lees: lees, vandaag: function () { const d = lees(); return d ? vandaag(d) : null; }, opdrachtGame: function () { const d = lees(); return d ? opdrachtGame(d, Date.now()) : ""; }, opdrachtNummer: function (g) { const d = lees(); return d ? opdrachtNummer(d, g, Date.now()) : -1; }, dagNummer: function () { const d = lees(); return d ? dagNummer(d, Date.now()) : -1; }, toon: toon,
		reken: function (d, nu) { const g = opdrachtGame(d, nu); return [dagNummer(d, nu), g, opdrachtNummer(d, g, nu)]; },      // (voor de test: zelfde uitkomst als evenement.gd)
		dag: dagNummer, doetMee: doetMee, testThema: testThema, testDag: testDag, testQuery: testQuery, dagenTekst: dagenTekst, VOLGORDE: VOLGORDE, SITE: SITE, NAAM: NAAM,      // (voor winterweken.js)
		vernieuw: function () { d0 = null; toon(); } };
	const start = function () {
		toon();
		if (window.ZAPTOR_BEHEER && window.ZAPTOR_BEHEER.opEvenement) window.ZAPTOR_BEHEER.opEvenement(function () { toon(); });
		addEventListener("storage", function (e) { if (e.key === SLEUTEL) toon(); });
		setInterval(toon, 60000);      // (om middernacht een nieuwe opdracht, en weg als het voorbij is)
	};
	if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
