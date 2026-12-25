/* The Football Game: ZAPTOR-RANG (Elo) die iedereen kan nakijken, zonder eigen server. Zelfde idee als Ziggy Schaak
   (schaak_elo.js), maar een APARTE ketting: schaak blijft precies zoals het was.
   - Je rang is een KETTING van ondertekende stukjes in je eigen browser (localStorage "zaptor_voetbal_keten"),
     ondertekend met de sleutel van je profiel (ECDSA P-256, dezelfde sleutel als je vriendcode en je #kenmerk).
     WIE je bent voor de rang = je volledige publieke sleutel (het #kenmerk is alleen om te tonen).
   - Een ranglijstmatch: allebei zetten we eerst een "begin" in onze ketting (s). Op het einde ondertekenen we ALLEBEI
     dezelfde uitslag (u): wie, de eindstand, hoe lang er gespeeld werd, de punten voor en na van allebei en de vorige
     schakel van allebei. Alleen met twee handtekeningen verandert je rang.
   - Wie weggaat tijdens een match: bij de volgende start zet zijn eigen spel een verlies (v) in zijn ketting. Wie bleef,
     kreeg geen uitslag (x); komt het verlies van de ander later binnen (via vrienden, groep of klas), dan zet die het
     als winst (w) in zijn ketting.
   - Vrienden, groep en klas krijgen alleen een kort "bewijs" (punten, matchen, lengte, laatste schakel) en vragen de
     schakels die ze nog niet hebben. Ze rekenen ALLES zelf na vanaf 1000. Klopt er iets niet: "niet bevestigd".
     Er is GEEN lijst van iedereen: je ziet alleen de rang van je vrienden, je groep en je klas.
   - Tegen valsspelen met een tweede account: tegen dezelfde speler tellen max. 3 matchen per 7 dagen; een tegenstander
     met minder dan 5 matchen geeft maar de helft; je eerste 10 matchen kom je niet boven 1200; per 7 dagen max. +300;
     de punten van de tegenstander tellen hoogstens 400 verschil; een match moet minstens 60 seconden duren.
   - Tegen Robo Ziggy telt nooit (een robot heeft geen profiel en kan niet ondertekenen; de game vraagt het ook niet).
   - Wat we NIET kunnen zien: twee echte spelers die afspreken (dat remmen de regels hierboven af). */
