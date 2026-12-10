/* The Football Game: "2 TEGEN 2 SAMEN" en de GROEPSCOMPETITIE, zonder eigen server (zie voetbal/KOPPELEN_DUO.md).
   - De game ondertekent niets zelf: ze vraagt het hier (zelfde vorm als voetbal_rang.js): vraag(nr, wat, argsJson) zet
     een antwoord klaar, haal() geeft [{nr, ok, r, fout}] en maakt de lijst leeg.
   - Een 2-tegen-2-uitslag is de tekst j = ["zd1", id, d, sc0, sc1, s, p0, p1, p2, p3, m0, m1, m2, m3]
     (p = de volledige publieke sleutel van elke plek of "", m = 1 voor een mens). Elke mens met een profiel ondertekent
     dezelfde tekst met de sleutel van zijn profiel (ECDSA P-256). Pas als ALLE mensen tekenden, bewaren we ze.
   - Wie je bent = je volledige publieke sleutel (88 tekens), nooit alleen het #kenmerk.
   - De groepscompetitie rekent de game zelf uit (duo_groep.gd). Wij geven alleen door wat we kunnen NAKIJKEN:
       bewijzen = ranglijstmatchen (de nagekeken ketting van voetbal_rang.js) en 2-tegen-2-uitslagen (alle handtekeningen
       nagekeken) van de leden van mijn groepen en klassen, van die week. Wat niet klopt: ok = false (telt niet).
       gemeld = wat leden over hun ANDERE groepen meldden (dg op hun kaart): niet na te kijken, de game begrenst het.
   - Geen munten, geen cadeaus, geen vrije tekst: namen van groepen gaan door de naamfilter van clubs.js. */
