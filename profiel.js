/* Zaptor Games: spelersprofiel (een verzonnen naam en een eigen Ziggy).
   - Alles staat alleen in de browser van de speler (localStorage "zaptor_profiel"), nooit bij ons.
   - De naam bestaat uit woorden van onze eigen lijst en een getal, of de speler typt zelf iets ("eigen").
     Wat je typt, gaat altijd door het scheldwoordenfilter (namen.js), ook de naam van een vriend.
   - Woorden alleen ACHTERAAN toevoegen, anders verandert de naam van wie al een profiel heeft.
   Deze code zet ook de profielknop in de balk bovenaan elke pagina. */
(function () {
	var SLEUTEL = "zaptor_profiel";
	var WOORD1 = ["Snelle", "Dappere", "Vrolijke", "Slimme", "Gouden", "Stoere", "Razende", "Coole", "Grappige", "Vliegende",
		"Magische", "Sterke", "Springende", "Blije", "Handige", "Moedige", "Glimmende", "Wakkere", "Dansende", "Super"];
	var WOORD2 = ["Giraf", "Draak", "Ninja", "Raket", "Piraat", "Ridder", "Racer", "Tijger", "Panda", "Robot",
		"Astronaut", "Pinguïn", "Bliksem", "Cactus", "Banaan", "Komeet", "Dolfijn", "Tovenaar", "Leeuw", "Koala"];
	var KLEUREN = ["#8a5cff", "#c6ff3d", "#ff4fa3", "#4fb3ff", "#ff8d2a", "#ff5a5a", "#1fd3a0", "#f4f7fb"];
	var ACHTER = ["#24365c", "#5b2fb0", "#1f7a5c", "#b03a6e", "#b5651d", "#1d6fa5", "#6b7a12", "#3a4252"];
	var HOED = ["Pet", "Kroon", "Muts", "Astronaut", "Niets"];
	var BRIL = ["Geen", "Zonnebril", "Ronde bril"];
	var NIET = [69, 88];                  // getallen die we niet gebruiken
	var TEKENS = "0123456789ABCDEFGHJKLMNPQRSTUVWXYZ";   // voor de profielcode (zonder I en O)

	// namen die doen alsof je iemand anders bent (de robot, Zaptor zelf, een juf...) of naar een afspraak of adres vragen
	var NEP_DEEL = ["ziggy", "zaptor", "politie", "meester", "moderat", "admin", "beheer", "officieel", "official", "support", "helpdesk"];
	var NEP_WOORD = ["juf", "agent", "mama", "papa", "mams", "paps", "leraar", "lerares", "directeur", "directrice", "robo", "bot", "stuur", "foto", "fotos", "kom", "bel", "adres", "nummer", "tel", "oud", "jaar", "alleen", "geheim", "park", "school", "uur", "insta", "snap", "tiktok", "whatsapp", "discord"];
	function keurSpeler(t) {      // "" = goed (scheldwoorden en nep-namen), anders de reden
		var N = window.ZAPTOR_NAMEN, r = N ? N.keur(t) : "Even geduld, de site laadt nog.";
		if (r) return r;
		var laag = t.toLowerCase(), plat = laag.replace(/[^a-z]/g, "").replace(/0/g, "o").replace(/1/g, "i"), w = laag.replace(/([a-z])([0-9])/g, "$1 $2").replace(/([0-9])([a-z])/g, "$1 $2").split(/[^a-z]+/);
		for (var i = 0; i < NEP_DEEL.length; i++) if (plat.indexOf(NEP_DEEL[i]) >= 0) return "Die naam lijkt op iemand van Zaptor Games of een volwassene. Kies een andere naam.";
		for (i = 0; i < w.length; i++) if (NEP_WOORD.indexOf(w[i]) >= 0) return "Gebruik geen woorden zoals " + w[i] + " in je naam. Kies een andere naam.";
		return "";
	}
	function eigenOk(p) { return p.eigen === undefined || (!!window.ZAPTOR_NAMEN && keurSpeler(p.eigen) === ""); }
	function geldig(p) {
		function g(v, n) { return typeof v === "number" && v === Math.floor(v) && v >= 0 && v < n; }
		return !!p && g(p.a, WOORD1.length) && g(p.b, WOORD2.length) && g(p.n, 100) && p.n > 0 && NIET.indexOf(p.n) < 0 &&
			g(p.kleur, KLEUREN.length) && g(p.achter, ACHTER.length) && g(p.hoed, HOED.length) && g(p.bril, BRIL.length) && eigenOk(p);
	}
	// een profiel van buitenaf (opslag of een vriend): alleen bekende velden; een naam die niet mag, wordt de naam uit woorden
	function schoon(p) {
		if (!p || typeof p !== "object") return null;
		var r = { a: p.a, b: p.b, n: p.n, kleur: p.kleur, achter: p.achter, hoed: p.hoed, bril: p.bril };
		if (p.eigen !== undefined) { r.eigen = p.eigen; if (!eigenOk(r)) delete r.eigen; }
		return geldig(r) ? r : null;
	}
	function lees() {
		try { var o = JSON.parse(localStorage.getItem(SLEUTEL)), p = schoon(o); if (p && /^\d{4}-\d\d-\d\d$/.test(o.sinds)) p.sinds = o.sinds; return p; } catch (e) { return null; }
	}
	function bewaar(p) {
		if (!geldig(p)) return false;
		var oud = lees();
		var nieuw = { a: p.a, b: p.b, n: p.n, kleur: p.kleur, achter: p.achter, hoed: p.hoed, bril: p.bril, sinds: (oud && oud.sinds) || new Date().toISOString().slice(0, 10) };
		if (p.eigen !== undefined) nieuw.eigen = p.eigen;
		try { localStorage.setItem(SLEUTEL, JSON.stringify(nieuw)); } catch (e) { return false; }
		toonKnop();
		return true;
	}
	function wis() {
		try { localStorage.removeItem(SLEUTEL); } catch (e) { return false; }
		toonKnop();
		return true;
	}
	function kies(n) { return Math.floor(Math.random() * n); }
	function getal() { var n; do { n = 1 + kies(99); } while (NIET.indexOf(n) >= 0); return n; }
	function toeval() {
		return { a: kies(WOORD1.length), b: kies(WOORD2.length), n: getal(), kleur: kies(KLEUREN.length), achter: kies(ACHTER.length), hoed: kies(HOED.length - 1), bril: kies(BRIL.length) };
	}
	// echt(): de naam die de speler koos. naam() en kort(): wat je van iemand anders TOONT. Is die naam nog niet goedgekeurd door de
	// eigenaar, dan zette beheer.js (zicht) er "anoniem" bij: "Speler #AB12C".
	function echt(p) { return p ? p.eigen || WOORD1[p.a] + " " + WOORD2[p.b] + " " + p.n : ""; }
	function naam(p) { return p ? p.anoniem || echt(p) : "Je vriend"; }
	function kort(p) { return p.anoniem || p.eigen || WOORD2[p.b] + " " + p.n; }      // past op een naambordje in de games
	function isStukjes(t) {      // een naam precies uit onze woorden: "Coole Draak 12"
		var d = String(t).split(" "), n = Number(d[2]);
		return d.length === 3 && WOORD1.indexOf(d[0]) >= 0 && WOORD2.indexOf(d[1]) >= 0 && /^[1-9][0-9]?$/.test(d[2]) && NIET.indexOf(n) < 0;
	}

	// ---------- cijfers en badges (uit wat de site al bijhoudt; games.js moet geladen zijn)
	function cijfers() {
		var Z = window.ZAPTOR, r = { totaal: 0, anders: 0, top: null, fav: 0, dagen: 0, beste: 0 };
		if (!Z) return r;
		Z.games.forEach(function (g) {
			var n = Z.keer(g.id);
			r.totaal += n;
			if (n) r.anders++;
			if (n && (!r.top || n > Z.keer(r.top.id))) r.top = g;
			if (Z.favoriet(g.id)) r.fav++;
		});
		var d = Z.dagen();
		r.dagen = d.reeks; r.beste = d.beste;
		return r;
	}
	// nieuwe badges alleen ACHTERAAN toevoegen (vrienden sturen ze als een lijstje 0 en 1)
	function badges() {
		var c = cijfers(), alle = window.ZAPTOR ? window.ZAPTOR.games.length : 7;
		return [["🎮", "Eerste keer", "Speel een game", c.totaal, 1], ["🦒", "Echte Zaptor", "Maak een profiel", lees() ? 1 : 0, 1], ["🧭", "Ontdekker", "Probeer 4 games", c.anders, 4], ["🏆", "Alles gespeeld", "Probeer elke game", c.anders, alle],
			["⚡", "Opgewarmd", "Speel 10 keer", c.totaal, 10], ["🚀", "Niet te stoppen", "Speel 50 keer", c.totaal, 50], ["❤️", "Fan", "Kies 3 favorieten", c.fav, 3], ["🔥", "Op dreef", "Speel 3 dagen na elkaar", c.beste, 3]]
			.map(function (x) { return { ic: x[0], naam: x[1], uitleg: x[2], nu: x[3], doel: x[4] }; });
	}

	// ---------- profielcode: je naam en Ziggy als 10 tekens, om over te typen op een ander toestel
	function controle(l) { var s = 7; for (var i = 0; i < l.length; i++) s = (s * 31 + l[i] + i) % 1156; return [Math.floor(s / 34), s % 34]; }
	function code(p) {
		var l = [p.a, p.b, Math.floor(p.n / 34), p.n % 34, p.kleur, p.achter, p.hoed, p.bril];
		var t = l.concat(controle(l)).map(function (x) { return TEKENS[x]; }).join("");
		return t.slice(0, 5) + "-" + t.slice(5);
	}
	function uitCode(t) {
		var s = String(t).toUpperCase().replace(/O/g, "0").replace(/I/g, "1").replace(/[^0-9A-Z]/g, "");
		if (s.length !== 10) return null;
		var v = s.split("").map(function (c) { return TEKENS.indexOf(c); });
		var l = v.slice(0, 8), c = controle(l);
		if (c[0] !== v[8] || c[1] !== v[9]) return null;
		var p = { a: v[0], b: v[1], n: v[2] * 34 + v[3], kleur: v[4], achter: v[5], hoed: v[6], bril: v[7] };
		return geldig(p) ? p : null;
	}

	// ---------- Ziggy tekenen (alles komt uit onze eigen lijsten)
	function avatar(p) {
		var k = KLEUREN[p.kleur], hoed = "", bril = "";
		if (p.hoed === 0) hoed = '<path d="M158 70 Q170 30 216 34 Q246 36 250 60 Z" fill="' + k + '"/><path d="M244 56 Q276 52 292 65 Q262 71 244 66 Z" fill="' + k + '" stroke="#0a1220" stroke-opacity=".35" stroke-width="3"/><path d="M208 38 L192 56 L203 56 L196 70 L214 50 L203 50 Z" fill="#0a1220"/>';
		if (p.hoed === 1) hoed = '<path d="M162 68 L154 24 L180 44 L203 12 L226 44 L252 24 L246 66 Q204 54 162 68 Z" fill="#ffc93c" stroke="#b97d12" stroke-width="4" stroke-linejoin="round"/><circle cx="204" cy="46" r="7" fill="' + k + '"/><circle cx="178" cy="52" r="5" fill="' + k + '"/><circle cx="231" cy="51" r="5" fill="' + k + '"/>';
		if (p.hoed === 2) hoed = '<circle cx="205" cy="18" r="13" fill="#f4f7fb"/><path d="M156 66 Q164 24 206 26 Q248 28 252 62 Z" fill="' + k + '"/><path d="M152 62 Q204 46 256 58 L256 72 Q204 60 152 76 Z" fill="#f4f7fb"/>';
		if (p.hoed === 3) hoed = '<ellipse cx="222" cy="98" rx="88" ry="84" fill="#bfe9ff" fill-opacity=".2" stroke="' + k + '" stroke-width="8"/><path d="M160 62 Q178 34 206 28" fill="none" stroke="#fff" stroke-opacity=".8" stroke-width="8" stroke-linecap="round"/>';
		if (p.bril === 1) bril = '<path d="M158 88 L192 84" stroke="#0a1220" stroke-width="6"/><path d="M188 77 L244 77 Q247 110 218 112 Q190 110 188 77 Z" fill="#0a1220"/><path d="M198 84 L212 84 L203 100 Z" fill="#fff" fill-opacity=".35"/>';
		if (p.bril === 2) bril = '<path d="M158 88 L190 90" stroke="#0a1220" stroke-width="5"/><circle cx="215" cy="93" r="25" fill="#bfe9ff" fill-opacity=".25" stroke="#0a1220" stroke-width="5"/>';
		return '<svg viewBox="112 0 200 200" aria-hidden="true" focusable="false"><rect x="112" width="200" height="200" fill="' + ACHTER[p.achter] + '"/><circle cx="212" cy="104" r="92" fill="#fff" fill-opacity=".07"/>' +
			'<path d="M170 150 L176 202 L228 202 L232 150 Z" fill="#ffc93c"/><path d="M182 168 q10 -6 18 2 q2 12 -8 14 q-12 -2 -10 -16z" fill="#e07b24"/>' +
			'<rect x="176" y="18" width="12" height="44" rx="6" fill="#a0551c"/><circle cx="182" cy="18" r="12" fill="#7a4a1a"/><rect x="206" y="14" width="12" height="46" rx="6" fill="#a0551c"/><circle cx="212" cy="14" r="12" fill="#7a4a1a"/>' +
			'<path d="M150 110 Q150 60 205 58 L250 62 Q296 70 294 110 Q292 146 250 150 L196 152 Q150 150 150 110 Z" fill="#ffc93c"/><path d="M240 70 Q300 76 298 112 Q296 146 248 148 Q230 120 240 70 Z" fill="#ffe08a"/>' +
			'<circle cx="276" cy="100" r="5" fill="#7a4a1a"/><circle cx="284" cy="118" r="4" fill="#7a4a1a"/><path d="M252 134 Q272 142 290 130" fill="none" stroke="#7a4a1a" stroke-width="5" stroke-linecap="round"/>' +
			'<path d="M160 76 Q122 56 118 82 Q126 100 162 96 Z" fill="#f0a92c"/><path d="M156 82 Q132 70 130 84 Q138 94 158 92 Z" fill="#ff9fb9"/><path d="M168 120 q10 -8 20 0 q2 12 -10 14 q-12 -2 -10 -14z" fill="#e07b24"/>' +
			'<ellipse cx="214" cy="92" rx="15" ry="17" fill="#fff"/><circle cx="219" cy="94" r="9" fill="#0a1220"/><circle cx="222" cy="90" r="3" fill="#fff"/><path d="M196 68 Q214 60 230 70" fill="none" stroke="#7a4a1a" stroke-width="5" stroke-linecap="round"/>' +
			bril + hoed + "</svg>";
	}

	// ---------- de knop in de balk
	var stijl = document.createElement("style");
	stijl.textContent = ".zp-knop{flex:none;display:inline-flex;align-items:center;gap:8px;text-decoration:none;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.06);color:#f4f7fb;font-size:14px;font-weight:800;padding:4px 13px 4px 4px;border-radius:999px;transition:background .2s,transform .2s}" +
		".zp-knop:hover{background:rgba(198,255,61,.16);transform:translateY(-1px)}.zp-knop:focus-visible{outline:3px solid #4fb3ff;outline-offset:2px}" +
		".zp-knop .zp-foto{width:30px;height:30px;border-radius:50%;overflow:hidden;flex:none;display:block}.zp-knop svg{display:block;width:100%;height:100%}" +
		".zp-knop.leeg{border-color:rgba(198,255,61,.5)}.zp-knop .zp-naam{max-width:190px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
		"@media (max-width:1080px){.zp-knop .zp-naam{display:none}.zp-knop{padding:3px}}@media (max-width:420px){.zp-knop .zp-foto{width:26px;height:26px}}" +
		"header.balk.zp-smal nav>*{display:none!important}header.balk.zp-krap .naam{display:none!important}";
	document.head.appendChild(stijl);
	var knop = null;
	function toonKnop() {
		if (!knop) return;
		var p = lees(), tekst = p ? naam(p) : "Maak je profiel";
		knop.className = "zp-knop" + (p ? "" : " leeg");
		knop.title = p ? "Jouw profiel: " + tekst : tekst;
		knop.setAttribute("aria-label", knop.title);
		knop.innerHTML = '<span class="zp-foto">' + avatar(p || { kleur: 0, achter: 0, hoed: 0, bril: 0 }) + '</span><span class="zp-naam"></span>';
		knop.querySelector(".zp-naam").textContent = tekst;
		if (window.ZAPTOR_VRIENDEN) window.ZAPTOR_VRIENDEN.stip();
	}
	var balk = document.querySelector("header.balk .breed");
	if (balk) {
		knop = document.createElement("a");
		knop.href = "profiel.html";
		balk.appendChild(knop);
		toonKnop();
		// past niet alles in de balk? Dan eerst de menulinkjes weg en daarna de titel
		var kop = balk.parentNode, pas = function () {
			kop.classList.remove("zp-smal", "zp-krap");
			if (balk.scrollWidth > balk.clientWidth + 1) kop.classList.add("zp-smal");
			if (balk.scrollWidth > balk.clientWidth + 1) kop.classList.add("zp-krap");
		};
		pas();
		window.addEventListener("resize", pas);
		window.addEventListener("load", pas);
		if (document.fonts && document.fonts.ready) document.fonts.ready.then(pas);
		window.addEventListener("pageshow", toonKnop);
		window.addEventListener("storage", function (e) { if (e.key === SLEUTEL) toonKnop(); });
	}
	// Ziggy begroet je op de startpagina
	var groet = document.querySelector("[data-groet]"), ik = lees();
	if (groet && ik) groet.textContent = "Hoi " + naam(ik) + "!";

	window.ZAPTOR_PROFIEL = { schoon: schoon, kort: kort, cijfers: cijfers, badges: badges, lees: lees, bewaar: bewaar, wis: wis, toeval: toeval, naam: naam, echt: echt, keur: keurSpeler, isStukjes: isStukjes, avatar: avatar, code: code, uitCode: uitCode, getal: getal,
		woord1: WOORD1, woord2: WOORD2, kleuren: KLEUREN, achter: ACHTER, hoed: HOED, bril: BRIL, niet: NIET };
})();