(function () {
	"use strict";
	if (window.zaptorVoetbal) return;
	var kan = !!(window.crypto && crypto.subtle && window.TextEncoder && window.Promise && window.Map && window.atob);
	var enc = kan ? new TextEncoder() : null;
	var T32 = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
	var R = { START: 1000, BODEM: 100, K_NIEUW: 40, K_GEWOON: 20, NIEUW_TOT: 20, EERSTE: 10, EERSTE_MAX: 200, ZELFDE: 3, JONG: 5, VERSCHIL: 400, WEEK_WINST: 300, MIN_SEC: 60 };
	var DAG = 864e5, WEEK = 7 * DAG, BEGIN_T = Date.UTC(2026, 11, 1), MAX_KETEN = 4000, STUK = 6, MAX_GEZIEN = 120;
	// zo kan een match eindigen (de game zegt het): tijd om, golden goal, strafschoppen, opgegeven, de ander is weg
	var TELT = ["einde", "golden", "strafschoppen", "opgegeven", "weg"];
	var DIVISIES = [[0, "Brons", "cd7f32"], [1100, "Zilver", "c8d3e0"], [1250, "Goud", "ffd23f"], [1400, "Diamant", "5ec8ff"], [1600, "Kampioen", "c6ff3d"]];
	var KETEN = "zaptor_voetbal_keten", MIJN = "zaptor_voetbal_mijn", OPEN = "zaptor_voetbal_open", WACHT = "zaptor_voetbal_wacht", GEZIEN = "zaptor_voetbal_gezien", KAPOT = "zaptor_voetbal_kapot";

	// ---------------------------------------------------------------- hulpjes
	function b64(u) { var t = ""; u = new Uint8Array(u); for (var i = 0; i < u.length; i++) t += String.fromCharCode(u[i]); return btoa(t); }
	function vanB64(t) { var b = atob(t), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
	function url64(t) { t = t.replace(/-/g, "+").replace(/_/g, "/"); while (t.length % 4) t += "="; return vanB64(t); }
	function sha(tekst, bytes) {
		var a = enc.encode(tekst), u = new Uint8Array(a.length + (bytes ? bytes.length : 0));
		u.set(a); if (bytes) u.set(bytes, a.length);
		return crypto.subtle.digest("SHA-256", u).then(function (h) { return new Uint8Array(h); });
	}
	function naar32(u, n) { var bits = 0, w = 0, t = "", i = 0; while (t.length < n) { if (bits < 5) { w = (w << 8 | u[i++]) & 0xffff; bits += 8; } bits -= 5; t += T32[w >> bits & 31]; } return t; }
	function isPub(p) { return typeof p === "string" && p.length === 88 && /^[A-Za-z0-9+/]{87}=$/.test(p); }
	function isInt(x, min, max) { return typeof x === "number" && Math.floor(x) === x && x >= min && x <= max; }
	function isId(x) { return typeof x === "string" && /^[a-z0-9]{16}$/.test(x); }
	function klem(x, a, b) { return Math.max(a, Math.min(b, x)); }
	function entHash(j) { return sha("zv1|" + j).then(function (h) { return b64(h).slice(0, 43); }); }
	var kenmerken = new Map();
	function kenmerk(pub) {
		if (kenmerken.has(pub)) return Promise.resolve(kenmerken.get(pub));
		return sha("zaptor-naam|", vanB64(pub)).then(function (h) { var k = naar32(h, 5); if (kenmerken.size > 800) kenmerken.clear(); kenmerken.set(pub, k); return k; });
	}
	// WIE is iemand voor de rang? Altijd de volledige publieke sleutel.
	function wie(pub) { return Promise.resolve(pub); }
	var sleutels = new Map(), goed = new Map();
	function klopt(pub, tekst, g) {
		if (!isPub(pub) || typeof g !== "string" || g.length !== 88 || typeof tekst !== "string") return Promise.resolve(false);
		var id = pub + g;
		if (goed.has(id)) return Promise.resolve(goed.get(id) === tekst);
		var s = sleutels.has(pub) ? Promise.resolve(sleutels.get(pub)) : crypto.subtle.importKey("raw", vanB64(pub), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]).then(function (k) { if (sleutels.size > 400) sleutels.clear(); sleutels.set(pub, k); return k; });
		return s.then(function (k) { return crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, k, vanB64(g), enc.encode(tekst)); })
			.then(function (ok) { if (ok) { if (goed.size > 3000) goed.clear(); goed.set(id, tekst); } return !!ok; }).catch(function () { return false; });
	}
	function divisie(r) { var d = DIVISIES[0]; DIVISIES.forEach(function (x) { if (r >= x[0]) d = x; }); return { naam: d[1], kleur: d[2], van: d[0] }; }

	// ---------------------------------------------------------------- de uitslag van een match
	// klopt de uitslag met de eindstand? sc = [goals host, goals gast], u = score van de host (1, 0.5, 0)
	function okUitslag(b) {
		if (!Array.isArray(b.sc) || b.sc.length !== 2 || !isInt(b.sc[0], 0, 99) || !isInt(b.sc[1], 0, 99)) return false;
		if ([0, 0.5, 1].indexOf(b.u) < 0 || typeof b.r !== "string" || b.r.length > 20 || !isInt(b.s, 0, 7200)) return false;
		if (b.r === "weg" || b.r === "opgegeven") return b.u !== 0.5;
		if (b.r === "strafschoppen") return b.sc[0] === b.sc[1] && b.u !== 0.5;
		return b.u === (b.sc[0] > b.sc[1] ? 1 : (b.sc[0] < b.sc[1] ? 0 : 0.5));
	}
	function teltMatch(r, s) { return TELT.indexOf(r) >= 0 && typeof s === "number" && s >= R.MIN_SEC; }

	// ---------------------------------------------------------------- de Elo-regels (alleen hier, de game rekent niet zelf)
	function verwacht(ra, rb) { return 1 / (1 + Math.pow(10, (rb - ra) / 400)); }
	function reken(st, tr, tn, score, ken, d) {
		var r = st.r, n = st.n, zelfde = 0, winst = 0;
		tn = klem(Math.floor(tn) || 0, 0, 999999);
		tr = klem(Math.floor(tr) || R.START, R.BODEM, 3500);
		tr = klem(tr, R.START - 40 * tn, R.START + 40 * tn);         // wie weinig speelde, kan niet ver van 1000 zitten
		tr = klem(tr, r - R.VERSCHIL, r + R.VERSCHIL);               // hoogstens 400 verschil telt
		st.hist.forEach(function (h) { if (h[0] > d - WEEK) { if (h[1] === ken) zelfde++; if (h[2] > 0) winst += h[2]; } });
		if (zelfde >= R.ZELFDE) return { na: r, telt: false, waarom: "zelfde" };
		var x = (n < R.NIEUW_TOT ? R.K_NIEUW : R.K_GEWOON) * (score - verwacht(r, tr));
		if (tn < R.JONG) x /= 2;
		if (x > 0) x = Math.min(x, Math.max(0, R.WEEK_WINST - winst));
		var na = Math.max(R.BODEM, Math.round(r + x));
		if (n < R.EERSTE && na > r) na = Math.min(na, Math.max(r, R.START + R.EERSTE_MAX));
		return { na: na, telt: true };
	}
	function nieuweStaat() { return { r: R.START, n: 0, len: 0, h: "", d: 0, open: null, ids: {}, idl: [], hist: [], tegen: {}, w: 0, g: 0, l: 0 }; }
	function kopie(st) { return JSON.parse(JSON.stringify(st)); }
	function zetId(st, id, w) { if (!(id in st.ids)) { st.idl.push(id); if (st.idl.length > 400) delete st.ids[st.idl.shift()]; } st.ids[id] = w; }
	function pasToe(st, telt, tr, tn, score, ken, d, a) {
		var res = telt ? reken(st, tr, tn, score, ken, d) : { na: st.r, telt: false };
		if (a !== res.na) throw "punten";
		if (res.telt) {
			var delta = res.na - st.r;
			st.hist.push([d, ken, delta]);
			st.hist = st.hist.filter(function (h) { return h[0] > d - WEEK - DAG; }).slice(-80);
			st.tegen[ken] = (st.tegen[ken] || 0) + delta;
			st.n++;
			if (score > 0.6) st.w++; else if (score > 0.4) st.g++; else st.l++;
		}
		st.r = res.na;
	}
	// één schakel nakijken: geeft de nieuwe staat, of een fout (tekst)
	function stap(st, e, eig, nu) {
		var b = null;
		try { b = e && typeof e.j === "string" && e.j.length < 8000 ? JSON.parse(e.j) : null; } catch (x) { b = null; }
		if (!b || b.zv !== 1 || !isInt(b.d, BEGIN_T, nu + DAG) || b.d < st.d - DAG || !isId(b.id)) return Promise.reject("vorm");
		if (st.len >= MAX_KETEN) return Promise.reject("te lang");
		var nieuw = kopie(st), o = st.open, h;
		return entHash(e.j).then(function (x) {
			h = x;
			if (b.t === "s") {
				if (o) throw "nog open";
				if (b.p !== st.h) throw "gat";
				if (b.id in st.ids) throw "dubbel";
				if (!isPub(b.o) || b.o === eig || (b.k !== 0 && b.k !== 1) || b.r !== st.r || b.n !== st.n || !isInt(b.or, 1, 4000) || !isInt(b.on, 0, 999999)) throw "start";
				return klopt(eig, e.j, e.g).then(function (ok) {
					if (!ok) throw "handtekening";
					nieuw.open = { id: b.id, o: b.o, k: b.k, or: b.or, on: b.on, h: h, e: { j: e.j, g: e.g } };
					zetId(nieuw, b.id, "s");
				});
			}
			if (b.t === "w") {
				if (o) throw "nog open";
				if (b.p !== st.h) throw "gat";
				var was = st.ids[b.id], l = b.l, s = null, v = null;
				if (typeof was !== "string" || was.slice(0, 2) !== "x|") throw "dubbel";       // geen match, of al geteld
				var L = was.slice(2);
				try { s = JSON.parse(l[0].j); v = JSON.parse(l[1].j); } catch (x) { throw "bewijs"; }
				if (!s || !v || l.length !== 2 || s.t !== "s" || v.t !== "v" || s.id !== b.id || v.id !== b.id || s.o !== eig || !isInt(s.r, 1, 4000) || !isInt(s.n, 0, 999999)) throw "bewijs";
				return Promise.all([entHash(l[0].j), klopt(L, l[0].j, l[0].g), klopt(L, l[1].j, l[1].g), klopt(eig, e.j, e.g), wie(L)]).then(function (x) {
					if (v.p !== x[0] || !x[1] || !x[2]) throw "bewijs";
					if (!x[3]) throw "handtekening";
					pasToe(nieuw, true, s.r, s.n, 1, x[4], b.d, b.a);
					zetId(nieuw, b.id, "w");
				});
			}
			if (!o || o.id !== b.id) throw "geen begin";
			if (b.t === "u") {
				var k = o.k, p = [b.w, b.z];
				if (p[k] !== eig || p[1 - k] !== o.o || !Array.isArray(b.p) || b.p[k] !== o.h || !Array.isArray(b.v) || !Array.isArray(b.c) || !Array.isArray(b.a)) throw "uitslag";
				if (b.v[k] !== st.r || b.c[k] !== st.n || b.v[1 - k] !== o.or || b.c[1 - k] !== o.on) throw "punten voor";
				if (!okUitslag(b)) throw "uitslag";
				if (!Array.isArray(e.g) || e.g.length !== 2) throw "handtekening";
				return Promise.all([klopt(b.w, e.j, e.g[0]), klopt(b.z, e.j, e.g[1]), wie(o.o)]).then(function (x) {
					if (!x[0] || !x[1]) throw "handtekening";
					pasToe(nieuw, teltMatch(b.r, b.s), o.or, o.on, k === 0 ? b.u : 1 - b.u, x[2], b.d, b.a[k]);
					nieuw.open = null; zetId(nieuw, b.id, "u");
				});
			}
			if (b.p !== o.h) throw "gat";
			if (b.t === "v") return Promise.all([klopt(eig, e.j, e.g), wie(o.o)]).then(function (x) {
				if (!x[0]) throw "handtekening";
				pasToe(nieuw, true, o.or, o.on, 0, x[1], b.d, b.a);
				nieuw.open = null; zetId(nieuw, b.id, "v");
			});
			if (b.t === "x") return klopt(eig, e.j, e.g).then(function (ok) {
				if (!ok) throw "handtekening";
				nieuw.open = null; zetId(nieuw, b.id, "x|" + o.o);
			});
			throw "soort";
		}).then(function () { nieuw.len++; nieuw.h = h; nieuw.d = Math.max(st.d, b.d); return nieuw; });
	}
	function ketenVan(st, lijst, eig, nu, elk) {
		var p = Promise.resolve(st);
		lijst.forEach(function (e) { p = p.then(function (s) { return stap(s, e, eig, nu).then(function (n) { if (elk) elk(n, e, s); return n; }); }); });
		return p;
	}
	// ---------------------------------------------------------------- uitslagen per week (voor de groepscompetitie, voetbal_duo.js)
	// een ondertekende uitslag (t: "u") kort: [id, d, s, host, gast, goals host, goals gast, wie won de strafschoppen (0/1/-1)]
	function kortU(j) {
		var b = null;
		try { b = JSON.parse(j); } catch (x) { return null; }
		if (!b || b.t !== "u" || !isId(b.id) || !isPub(b.w) || !isPub(b.z) || !Array.isArray(b.sc) || !isInt(b.d, BEGIN_T, 9e15)) return null;
		return [b.id, b.d, isInt(b.s, 0, 7200) ? b.s : 0, b.w, b.z, b.sc[0], b.sc[1], b.r === "strafschoppen" || b.r === "weg" || b.r === "opgegeven" ? (b.u === 1 ? 0 : 1) : -1];
	}
	// week 0 begint op maandag 7 december 2026 (zoals s2_dag.gd in de game), per dag in UTC
	function weekVan(ms) { var d = new Date(ms); return Math.floor(Math.round((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(2026, 11, 7)) / DAG) / 7); }
	function alsBewijs(u) { return { id: u[0], soort: "rang", d: u[1], s: u[2], ok: true, ploegen: [[u[3]], [u[4]]], sc: [u[5], u[6]], w: u[7] }; }
	function isClaim(c) { return Array.isArray(c) && c.length === 4 && isInt(c[0], R.BODEM, 3500) && isInt(c[1], 0, 999999) && isInt(c[2], 0, MAX_KETEN) && (c[2] === 0 ? c[3] === "-" : typeof c[3] === "string" && /^[A-Za-z0-9+/]{12}$/.test(c[3])); }

	// ---------------------------------------------------------------- één speler (de echte in de browser, of een testspeler)
	// opslag: { lees(k), zet(k, w) }; sleutel(): Promise<{ pub, priv }> of null; klok(): ms
	function maak(opslag, sleutel, klok) {
		var nu = klok || function () { return Date.now(); };
		var mij = null, st = null, lijst = [], reset = false, rij = Promise.resolve(), rij2 = Promise.resolve(), bezig = null;
		function lees(k) { return opslag.lees(k); }
		function zet(k, w) { return opslag.zet(k, w); }
		function inRij(f) { var p = rij.then(f); rij = p.catch(function () {}); return p; }
		function bewaar() { zet(KETEN, { p: mij.pub, l: lijst }); zet(MIJN, { p: mij.pub, st: st, reset: reset ? 1 : 0 }); }
		// (opnieuw) laden en mijn eigen ketting nakijken. Kapot? Dan opzij zetten en opnieuw beginnen bij 1000.
		function laad() {
			return Promise.resolve(sleutel()).then(function (s) {
				if (!s) { mij = null; st = null; lijst = []; return null; }
				return kenmerk(s.pub).then(function (ken) {
					mij = { pub: s.pub, priv: s.priv, ken: ken };
					var k = lees(KETEN), c = lees(MIJN);
					lijst = k && k.p === s.pub && Array.isArray(k.l) ? k.l : [];
					reset = !!(c && c.p === s.pub && c.reset);
					if (!lijst.length) { st = nieuweStaat(); return st; }
					var snel = c && c.p === s.pub && c.st && c.st.len === lijst.length ? entHash(lijst[lijst.length - 1].j).then(function (h) { return h === c.st.h ? c.st : null; }) : Promise.resolve(null);
					return snel.then(function (x) {
						if (x) { st = x; return st; }
						return ketenVan(nieuweStaat(), lijst, s.pub, nu()).then(function (n) { st = n; bewaar(); return st; }, function () {
							zet(KAPOT, { p: s.pub, l: lijst, t: nu() });
							lijst = []; st = nieuweStaat(); reset = true; bewaar();
							return st;
						});
					});
				});
			});
		}
		function teken(tekst) { return crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, mij.priv, enc.encode(tekst)).then(b64); }
		function voegToe(e) { return stap(st, e, mij.pub, nu()).then(function (n) { lijst.push(e); st = n; bewaar(); return n; }); }
		function zelf(b) { var j = JSON.stringify(b); return teken(j).then(function (g) { return voegToe({ j: j, g: g }); }); }
		function nodigMij() { if (!mij || !st) throw "geen profiel"; }
		function verlaten() {
			var o = st.open;
			return wie(o.o).then(function (ken) {
				var a = reken(st, o.or, o.on, 0, ken, nu()).na;
				return zelf({ zv: 1, t: "v", id: o.id, p: o.h, d: nu(), a: a });
			});
		}
		function sluitX(r) {
			var o = st.open;
			if (!o) return Promise.resolve(st);
			return zelf({ zv: 1, t: "x", id: o.id, p: o.h, d: nu(), r: r === "weg" ? "weg" : "geen" }).then(function (n) {
				if (r === "weg") { var w = lees(WACHT); w = Array.isArray(w) ? w : []; w.push({ id: o.id, o: o.o, t: nu() }); zet(WACHT, w.slice(-30)); }
				zet(OPEN, null);
				return n;
			});
		}
		// een match die nog open staat (spel dicht, of weg): opruimen voor je verder speelt
		function opruimen() {
			if (!st || !st.open) return Promise.resolve(null);
			var m = lees(OPEN), o = st.open, voor = st.r;
			var p = m && m.id === o.id && typeof m.s === "number" && m.s > 0 ? sluitX(m.weg ? "weg" : "geen") : verlaten();
			return p.then(function () { zet(OPEN, null); return { wat: m && m.s > 0 ? "x" : "v", delta: st.r - voor }; });
		}
		// winst uit een verlies dat de ander later in zijn ketting zette
		function probeerClaims() {
			if (!mij || !st || st.open) return Promise.resolve();
			var w = lees(WACHT); w = Array.isArray(w) ? w : [];
			var p = Promise.resolve(), over = [];
			w.forEach(function (x) {
				if (nu() - x.t > 60 * DAG) return;
				if (!x.b || st.ids[x.id] !== "x|" + x.o) { if (st.ids[x.id] === "x|" + x.o) over.push(x); return; }
				p = p.then(function () {
					var s = JSON.parse(x.b[0].j);
					return wie(x.o).then(function (ken) {
						var a = reken(st, s.r, s.n, 1, ken, nu()).na;
						return zelf({ zv: 1, t: "w", id: x.id, p: st.h, d: nu(), a: a, l: x.b });
					}).catch(function () {});
				});
			});
			return p.then(function () { zet(WACHT, over); });
		}
		function gezien() { var g = lees(GEZIEN); return g && typeof g === "object" && !Array.isArray(g) ? g : {}; }
		function zelfde(c, s) { return c[2] === s.len && c[3] === s.h.slice(0, 12) && c[0] === s.r && c[1] === s.n; }
		function oud(c, g) { return c[2] > 0 && c[2] < g.st.len && g.hs[c[2]] === c[3]; }
		// mijn nieuwe punten na deze uitslag (u = mijn score)
		function na(a) {
			nodigMij();
			var o = st.open;
			if (!o || o.id !== a.id) throw "geen match";
			if (!teltMatch(a.r, a.s)) return { a: st.r, telt: false, voor: st.r, waarom: "kort" };
			return wie(o.o).then(function (ken) { var x = reken(st, o.or, o.on, a.u, ken, a.d || nu()); return { a: x.na, telt: x.telt, waarom: x.waarom || "", voor: st.r }; });
		}
		var api = {
			// voor de game (via vraag/haal)
			info: function () {
				return laad().then(function () {
					if (!mij) return { kan: false };
					return opruimen().then(function (op) { return probeerClaims().then(function () { var d = divisie(st.r); return { kan: true, pub: mij.pub, ken: mij.ken, r: st.r, n: st.n, len: st.len, w: st.w, g: st.g, l: st.l, div: d.naam, opgeruimd: op }; }); });
				});
			},
			begin: function (a) {
				return laad().then(function () {
					nodigMij();
					return opruimen().then(function () {
						if (!isId(a.id) || !isPub(a.o) || a.o === mij.pub || (a.k !== 0 && a.k !== 1)) throw "begin";
						if (a.r !== st.r || a.n !== st.n) throw "punten veranderd";
						return zelf({ zv: 1, t: "s", id: a.id, o: a.o, k: a.k, r: st.r, n: st.n, or: Math.floor(a.or), on: Math.floor(a.on), p: st.h, d: nu() });
					}).then(function () { zet(OPEN, { id: a.id, s: null }); bezig = null; return { h: st.h, r: st.r, n: st.n }; });
				});
			},
			na: na,
			markeer: function (a) { var m = lees(OPEN); if (m && m.id === a.id) { m.s = a.s; m.weg = a.weg ? 1 : 0; zet(OPEN, m); } return {}; },
			// de uitslag ondertekenen, nadat we alles nakeken
			teken_uit: function (a) {
				nodigMij();
				var o = st.open;
				if (!o || o.id !== a.id || !Array.isArray(a.p) || !Array.isArray(a.v) || !Array.isArray(a.c) || !Array.isArray(a.a)) throw "geen match";
				var k = o.k, p = [a.w, a.z];
				if (p[k] !== mij.pub || p[1 - k] !== o.o || a.p[k] !== o.h || a.v[k] !== st.r || a.c[k] !== st.n || a.v[1 - k] !== o.or || a.c[1 - k] !== o.on) throw "klopt niet";
				var b = { zv: 1, t: "u", id: a.id, w: a.w, z: a.z, sc: a.sc, u: a.u, r: a.r, s: a.s, v: a.v, c: a.c, a: a.a, p: a.p, d: a.d };
				if (!okUitslag(b)) throw "uitslag";
				return Promise.resolve(na({ id: a.id, u: k === 0 ? a.u : 1 - a.u, r: a.r, s: a.s, d: a.d })).then(function (mn) {
					if (a.a[k] !== mn.a) throw "punten";
					var j = JSON.stringify(b);
					return teken(j).then(function (g) { bezig = { j: j, g: g, k: k }; return { g: g }; });
				});
			},
			// de handtekening van de ander is er: de uitslag in mijn ketting
			sluit_u: function (a) {
				nodigMij();
				if (!bezig) throw "niets ondertekend";
				var voor = st.r, b = bezig, e = { j: b.j, g: b.k === 0 ? [b.g, a.g] : [a.g, b.g] };
				return voegToe(e).then(function () { bezig = null; zet(OPEN, null); var d = divisie(st.r); return { r: st.r, n: st.n, delta: st.r - voor, w: st.w, g: st.g, l: st.l, div: d.naam }; });
			},
			sluit_x: function (a) { nodigMij(); bezig = null; return sluitX(a.r).then(function () { return { r: st.r, n: st.n }; }); },
			opruimen: function () { return laad().then(function () { nodigMij(); return opruimen(); }); }
		};
		var zelfApi = {
			api: api,
			laad: function () { return inRij(laad); },
			vraag: function (wat, a) { var f = api[wat]; return inRij(function () { if (!f) throw "onbekend"; return f(a || {}); }); },
			ik: function () { return mij ? { pub: mij.pub, ken: mij.ken } : null; },
			staat: function () { return st; },
			ketting: function () { return lijst.slice(); },
			// het korte bewijs voor vrienden, groep en klas: [punten, matchen, lengte, laatste schakel] (of null)
			claim: function () {
				if (!mij || !st) return null;
				if (!st.len) return reset ? [R.START, 0, 0, "-"] : null;
				return [st.r, st.n, st.len, st.h.slice(0, 12)];
			},
			stuk: function (v) { return isInt(v, 0, MAX_KETEN) ? lijst.slice(v, v + STUK) : []; },
			nodig: function (pub, c) {
				if (!isPub(pub) || !isClaim(c) || (mij && pub === mij.pub)) return -1;
				var alles = gezien(), g = alles[pub];
				if (!g) return c[2] > 0 ? 0 : -1;
				if (g.kapot || zelfde(c, g.st) || oud(c, g)) return -1;
				if (c[2] > g.st.len) return g.st.len;
				g.kapot = "anders"; g.t = nu(); zet(GEZIEN, alles);
				return -1;
			},
			neem: function (pub, v, l) {
				var p = rij2.then(function () {
					var alles = gezien(), g = alles[pub], st0 = g ? g.st : nieuweStaat(), hs = {}, mijnPub = mij ? mij.pub : "";
					if (!isPub(pub) || !Array.isArray(l) || !l.length || l.length > 20 || (g && g.kapot) || v !== st0.len) return false;
					var claims = [], ms = [];
					return ketenVan(st0, l, pub, nu(), function (n, e, vorig) {
						hs[n.len] = n.h.slice(0, 12);
						// (groepscompetitie, voetbal_duo.js) de nagekeken uitslagen van de laatste 2 weken onthouden
						if (e.j.indexOf('"t":"u"') > 0) { var u = kortU(e.j); if (u && u[1] > nu() - 2 * WEEK) ms.push(u); }
						if (vorig.open && mijnPub && vorig.open.o === mijnPub && e.j.indexOf('"t":"v"') > 0) claims.push({ id: vorig.open.id, b: [vorig.open.e, { j: e.j, g: e.g }] });
					}).then(function (n) {
						alles = gezien(); g = alles[pub] || { hs: {} };
						if (g.st && g.st.len !== st0.len) return false;
						g.st = n; g.t = nu();
						g.m = (Array.isArray(g.m) ? g.m : []).concat(ms).filter(function (u) { return u[1] > nu() - 2 * WEEK; }).slice(-25);
						for (var x in hs) g.hs[x] = hs[x];
						var keys = Object.keys(g.hs).map(Number).sort(function (a, b) { return a - b; });
						while (keys.length > 40) delete g.hs[keys.shift()];
						alles[pub] = g;
						var rest = Object.keys(alles).sort(function (a, b) { return alles[b].t - alles[a].t; });
						rest.slice(MAX_GEZIEN).forEach(function (x) { delete alles[x]; });
						zet(GEZIEN, alles);
						if (claims.length) {
							var w = lees(WACHT); w = Array.isArray(w) ? w : [];
							claims.forEach(function (c) { w.forEach(function (x) { if (x.id === c.id && x.o === pub) x.b = c.b; }); });
							zet(WACHT, w);
							inRij(function () { return laad().then(probeerClaims); });
						}
						return true;
					}, function (waarom) {
						alles = gezien(); g = alles[pub] || { st: st0, hs: {} };
						g.kapot = String(waarom); g.t = nu(); alles[pub] = g; zet(GEZIEN, alles);
						return false;
					});
				});
				rij2 = p.catch(function () {});
				return p;
			},
			// wat tonen we van een ander? { r, n, tegen, div } (nagekeken), { niet: true } of null (speelde nog niet)
			stand: function (pub, c) {
				if (!isClaim(c)) return null;
				var g = gezien()[pub];
				if (!g || g.kapot || !g.st) return { niet: true };
				if (zelfde(c, g.st) || oud(c, g)) return { r: g.st.r, n: g.st.n, tegen: g.st.tegen, div: divisie(g.st.r).naam };
				return { niet: true };
			},
			mijn: function () { var c = zelfApi.claim(); return c && c[2] ? { r: st.r, n: st.n, tegen: st.tegen, div: divisie(st.r).naam } : null; },
			// de ranglijstmatchen van deze speler in week w, alleen uit een NAGEKEKEN ketting (mijn eigen, of wat neem() nakeek)
			weekUitslagen: function (pub, w) {
				var l = [];
				if (mij && pub === mij.pub) lijst.forEach(function (e) { if (e.j.indexOf('"t":"u"') > 0) { var u = kortU(e.j); if (u) l.push(u); } });
				else { var g = gezien()[pub]; if (g && !g.kapot && Array.isArray(g.m)) l = g.m; }
				return l.filter(function (u) { return Array.isArray(u) && u.length === 8 && weekVan(u[1]) === w; }).map(alsBewijs);
			}
		};
		return zelfApi;
	}

	// ---------------------------------------------------------------- de echte speler in deze browser
	function webLees(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
	function webZet(k, w) { try { if (w === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(w)); return true; } catch (e) { return false; } }
	var websleutel = null;
	function webSleutel() {
		var w = webLees("zaptor_ik");
		if (!kan || !w || !w.x || !w.y || !w.d || !webLees("zaptor_profiel")) return Promise.resolve(null);
		if (websleutel && websleutel.x === w.x && websleutel.d === w.d) return websleutel.p;
		var pub = new Uint8Array(65); pub[0] = 4; pub.set(url64(w.x), 1); pub.set(url64(w.y), 33);
		var p = crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", x: w.x, y: w.y, d: w.d, ext: true }, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"])
			.then(function (k) { return { pub: b64(pub), priv: k }; }).catch(function () { return null; });
		websleutel = { x: w.x, d: w.d, p: p };
		return p;
	}
	var S = kan ? maak({ lees: webLees, zet: webZet }, webSleutel) : null;
	function geweerd(pub) {
		var B = window.ZAPTOR_BEHEER;
		if (!B || !B.kan || !isPub(pub)) return Promise.resolve(false);
		return Promise.all([B.isBlok(pub), B.isWis ? B.isWis(pub) : false]).then(function (x) { return !!(x[0] || x[1]); }, function () { return false; });
	}
	var uit = [], luister = [];
	function meld() { luister.forEach(function (f) { try { f(); } catch (e) {} }); }
	var klaar = S ? S.laad().then(meld, meld) : Promise.resolve();
	window.addEventListener("storage", function (e) { if (S && (e.key === KETEN || e.key === "zaptor_ik" || e.key === "zaptor_profiel")) klaar = S.laad().then(meld, meld); });
	window.zaptorVoetbal = {
		kan: kan, regels: R, telt: TELT, divisies: DIVISIES,
		divisie: divisie,
		klaar: function () { return klaar; },
		opnieuw: function () { klaar = S ? S.laad().then(meld, meld) : klaar; return klaar; },
		op: function (f) { luister.push(f); },
		// voor de game: vraag(nr, wat, json) en haal() -> JSON met [{ nr, ok, r | fout }]
		vraag: function (nr, wat, args) {
			var a = {};
			try { a = JSON.parse(args || "{}") || {}; } catch (e) { a = {}; }
			if (!S) { uit.push({ nr: nr, ok: false, fout: "kan niet" }); return; }
			S.vraag(wat, a).then(function (r) { uit.push({ nr: nr, ok: true, r: r || {} }); if (wat !== "na") meld(); }, function (e) { uit.push({ nr: nr, ok: false, fout: String(e) }); });
		},
		haal: function () { if (!uit.length) return ""; var t = JSON.stringify(uit); uit = []; return t; },
		// voor de site (vrienden.js, clubs.js, profiel.html, groepen.html): alleen vrienden, groep en klas
		claim: function () { return S ? S.claim() : null; },
		nodig: function (pub, c) { return S ? S.nodig(pub, c) : -1; },
		stuk: function (v) { return S ? S.stuk(v) : []; },
		neem: function (pub, v, l) { return S ? S.neem(pub, v, l).then(function (ok) { meld(); return ok; }) : Promise.resolve(false); },
		stand: function (pub, c) { return S ? S.stand(pub, c) : null; },
		mijn: function () { return S ? S.mijn() : null; },
		// (groepscompetitie, voetbal_duo.js) de nagekeken ranglijstmatchen van een speler in week w (week 0 = 7 dec 2026)
		weekUitslagen: function (pub, w) { return S ? S.laad().then(function () { return S.weekUitslagen(pub, w); }, function () { return S.weekUitslagen(pub, w); }) : Promise.resolve([]); },
		weekVan: weekVan,
		isClaim: isClaim,
		geweerd: geweerd,
		zonderGeweerd: function (s) {
			if (!s || s.niet) return Promise.resolve(null);
			var t = s.tegen || {}, l = Object.keys(t).slice(0, 60);
			return Promise.all(l.map(geweerd)).then(function (x) {
				var r = s.r;
				l.forEach(function (p, i) { if (x[i]) r -= t[p]; });
				r = klem(Math.round(r), R.BODEM, 3500);
				return { r: r, n: s.n, div: divisie(r).naam };
			});
		},
		// voor tests (voetbal/tools/test_rang.html): losse spelers met hun eigen opslag en klok
		_maak: maak, _hulp: { kenmerk: kenmerk, entHash: entHash, reken: reken, nieuweStaat: nieuweStaat, ketenVan: ketenVan, okUitslag: okUitslag, b64: b64 }
	};
})();
