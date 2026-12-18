/* Zaptor Games: de ANONIEME teller. De eigenaar ziet in Zaptor Beheer (blad Cijfers) per game en per dag:
   hoe vaak de game gestart wordt, hoeveel toestellen ongeveer, hoelang er gespeeld wordt en waar spelers stoppen.
   - GEEN naam, GEEN sleutel van je profiel (pub), GEEN kenmerk, GEEN vaste code van je toestel. Wat er weggaat, hangt aan een
     toevalsgetal dat ELKE DAG nieuw is: zo kan niemand twee dagen aan elkaar koppelen, ook de eigenaar niet.
   - Alleen getallen per game: keer gestart, keer helemaal geladen, seconden gespeeld (alleen als het tabblad zichtbaar is),
     hoelang elk potje duurde (in 5 vakjes) en het scherm van de game waar je stopte (bv. "menu" of "laden").
   - Eén keer per dag per toestel een pakje (een nieuw pakje van dezelfde dag vervangt het vorige), versleuteld voor de computer
     van de eigenaar en met een klein bewijs van werk, via dezelfde doorgeefservers als "Fout of idee". Nooit tijdens het spelen
     (dat rekenwerk zou het spel doen haperen): pas op een gewone pagina van de site (portaal, infopagina, profiel...).
   - EERST VRAGEN (VRAAG_EERST = true): op een gewone pagina komt één keer de vraag "Mag Zaptor anoniem meetellen...?" JA/NEE.
     Voor een JA telt en stuurt deze browser niets. Veranderen kan in Instellingen (tandwiel): bij Uit is wat er lag meteen weg.
     Ook een browser met "Global Privacy Control" aan telt niet mee (en krijgt de vraag niet).
   - Op de eigen computer (localhost) wordt niets verstuurd, behalve in tests (window.zaptorBeheerTest).
   Games melden hun scherm met: JavaScriptBridge.eval("window.zaptorTel&&zaptorTel('scherm','menu')", true)
   (tools/scherm/scherm.gd doet dat vanzelf voor alle games, met ui.huidig). */