(function () {
	"use strict";
	if (window.zaptorVoetbalDuo) return;
	var kan = !!(window.crypto && crypto.subtle && window.TextEncoder && window.Promise && window.atob);
	var enc = kan ? new TextEncoder() : null;
	var LIJST = "zaptor_voetbal_duo", MELD = "zaptor_voetbal_duo_meld", MAX = 200, DAG = 864e5;

	// ---------------------------------------------------------------- hulpjes
	function b64(u) { var t = ""; u = new Uint8Array(u); for (var i = 0; i < u.length; i++) t += String.fromCharCode(u[i]); return btoa(t); }
	function vanB64(t) { var b = atob(t), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
	function url64(t) { t = t.replace(/-/g, "+").replace(/_/g, "/"); while (t.length % 4) t += "="; return vanB64(t); }
	function isPub(p) { return typeof p === "string" && p.length === 88 && /^[A-Za-z0-9+/]{87}=$/.test(p); }
	function isInt(x, min, max) { return typeof x === "number" && Math.floor(x) === x && x >= min && x <= max; }
	function lees(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
	function zet(k, w) { try { localStorage.setItem(k, JSON.stringify(w)); return true; } catch (e) { return false; } }
	// week 0 begint op maandag 7 december 2026 (zoals s2_dag.gd en duo_groep.gd in de game), per dag in UTC
	function weekVan(ms) { var d = new Date(ms); return Math.floor(Math.round((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(2026, 11, 7)) / DAG) / 7); }
	// de game draait in een iframe van de speelpagina: groepen en klassen (clubs.js) staan dan in de pagina erboven
	function boven(naam) {
		if (window[naam]) return window[naam];
		try { if (window.parent && window.parent !== window && window.parent[naam]) return window.parent[naam]; } catch (e) {}
		return null;
	}

	// een uitslag lezen en nakijken of hij de juiste vorm heeft. Geeft {id, d, sc, s, p, m} of null
	function leesJ(j) {
		var a = null;
		try { a = typeof j === "string" && j.length < 1200 ? JSON.parse(j) : null; } catch (e) { a = null; }
		if (!Array.isArray(a) || a.length !== 14 || a[0] !== "zd1" || typeof a[1] !== "string" || !/^[A-Za-z0-9_-]{4,40}$/.test(a[1])) return null;
		if (!isInt(a[2], Date.UTC(2026, 10, 1), 9e15) || !isInt(a[3], 0, 99) || !isInt(a[4], 0, 99) || !isInt(a[5], 0, 7200)) return null;
		var p = a.slice(6, 10), m = a.slice(10, 14);
		if (!p.every(function (x) { return typeof x === "string" && (x === "" || x.length <= 88); }) || !m.every(function (x) { return x === 0 || x === 1; })) return null;
		// (dezelfde speler kan niet op twee plekken staan)
		var gezien = {};
		for (var i = 0; i < 4; i++) { if (isPub(p[i])) { if (gezien[p[i]]) return null; gezien[p[i]] = 1; } }
		return { id: a[1], d: a[2], sc: [a[3], a[4]], s: a[5], p: p, m: m };
	}

	var sleutels = new Map(), goed = new Map();
	function klopt(pub, tekst, g) {
		if (!kan || !isPub(pub) || typeof g !== "string" || g.length !== 88 || typeof tekst !== "string") return Promise.resolve(false);
		var id = pub + g;
		if (goed.has(id)) return Promise.resolve(goed.get(id) === tekst);
		var s = sleutels.has(pub) ? Promise.resolve(sleutels.get(pub)) : crypto.subtle.importKey("raw", vanB64(pub), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]).then(function (k) { if (sleutels.size > 400) sleutels.clear(); sleutels.set(pub, k); return k; });
		return s.then(function (k) { return crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, k, vanB64(g), enc.encode(tekst)); })
			.then(function (ok) { if (ok) { if (goed.size > 3000) goed.clear(); goed.set(id, tekst); } return !!ok; }).catch(function () { return false; });
	}
	// hebben ALLE mensen met een profiel getekend, en is er in elke ploeg minstens één? (g = {pub: handtekening})
	function alleHandtekeningen(j, u, g) {
		if (!g || typeof g !== "object") return Promise.resolve(false);
		var nodig = [], ploeg = [false, false];
		for (var i = 0; i < 4; i++) if (u.m[i] === 1 && isPub(u.p[i])) { nodig.push(u.p[i]); ploeg[i < 2 ? 0 : 1] = true; }
		if (!ploeg[0] || !ploeg[1]) return Promise.resolve(false);
		return Promise.all(nodig.map(function (p) { return klopt(p, j, g[p]); })).then(function (x) { return x.every(Boolean); });
	}

	// de sleutel van mijn profiel (zoals voetbal_rang.js)
	var websleutel = null;
	function mijnSleutel() {
		var w = lees("zaptor_ik");
		if (!kan || !w || !w.x || !w.y || !w.d || !lees("zaptor_profiel")) return Promise.resolve(null);
		if (websleutel && websleutel.x === w.x && websleutel.d === w.d) return websleutel.p;
		var pub = new Uint8Array(65); pub[0] = 4; pub.set(url64(w.x), 1); pub.set(url64(w.y), 33);
		var p = crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", x: w.x, y: w.y, d: w.d, ext: true }, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"])
			.then(function (k) { return { pub: b64(pub), priv: k }; }).catch(function () { return null; });
		websleutel = { x: w.x, d: w.d, p: p };
		return p;
	}
	function kaartOpnieuw() { var C = boven("ZAPTOR_CLUBS"); if (C && C.kaartOpnieuw) try { C.kaartOpnieuw(); } catch (e) {} }

	// ---------------------------------------------------------------- wat de game vraagt
	var api = {
		info: function () { return mijnSleutel().then(function (s) { return { pub: s ? s.pub : "" }; }); },
		// mijn handtekening onder een uitslag waarin ik meespeelde
		teken: function (a) {
			var u = leesJ(a.j);
			if (!u) throw "vorm";
			return mijnSleutel().then(function (s) {
				if (!s) throw "geen profiel";
				var i = u.p.indexOf(s.pub);
				if (i < 0 || u.m[i] !== 1) throw "niet van jou";
				return crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, s.priv, enc.encode(a.j)).then(function (g) { return { g: b64(g) }; });
			});
		},
		// alle handtekeningen nakijken, dan bewaren (max. 200) en op mijn kaart zetten (clubs.js)
		bewaar: function (a) {
			var u = leesJ(a.j);
			if (!u) throw "vorm";
			return Promise.all([mijnSleutel(), alleHandtekeningen(a.j, u, a.g)]).then(function (x) {
				if (!x[1]) throw "handtekeningen";
				if (x[0] && u.p.indexOf(x[0].pub) < 0) throw "niet van jou";
				var g = {};
				for (var i = 0; i < 4; i++) if (u.m[i] === 1 && isPub(u.p[i])) g[u.p[i]] = a.g[u.p[i]];
				var l = lees(LIJST);
				l = Array.isArray(l) ? l.filter(function (e) { var v = e && leesJ(e.j); return v && v.id !== u.id; }) : [];
				l.push({ j: a.j, g: g });
				zet(LIJST, l.slice(-MAX));
				kaartOpnieuw();
				return {};
			});
		},
		// alles over mijn groepen en klassen van week w
		groep: function (a) {
			var w = isInt(a.week, -1000, 100000) ? a.week : weekVan(Date.now());
			var C = boven("ZAPTOR_CLUBS"), R = boven("zaptorVoetbal") || window.zaptorVoetbal;
			var lijst = C && C.lijst ? C.lijst() : [];
			var clubs = [], ids = {}, leden = {}, du = [], dg = [];
			lijst.forEach(function (c) {
				if (!c || (c.soort !== "groep" && c.soort !== "klas")) return;
				ids[c.id] = 1;
				var l = [];
				(c.leden || []).forEach(function (x) {
					if (!isPub(x.pub)) return;
					l.push({ pub: x.pub, naam: x.n ? String(x.naam || "Speler").slice(0, 40) : "Nieuw lid" });
					leden[x.pub] = 1;
					(Array.isArray(x.du) ? x.du : []).forEach(function (e) { du.push(e); });
					(Array.isArray(x.dg) ? x.dg : []).forEach(function (e) { dg.push({ e: e, t: 0, van: x.pub }); });
				});
				clubs.push({ id: c.id, soort: c.soort, naam: String(c.naam || "").slice(0, 40), leden: l });
			});
			// mijn eigen 2-tegen-2-uitslagen tellen ook (misschien staat mijn nieuwe kaart nog niet bij de anderen)
			var eigen = lees(LIJST);
			(Array.isArray(eigen) ? eigen : []).forEach(function (e) { du.push(e); });
			var pubs = Object.keys(leden);
			// 1. ranglijstmatchen (alleen uit een nagekeken ketting)
			var rang = R && R.weekUitslagen ? Promise.all(pubs.map(function (p) { return R.weekUitslagen(p, w).catch(function () { return []; }); })) : Promise.resolve([]);
			// 2. 2-tegen-2: elke uitslag één keer, alle handtekeningen nakijken
			var gehad = {}, duo = [];
			du.forEach(function (e) {
				var u = e && leesJ(e.j);
				if (!u || gehad[u.id] || weekVan(u.d) !== w) return;
				if (!u.p.some(function (p) { return leden[p]; })) return;
				gehad[u.id] = 1;
				duo.push(alleHandtekeningen(e.j, u, e.g).then(function (ok) {
					var pl = [[], []];
					for (var i = 0; i < 4; i++) if (u.m[i] === 1 && isPub(u.p[i])) pl[i < 2 ? 0 : 1].push(u.p[i]);
					return { id: "d" + u.id, soort: "duo", d: u.d, s: u.s, ok: ok, ploegen: pl, sc: u.sc, w: -1 };
				}));
			});
			return Promise.all([rang, Promise.all(duo)]).then(function (x) {
				var bewijzen = [], gezien = {};
				x[0].forEach(function (l) { (l || []).forEach(function (b) { if (!gezien[b.id]) { gezien[b.id] = 1; bewijzen.push(b); } }); });
				x[1].forEach(function (b) { bewijzen.push(b); });
				// 3. wat leden over hun andere groepen meldden (niet na te kijken; de game begrenst de punten zelf)
				var gemeld = [];
				dg.forEach(function (m) {
					var e = m.e;
					if (!e || ids[e.id] || e.week !== w || (e.soort !== "groep" && e.soort !== "klas")) return;
					gemeld.push({ id: String(e.id), soort: e.soort, naam: String(e.naam || "").slice(0, 40), punten: isInt(e.punten, 0, 100000) ? e.punten : 0, week: e.week, t: Date.now() });
				});
				return { clubs: clubs, bewijzen: bewijzen.slice(0, 600), gemeld: gemeld.slice(0, 60) };
			});
		},
		// mijn ploegscores melden (komt als dg op mijn kaart)
		meld: function (a) {
			var l = (Array.isArray(a.lijst) ? a.lijst : []).filter(function (x) {
				return x && typeof x.id === "string" && x.id.length <= 32 && (x.soort === "groep" || x.soort === "klas") && isInt(x.punten, 0, 100000) && isInt(x.week, -1000, 100000);
			}).slice(0, 20).map(function (x) { return { id: x.id, soort: x.soort, naam: String(x.naam || "").slice(0, 40), punten: x.punten, week: x.week }; });
			var oud = JSON.stringify(lees(MELD));
			if (JSON.stringify(l) !== oud) { zet(MELD, l); kaartOpnieuw(); }
			return {};
		}
	};

	var uit = [];
	window.zaptorVoetbalDuo = {
		kan: kan, weekVan: weekVan, leesJ: leesJ,
		vraag: function (nr, wat, args) {
			var a = {};
			try { a = JSON.parse(args || "{}") || {}; } catch (e) { a = {}; }
			var f = api[wat];
			if (!kan || !f) { uit.push({ nr: nr, ok: false, fout: !kan ? "kan niet" : "onbekend" }); return; }
			Promise.resolve().then(function () { return f(a); }).then(function (r) { uit.push({ nr: nr, ok: true, r: r || {} }); }, function (e) { uit.push({ nr: nr, ok: false, fout: String(e) }); });
		},
		haal: function () { if (!uit.length) return ""; var t = JSON.stringify(uit); uit = []; return t; }
	};
})();
