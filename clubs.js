/* Zaptor Games: zoeken op Zaptor-naam, GROEPEN en KLASSEN (zonder account en zonder eigen server).
   - Zoeken: je typt de volledige naam met kenmerk (ZiggyKing #AB12C). Er bestaat geen lijst van spelers: we zetten een
     versleuteld verzoek klaar dat alleen iemand met precies die naam kan openen. De ander moet altijd eerst "ja" zeggen.
   - Groep: een kleine ploeg vrienden. Iedereen mag uitnodigen. Level, weekmissie, stickers, samen spelen.
   - Klas: groter, met één leider (juf, meester of een leerling). Klascode, teams, klasuitdaging, toernooi, rad van Ziggy.
   - Elke groep en klas heeft een geheime sleutel. Alle berichten zijn daarmee versleuteld (AES-GCM) en ondertekend door wie
     ze stuurt (ECDSA met de sleutel van je profiel). De doorgeefservers bewaren niets: elk lid houdt alles zelf bij
     (localStorage) en leden geven elkaar door wat ze misten. Wordt iemand verwijderd, dan krijgt de rest een nieuwe sleutel.
   - Er is geen chat: alleen vaste stickers. Wat anderen sturen, gaat altijd door het filter. */
(function () {
	"use strict";
	const V = window.ZAPTOR_VRIENDEN, P = window.ZAPTOR_PROFIEL, Z = window.ZAPTOR, N = window.ZAPTOR_NAMEN;
	if (!V || !V.net || !V.kan || window.ZAPTOR_CLUBS) return;
	const H = V.net, CLUBS = "zaptor_clubs", POST = "zaptor_post", WEEK = "zaptor_week";
	const MAX = { groep: 10, klas: 30 }, AANTAL = { groep: 5, klas: 3 }, DAG = 86400000, ONLINE = 100000;
	const EMBLEEM = ["⚡", "🦒", "🔥", "🚀", "🐉", "👑", "⚽", "🏎️", "🌟", "🍕", "🎮", "🦖"];
	const KLEUR = ["#8a5cff", "#c6ff3d", "#ff4fa3", "#4fb3ff", "#ff8d2a", "#1fd3a0"];
	const STICKERS = [["👋", "Hoi!"], ["🔥", "Goed bezig!"], ["🎮", "Wie speelt er mee?"], ["🏆", "Proficiat!"], ["💪", "Nog eens!"], ["😂", "Haha!"], ["🙈", "Oeps!"], ["👑", "Jij bent top!"]];
	const TEAMS = [["Team Limoen", "#c6ff3d"], ["Team Paars", "#a98bff"], ["Team Oranje", "#ff9d45"], ["Team Blauw", "#4fb3ff"]];
	let clubs = [], post = leegPost(), gestart = false, luister = [], rij = Promise.resolve(), tikT = null, gewist = false;
	let tekenSleutel = null, tekenVan = "", belUit = null, belIn = null, sluitT = null;
	let vorigIk = "";
	const belNee = new Set(), gezien = new Map(), dubbel = new Set(), controleer = new Map(), ecdhs = new Map();
	const enc = new TextEncoder();

	// ---------------------------------------------------------------- hulpjes
	function leegPost() { return { vind: 0, in: [], uit: [], klop: [], blok: [] }; }
	function ik() { return H.ik(); }
	function kort(pub) { return pub.slice(4, 20); }
	function norm(t) { return String(t).normalize("NFD").replace(/[^A-Za-z0-9]/g, "").toLowerCase(); }
	function meld() { if (sluitT) return; sluitT = setTimeout(function () { sluitT = null; luister.forEach(function (f) { try { f(); } catch (e) {} }); stip(); }, 30); }
	// een kort berichtje dat vanzelf weer verdwijnt
	function even(titel, tekst, knoppen) { H.venster(titel, tekst, knoppen); setTimeout(function () { const b = document.querySelector(".zv:not([hidden]) b"); if (b && b.textContent === titel) H.venster(); }, 7000); }
	function isPub(p) { return typeof p === "string" && /^[A-Za-z0-9+/]{86,87}=$/.test(p) && p.length === 88; }
	function getal(x, max) { return typeof x === "number" && isFinite(x) && x > 0 ? Math.min(max || 1e6, Math.floor(x)) : 0; }
	// Ziggy Schaak: het korte bewijs [punten, partijen, lengte ketting, laatste schakel] of null. Dat is GEEN getal om te
	// tonen: schaak_elo.js rekent de ketting zelf na (zie vraagKeten). Een oud los getal [punten, partijen] telt niet meer.
	function schoonElo(e) { const S = window.zaptorSchaak; return S && S.isClaim(e) ? e.slice() : (Array.isArray(e) && e.length === 4 && typeof e[3] === "string" && e[3].length <= 12 && [0, 1, 2].every(function (i) { return typeof e[i] === "number" && Math.floor(e[i]) === e[i] && e[i] >= 0 && e[i] <= 999999; }) ? e.slice() : null); }
	// heeft een lid een langere ketting dan wij al nakeken? Dan vragen we hem de schakels die we missen (k: "ek")
	function vraagKeten(c, p) {
		const S = window.zaptorSchaak, k = c.kd[p], mij = ik();
		if (!S || !k || !k.e || !mij || p === mij.pub64) return;
		const v = S.nodig(p, k.e);
		c.ekT = c.ekT || {};
		if (v < 0 || Date.now() - (c.ekT[p] || 0) < 6000) return;
		c.ekT[p] = Date.now();
		zeg(c, { k: "ek", p: p, v: v }).catch(function () {});
	}
	// The Football Game: de Zaptor-rang (voetbal_rang.js), hetzelfde met eigen namen. Alleen een echt bewijs, geen oud los getal.
	function schoonFv(e) { const V = window.zaptorVoetbal; return V && V.isClaim(e) ? e.slice() : null; }
	// (was voetbal_rang.js nog niet geladen toen de kaart binnenkwam? Dan het bewijs alsnog uit de (al nagekeken) kaart halen)
	// The Football Game, 2 tegen 2 (voetbal_duo.js): du = mijn laatste 2-tegen-2-uitslagen {j, g} (voetbal_duo.js kijkt de
	// handtekeningen na), dg = wat ik over de ploegscores van mijn groepen meld. Klein houden: een kaart mag niet te groot worden.
	const DU = "zaptor_voetbal_duo", DG = "zaptor_voetbal_duo_meld", DU_MAX = 3200, DG_MAX = 1400;
	function schoonDu(l) {
		const uit = []; let n = 0;
		(Array.isArray(l) ? l : []).slice(0, 20).forEach(function (x) {
			if (!x || typeof x.j !== "string" || x.j.length > 700 || x.j.slice(0, 7) !== '["zd1",' || !x.g || typeof x.g !== "object" || Array.isArray(x.g)) return;
			const g = {}; let ok = true;
			Object.keys(x.g).slice(0, 4).forEach(function (p) { if (isPub(p) && typeof x.g[p] === "string" && x.g[p].length === 88) g[p] = x.g[p]; else ok = false; });
			const e = { j: x.j, g: g }, t = JSON.stringify(e).length;
			if (ok && n + t <= DU_MAX) { uit.push(e); n += t; }
		});
		return uit;
	}
	function schoonDg(l) {
		const uit = []; let n = 0;
		(Array.isArray(l) ? l : []).slice(0, 20).forEach(function (x) {
			if (!x || typeof x.id !== "string" || !/^[A-Za-z0-9_-]{1,32}$/.test(x.id) || (x.soort !== "groep" && x.soort !== "klas")) return;
			const e = { id: x.id, soort: x.soort, naam: zichtNaam(/^[a-z0-9]{16}$/.test(x.id) ? x.id : "", clubNaam(x.naam, x.soort), x.soort, false), punten: getal(x.punten, 100000), week: typeof x.week === "number" && Math.floor(x.week) === x.week ? x.week : -1 };
			const t = JSON.stringify(e).length;
			if (n + t <= DG_MAX) { uit.push(e); n += t; }
		});
		return uit;
	}
	function mijnDu() {
		const l = H.lees(DU), oud = Date.now() - 8 * DAG;
		return schoonDu((Array.isArray(l) ? l.slice().reverse() : []).filter(function (x) { try { return JSON.parse(x.j)[2] > oud; } catch (e) { return false; } }));
	}
	// (2 tegen 2) een nieuwe uitslag of melding: mijn kaart in elke groep en klas opnieuw rondsturen (niet vaker dan om de 3 s)
	let kaartT = null;
	function kaartOpnieuw() {
		if (kaartT) return;
		kaartT = setTimeout(function () {
			kaartT = null;
			if (!ik()) return;
			rij = rij.then(async function () {
				let anders = false;
				for (const c of mijn()) if (await mijnKaart(c)) { anders = true; await stuur(c, [c.k[ik().pub64]]); }
				if (anders) await bewaar();
			}).catch(function () {});
		}, 3000);
	}
	function mijnDg() { return schoonDg(H.lees(DG)); }
	function kaartFv(c, p) {
		const k = c.kd[p];
		if (!k) return null;
		if (!k.fv && window.zaptorVoetbal && c.k[p]) try { k.fv = schoonFv(JSON.parse(c.k[p].j).fv); } catch (e) {}
		return k.fv || null;
	}
	// heeft een lid een langere voetbalketting dan wij al nakeken? Dan vragen we hem de schakels die we missen (k: "vk")
	function vraagVoetbalKeten(c, p) {
		const V = window.zaptorVoetbal, k = c.kd[p], mij = ik(), fv = kaartFv(c, p);
		if (!V || !k || !fv || !mij || p === mij.pub64) return;
		const v = V.nodig(p, fv);
		c.vkT = c.vkT || {};
		if (v < 0 || Date.now() - (c.vkT[p] || 0) < 6000) return;
		c.vkT[p] = Date.now();
		zeg(c, { k: "vk", p: p, v: v }).catch(function () {});
	}
	async function topic(soort, tekst) { return "zaptorgames/v2/" + soort + "/" + H.naar32(await H.hash(tekst), 24).toLowerCase(); }
	function wacht(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
	// iemands naam zoals we ze TONEN: pas de echte naam als de eigenaar ze goedkeurde, anders "Speler #AB12C" (beheer.js)
	function zie(n, pub, ken) { const B = window.ZAPTOR_BEHEER; return n && B && B.zicht ? B.zicht(n, pub, ken) : n; }
	let zoekT = [];
	// een clubnaam is vrije tekst: dezelfde keuring als een zelf getypte spelersnaam (scheldwoorden EN nep-namen, profiel.js)
	// zelfde controle als spelersnamen (scheldwoorden, nep-namen zoals "Zaptor" of "Juf", adres, insta...), behalve dat "Ziggy"
	// mag in een groeps- of klasnaam ("Klas Ziggy"): de mascotte doet zich daar niet voor als iemand
	function keurNaam(t) { return P && P.keur ? (typeof t === "string" ? P.keur(t.replace(/ziggy/gi, "Zebra")) : "Kies een naam.") : N.keur(t); }
	function clubNaam(t, soort) { return typeof t === "string" && keurNaam(t) === "" ? t : soort === "klas" ? "Onze klas" : "Onze groep"; }
	// De naam van een groep of klas zoals ANDEREN ze zien: pas de echte naam als de eigenaar ze goedkeurde in Zaptor Beheer
	// (beheer.js, lijst "cok"), anders "Groep #ABCD" (de eerste letters van de id). De leider ziet zijn eigen naam altijd.
	function gewoneNaam(id, soort) { return (soort === "klas" ? "Klas #" : "Groep #") + String(id || "????").slice(0, 4).toUpperCase(); }
	function zichtNaam(id, naam, soort, eigen) {
		const B = window.ZAPTOR_BEHEER;
		if (eigen && typeof naam === "string" && naam) return naam;
		if (typeof naam !== "string" || !naam || keurNaam(naam) !== "" || naam === "Onze klas" || naam === "Onze groep") return gewoneNaam(id, soort);
		if (eigen) return naam;
		return B && B.clubZicht && /^[a-z0-9]{16}$/.test(id || "") && B.clubZicht(id, naam) ? naam : gewoneNaam(id, soort);
	}
	function clubZie(c) { const mij = ik(); return zichtNaam(c.id, c.d && c.d.naam, c.s, !!mij && c.lei === mij.pub64); }
	// "ZiggyKing #AB12C" -> { naam, ken }
	function leesNaam(t) {
		const m = /^\s*(.{2,40}?)\s*#\s*([2-9A-Za-z]{5})\s*$/.exec(String(t));
		if (!m) return null;
		const ken = m[2].toUpperCase(), naam = norm(m[1]);
		for (let i = 0; i < 5; i++) if (H.t32.indexOf(ken[i]) < 0) return null;
		return naam ? { naam: m[1].trim(), norm: naam, ken: ken } : null;
	}
	function weekNu() {      // maandag van deze week, bv. "2026-11-30"
		const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - (d.getDay() + 6) % 7);
		return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2);
	}
	function tellers() { const r = {}; Z.games.forEach(function (g) { r[g.id] = Z.keer(g.id); }); return r; }
	function som(o) { let n = 0; for (const k in o) n += o[k]; return n; }
	// hoe vaak speelde ik deze week elke game?
	function mijnWeek() {
		const nu = tellers(), w = weekNu();
		let b = H.lees(WEEK);
		if (!b || b.w !== w || !b.b) { b = { w: w, b: nu }; H.zet(WEEK, b); }
		const r = {};
		for (const k in nu) { const n = nu[k] - (b.b[k] || 0); if (n > 0) r[k] = n; }
		return { w: w, l: r };
	}

	// ---------------------------------------------------------------- ondertekenen en sleutels
	async function teken(obj) {
		const mij = ik();
		if (!tekenSleutel || tekenVan !== mij.pub64) {
			const w = H.jwk();
			tekenSleutel = await crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", x: w.x, y: w.y, d: w.d, ext: true }, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
			tekenVan = mij.pub64;
		}
		const j = JSON.stringify(obj), g = H.b64(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, tekenSleutel, enc.encode(j)));
		return { p: mij.pub64, j: j, g: g };
	}
	// klopt de handtekening? Geeft de inhoud terug, of null
	async function lees(r) {
		if (!r || !isPub(r.p) || typeof r.j !== "string" || typeof r.g !== "string" || r.j.length > 40000) return null;
		if (controleer.has(r.g)) { const c = controleer.get(r.g); return c.j === r.j && c.p === r.p ? c.o : null; }
		let o = null;
		try {
			const k = await crypto.subtle.importKey("raw", H.vanB64(r.p), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
			if (await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, k, H.vanB64(r.g), enc.encode(r.j))) o = JSON.parse(r.j);
		} catch (e) { o = null; }
		if (!o || typeof o !== "object" || typeof o.t !== "number" || o.t > Date.now() + DAG) return null;
		if (controleer.size > 600) controleer.clear();
		if (window.ZAPTOR_BEHEER) {      // geblokkeerd, of account verwijderd door de eigenaar
			const B = window.ZAPTOR_BEHEER;      // (op de volledige sleutel: een kopie van iemands kenmerk telt niet)
			if (await B.isBlok(r.p) || (B.isWis && await B.isWis(r.p))) return null;
		}
		controleer.set(r.g, { j: r.j, p: r.p, o: o });
		return o;
	}
	async function ecdh(pub) {
		const id = ik().pub64 + pub;
		if (!ecdhs.has(id)) {
			const k = await crypto.subtle.importKey("raw", H.vanB64(pub), { name: "ECDH", namedCurve: "P-256" }, false, []);
			const b = await crypto.subtle.deriveBits({ name: "ECDH", public: k }, ik().priv, 256);
			ecdhs.set(id, await H.aes(await H.hash("zq|" + [ik().pub64, pub].sort().join("|"), new Uint8Array(b))));
		}
		return ecdhs.get(id);
	}

	// ---------------------------------------------------------------- bewaren (ook als er twee tabbladen open zijn)
	function schoonClub(c) {
		if (!c || !/^[a-z0-9]{16}$/.test(c.id) || (c.s !== "groep" && c.s !== "klas") || !isPub(c.lei) || typeof c.key !== "string" || c.key.length !== 44) return null;
		return { id: c.id, s: c.s, key: c.key, lei: c.lei, doc: c.doc || null, k: c.k && typeof c.k === "object" ? c.k : {}, door: c.door || null, begin: getal(c.begin), ub: c.ub || null, tr: Array.isArray(c.tr) ? c.tr.slice(-60) : [],
			weg: c.weg || "", wegT: getal(c.wegT, 1e15), oud: Array.isArray(c.oud) ? c.oud.slice(0, 3) : [], spT: getal(c.spT, 1e15), st: Array.isArray(c.st) ? c.st.slice(-12) : [], hand: c.hand ? 1 : 0, u: c.u && typeof c.u === "object" ? c.u : {}, ok: {}, kd: {}, ken: {}, on: {}, snel: {} };
	}
	async function neemOver(c, b) {        // b = dezelfde club uit de opslag: het nieuwste van de twee houden
		if (b.spT > c.spT) { c.key = b.key; c.oud = b.oud; c.spT = b.spT; c.aes = null; }
		if (b.wegT > c.wegT) { c.weg = b.weg; c.wegT = b.wegT; }
		if (b.hand !== undefined && !c.handT) c.hand = b.hand;
		for (const x in b.u) if (!(x in c.u)) c.u[x] = b.u[x];
		b.tr.forEach(function (w) { if (c.tr.indexOf(w) < 0) c.tr.push(w); });
		if (b.ub && (!c.ub || b.ub.t > c.ub.t)) c.ub = b.ub;
		if (b.st.length && (!c.st.length || b.st[b.st.length - 1].t > c.st[c.st.length - 1].t)) c.st = b.st;
		if (b.doc) await neemDoc(c, b.doc);
		for (const p in b.k) await neemKaart(c, b.k[p], true);
	}
	async function laad() {
		const l = H.lees(CLUBS);
		for (const ruw of (Array.isArray(l) ? l : []).slice(0, 14)) {
			const b = schoonClub(ruw);
			if (!b) continue;
			let c = vind(b.id);
			if (!c) {
				c = b; const k = b.k, d = b.doc;
				c.k = {}; c.doc = null;
				clubs.push(c);
				if (d) await neemDoc(c, d);
				for (const p in k) await neemKaart(c, k[p], true);
			} else await neemOver(c, b);
		}
		const q = H.lees(POST);
		if (q && typeof q === "object") {
			if (!post.vindT) post.vind = q.vind === 1 ? 1 : 0;      // (standaard uit: je kiest zelf of mensen je mogen vinden)
			["in", "uit", "klop"].forEach(function (s) {
				(Array.isArray(q[s]) ? q[s] : []).slice(0, 40).forEach(function (x) {
					if (!x || !/^[a-z0-9]{12}$/.test(x.id)) return;
					const o = post[s].find(function (y) { return y.id === x.id; });
					if (!o) post[s].push(x); else if (x.st > o.st) Object.assign(o, x);
				});
			});
			(Array.isArray(q.blok) ? q.blok : []).forEach(function (b) { if (isPub(b) && post.blok.indexOf(b) < 0) post.blok.push(b); });
		}
	}
	let bewaarRij = Promise.resolve();
	function bewaar() {
		if (gewist) return Promise.resolve();
		bewaarRij = bewaarRij.then(laad).then(function () {
			if (gewist) return;
			const nu = Date.now();
			clubs = clubs.filter(function (c) { return !c.weg || nu - c.wegT < 30 * DAG; });
			["in", "uit", "klop"].forEach(function (s) { post[s] = post[s].filter(function (x) { return nu - x.t < (x.st ? 14 : 21) * DAG; }).slice(-40); });
			H.zet(CLUBS, clubs.map(function (c) { return { id: c.id, s: c.s, key: c.key, lei: c.lei, doc: c.doc, k: c.k, door: c.door, begin: c.begin, ub: c.ub, tr: c.tr, weg: c.weg, wegT: c.wegT, oud: c.oud, spT: c.spT, st: c.st, hand: c.hand, u: c.u }; }));
			H.zet(POST, { vind: post.vind, in: post.in, uit: post.uit, klop: post.klop, blok: post.blok.slice(-50) });
			meld();
		}).catch(function () {});
		return bewaarRij;
	}
	function vind(id) { return clubs.find(function (c) { return c.id === id; }) || null; }
	function mijn(soort) { return clubs.filter(function (c) { return !c.weg && (!soort || c.s === soort); }); }

	// ---------------------------------------------------------------- wie hoort erbij?
	function isLid(c, pub) {
		if (pub === c.lei) return true;
		const d = c.d;
		if (d && d.weg.indexOf(pub) >= 0) return false;
		if (d && d.leden.indexOf(pub) >= 0) return true;
		return c.s === "groep" && !!c.ok[pub];
	}
	function leden(c) {
		const l = [c.lei];
		(c.d ? c.d.leden : []).concat(Object.keys(c.kd)).forEach(function (p) { if (l.indexOf(p) < 0 && isLid(c, p) && !(c.kd[p] && c.kd[p].uit) && !wisP.has(p)) l.push(p); });
		return l;
	}
	// accounts die de eigenaar verwijderde (beheer.js): weg uit de ledenlijst, de weekscores en de toernooien. De leider haalt
	// ze echt uit de groep of klas (met een nieuwe sleutel). Is de leider zelf verwijderd, dan is de groep of klas opgeheven.
	const wisP = new Set();
	let wisBezig = false;
	async function kijkWis() {
		const B = window.ZAPTOR_BEHEER, mij = ik();
		if (!B || !B.isWis || !mij || gewist || wisBezig) return;
		wisBezig = true;
		try {
			const nu = new Set();
			for (const c of clubs) for (const p of [c.lei].concat(c.d ? c.d.leden : [], Object.keys(c.kd))) {
				if (p === mij.pub64 || nu.has(p) || !isPub(p)) continue;
				if (!c.ken[p]) c.ken[p] = (await H.wieIs(H.vanB64(p))).kenmerk;
				if (await B.isWis(p)) nu.add(p);
			}
			const was = Array.from(wisP).sort().join();
			wisP.clear(); nu.forEach(function (p) { wisP.add(p); });
			let anders = was !== Array.from(wisP).sort().join();
			for (const c of clubs) {
				for (const p of Object.keys(c.kd)) if (wisP.has(p)) { delete c.kd[p]; delete c.k[p]; delete c.ok[p]; delete c.on[p]; anders = true; }
				if (c.weg || gewist) continue;
				if (wisP.has(c.lei)) { c.weg = "op"; c.wegT = Date.now(); anders = true; }
				else if (c.lei === mij.pub64 && c.d) for (const p of c.d.leden.filter(function (q) { return wisP.has(q); })) { await wegDoen(c, p); anders = true; }
			}
			if (anders && !gewist) { await bewaar(); regel(); }
		} catch (e) {}
		wisBezig = false;
		meld();
	}
	function pubs(l, max) { return Array.isArray(l) ? l.filter(isPub).slice(0, max) : []; }
	async function neemDoc(c, r) {
		if (!r || r.p !== c.lei) return false;
		const d = await lees(r);
		if (!d || d.k !== "doc" || d.c !== c.id || typeof d.v !== "number" || (c.d && d.v <= c.d.v)) return false;
		const s = { v: d.v, naam: clubNaam(d.naam, c.s), em: EMBLEEM[getal(d.em)] ? getal(d.em) : 0, kl: KLEUR[getal(d.kl)] ? getal(d.kl) : 0, leden: pubs(d.leden, 60), weg: pubs(d.weg, 40),
			code: /^[2-9A-Z]{8}$/.test(d.code) ? d.code : "", deur: d.deur ? 1 : 0, op: d.op ? 1 : 0, teams: null, uitd: null, toer: null, rad: null };
		if (d.teams && d.teams.n >= 2 && d.teams.n <= 4 && d.teams.v) { s.teams = { n: getal(d.teams.n), v: {} }; for (const p in d.teams.v) if (isPub(p)) s.teams.v[p] = Math.min(getal(d.teams.v[p]), s.teams.n - 1); }
		if (d.uitd && /^[a-z0-9]{6}$/.test(d.uitd.id)) s.uitd = { id: d.uitd.id, spel: Z.game(d.uitd.spel) ? d.uitd.spel : "", doel: Math.max(1, getal(d.uitd.doel, 10000)), t: getal(d.uitd.t, 1e15), tot: getal(d.uitd.tot, 1e15) };
		if (d.toer && /^[a-z0-9]{6}$/.test(d.toer.id) && Z.game(d.toer.spel) && Array.isArray(d.toer.r)) {
			s.toer = { id: d.toer.id, spel: d.toer.spel, r: d.toer.r.slice(0, 6).map(function (ro) {
				return (Array.isArray(ro) ? ro : []).slice(0, 16).map(function (m) { m = m || {}; return { a: isPub(m.a) ? m.a : "", b: isPub(m.b) ? m.b : "", w: isPub(m.w) ? m.w : "", k: /^[a-z0-9]{16}$/.test(m.k) ? m.k : "" }; });
			}) };
		}
		if (d.rad && Array.isArray(d.rad.l)) s.rad = { t: getal(d.rad.t, 1e15), s: d.rad.s === "game" ? "game" : "lid", l: d.rad.l.slice(0, 30).map(String), i: getal(d.rad.i, 29) };
		c.d = s; c.doc = r;
		Object.keys(c.kd).forEach(function (p) { if (!isLid(c, p)) { delete c.kd[p]; delete c.k[p]; delete c.ok[p]; } });
		if (s.op && !c.weg) { c.weg = "op"; c.wegT = Date.now(); }
		if (ik() && !c.weg && c.lei !== ik().pub64 && s.weg.indexOf(ik().pub64) >= 0) { c.weg = "uit"; c.wegT = Date.now(); }
		if (s.uitd && (!c.ub || c.ub.id !== s.uitd.id)) c.ub = { id: s.uitd.id, t: s.uitd.t, b: tellers() };
		return true;
	}
	async function neemKaart(c, r, eigenOpslag) {
		if (!r || typeof r.j !== "string" || r.j.length > 9000) return false;      // (een kaart is klein: niets groots bewaren)
		const o = await lees(r);
		if (!o || o.k !== "kaart" || o.c !== c.id || (c.kd[r.p] && o.t <= c.kd[r.p].t)) return false;
		if (!isLid(c, r.p)) {
			// groep: wie door een lid is uitgenodigd, hoort erbij (het bewijs zit in zijn kaart)
			if (c.s !== "groep" || (c.d && c.d.weg.indexOf(r.p) >= 0)) return false;
			const d = await lees(o.d);
			if (!d || d.k !== "door" || d.c !== c.id || d.pub !== r.p || !(isLid(c, o.d.p) || (eigenOpslag && isPub(o.d.p))) || leden(c).length >= MAX.groep) return false;
			c.ok[r.p] = true;
		}
		const n = P.schoon(o.n);
		if (!n) return false;
		const w = { w: o.w && /^\d{4}-\d\d-\d\d$/.test(o.w.w) ? o.w.w : "", l: {} }, u = {};
		if (o.w && o.w.l) Z.games.forEach(function (g) { const q = getal(o.w.l[g.id], 400); if (q) w.l[g.id] = q; });
		if (o.u && typeof o.u === "object") Object.keys(o.u).slice(0, 12).forEach(function (x) { if (/^[a-z0-9]{6}\.\d\.\d{1,2}$/.test(x)) u[x] = o.u[x] ? 1 : 0; });
		// (wat een lid zelf over zichzelf zegt, met redelijke grenzen: bekers niet in de toekomst, niet te veel keer per week)
		const wk = weekNu();
		c.kd[r.p] = { t: o.t, n: n, w: w, x: getal(o.x, 50000), tr: (Array.isArray(o.tr) ? o.tr : []).filter(function (x) { return /^\d{4}-\d\d-\d\d$/.test(x) && x <= wk; }).slice(-60), ud: o.ud && typeof o.ud === "object" ? { id: String(o.ud.id).slice(0, 6), n: getal(o.ud.n, 2000) } : null, h: o.h ? 1 : 0, u: u, b: getal(o.b, 20), uit: o.uit ? 1 : 0, e: schoonElo(o.e), fv: schoonFv(o.fv), du: schoonDu(o.du), dg: schoonDg(o.dg) };
		c.k[r.p] = r;
		if (!c.ken[r.p]) c.ken[r.p] = (await H.wieIs(H.vanB64(r.p))).kenmerk;
		return true;
	}

	// ---------------------------------------------------------------- versturen in een club
	async function sleutel(c) { if (!c.aes) { c.aes = await H.aes(H.vanB64(c.key)); c.topic = await topic("cl", "zc|" + c.id + "|" + c.key); } return c.aes; }
	async function stuur(c, berichten) {
		const k = await sleutel(c);
		for (let i = 0; i < berichten.length; i += 8) H.stuur(c.topic, await H.dicht(k, berichten.slice(i, i + 8)));
	}
	async function zeg(c, o) { o.c = c.id; o.t = tik(); await stuur(c, [await teken(o)]); }
	let laatsteT = 0;
	function tik() { laatsteT = Math.max(laatsteT + 1, Date.now()); return laatsteT; }
	// mijn kaart: wie ik ben en hoeveel ik speelde. Alleen een nieuwe als er iets veranderde
	async function mijnKaart(c, dwing) {
		const mij = ik(), prof = P.lees();
		if (!mij || !prof) return false;
		delete prof.sinds;
		const nu = tellers(), tot = som(nu), o = { k: "kaart", c: c.id, n: prof, w: mijnWeek(), x: Math.max(0, tot - c.begin), tr: c.tr, h: c.hand, u: c.u, b: P.badges().filter(function (x) { return x.nu >= x.doel; }).length };
		if (c.door) o.d = c.door;
		const elo = window.ZAPTOR_VRIENDEN && window.ZAPTOR_VRIENDEN.mijnElo ? window.ZAPTOR_VRIENDEN.mijnElo() : null;
		if (elo) o.e = elo;
		const fv = window.ZAPTOR_VRIENDEN && window.ZAPTOR_VRIENDEN.mijnFv ? window.ZAPTOR_VRIENDEN.mijnFv() : null;
		if (fv) o.fv = fv;
		const du = mijnDu(), dg = mijnDg();
		if (du.length) o.du = du;
		if (dg.length) o.dg = dg;
		if (c.d && c.d.uitd && c.ub && c.ub.id === c.d.uitd.id) {
			const oud = c.kd[mij.pub64], af = Date.now() > c.d.uitd.tot;
			o.ud = af && oud && oud.ud && oud.ud.id === c.ub.id ? oud.ud : { id: c.ub.id, n: Math.max(0, c.d.uitd.spel ? (nu[c.d.uitd.spel] || 0) - (c.ub.b[c.d.uitd.spel] || 0) : tot - som(c.ub.b)) };
		}
		const vorig = c.k[mij.pub64];
		if (vorig && !dwing) { const q = JSON.parse(vorig.j); delete q.t; if (JSON.stringify(q) === JSON.stringify(o)) return false; }
		o.t = tik();
		return neemKaart(c, await teken(o));
	}
	async function hoi(c) {
		const l = {};
		for (const p in c.kd) l[kort(p)] = c.kd[p].t;
		const b = [await teken({ k: "hoi", c: c.id, t: tik(), v: c.d ? c.d.v : 0, l: l })], mij = ik().pub64;
		if (c.k[mij]) b.unshift(c.k[mij]);
		c.hoiT = Date.now();
		await stuur(c, b);
		for (const o of c.oud) {      // misschien veranderde de sleutel terwijl ik weg was, of wacht er nog iemand op de nieuwe
			H.stuur(await topic("cl", "zc|" + c.id + "|" + o.key), await H.dicht(await H.aes(H.vanB64(o.key)), [o.sp]));
		}
	}
	// ik ging zelf weg: dat blijven zeggen tot de leider het gehoord heeft (dan komt er een nieuwe sleutel zonder mij)
	function afscheid(c) { const r = c.k[ik().pub64]; if (r && Date.now() - (c.hoiT || 0) > 3000) { c.hoiT = Date.now(); stuur(c, [r]).catch(function () {}); } }
	async function antwoordHoi(c, van, h) {
		await wacht(80 + Math.random() * Math.min(1800, 250 * leden(c).length));
		const uit = [], heeft = h.l && typeof h.l === "object" ? h.l : {}, vers = function (r) { return Date.now() - (gezien.get(r.g) || 0) > 6000; };
		if (c.d && c.d.v > (h.v || 0) && vers(c.doc)) uit.push(c.doc);
		for (const p in c.kd) if (p !== van && c.kd[p].t > (heeft[kort(p)] || 0) && (p === ik().pub64 || vers(c.k[p]))) uit.push(c.k[p]);
		uit.forEach(function (r) { gezien.set(r.g, Date.now()); });
		if (gezien.size > 500) gezien.clear();
		if (uit.length) await stuur(c, uit);
		// hij weet iets nieuwers dan ik: vraag het
		let nieuwer = (h.v || 0) > (c.d ? c.d.v : 0);
		Object.keys(c.kd).forEach(function (p) { if ((heeft[kort(p)] || 0) > c.kd[p].t) nieuwer = true; });
		if (nieuwer && Date.now() - (c.hoiT || 0) > 8000) await hoi(c);
	}
	function kreegClub(c, sl, oud) {
		return function (tekst) {
			if (dubbel.has(tekst.slice(0, 40))) return;      // hetzelfde bericht via een andere doorgeefserver
			if (dubbel.size > 400) dubbel.clear();
			dubbel.add(tekst.slice(0, 40));
			rij = rij.then(async function () {
				const l = await H.open(await H.aes(H.vanB64(sl)), tekst);
				if (Array.isArray(l)) for (const r of l.slice(0, 10)) await verwerk(c, r, oud);
			}).catch(function () {});
		};
	}
	async function verwerk(c, r, oud) {
		const o = await lees(r);
		if (!o || o.c !== c.id || (c.weg && o.k !== "hoi" && o.k !== "sprong")) return;
		gezien.set(r.g, Date.now());
		const mij = ik();
		if (!mij || r.p === mij.pub64) { if (o.k === "doc" && mij && c.lei === mij.pub64 && await neemDoc(c, r)) await bewaar(); return; }
		if (c.weg === "zelf" && o.k === "hoi") { afscheid(c); return; }
		if (o.k === "sprong") { if (r.p === c.lei && o.t > c.spT) await nieuweSleutel(c, r, o); return; }
		if (oud) { if (o.k === "hoi") { await wacht(Math.random() * 1500); const s = c.oud.find(function (x) { return x.key === oud; }); if (s) H.stuur(await topic("cl", "zc|" + c.id + "|" + oud), await H.dicht(await H.aes(H.vanB64(oud)), [s.sp])); } return; }
		if (o.k === "doc") { if (await neemDoc(c, r)) { await mijnKaart(c).then(function (n) { if (n) return stuur(c, [c.k[mij.pub64]]); }); await bewaar(); regel(); } return; }
		if (o.k === "kaart") { if (await neemKaart(c, r)) { aanwezig(c, r.p, o.t); if (c.kd[r.p].uit) await wegDoen(c, r.p); await alsLeider(c); await trofee(c); await bewaar(); vraagKeten(c, r.p); vraagVoetbalKeten(c, r.p); } return; }
		if (!isLid(c, r.p)) return;
		if (o.t <= (c.snel[r.p + o.k] || 0)) return;
		c.snel[r.p + o.k] = o.t;
		aanwezig(c, r.p, o.t, o.s);
		if (o.k === "hoi") { antwoordHoi(c, r.p, o).catch(function () {}); meld(); }
		else if (o.k === "hb") meld();
		else if (o.k === "ek" && o.p === mij.pub64 && window.zaptorSchaak && typeof o.v === "number") {      // iemand mist schakels van mijn ketting
			c.keT = c.keT || {};
			if (Date.now() - (c.keT[o.v] || 0) > 5000) { c.keT[o.v] = Date.now(); const l = window.zaptorSchaak.stuk(o.v); if (l.length) await zeg(c, { k: "ke", v: o.v, l: l }); }
		}
		else if (o.k === "ke" && window.zaptorSchaak && typeof o.v === "number" && Array.isArray(o.l)) {      // schakels van zijn ketting: zelf nakijken
			if (await window.zaptorSchaak.neem(r.p, o.v, o.l.slice(0, 20))) { meld(); c.ekT && (c.ekT[r.p] = 0); vraagKeten(c, r.p); } else meld();
		}
		else if (o.k === "vk" && o.p === mij.pub64 && window.zaptorVoetbal && typeof o.v === "number") {      // iemand mist schakels van mijn voetbalketting
			c.kvT = c.kvT || {};
			if (Date.now() - (c.kvT[o.v] || 0) > 5000) { c.kvT[o.v] = Date.now(); const l = window.zaptorVoetbal.stuk(o.v); if (l.length) await zeg(c, { k: "kv", v: o.v, l: l }); }
		}
		else if (o.k === "kv" && window.zaptorVoetbal && typeof o.v === "number" && Array.isArray(o.l)) {      // schakels van zijn voetbalketting: zelf nakijken
			if (await window.zaptorVoetbal.neem(r.p, o.v, o.l.slice(0, 20))) { meld(); c.vkT && (c.vkT[r.p] = 0); vraagVoetbalKeten(c, r.p); } else meld();
		}
		else if (o.k === "st" && STICKERS[o.i] && (c.s === "groep" || r.p === c.lei)) { sticker(c, r.p, o.i, o.t); await bewaar(); }
		else if (o.k === "bel" || o.k === "doe" || o.k === "koos" || o.k === "stop") bel(c, r.p, o);
	}
	function aanwezig(c, p, t, spel) { if (Date.now() - t < 3600000) c.on[p] = { t: Date.now(), s: c.s === "groep" && Z.game(spel) ? spel : "" }; }
	function online(c, p) { return p === ik().pub64 || !!(c.on[p] && Date.now() - c.on[p].t < ONLINE); }
	function sticker(c, p, i, t) { c.st.push({ p: p, i: i, t: t }); c.st = c.st.slice(-12); }
	async function trofee(c) {      // is de weekmissie klaar? Dan krijgt de hele groep een beker
		if (c.s !== "groep") return;
		const m = missie(c);
		if (m.klaar && c.tr.indexOf(m.week) < 0) { c.tr.push(m.week); if (await mijnKaart(c)) await stuur(c, [c.k[ik().pub64]]); }
	}

	// ---------------------------------------------------------------- alleen de leider (of kapitein)
	async function wijzig(c, f) {
		const mij = ik();
		if (!mij || c.lei !== mij.pub64) return false;
		const d = c.doc ? JSON.parse(c.doc.j) : { k: "doc", c: c.id, v: 0, leden: [], weg: [] };
		f(d);
		d.v = d.t = Math.max(d.v + 1, tik());
		const r = await teken(d);
		if (!await neemDoc(c, r)) return false;
		await bewaar();
		await stuur(c, [r]);
		regel();
		if (window.ZAPTOR_BEHEER) setTimeout(function () { window.ZAPTOR_BEHEER.hier(); }, 20000);
		return true;
	}
	async function alsLeider(c) {
		if (!ik() || c.lei !== ik().pub64 || !c.d || c.weg) return;
		const nieuw = leden(c).filter(function (p) { return p !== c.lei && c.d.leden.indexOf(p) < 0; });
		const zonder = c.d.teams ? leden(c).filter(function (p) { return c.d.teams.v[p] === undefined; }) : [];
		if (nieuw.length || zonder.length) await wijzig(c, function (d) {
			nieuw.forEach(function (p) { d.leden.push(p); });
			zonder.forEach(function (p) { const t = []; for (let i = 0; i < d.teams.n; i++) t.push(0); for (const x in d.teams.v) t[d.teams.v[x]]++; d.teams.v[p] = t.indexOf(Math.min.apply(null, t)); });
		});
		// toernooi: zeggen ze allebei hetzelfde, dan staat de winnaar vast
		if (c.d.toer) {
			const T = c.d.toer, r = T.r.length - 1, uit = [];
			T.r[r].forEach(function (m, i) {
				if (m.w || !m.a || !m.b) return;
				const id = T.id + "." + r + "." + i, a = c.kd[m.a] && c.kd[m.a].u[id], b = c.kd[m.b] && c.kd[m.b].u[id];
				if (a === 1 && b === 0) uit.push([i, m.a]); else if (a === 0 && b === 1) uit.push([i, m.b]);
			});
			if (uit.length) await wijzig(c, function (d) { uit.forEach(function (x) { d.toer.r[r][x[0]].w = x[1]; }); volgendeRonde(d.toer); });
		}
	}
	function volgendeRonde(T) {
		const l = T.r[T.r.length - 1];
		if (l.length < 2 || !l.every(function (m) { return m.w; })) return;
		T.r.push(paren(l.map(function (m) { return m.w; })));
	}
	function paren(l) {
		const r = [];
		for (let i = 0; i < l.length; i += 2) r.push(l[i + 1] ? { a: l[i], b: l[i + 1], w: "", k: H.toeval(16).replace(/[^a-z0-9]/g, "a") } : { a: l[i], b: "", w: l[i], k: "" });      // (oneven: vrij door naar de volgende ronde)
		return r;
	}
	function hussel(l) { l = l.slice(); for (let i = l.length - 1; i > 0; i--) { const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1), x = l[i]; l[i] = l[j]; l[j] = x; } return l; }
	// iemand weg: iedereen die blijft krijgt een nieuwe sleutel, zodat die persoon niets meer kan lezen
	async function wegDoen(c, pub) {
		const mij = ik();
		if (c.lei !== mij.pub64 || pub === c.lei || !c.d || c.d.weg.indexOf(pub) >= 0) return false;
		await wijzigStil(c, function (d) { d.leden = d.leden.filter(function (p) { return p !== pub; }); d.weg = d.weg.filter(function (p) { return p !== pub; }).concat([pub]).slice(-40); if (d.teams) delete d.teams.v[pub]; if (d.toer) d.toer.r[d.toer.r.length - 1].forEach(function (m) { if (!m.w && (m.a === pub || m.b === pub)) m.w = m.a === pub ? m.b : m.a; }); if (d.toer) volgendeRonde(d.toer); });
		const nieuw = H.b64(crypto.getRandomValues(new Uint8Array(32))), s = {};
		for (const p of leden(c)) if (p !== mij.pub64) s[kort(p)] = await H.dicht(await ecdh(p), { key: nieuw });
		const sp = await teken({ k: "sprong", c: c.id, t: tik(), s: s });
		await stuur(c, [sp]);
		c.oud.unshift({ key: c.key, sp: sp }); c.oud = c.oud.slice(0, 3);
		c.key = nieuw; c.aes = null; c.spT = JSON.parse(sp.j).t; delete c.on[pub];
		await bewaar();
		regel();
		setTimeout(function () { stuur(c, [c.doc]).catch(function () {}); }, 1500);
		return true;
	}
	async function wijzigStil(c, f) { const d = JSON.parse(c.doc.j); f(d); d.v = d.t = Math.max(d.v + 1, tik()); await neemDoc(c, await teken(d)); }
	async function nieuweSleutel(c, r, o) {
		const voor = o.s && o.s[kort(ik().pub64)];
		if (!voor) { c.weg = "uit"; c.wegT = Date.now(); await bewaar(); regel(); return; }
		const x = await H.open(await ecdh(c.lei), voor);
		if (!x || typeof x.key !== "string" || x.key.length !== 44) return;
		c.oud.unshift({ key: c.key, sp: r }); c.oud = c.oud.slice(0, 3);
		c.key = x.key; c.aes = null; c.spT = o.t;
		await bewaar();
		regel();
		setTimeout(function () { hoi(c).catch(function () {}); }, 2200);
	}

	// ---------------------------------------------------------------- post: verzoeken via een Zaptor-naam of een klascode
	async function postNaar(pub, o) {
		o.t = tik();
		H.stuur(await topic("po", "zp|" + pub), JSON.stringify({ p: ik().pub64, b: await H.dicht(await ecdh(pub), o) }));
	}
	// Zoeken gaat in twee stappen. 1: een "zoek" zonder profiel, die alleen wie die naam + kenmerk heeft kan openen. 2: wie
	// antwoordt, moet een naam hebben die de eigenaar goedkeurde VOOR PRECIES DIE SLEUTEL (beheer.js). Pas dan sturen we het
	// echte verzoek, met ons profiel, versleuteld naar die ene sleutel. Een kopie met hetzelfde kenmerk krijgt dus niets.
	async function stuurVraag(x) {
		if (!x.p) { H.stuur(await topic("zk", "zz|" + x.ken), await H.dicht(await H.aes(await H.hash("zs|" + x.ken + "|" + norm(x.naam))), await teken({ k: "zoek", id: x.id, naar: x.ken, t: tik() }))); return; }
		const prof = P.lees(), c = x.club ? vind(x.club) : null;
		delete prof.sinds;
		const o = { k: "vraag", id: x.id, w: x.w, naar: x.ken, n: prof };
		if (x.w !== "vriend") { if (!c || c.weg || !c.d) return; o.cn = { id: c.id, naam: c.d.naam, em: c.d.em, kl: c.d.kl }; }      // (id: zo kan de ander nakijken of de naam goedgekeurd is)
		await postNaar(x.p, o);
	}
	async function stuurKlop(x) {
		const prof = P.lees(); delete prof.sinds;
		H.stuur(await topic("kk", "kk|" + x.code), await H.dicht(await H.aes(await H.hash("ks|" + x.code)), await teken({ k: "klop", id: x.id, code: x.code, n: prof, t: tik() })));
	}
	function nieuwVerzoek(x) {
		if (post.in.some(function (y) { return y.id === x.id; }) || post.blok.indexOf(x.p) >= 0) return false;
		if (post.in.filter(function (y) { return y.st === 0; }).length >= 15 || post.in.filter(function (y) { return y.st === 0 && y.p === x.p && y.w === x.w; }).length) return false;
		post.in.push(x);
		bewaar();
		// niet storen tijdens een spel: dan alleen het roze bolletje
		if (!H.spel() && !H.isBezig() && !belIn && !belUit && !/\/(profiel|groepen)(\.html)?$/.test(location.pathname))
			H.venster(P.naam(zie(x.n, x.p, x.ken)), wat(x), [["Bekijken", function () { location.href = x.w === "vriend" ? "profiel.html#verzoeken" : "groepen.html#verzoeken"; }], ["Later", null]], P.avatar(x.n));
		return true;
	}
	function wat(x) {
		return x.w === "vriend" ? "wil je vriend worden." : x.w === "klop" ? "wil in je klas " + (vind(x.club) && vind(x.club).d ? clubZie(vind(x.club)) : "") + "." : "nodigt je uit voor de " + x.w + " " + zichtNaam(x.cn.id, x.cn.naam, x.w, false) + ".";
	}
	async function kreegVraag(tekst) {
		const mij = ik(), prof = P.lees();
		if (!mij || !prof || dubbel.has(tekst.slice(0, 40))) return;
		dubbel.add(tekst.slice(0, 40));
		const r = await H.open(await H.aes(await H.hash("zs|" + mij.kenmerk + "|" + norm(P.echt(prof)))), tekst), o = await lees(r);
		if (o && o.k === "zoek" && o.naar === mij.kenmerk && /^[a-z0-9]{12}$/.test(o.id) && r.p !== mij.pub64 && Date.now() - o.t < DAG && post.blok.indexOf(r.p) < 0) {
			// iemand zoekt mij: ik zeg wie ik ben (alleen naar zijn sleutel). Alleen als ik vindbaar ben, of als het een vriend is
			const w = await H.wieIs(H.vanB64(r.p)), nu = Date.now();
			if (!post.vind && !H.vriend(w.code)) return;
			zoekT = zoekT.filter(function (t) { return nu - t < 60000; });
			if (zoekT.length >= 10) return;      // (hoogstens 10 per minuut)
			zoekT.push(nu); delete prof.sinds;
			await postNaar(r.p, { k: "hier", id: o.id, n: prof });
			return;
		}
		if (!o || o.k !== "vraag" || o.naar !== mij.kenmerk || !/^[a-z0-9]{12}$/.test(o.id) || ["vriend", "groep", "klas"].indexOf(o.w) < 0 || r.p === mij.pub64 || Date.now() - o.t > DAG) return;
		await neemVraag(r.p, o);      // (zoals vroeger, in 1 stap)
	}
	async function neemVraag(p, o) {
		const oud = post.in.find(function (y) { return y.id === o.id; }), n = P.schoon(o.n), w = await H.wieIs(H.vanB64(p));
		if (oud) { if (oud.st === 1 && oud.p === p) await stuurJa(oud); return; }
		if (!n || (!post.vind && !H.vriend(w.code))) return;
		const x = { id: o.id, p: p, w: o.w, n: n, ken: w.kenmerk, t: Date.now(), st: 0 };
		if (o.w === "vriend") { if (H.vriend(w.code)) { x.st = 1; post.in.push(x); await bewaar(); await stuurJa(x); return; } }
		else x.cn = { id: o.cn && /^[a-z0-9]{16}$/.test(o.cn.id) ? o.cn.id : "", naam: clubNaam(o.cn && o.cn.naam, o.w), em: EMBLEEM[getal(o.cn && o.cn.em)] ? getal(o.cn && o.cn.em) : 0, kl: KLEUR[getal(o.cn && o.cn.kl)] ? getal(o.cn && o.cn.kl) : 0 };
		nieuwVerzoek(x);
	}
	async function kreegKlop(c, tekst) {
		if (dubbel.has(tekst.slice(0, 40))) return;
		dubbel.add(tekst.slice(0, 40));
		const r = await H.open(await H.aes(await H.hash("ks|" + c.d.code)), tekst), o = await lees(r);
		if (!o || o.k !== "klop" || o.code !== c.d.code || !/^[a-z0-9]{12}$/.test(o.id) || r.p === ik().pub64 || Date.now() - o.t > DAG) return;
		const oud = post.in.find(function (y) { return y.id === o.id; }), n = P.schoon(o.n);
		if (oud) { if (oud.st >= 1 && oud.st < 3 && oud.p === r.p) await stuurLid(c, r.p, o.id); return; }
		if (n && c.d.deur) nieuwVerzoek({ id: o.id, p: r.p, w: "klop", club: c.id, n: n, ken: (await H.wieIs(H.vanB64(r.p))).kenmerk, t: Date.now(), st: 0 });
	}
	async function stuurJa(x) { const prof = P.lees(); delete prof.sinds; await postNaar(x.p, { k: "ja", id: x.id, n: prof }); }
	async function stuurLid(c, pub, id) {
		if (c.weg || !c.d) return;
		if (!isLid(c, pub) && leden(c).length >= MAX[c.s]) { await postNaar(pub, { k: "vol", id: id }); return; }
		const mij = ik();
		if (c.lei === mij.pub64) { if (c.d.leden.indexOf(pub) < 0 || c.d.weg.indexOf(pub) >= 0) await wijzig(c, function (d) { d.weg = d.weg.filter(function (p) { return p !== pub; }); if (d.leden.indexOf(pub) < 0) d.leden.push(pub); }); }
		else if (c.s === "klas" || c.d.weg.indexOf(pub) >= 0) return;
		await postNaar(pub, { k: "lid", id: id, c: { id: c.id, s: c.s, key: c.key, lei: c.lei }, d: await teken({ k: "door", c: c.id, pub: pub, t: tik() }), doc: c.doc, l: mij.pub64 === c.lei ? null : c.k[mij.pub64] });
	}
	async function kreegPost(tekst) {
		if (dubbel.has(tekst.slice(-40))) return;
		dubbel.add(tekst.slice(-40));
		const m = JSON.parse(tekst);
		if (!isPub(m.p) || m.p === ik().pub64) return;
		const B = window.ZAPTOR_BEHEER;
		if (B && ((B.isWis && await B.isWis(m.p)) || await B.isBlok(m.p))) return;      // (account verwijderd door de eigenaar: ook geen ruilen of antwoorden)
		const o = await H.open(await ecdh(m.p), m.b);
		if (!o || typeof o.id !== "string") return;
		if (o.k === "ruil") { if (window.ZAPTOR_RUIL) await window.ZAPTOR_RUIL.kreeg(m.p, o); return; }      // (ruilen.js)
		if (o.k === "hier") {      // antwoord op mijn zoek: is dit echt de speler met die (goedgekeurde) naam?
			const x = post.uit.find(function (y) { return y.id === o.id && y.st === 0 && !y.p; }), w = await H.wieIs(H.vanB64(m.p)), n = P.schoon(o.n);
			if (!x || !n || w.kenmerk !== x.ken || norm(P.echt(n)) !== norm(x.naam)) return;
			if (!B || !B.naamOk || !await B.naamOk(m.p, P.echt(n))) return;
			x.p = m.p; await bewaar();
			await stuurVraag(x);
			return;
		}
		if (o.k === "vraag") {      // het echte verzoek, na mijn "hier"
			const mij = ik();
			if (o.naar !== mij.kenmerk || !/^[a-z0-9]{12}$/.test(o.id) || ["vriend", "groep", "klas"].indexOf(o.w) < 0 || post.blok.indexOf(m.p) >= 0) return;
			await neemVraag(m.p, o);
			return;
		}
		if (o.k === "ja") {
			const x = post.uit.find(function (y) { return y.id === o.id; }), w = await H.wieIs(H.vanB64(m.p));
			if (!x || x.st > 1 || w.kenmerk !== x.ken || !x.p || x.p !== m.p) return;
			const eerst = x.st === 0;
			x.st = 1; x.p = m.p;
			if (x.w === "vriend") { if (!H.vriend(w.code)) V.voegToe(H.netjes(w.code)); await postNaar(m.p, { k: "ok", id: x.id }); }
			else { const c = vind(x.club); if (c) await stuurLid(c, m.p, x.id); }
			if (eerst) { await bewaar(); if (!H.spel() && !H.isBezig()) even("Gelukt!", x.naam + (x.w === "vriend" ? " is nu je vriend." : " doet mee!"), [["Leuk!", null]]); }
		} else if (o.k === "ok") {
			const x = post.in.find(function (y) { return y.id === o.id && y.p === m.p && y.st === 1; });
			if (x) { x.st = 2; await bewaar(); }
		} else if (o.k === "lid" && o.c) {
			const x = post.in.find(function (y) { return y.id === o.id && y.p === m.p && y.st === 1 && y.w !== "vriend"; }), k = post.klop.find(function (y) { return y.id === o.id && y.st === 0; });
			if (!x && !k) return;
			const b = schoonClub({ id: o.c.id, s: o.c.s, key: o.c.key, lei: o.c.lei });
			if (!b || (k && !(b.s === "klas" && b.lei === m.p)) || (x && b.s !== x.w) || (b.s === "klas" && b.lei !== m.p)) return;
			const d = await lees(o.d);
			if (!d || d.k !== "door" || d.c !== b.id || d.pub !== ik().pub64 || o.d.p !== m.p) return;
			let c = vind(b.id);
			// een club die ik al ken: alleen de echte leider (of in een groep: een lid) mag mij een andere sleutel geven, en nooit
			// als de club opgeheven of geblokkeerd is. Anders kan iemand met een nagemaakt bericht de club overnemen.
			if (c && (b.lei !== c.lei || c.weg === "op" || c.weg === "blok" || !(m.p === c.lei || (c.s === "groep" && isLid(c, m.p))))) return;
			if (c) { if (c.weg || c.key !== b.key) { c.key = b.key; c.aes = null; c.weg = ""; c.wegT = tik(); c.door = o.d; c.spT = tik(); c.oud = []; } }
			else { c = b; clubs.push(c); c.begin = som(tellers()); c.door = o.d; }
			if (o.doc) await neemDoc(c, o.doc);
			if (c.s === "groep" && m.p !== c.lei) c.ok[m.p] = true;
			if (o.l) await neemKaart(c, o.l, true);
			if (x) x.st = 2; if (k) k.st = 1;
			await mijnKaart(c, true);
			await bewaar();
			await regel();
			setTimeout(function () { hoi(c).catch(function () {}); }, 900);
			if (!H.spel() && !H.isBezig()) even("Welkom!", "Je zit nu in " + (c.d ? clubZie(c) : "de " + c.s) + ".", [["Kijken", function () { location.href = "groepen.html#" + c.id; if (/\/groepen(\.html)?$/.test(location.pathname)) H.venster(); }], ["OK", null]]);
		} else if (o.k === "vol") {
			const x = post.in.find(function (y) { return y.id === o.id && y.p === m.p && y.st === 1; }) || post.klop.find(function (y) { return y.id === o.id; });
			if (x) { x.st = 3; await bewaar(); H.venster("Vol!", "Er is geen plaats meer in die groep of klas.", [["OK", null]]); }
		}
	}
	function veilig(f) { return function (t) { rij = rij.then(function () { return f(t); }).catch(function () {}); }; }

	// ---------------------------------------------------------------- samen spelen: "Wie doet mee?"
	function belKlaar(x) { if (x) { clearTimeout(x.tm); clearInterval(x.tm2); } }
	function roep(c, spel) {
		if (!Z.game(spel) || c.s !== "groep") return false;
		annuleerRoep();
		const u = belUit = { c: c, id: H.toeval(12), spel: spel, kamer: H.toeval(16), tot: Date.now() + 45000 };
		const stuurBel = function () {
			if (belUit !== u) return;
			if (Date.now() > u.tot) { annuleerRoep(); H.venster("Niemand kan nu", "Probeer het later nog eens.", [["OK", null]]); return; }
			zeg(c, { k: "bel", id: u.id, g: spel, r: u.kamer }).catch(function () {}); u.tm = setTimeout(stuurBel, 3500);
		};
		stuurBel();
		H.venster("Wie doet er mee?", "Wachten op iemand van " + clubZie(c) + " voor " + Z.game(spel).naam + "...", [["Annuleren", annuleerRoep]]);
		return true;
	}
	function annuleerRoep() { if (!belUit) return; const u = belUit; belUit = null; belKlaar(u); zeg(u.c, { k: "stop", id: u.id }).catch(function () {}); H.venster(); }
	function bel(c, p, o) {
		const wie = c.kd[p] ? zie(c.kd[p].n, p, c.ken[p]) : null;
		if (!wie || c.s !== "groep") return;
		if (o.k === "bel") {
			if (belIn && belIn.id === o.id) { belIn.t = Date.now(); return; }
			if (belNee.has(o.id) || belIn || belUit || H.isBezig() || H.spel() || !Z.game(o.g) || !/^[a-z0-9]{16}$/.test(o.r) || !/^[a-z0-9]{12}$/.test(o.id) || Date.now() - o.t > 60000) return;
			const i = belIn = { c: c, id: o.id, p: p, spel: o.g, kamer: o.r, t: Date.now(), ja: 0 };
			const dicht = function () { belNee.add(i.id); belKlaar(i); if (belIn === i) belIn = null; H.venster(); };
			H.venster(P.naam(wie) + " zoekt een maat!", "Samen " + Z.game(o.g).naam + " spelen? (" + clubZie(c) + ")", [["Ja, ik doe mee!", function () {
				i.ja = Date.now();
				H.venster("Even verbinden...", "Het spel start zo.", []);
				const doe = function () { if (Date.now() - i.ja > 12000) { dicht(); return; } zeg(c, { k: "doe", id: i.id }).catch(function () {}); };
				doe(); i.tm2 = setInterval(doe, 2500);
			}], ["Nu niet", dicht]], P.avatar(wie));
			const kijk = setInterval(function () { if (belIn !== i || i.ja) clearInterval(kijk); else if (Date.now() - i.t > 11000) { clearInterval(kijk); belIn = null; H.venster(); } }, 1000);
		} else if (o.k === "doe" && belUit && o.id === belUit.id && belUit.c === c) {
			const u = belUit; belUit = null; belKlaar(u);
			const ok = function () { zeg(c, { k: "koos", id: u.id, wie: p }).catch(function () {}); };
			ok(); setTimeout(ok, 350); setTimeout(ok, 700);
			H.venster(P.naam(wie) + " doet mee!", "Het spel start zo.", []);
			setTimeout(function () { H.naarSpel({ naam: wie }, u.spel, u.kamer, "host"); }, 1100);
		} else if (o.k === "koos" && belIn && o.id === belIn.id && p === belIn.p) {
			const i = belIn; belKlaar(i);
			if (o.wie === ik().pub64 && i.ja) { H.naarSpel({ naam: wie }, i.spel, i.kamer, "gast"); return; }
			belIn = null;
			H.venster(i.ja ? "Net te laat!" : "", "Iemand anders was sneller. Volgende keer beter!", [["OK", null]]);
		} else if (o.k === "stop" && belIn && o.id === belIn.id && p === belIn.p) { belKlaar(belIn); belIn = null; H.venster(); }
	}

	// ---------------------------------------------------------------- de weekmissie van een groep (elke maandag een nieuwe)
	function missie(c) {
		const w = weekNu(), l = leden(c), n = Math.max(2, l.length);
		let z = 0; for (let i = 0; i < w.length; i++) z = (z * 31 + w.charCodeAt(i)) % 9973;
		for (let i = 0; i < c.id.length; i++) z = (z * 31 + c.id.charCodeAt(i)) % 9973;
		const g = Z.games[z % Z.games.length], s = Math.floor(z / 7) % 3;
		const keer = function (p, id) { const k = c.kd[p]; return !k || k.w.w !== w ? 0 : id ? k.w.l[id] || 0 : som(k.w.l); };
		let nu = 0, doel, tekst;
		if (s === 0) { doel = 4 * n; tekst = "Speel samen " + doel + " keer " + g.naam; l.forEach(function (p) { nu += keer(p, g.id); }); }
		else if (s === 1) { doel = 10 * n; tekst = "Speel samen " + doel + " keer, welke game je ook wil"; l.forEach(function (p) { nu += keer(p); }); }
		else { doel = n; tekst = "Iedereen speelt minstens 3 keer"; l.forEach(function (p) { if (keer(p) >= 3) nu++; }); }
		return { week: w, tekst: tekst, nu: Math.min(nu, doel), doel: doel, klaar: nu >= doel && l.length > 1, spel: s === 0 ? g.id : "" };
	}

	// ---------------------------------------------------------------- abonneren, hartslag
	async function regel() {
		const mij = ik(), k = {};
		if (!mij || gewist) return;
		for (const c of clubs) {
			const blok = !!window.ZAPTOR_BEHEER && await window.ZAPTOR_BEHEER.isClubBlok(c.id);      // de eigenaar kan een hele groep of klas blokkeren
			if (blok && !c.weg) { c.weg = "blok"; c.wegT = Date.now(); bewaar(); } else if (!blok && c.weg === "blok") { c.weg = ""; c.wegT = Date.now(); bewaar(); }
			// de eigenaar haalde de naam van deze groep weg: iedereen ziet weer de gewone naam, en de leider verandert ze echt
			if (c.d && !c.weg && window.ZAPTOR_BEHEER && await window.ZAPTOR_BEHEER.isClubNaamWeg(c.id, c.d.naam)) {
				const gewoon = c.s === "klas" ? "Onze klas" : "Onze groep";
				if (c.lei === mij.pub64) { const oudn = c.d.naam; setTimeout(function () { wijzig(c, function (d) { if (d.naam === oudn) d.naam = gewoon; }).then(function () { even("Naam weggehaald", "De naam " + oudn + " is niet leuk voor anderen. Je mag een andere kiezen.", [["OK", null]]); }).catch(function () {}); }, 800); }
				c.d.naam = gewoon;
			}
			if (c.weg === "uit" || blok) continue;
			await sleutel(c);
			k[c.topic] = kreegClub(c, c.key, "");
			for (const o of c.oud) k[await topic("cl", "zc|" + c.id + "|" + o.key)] = kreegClub(c, o.key, o.key);
			if (!c.weg && c.s === "klas" && c.lei === mij.pub64 && c.d && c.d.deur && c.d.code) k[await topic("kk", "kk|" + c.d.code)] = veilig(function (t) { return kreegKlop(c, t); });
		}
		const open = post.uit.concat(post.klop).some(function (x) { return x.st === 0; }) || post.in.some(function (x) { return x.st === 1; });
		if (post.vind || V.lijst().length) k[await topic("zk", "zz|" + mij.kenmerk)] = veilig(kreegVraag);
		if (post.vind || open || V.lijst().length || Object.keys(k).length || (window.ZAPTOR_RUIL && window.ZAPTOR_RUIL.loopt())) k[await topic("po", "zp|" + mij.pub64)] = veilig(kreegPost);
		const nu = Object.keys(k).sort().join();
		if (nu !== regel.vorig) { regel.vorig = nu; H.kanalen(k, opOpen); }      // (alleen opnieuw abonneren als er iets veranderde)
	}
	let openT = null;
	function opOpen() {      // een doorgeefserver is (weer) bereikbaar: wie is er, en wat miste ik?
		clearTimeout(openT);
		openT = setTimeout(function () { clubs.forEach(function (c) { if (c.weg === "zelf") afscheid(c); else if (c.weg !== "uit" && Date.now() - (c.hoiT || 0) > 5000) hoi(c).catch(function () {}); }); herhaal(); }, 500);
	}
	function herhaal() {
		const nu = Date.now();
		post.uit.forEach(function (x) { if (x.st === 0 && nu - x.t < 14 * DAG) stuurVraag(x).catch(function () {}); });
		post.in.forEach(function (x) { if (x.st === 1 && x.w !== "klop") stuurJa(x).catch(function () {}); });
		post.klop.forEach(function (x) { if (x.st === 0 && nu - x.t < DAG) stuurKlop(x).catch(function () {}); });
		if (window.ZAPTOR_RUIL) window.ZAPTOR_RUIL.tik();
	}
	async function hartslag() {
		if (!ik() || gewist || document.hidden) return;
		for (const c of mijn()) {
			if (await mijnKaart(c)) { await stuur(c, [c.k[ik().pub64]]); await alsLeider(c); await trofee(c); await bewaar(); }
			else await zeg(c, c.s === "groep" ? { k: "hb", s: H.spel() } : { k: "hb" });
			for (const p in c.kd) { vraagKeten(c, p); vraagVoetbalKeten(c, p); }
		}
		clubs.forEach(function (c) { if (c.weg === "zelf") afscheid(c); });
		herhaal();
		meld();
	}
	async function start() {
		if (!ik()) return;
		gewist = false;
		if (vorigIk && vorigIk !== ik().pub64) { clubs = []; post = leegPost(); regel.vorig = ""; try { localStorage.removeItem(POST); } catch (e) {} }      // een ander profiel teruggezet
		vorigIk = ik().pub64;
		await bewaar();
		for (const c of mijn()) await mijnKaart(c).catch(function () {});
		await bewaar();
		await regel();
		await kijkWis();
		await leesUitslag().catch(function () {});
		if (gestart) return;
		gestart = true;
		tikT = setInterval(function () { hartslag().catch(function () {}); }, 35000);
		document.addEventListener("visibilitychange", function () { if (!document.hidden) hartslag().catch(function () {}); });
		window.addEventListener("storage", function (e) { if (e.key === "zaptor_uitslag" && e.newValue) { leesUitslag().catch(function () {}); return; } if (e.key === DU || e.key === DG) { kaartOpnieuw(); return; } if (e.key === CLUBS || e.key === POST) { if (e.newValue === null) return; bewaarRij = bewaarRij.then(laad).then(regel).then(meld).catch(function () {}); } });
	}
	// het spel stuurde de uitslag van een toernooiwedstrijd door: net alsof je zelf "Ik won" of "Ik verloor" aanklikte
	async function leesUitslag() {
		const u = H.lees("zaptor_uitslag"), c = u && vind(u.c), T = c && !c.weg && c.d && c.d.toer;
		if (!u) return;
		try { localStorage.removeItem("zaptor_uitslag"); } catch (e) {}
		const s = String(u.id).split("."), w = T && T.id === s[0] && Number(s[1]) === T.r.length - 1 ? T.r[T.r.length - 1][Number(s[2])] : null, mij = ik() && ik().pub64;
		if (!w || w.w || (w.a !== mij && w.b !== mij)) return;
		await window.ZAPTOR_CLUBS.uitslag(c.id, u.id, !!u.won);
	}
	function stip() {      // blauw bolletje op de profielknop: er wacht een verzoek
		const k = document.querySelector(".zp-knop"), n = post.in.filter(function (x) { return x.st === 0; }).length + (window.ZAPTOR_RUIL ? window.ZAPTOR_RUIL.nieuw() : 0);
		if (!k) return;
		let s = k.querySelector(".zp-post");
		if (!n) { if (s) s.remove(); return; }
		if (!s) { s = document.createElement("span"); s.className = "zp-post"; s.style.cssText = "position:absolute;left:-4px;top:-5px;min-width:18px;height:18px;border-radius:9px;background:#3d8bff;color:#fff;font-size:11px;font-weight:700;line-height:18px;text-align:center;padding:0 4px"; k.appendChild(s); }
		s.textContent = n; s.title = n === 1 ? "1 nieuw verzoek" : n + " nieuwe verzoeken";
	}

	// ---------------------------------------------------------------- voor de pagina's
	function uitzicht(c) {
		const mij = ik().pub64, d = c.d || { naam: c.s === "klas" ? "Onze klas" : "Onze groep", em: 0, kl: 0, leden: [], weg: [] }, w = weekNu();
		const l = leden(c).map(function (p) {
			const k = c.kd[p];
			const zn = k ? zie(k.n, p, c.ken[p]) : null;
			return { pub: p, naam: k ? P.naam(zn) : "Nieuw lid", n: zn, ken: c.ken[p] || "", ik: p === mij, leider: p === c.lei, online: online(c, p), spel: c.on[p] && online(c, p) ? c.on[p].s : "", week: k && k.w.w === w ? som(k.w.l) : 0, x: k ? k.x : 0, badges: k ? k.b : 0, hand: !!(k && k.h), team: d.teams ? d.teams.v[p] : undefined, ud: k && k.ud && d.uitd && k.ud.id === d.uitd.id ? k.ud.n : 0, u: k ? k.u : {}, elo: k && k.e ? k.e : null, fv: k ? kaartFv(c, p) : null, du: k && k.du ? k.du : [], dg: k && k.dg ? k.dg : [] };
		});
		const xp = l.reduce(function (s, x) { return s + x.x; }, 0) * 10, lv = Math.floor(Math.sqrt(xp / 50)) + 1, bekers = {};
		c.tr.forEach(function (x) { bekers[x] = 1; }); Object.keys(c.kd).forEach(function (p) { c.kd[p].tr.forEach(function (x) { bekers[x] = 1; }); });
		return { id: c.id, soort: c.s, naam: c.d ? clubZie(c) : d.naam, echteNaam: c.lei === mij ? d.naam : "", naamWacht: c.lei === mij && !!c.d && d.naam !== "Onze klas" && d.naam !== "Onze groep" && zichtNaam(c.id, d.naam, c.s, false) !== d.naam, em: EMBLEEM[d.em], kl: KLEUR[d.kl], emNr: d.em, klNr: d.kl, baas: c.lei === mij, leden: l, max: MAX[c.s], xp: xp, level: lv, van: 50 * (lv - 1) * (lv - 1), tot: 50 * lv * lv, bekers: Object.keys(bekers).length,
			missie: c.s === "groep" ? missie(c) : null, stickers: c.st, code: d.code, deur: !!d.deur, teams: d.teams || null, uitd: d.uitd || null, toer: d.toer || null, rad: d.rad || null, hand: !!c.hand, klaar: !!c.d };
	}
	function kanNog(soort) { return mijn(soort).length < AANTAL[soort]; }
	function doe(id, f) { const c = vind(id); return c && !c.weg ? Promise.resolve(f(c)).catch(function () { return false; }) : Promise.resolve(false); }
	window.ZAPTOR_CLUBS = {
		embleem: EMBLEEM, kleur: KLEUR, sticker: STICKERS, team: TEAMS, max: MAX, aantal: AANTAL, start: start, wat: wat, op: function (f) { luister.push(f); },
		klaar: function () { return !!ik(); },
		post: postNaar, regel: regel, stip: stip, geblokt: function (p) { return post.blok.indexOf(p) >= 0; },      // voor ruilen.js
		mijnNaam: function () { const p = P.lees(); return ik() && p ? P.naam(p) + " #" + ik().kenmerk : ""; },
		vindbaar: function (aan) { if (aan === undefined) return !!post.vind; post.vind = aan ? 1 : 0; post.vindT = 1; H.zet(POST, Object.assign({}, H.lees(POST) || {}, { vind: post.vind })); bewaar().then(regel); },
		verzoeken: function () { return post.in.filter(function (x) { return x.st === 0; }).sort(function (a, b) { return b.t - a.t; }).map(function (x) { return Object.assign({}, x, { n: zie(x.n, x.p, x.ken) }, x.cn ? { cn: Object.assign({}, x.cn, { naam: zichtNaam(x.cn.id, x.cn.naam, x.w, false) }) } : {}); }); },
		bladen: function () { const mij = ik(); return mij ? clubs.filter(function (c) { return !c.weg && c.lei === mij.pub64 && c.doc; }).map(function (c) { return c.doc; }) : []; },      // (voor beheer.js)
		verstuurd: function () { return post.uit.filter(function (x) { return x.st === 0; }).concat(post.klop.filter(function (x) { return x.st === 0; }).map(function (x) { return { id: x.id, w: "klop", naam: H.netjes ? x.code.slice(0, 4) + "-" + x.code.slice(4) : x.code, t: x.t }; })); },
		// iemand zoeken op Zaptor-naam. w = vriend, groep of klas. "" = verstuurd, anders de reden
		vraag: function (tekst, w, club, vriendPub) {      // vriendPub: een vriend uitnodigen (die sleutel kennen we al, zoeken is niet nodig)
			const vr = vriendPub ? V.lijst().find(function (f) { return f.pub === vriendPub && f.bevestigd; }) : null;
			const n = vr ? { naam: P.naam(vr.naam), ken: vr.kenmerk } : leesNaam(tekst), c = club ? vind(club) : null;
			if (vriendPub && !vr) return "Dat is (nog) geen vriend van jou.";
			if (!ik()) return "Maak eerst je profiel.";
			if (!n) return "Typ de volledige naam met het kenmerk erachter, bv. ZiggyKing #AB12C.";
			if (n.ken === ik().kenmerk) return "Dat ben je zelf!";
			if (w === "vriend" && V.lijst().some(function (f) { return f.kenmerk === n.ken && f.bevestigd; })) return "Jullie zijn al vrienden.";
			if (w !== "vriend") {
				if (!c || c.weg) return "Die " + w + " bestaat niet meer.";
				if (c.s === "klas" && c.lei !== ik().pub64) return "Alleen de leider kan iemand in de klas zetten.";
				if (leden(c).some(function (p) { return c.ken[p] === n.ken; })) return "Die speler zit er al in.";
				if (leden(c).length >= MAX[c.s]) return "De " + c.s + " is vol (" + MAX[c.s] + " spelers).";
			}
			if (post.uit.some(function (x) { return x.st === 0 && x.ken === n.ken && x.w === w && x.club === (club || ""); })) return "Je verstuurde dat verzoek al. Nog even wachten.";
			if (post.uit.filter(function (x) { return x.st === 0; }).length >= 12) return "Je hebt al 12 verzoeken open staan.";
			const x = { id: H.toeval(12), w: w, naam: n.naam, ken: n.ken, club: club || "", t: Date.now(), st: 0 };
			if (vr) x.p = vr.pub;
			post.uit.push(x);
			bewaar().then(regel).then(function () { return wacht(400); }).then(async function () {
				// een account dat de eigenaar verwijderde, vind je niet meer
				const B = window.ZAPTOR_BEHEER;
				if (B && B.isWis && await B.isWis(vr ? vr.pub : n.ken)) { x.st = 3; await bewaar(); even("Niet gevonden", "Die speler bestaat niet meer.", [["OK", null]]); return; }
				return stuurVraag(x);
			}).catch(function () {});
			return "";
		},
		annuleer: function (id) { post.uit.concat(post.klop).forEach(function (x) { if (x.id === id && x.st === 0) x.st = 3; }); bewaar(); },
		antwoord: function (id, ja, blokkeer) {
			const x = post.in.find(function (y) { return y.id === id && y.st === 0; });
			if (!x) return "";
			if (!ja) { x.st = 3; if (blokkeer) post.blok.push(x.p); bewaar(); return ""; }
			if (x.w === "klop") { const c = vind(x.club); if (!c || leden(c).length >= MAX.klas) return "De klas is vol."; x.st = 1; bewaar().then(function () { return stuurLid(c, x.p, x.id); }).catch(function () {}); return ""; }
			if (x.w !== "vriend" && !kanNog(x.w)) return x.w === "klas" ? "Je zit al in " + AANTAL.klas + " klassen." : "Je zit al in " + AANTAL.groep + " groepen.";
			if (x.w === "vriend") { if (V.lijst().length >= V.max) return "Je hebt al " + V.max + " vrienden."; }
			x.st = 1;
			bewaar().then(async function () { if (x.w === "vriend") { const w = await H.wieIs(H.vanB64(x.p)); if (!H.vriend(w.code)) V.voegToe(H.netjes(w.code)); } await regel(); await wacht(300); await stuurJa(x); }).catch(function () {});
			return "";
		},
		klasCode: function (t) {
			const c = String(t).toUpperCase().replace(/[^0-9A-Z]/g, "");
			if (!ik()) return "Maak eerst je profiel.";
			if (!/^[2-9A-Z]{8}$/.test(c)) return "Een klascode heeft 8 letters en cijfers.";
			if (!kanNog("klas")) return "Je zit al in " + AANTAL.klas + " klassen.";
			if (mijn("klas").some(function (x) { return x.d && x.d.code === c; })) return "Je zit al in die klas.";
			if (post.klop.some(function (x) { return x.st === 0 && x.code === c; })) return "Je klopte al aan. De leider moet je nog binnenlaten.";
			const x = { id: H.toeval(12), code: c, t: Date.now(), st: 0 };
			post.klop.push(x);
			bewaar().then(regel).then(function () { return wacht(400); }).then(function () { return stuurKlop(x); }).catch(function () {});
			return "";
		},
		maak: async function (soort, naam, em, kl) {
			naam = N.schoon(naam);
			const fout = keurNaam(naam);
			if (!ik()) return { fout: "Maak eerst je profiel." };
			if (fout) return { fout: fout };
			if (!kanNog(soort)) return { fout: "Je hebt al " + AANTAL[soort] + (soort === "klas" ? " klassen." : " groepen.") };
			const c = schoonClub({ id: H.toeval(16), s: soort, key: H.b64(crypto.getRandomValues(new Uint8Array(32))), lei: ik().pub64, begin: som(tellers()) });
			clubs.push(c);
			let code = ""; crypto.getRandomValues(new Uint8Array(8)).forEach(function (b) { code += H.t32[b & 31]; });
			await wijzig(c, function (d) { d.naam = naam; d.em = em; d.kl = kl; if (soort === "klas") { d.code = code; d.deur = 1; } });
			await mijnKaart(c, true);
			await bewaar(); await regel();
			return { id: c.id };
		},
		lijst: function () { return ik() ? mijn().map(uitzicht) : []; },
		kaartOpnieuw: kaartOpnieuw,      // (voetbal_duo.js: na een nieuwe 2-tegen-2-uitslag of melding)
		club: function (id) { const c = vind(id); return c && !c.weg && ik() ? uitzicht(c) : null; },
		weg: function (id) { const c = vind(id); return c ? c.weg : ""; },
		verlaat: function (id) {
			return doe(id, async function (c) {
				if (c.lei === ik().pub64) { await wijzig(c, function (d) { d.op = 1; d.deur = 0; }); c.weg = "op"; }
				else { const o = JSON.parse(c.k[ik().pub64].j); o.uit = 1; o.t = tik(); await neemKaart(c, await teken(o)); c.weg = "zelf"; c.hoiT = 0; afscheid(c); setTimeout(function () { c.hoiT = 0; afscheid(c); }, 1500); }
				c.wegT = Date.now();
				await bewaar(); setTimeout(regel, 1500); return true;
			});
		},
		verwijder: function (id, pub) { return doe(id, function (c) { return wegDoen(c, pub); }); },
		hernoem: function (id, naam, em, kl) { naam = N.schoon(naam); const f = keurNaam(naam); if (f) return Promise.resolve(f); return doe(id, function (c) { return wijzig(c, function (d) { d.naam = naam; d.em = em; d.kl = kl; }); }).then(function () { return ""; }); },
		stuurSticker: function (id, i) { return doe(id, async function (c) { if (!STICKERS[i] || (c.s === "klas" && c.lei !== ik().pub64) || Date.now() - (c.stT || 0) < 2500) return false; c.stT = Date.now(); sticker(c, ik().pub64, i, Date.now()); await zeg(c, { k: "st", i: i }); await bewaar(); return true; }); },
		roep: function (id, spel) { const c = vind(id); return !!c && !c.weg && roep(c, spel); },
		hand: function (id) { return doe(id, async function (c) { c.hand = c.hand ? 0 : 1; c.handT = 1; if (await mijnKaart(c)) await stuur(c, [c.k[ik().pub64]]); await bewaar(); return true; }); },
		// klas: alleen de leider
		deur: function (id, open, nieuw) { return doe(id, function (c) { return wijzig(c, function (d) { d.deur = open ? 1 : 0; if (nieuw) { d.code = ""; crypto.getRandomValues(new Uint8Array(8)).forEach(function (b) { d.code += H.t32[b & 31]; }); } }); }); },
		teams: function (id, n) { return doe(id, function (c) { const l = hussel(leden(c)); return wijzig(c, function (d) { if (!n) { delete d.teams; return; } d.teams = { n: n, v: {} }; l.forEach(function (p, i) { d.teams.v[p] = i % n; }); }); }); },
		uitdaging: function (id, spel, doel, dagen) { return doe(id, async function (c) { const r = await wijzig(c, function (d) { if (!doel) { delete d.uitd; return; } d.uitd = { id: H.toeval(6), spel: spel, doel: doel, t: Date.now(), tot: Date.now() + dagen * DAG }; }); if (await mijnKaart(c)) await stuur(c, [c.k[ik().pub64]]); await bewaar(); return r; }); },
		toernooi: function (id, spel, wie) { return doe(id, function (c) { return wijzig(c, function (d) { if (!spel) { delete d.toer; return; } d.toer = { id: H.toeval(6), spel: spel, r: [paren(hussel(wie.filter(function (p) { return isLid(c, p); }).slice(0, 32)))] }; }); }); },
		winnaar: function (id, m, pub) { return doe(id, function (c) { return wijzig(c, function (d) { const l = d.toer && d.toer.r[d.toer.r.length - 1]; if (l && l[m] && (l[m].a === pub || l[m].b === pub)) { l[m].w = pub; volgendeRonde(d.toer); } }); }); },
		uitslag: function (id, sleutelM, won) { return doe(id, async function (c) { c.u[sleutelM] = won ? 1 : 0; const l = Object.keys(c.u); while (l.length > 12) delete c.u[l.shift()]; if (await mijnKaart(c)) await stuur(c, [c.k[ik().pub64]]); await alsLeider(c); await bewaar(); return true; }); },
		speelMatch: function (id, m) { const c = vind(id), T = c && c.d && c.d.toer, w = T && T.r[T.r.length - 1][m], mij = ik().pub64; if (!w || w.w || (w.a !== mij && w.b !== mij)) return false; const a = w.a === mij ? w.b : w.a; H.naarSpel({ naam: c.kd[a] ? c.kd[a].n : null }, T.spel, w.k, w.a === mij ? "host" : "gast"); H.zet("zaptor_match", { c: c.id, id: T.id + "." + (T.r.length - 1) + "." + m, spel: T.spel, t: Date.now() }); return true; },
		rad: function (id, soort) { return doe(id, function (c) { const l = soort === "game" ? Z.games.map(function (g) { return g.id; }) : leden(c).filter(function (p) { return c.kd[p]; }); if (l.length < 2) return false; return wijzig(c, function (d) { d.rad = { t: Date.now(), s: soort, l: l, i: crypto.getRandomValues(new Uint32Array(1))[0] % l.length }; }); }); },
		wis: function () { gewist = true; if (window.ZAPTOR_RUIL) window.ZAPTOR_RUIL.wis(); mijn().forEach(function (c) { if (c.k[ik().pub64] && c.lei !== ik().pub64) { const o = JSON.parse(c.k[ik().pub64].j); o.uit = 1; o.t = tik(); teken(o).then(function (r) { return stuur(c, [r]); }).catch(function () {}); } }); clubs = []; post = leegPost(); regel.vorig = vorigIk = ""; try { [CLUBS, POST, WEEK].forEach(function (k) { localStorage.removeItem(k); }); } catch (e) {} H.kanalen({}, function () {}); stip(); }
	};
	mijnWeek();
	start();
	if (navigator.locks || location.protocol === "http:") { const s = document.createElement("script"); s.src = "ruilen.js"; document.head.appendChild(s); }      // ruilen van skins en spelers
	V.op(function () { if (!gewist) stip(); });
	if (window.ZAPTOR_BEHEER && window.ZAPTOR_BEHEER.opNaam) window.ZAPTOR_BEHEER.opNaam(meld);
	if (window.ZAPTOR_BEHEER) window.ZAPTOR_BEHEER.op(function () { if (!gewist && gestart) { controleer.clear(); regel().then(kijkWis).then(meld); } });
})();