(function () {
	"use strict";
	if (window.ZAPTOR_TELLER) return;
	var OPSLAG = "zaptor_teller", UIT = "zaptor_teller_uit", DAG = 86400000, SOORT = 30078;
	var RELAYS = ["wss://relay.primal.net", "wss://relay.ditto.pub", "wss://nostr.data.haus"];
	// map van de game op de site -> id (zoals in games.js en cadeaus.js)
	var MAPPEN = { voetbal: "voetbal", spel: "zombiewoud", rit: "ziggyrit", schaak: "ziggyschaak", kasteel: "kasteelwacht", ruimte: "sterrenjacht", race: "zapkart", springen: "zapjump", loper: "rungame" };
	// grenzen per toestel per dag (Zaptor Beheer kijkt dezelfde grenzen na: wie sjoemelt, kan er maar zoveel bij doen)
	var MAX_N = 40, MAX_N_TOT = 60, MAX_S = 14400, MAX_S_TOT = 28800, MAX_SLEUTELS = 12, BEWAAR_DAGEN = 8;
	var TIK = 5000, DOOD = 90000, ELKE = 10 * 60000, PER_DAG = 8;
	var basis = document.currentScript && document.currentScript.src ? document.currentScript.src.replace(/[^\/]*$/, "") : "";
	var enc = window.TextEncoder ? new TextEncoder() : null;

	// ---------------------------------------------------------------- aan of uit
	// VRAAG_EERST = true: eerst vragen (opt-in). Pas na JA telt en stuurt deze browser iets. Zonder antwoord: niets.
	// Zet je dit ooit op false, dan telt elke browser mee tot iemand "Uit" kiest (opt-out). Verander dan ook licenties.html#meetellen.
	var VRAAG_EERST = true, KEUZE = "zaptor_teller_keuze";
	function keuze() { try { return localStorage.getItem(KEUZE) || (localStorage.getItem(UIT) === "1" ? "nee" : ""); } catch (e) { return "nee"; } }      // "ja", "nee" of "" (nog niet gevraagd)
	function zelfUit() { var k = keuze(); return k === "nee" || (VRAAG_EERST && k !== "ja"); }      // (niets bewaren mag: dan ook niet tellen)
	function isUit() { return zelfUit() || navigator.globalPrivacyControl === true; }
	function zetUit(uit) {
		try {
			localStorage.setItem(KEUZE, uit ? "nee" : "ja"); localStorage.removeItem(UIT);
			if (uit) { localStorage.removeItem(OPSLAG); mijn = null; }
			var v = document.getElementById("zaptor-tel-vraag"); if (v) v.remove();
			return true;
		} catch (e) { return false; }
	}

	// ---------------------------------------------------------------- bewaren (alleen in deze browser)
	function dag(ms) { var d = new Date(ms); return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
	function toeval(n) { var u = crypto.getRandomValues(new Uint8Array(n)), t = ""; for (var i = 0; i < u.length; i++) t += ("0" + u[i].toString(16)).slice(-2); return t; }
	function isO(o) { return !!o && typeof o === "object" && !Array.isArray(o); }
	function lees() {
		var o = null;
		try { o = JSON.parse(localStorage.getItem(OPSLAG) || "null"); } catch (e) {}
		if (!isO(o) || o.v !== 1) o = { v: 1 };
		if (!isO(o.dagen)) o.dagen = {};
		if (!isO(o.open)) o.open = {};
		if (!Array.isArray(o.st)) o.st = [];
		return o;
	}
	function bewaar(o) { if (isUit()) return; try { localStorage.setItem(OPSLAG, JSON.stringify(o)); } catch (e) {} }
	function dagVak(o, d) {
		var x = o.dagen[d];
		if (!isO(x) || !/^[0-9a-f]{32}$/.test(x.r) || !/^[0-9a-f]{64}$/.test(x.k) || !isO(x.g)) x = o.dagen[d] = { r: toeval(16), k: toeval(32), g: {}, v: 0, vs: 0 };
		return x;
	}
	function spelVak(x, s) {
		var g = x.g[s];
		if (!isO(g) || !Array.isArray(g.h) || !isO(g.q) || !isO(g.z)) g = x.g[s] = { n: 0, k: 0, s: 0, h: [0, 0, 0, 0, 0], q: {}, z: {} };
		return g;
	}
	function som(x, veld) { var t = 0; for (var s in x.g) if (isO(x.g[s])) t += Number(x.g[s][veld]) || 0; return t; }
	function somVan(m) { var t = 0; for (var k in m) t += Number(m[k]) || 0; return t; }
	function telOp(m, k, grens) {      // één erbij, hoogstens 12 verschillende (de rest heet "anders"), en nooit meer dan grens samen
		if (somVan(m) >= grens) return false;
		if (!m[k] && Object.keys(m).length >= MAX_SLEUTELS) k = "anders";
		m[k] = (m[k] || 0) + 1;
		return true;
	}
	function schoon(w) { w = String(w == null ? "" : w).toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 16); return w || "spel"; }
	function ruimOp(o) {
		var nu = Date.now(), grens = dag(nu - BEWAAR_DAGEN * DAG);
		Object.keys(o.dagen).forEach(function (d) { if (!/^\d{4}-\d\d-\d\d$/.test(d) || d < grens || d > dag(nu + DAG)) delete o.dagen[d]; });
		o.st = o.st.filter(function (t) { return typeof t === "number" && nu - t < DAG && t <= nu + 60000; });
		Object.keys(o.open).forEach(function (id) { var x = o.open[id]; if (!isO(x) || nu - x.t > DOOD || x.t > nu + 60000) sluit(o, id); });
	}
	// een potje is gedaan: hoelang duurde het en waar stopte je?
	function sluit(o, id) {
		var x = o.open[id]; delete o.open[id];
		if (!isO(x) || !o.dagen[x.d] || !isO(o.dagen[x.d].g[x.g])) return;
		var v = o.dagen[x.d], g = spelVak(v, x.g), s = Number(x.sec) || 0;
		var i = s < 60 ? 0 : s < 300 ? 1 : s < 900 ? 2 : s < 1800 ? 3 : 4;
		if (g.h.reduce(function (a, b) { return a + b; }, 0) < g.n) g.h[i]++;
		telOp(g.q, x.l ? schoon(x.w) : "laden", g.n);
		v.v++;
	}

	// ---------------------------------------------------------------- in een game: tellen
	var spel = "", mijn = null, vorig = 0, tikT = null;
	(function () {
		var p = location.pathname.split("/"), laatste = p[p.length - 1], map = p.length >= 2 && (laatste === "" || laatste === "index.html") ? p[p.length - 2] : "";
		if (Object.prototype.hasOwnProperty.call(MAPPEN, map)) spel = MAPPEN[map];
		if (/[?&]bench=/.test(location.search)) spel = "";      // (de meetstand van de tests telt niet)
	})();
	function gameLoopt() {      // (zelfde test als prestatie.js: het canvas staat er en het laadscherm is weg)
		var s = document.getElementById("status");
		return !!document.querySelector("canvas") && (!s || s.style.visibility === "hidden" || s.style.display === "none");
	}
	function begin() {
		if (!spel || mijn || isUit() || !window.crypto || !crypto.getRandomValues) return;
		var o = lees(); ruimOp(o);
		var nu = Date.now(), d = dag(nu), v = dagVak(o, d), g = spelVak(v, spel);
		if (g.n >= MAX_N || som(v, "n") >= MAX_N_TOT) { bewaar(o); return; }      // (vandaag al heel vaak gestart: niet meer tellen)
		g.n++; v.v++;
		mijn = toeval(6); o.open[mijn] = { g: spel, d: d, t: nu, sec: 0, l: 0, w: "", zs: [] };
		bewaar(o);
		vorig = nu;
		if (!tikT) tikT = setInterval(function () { tik(false); }, TIK);
	}
	function tik(telMee) {      // telMee: het tabblad is net verborgen, de tijd ervoor telt nog
		if (!mijn) return;
		if (isUit()) { mijn = null; return; }
		var nu = Date.now(), dt = Math.max(0, Math.min(TIK * 1.6, nu - vorig)) / 1000; vorig = nu;
		var o = lees(), x = o.open[mijn];
		if (!isO(x)) { mijn = null; return; }
		x.t = nu;
		var loopt = gameLoopt();
		if (loopt && !x.l) {
			x.l = 1;
			var v0 = o.dagen[x.d];
			if (v0 && isO(v0.g[x.g])) { var g0 = v0.g[x.g]; if (g0.k < g0.n) { g0.k++; v0.v++; } }
		}
		if (loopt && dt > 0 && (telMee || !document.hidden)) {
			var v = dagVak(o, dag(nu)), g = spelVak(v, x.g), bij = Math.min(dt, MAX_S - g.s, MAX_S_TOT - som(v, "s"));
			if (bij > 0) { g.s = Math.round((g.s + bij) * 10) / 10; v.v++; }
			x.sec = Math.round((x.sec + dt) * 10) / 10;
		}
		bewaar(o);
	}
	function scherm(w) {
		if (!mijn || isUit()) return;
		w = schoon(w);
		var o = lees(), x = o.open[mijn];
		if (!isO(x) || x.w === w) return;
		x.w = w;
		if (!Array.isArray(x.zs)) x.zs = [];
		if (x.zs.indexOf(w) < 0 && x.zs.length < 16 && o.dagen[x.d]) {      // (hoeveel potjes kwamen tot op dit scherm)
			x.zs.push(w);
			var g = spelVak(o.dagen[x.d], x.g);
			if (telOp(g.z, w, g.n * MAX_SLEUTELS)) o.dagen[x.d].v++;
		}
		bewaar(o);
	}
	function stop() {
		if (!mijn) return;
		tik(true);
		var o = lees(); sluit(o, mijn); mijn = null; bewaar(o);
	}
	if (spel) {
		begin();
		document.addEventListener("visibilitychange", function () { if (document.hidden) tik(true); else vorig = Date.now(); });
		window.addEventListener("pagehide", stop);
		window.addEventListener("pageshow", function (e) { if (e.persisted) begin(); });      // (terug naar de game met de knop Terug)
	}

	// ---------------------------------------------------------------- versturen (alleen op een gewone pagina, nooit tijdens het spelen)
	var KS = null;
	function sha256(b) {
		if (!KS) { KS = []; for (var n = 2, p; KS.length < 64; n++) { for (p = 2; p * p <= n; p++) if (n % p === 0) break; if (p * p > n) KS.push((Math.pow(n, 1 / 3) % 1) * 4294967296 | 0); } }
		var L = b.length, m = new Uint8Array(((L + 72) >> 6) << 6), w = new Int32Array(64), h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
		m.set(b); m[L] = 128; var dv = new DataView(m.buffer); dv.setUint32(m.length - 4, L * 8);
		for (var o = 0; o < m.length; o += 64) {
			for (var i = 0; i < 16; i++) w[i] = dv.getInt32(o + 4 * i);
			for (i = 16; i < 64; i++) { var x = w[i - 15], y = w[i - 2]; w[i] = w[i - 16] + ((x >>> 7 | x << 25) ^ (x >>> 18 | x << 14) ^ (x >>> 3)) + w[i - 7] + ((y >>> 17 | y << 15) ^ (y >>> 19 | y << 13) ^ (y >>> 10)) | 0; }
			var a = h[0], bb = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], k = h[7];
			for (i = 0; i < 64; i++) {
				var t1 = k + ((e >>> 6 | e << 26) ^ (e >>> 11 | e << 21) ^ (e >>> 25 | e << 7)) + ((e & f) ^ (~e & g)) + KS[i] + w[i] | 0;
				var t2 = ((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + ((a & bb) ^ (a & c) ^ (bb & c)) | 0;
				k = g; g = f; f = e; e = d + t1 | 0; d = c; c = bb; bb = a; a = t1 + t2 | 0;
			}
			h[0] = h[0] + a | 0; h[1] = h[1] + bb | 0; h[2] = h[2] + c | 0; h[3] = h[3] + d | 0; h[4] = h[4] + e | 0; h[5] = h[5] + f | 0; h[6] = h[6] + g | 0; h[7] = h[7] + k | 0;
		}
		var u = new Uint8Array(32), uv = new DataView(u.buffer); for (i = 0; i < 8; i++) uv.setInt32(4 * i, h[i]);
		return u;
	}
	function b64(u) { u = new Uint8Array(u); var t = ""; for (var i = 0; i < u.length; i++) t += String.fromCharCode(u[i]); return btoa(t); }
	function van(t) { var b = atob(t), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
	function hash(t) { return crypto.subtle.digest("SHA-256", typeof t === "string" ? enc.encode(t) : t).then(function (h) { return new Uint8Array(h); }); }
	// het bewijs van werk (zelfde als werk() in beheer.js en U.Werk in Zaptor Beheer): de eerste 16 bits zijn 0
	async function werk(c) {
		var d = Array.from(await hash(c)).map(function (x) { return ("0" + x.toString(16)).slice(-2); }).join("");
		for (var w = 0; ; w++) {
			var u = sha256(enc.encode("zpow|" + d + "|" + w));
			if (u[0] === 0 && u[1] === 0) return String(w);
			if (w % 5000 === 4999) await new Promise(function (r) { setTimeout(r, 0); });      // (kleine stukjes: de pagina blijft vlot)
		}
	}
	// zoals pakIn(o, zonderNaam) in beheer.js: een wegwerpsleutel, dus niemand weet van wie het komt; alleen Zaptor Beheer kan het openen
	async function pakIn(o, K) {
		var los = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
		var pub = b64(await crypto.subtle.exportKey("raw", los.publicKey)), j = JSON.stringify(o);
		var brief = enc.encode(JSON.stringify({ p: pub, j: j, g: b64(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, los.privateKey, enc.encode("zaptor-post|" + j))) }));
		var dh = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
		var baas = await crypto.subtle.importKey("raw", van(K.e), { name: "ECDH", namedCurve: "P-256" }, false, []);
		var deel = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: baas }, dh.privateKey, 256)), voor = enc.encode("zbv1|"), s = new Uint8Array(voor.length + 32);
		s.set(voor); s.set(deel, voor.length);
		var iv = crypto.getRandomValues(new Uint8Array(16)), k = await crypto.subtle.importKey("raw", await hash(s), "AES-CBC", false, ["encrypt"]);
		var c = b64(await crypto.subtle.encrypt({ name: "AES-CBC", iv: iv }, k, brief));
		return JSON.stringify({ p: b64(await crypto.subtle.exportKey("raw", dh.publicKey)), i: b64(iv), c: c, w: await werk(c) });
	}
	function laad(naam) { return new Promise(function (klaar) { var s = document.createElement("script"); s.src = basis + naam; s.onload = s.onerror = function () { klaar(); }; document.head.appendChild(s); }); }
	function verstuur(ev) {
		return Promise.all(RELAYS.map(function (u) {
			return new Promise(function (klaar) {
				var q, tm = setTimeout(function () { try { q.close(); } catch (e) {} klaar(false); }, 7000);
				try { q = new WebSocket(u); } catch (e) { clearTimeout(tm); klaar(false); return; }
				q.onopen = function () { q.send(ev); };
				q.onerror = function () { clearTimeout(tm); klaar(false); };
				q.onmessage = function (e) { var d; try { d = JSON.parse(e.data); } catch (x) { return; } if (d[0] === "OK") { clearTimeout(tm); try { q.close(); } catch (x) {} klaar(d[2] === true); } };
			});
		})).then(function (a) { return a.some(Boolean); });
	}
	function pakje(d, x) {      // alleen getallen en vaste schermnamen
		var g = {};
		Object.keys(x.g).forEach(function (s) {
			var y = x.g[s]; if (!isO(y) || !y.n && !y.s) return;
			g[s] = { n: y.n | 0, k: y.k | 0, s: Math.round(y.s) | 0, h: y.h.slice(0, 5).map(function (z) { return z | 0; }), q: y.q, z: y.z };
		});
		return { k: "tel", id: toeval(5), t: Date.now(), d: d, r: x.r, g: g };
	}
	function lokaal() { return /^(localhost|127\.|\[::1\])/.test(location.hostname) && !window.zaptorBeheerTest && !window.zaptorLauncher; }
	function kan() { return !!(window.crypto && crypto.subtle && crypto.getRandomValues && window.WebSocket && window.BigInt && enc && window.Promise); }
	var bezig = false;
	async function stuur(dwing) {      // true = er ging iets weg
		if (bezig || isUit() || !kan() || lokaal()) return false;
		var o = lees(); ruimOp(o); bewaar(o);
		var nu = Date.now();
		if (!dwing && ((o.st.length && nu - o.st[o.st.length - 1] < ELKE) || o.st.length >= PER_DAG)) return false;
		var klaar = Object.keys(o.dagen).sort().filter(function (d) { var x = o.dagen[d]; return x.v > x.vs && Object.keys(pakje(d, x).g).length > 0; });
		if (!klaar.length) return false;
		bezig = true;
		var ok = false;
		try {
			if (!window.ZAPTOR_BEHEERSLEUTEL) await laad("beheer_sleutel.js");
			var K = window.ZAPTOR_BEHEERSLEUTEL;
			if (!K || !K.e || !K.n) return false;
			if (!window.zaptorNet) await laad("online.js");
			if (!window.zaptorNet || !window.zaptorNet.kan()) return false;
			for (var i = 0; i < klaar.length && i < 2; i++) {
				var d = klaar[i], x = o.dagen[d], v = x.v, pak = await pakIn(pakje(d, x), K);
				var ev = window.zaptorNet.maak("zaptorgames/tel/" + K.n.slice(0, 24), pak, SOORT, [["d", "zt"], ["expiration", String(Math.floor((Date.now() + 9 * DAG) / 1000))]], window.zaptorNet.sleutel(x.k));
				if (await verstuur(ev)) {
					ok = true;
					var o2 = lees(); if (o2.dagen[d] && o2.dagen[d].r === x.r) o2.dagen[d].vs = v; o2.st.push(Date.now()); bewaar(o2);
				}
			}
		} catch (e) {} finally { bezig = false; }
		return ok;
	}
	// een gewone pagina (geen game, en ook geen game in een kader op deze pagina): even na het laden versturen wat klaarligt
	if (!spel) {
		var o0 = null; try { o0 = localStorage.getItem(OPSLAG); } catch (e) {}
		if (o0) setTimeout(function () {
			if (document.hidden || document.querySelector("iframe[src*='index.html']") || document.querySelector(".scherm iframe")) return;
			var o = lees(); ruimOp(o); bewaar(o);      // (potjes die nooit netjes stopten, zijn nu ook gedaan)
			stuur(false);
		}, 4000 + Math.random() * 4000);
	}

	// ---------------------------------------------------------------- de vraag (één keer, op een gewone pagina, nooit in een game)
	// Zolang er geen antwoord is, telt en stuurt deze browser NIETS. Het antwoord kan je altijd veranderen bij Instellingen.
	function vraag() {
		if (!VRAAG_EERST || keuze() !== "" || navigator.globalPrivacyControl === true || document.getElementById("zaptor-tel-vraag")) return;
		try { localStorage.setItem("zaptor_teller_test", "1"); localStorage.removeItem("zaptor_teller_test"); } catch (e) { return; }      // (niets bewaren mag: dan ook niet vragen)
		if (document.querySelector(".scherm iframe") || document.querySelector("iframe[src*='index.html']")) return;      // (er wordt hier gespeeld: niet storen)
		var v = document.createElement("div"); v.id = "zaptor-tel-vraag"; v.setAttribute("role", "region"); v.setAttribute("aria-label", "Anoniem meetellen");
		v.style.cssText = "display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px;margin:12px auto;padding:12px 16px;max-width:900px;box-sizing:border-box;background:#14213a;border:2px solid #c6ff3d;border-radius:14px;color:#f4f7fb;font:600 15px/1.4 system-ui,'Segoe UI',sans-serif";
		var t = document.createElement("span"); t.style.cssText = "flex:1 1 240px"; t.textContent = "Mag Zaptor anoniem meetellen hoe vaak je speelt? Er gaat geen naam mee. ";
		var a = document.createElement("a"); a.href = basis + "licenties.html#meetellen"; a.textContent = "Meer uitleg"; a.style.cssText = "color:#c6ff3d;white-space:nowrap"; t.appendChild(a);
		function knop(tekst, ja) {
			var b = document.createElement("button"); b.type = "button"; b.textContent = tekst;
			b.style.cssText = "min-width:76px;padding:9px 16px;border-radius:10px;border:0;cursor:pointer;font:800 15px system-ui,'Segoe UI',sans-serif;" + (ja ? "background:#c6ff3d;color:#0a1624" : "background:#24365c;color:#f4f7fb");
			b.addEventListener("click", function () { zetUit(!ja); });
			return b;
		}
		var r = document.createElement("span"); r.style.cssText = "display:flex;gap:10px"; r.appendChild(knop("JA", true)); r.appendChild(knop("NEE", false));
		v.appendChild(t); v.appendChild(r);
		var m = document.querySelector("main");
		if (m) m.insertBefore(v, m.firstChild); else document.body.insertBefore(v, document.body.firstChild);
	}
	if (!spel && VRAAG_EERST) { if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", vraag); else vraag(); }

	window.zaptorTel = function (wat, waar) { if (wat === "scherm") scherm(waar); };
	window.ZAPTOR_TELLER = {
		uit: isUit, zelfUit: zelfUit, zetUit: zetUit, keuze: keuze, vraagEerst: VRAAG_EERST, vraag: vraag, stuur: stuur, spel: function () { return spel; },
		stand: function () { return lees(); },      // (wat er in deze browser klaarligt: alleen getallen)
		tik: function () { tik(false); }
	};
})();
