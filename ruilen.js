/* Zaptor Games: RUILEN van skins en spelers (geen munten), zonder eigen server.
   - Met wie? Alleen met vrienden (allebei toegevoegd) en met spelers uit je eigen groepen en klassen. Verder met niemand.
   - Wat heb je? Elke game zet in deze browser wat je mag ruilen (zaptor_bezit_<spel>, zie tools/online/online.gd). Wat je krijgt en
     weggeeft zetten we klaar in zaptor_cadeau; de game past het toe zodra het menu opengaat ("-voetbal" = weg uit voetbal).
   - Berichten gaan via de post van clubs.js: versleuteld, en alleen de andere speler kan ze openen of maken.
   - Geen halve ruil: 1) ik stel voor, 2) de ander zegt ja en zet zijn spullen vast, 3) IK beslis: op dat moment wissel ik en zeg ik
     "ok" tot de ander "dank" zegt, 4) de ander wisselt bij de eerste "ok". Elke ruil heeft een eigen nummer en gebeurt maar 1 keer.
   - Er is geen chat en je kan niets zomaar vragen of weggeven: aan elke kant ligt minstens 1 ding.
   - Eerlijk: alles staat op het toestel van de speler zelf. Wie daar technisch mee knoeit, kan vals spelen; dat kan zonder server niet anders.
   - LIMITED EDITIONS ruil je alleen met een bewijs: de eigenaar van Zaptor Games ondertekende "dit ding hoort bij die sleutel"
     (beheer.js, echtGrant), en bij elke ruil ondertekent wie het weggeeft een schakel "nu hoort het bij die sleutel". Wie een
     Limited Edition ontvangt, rekent de hele ketting zelf na. Een nagemaakte Limited Edition kan je dus niet ruilen.
     Wat niet kan zonder server: als iemand met zijn toestel knoeit, kan hij een ding twee keer weggeven (beide kettingen kloppen). */
(function () {
	"use strict";
	const V = window.ZAPTOR_VRIENDEN, C = window.ZAPTOR_CLUBS, P = window.ZAPTOR_PROFIEL, Z = window.ZAPTOR, B = window.ZAPTOR_BEHEER;
	if (!V || !V.net || !C || !C.post || window.ZAPTOR_RUIL) return;
	const H = V.net, OPSLAG = "zaptor_ruil", CADEAU = "zaptor_cadeau", ALBUM = "zaptor_album", DAG = 86400000, MAX = 4, GELDIG = DAG;
	const LOOPT = { open: 1, vraag: 1, ja: 1 };
	let luister = [], beeld = new Map(), vraagT = new Map(), antwT = new Map(), gestart = false, meldT = null, bodT = [];
	const ltdOk = new Set();      // Limited Editions met een bewijs dat klopt (zie keurBewijzen)

	// ---------------------------------------------------------------- bewaren (veilig als er meer tabbladen open staan)
	function wacht(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
	function getal(x) { return typeof x === "number" && isFinite(x) && x > 0 ? Math.floor(x) : 0; }
	function lees() {
		let d = H.lees(OPSLAG);
		const mij = H.ik();
		if (!d || typeof d !== "object" || !Array.isArray(d.l)) d = { l: [] };
		if (!/^[a-z0-9]{10}$/.test(d.toestel)) { d.toestel = H.toeval(10); H.zet(OPSLAG, d); }
		if (mij && d.ik !== mij.pub64) { d.l = d.ik ? [] : d.l; d.ik = mij.pub64; d.stil = []; }      // een ander profiel
		if (!Array.isArray(d.stil)) d.stil = [];
		d.l = d.l.filter(function (x) { return x && /^[a-z0-9]{12}$/.test(x.id) && Array.isArray(x.geef) && Array.isArray(x.krijg); });
		return d;
	}
	async function met(f) {
		const doe = async function () {
			const d = lees(), r = f(d);
			// alles wat nog loopt blijft, van wat klaar is de laatste 40
			const af = d.l.filter(function (x) { return !LOOPT[x.st] && !(x.st === "klaar" && x.van && !x.af); }).sort(function (a, b) { return b.eind - a.eind; }).slice(40);
			d.l = d.l.filter(function (x) { return af.indexOf(x) < 0; });
			if (!H.zet(OPSLAG, d)) throw new Error("vol");
			await wacht(25);      // (een ander tabblad moet het zeker gezien hebben)
			return r;
		};
		const r = await (navigator.locks ? navigator.locks.request(OPSLAG, doe) : doe());
		meld();
		return r;
	}
	function meld() { if (meldT) return; meldT = setTimeout(function () { meldT = null; luister.forEach(function (f) { try { f(); } catch (e) {} }); C.stip(); }, 30); }
	function vind(d, id) { return d.l.find(function (x) { return x.id === id; }) || null; }

	// ---------------------------------------------------------------- de spullen
	function cat() { return window.ZAPTOR_CADEAUS || {}; }
	function eigen(o, k) { return !!o && typeof k === "string" && Object.prototype.hasOwnProperty.call(o, k); }
	function ding(s, f) {      // alles over 1 ding, of null als je het niet kan ruilen
		const g = eigen(cat(), s) ? cat()[s] : null;
		if (!g) return null;
		const ltd = eigen(g.ltd, f), prijs = eigen(g.prijs, f) ? g.prijs[f] : 0;
		if (!ltd && !(eigen(g.fig, f) && prijs > 0)) return null;
		const r = prijs / g.max, z = ltd ? 4 : r <= 0.08 ? 0 : r <= 0.25 ? 1 : r < 0.5 ? 2 : 3;
		return { s: s, f: f, naam: (ltd ? g.ltd : g.fig)[f], spel: g.naam, ltd: ltd, z: z, waarde: ltd ? 80 : Math.max(4, Math.round(r * 100)), beeld: "beelden/" + (ltd ? "ltd/" : "items/") + s + "_" + f + ".jpg" };
	}
	function alles() { const l = []; Object.keys(cat()).forEach(function (s) { const g = cat()[s]; Object.keys(g.ltd).concat(Object.keys(g.fig)).forEach(function (f) { const x = ding(s, f); if (x) l.push(x); }); }); return l; }
	function kaal(l) { return (Array.isArray(l) ? l : []).map(function (x) { return Array.isArray(x) ? String(x[0]) + ":" + String(x[1]) : ""; }); }
	// een rijtje dingen van iemand anders nakijken: echt bestaand, niet dubbel, 1 tot 4
	function keur(l) {
		const k = kaal(l);
		return k.length >= 1 && k.length <= MAX && k.every(function (x, i) { const d = x.split(":"); return d.length === 2 && k.indexOf(x) === i && ding(d[0], d[1]); }) ? k.map(function (x) { return x.split(":"); }) : null;
	}
	// wat heb ik nu? De lijst van de game, plus wat nog klaarligt om toegepast te worden
	function bezit() {
		const heb = {}, kent = {}, wachtend = H.lees(CADEAU);
		Object.keys(cat()).forEach(function (s) { const b = H.lees("zaptor_bezit_" + s); if (b && Array.isArray(b.l)) { kent[s] = 1; b.l.forEach(function (f) { if (ding(s, f)) heb[s + ":" + f] = 1; }); } });
		(Array.isArray(wachtend) ? wachtend : []).forEach(function (x) {
			if (!x || typeof x.s !== "string" || !x.f) return;
			if (x.s[0] === "-") delete heb[x.s.slice(1) + ":" + x.f]; else if (ding(x.s, x.f)) heb[x.s + ":" + x.f] = 1;
		});
		Object.keys(heb).forEach(function (k) { const q = k.split(":"); if (ding(q[0], q[1]).ltd && !ltdOk.has(k)) delete heb[k]; });      // (Limited alleen met een bewijs)
		return { heb: heb, kent: kent };
	}
	function vast(d, behalve) {      // ligt al in een ruil die nog loopt
		const r = { geef: {}, krijg: {} };
		d.l.forEach(function (x) { if (x.id !== behalve && (x.st === "open" || x.st === "ja")) { kaal(x.geef).forEach(function (k) { r.geef[k] = 1; }); kaal(x.krijg).forEach(function (k) { r.krijg[k] = 1; }); } });
		return r;
	}
	function som(l) { return l.reduce(function (n, x) { const d = ding(x[0], x[1]); return n + (d ? d.waarde : 0); }, 0); }
	// -1 = jij geeft veel meer, 1 = jij krijgt veel meer, 0 = eerlijk
	function weeg(geef, krijg) { const a = som(geef), b = som(krijg); return a > b * 1.5 && a - b >= 10 ? -1 : b > a * 1.5 && b - a >= 10 ? 1 : 0; }
	function kan(d, geef, krijg, id) {      // "" = het kan (nog), anders de reden
		const b = bezit().heb, v = vast(d, id);
		for (const k of kaal(geef)) { if (!b[k]) return "Je hebt " + naam(k) + " niet meer."; if (v.geef[k]) return naam(k) + " ligt al in een andere ruil."; }
		for (const k of kaal(krijg)) if (b[k] || v.krijg[k]) return naam(k) + " heb je al.";
		return "";
	}
	function naam(k) { const d = ding.apply(null, k.split(":")); return d ? d.naam : "Dit"; }
	// de wissel zelf: eerst alles weg, dan het nieuwe. Alleen binnen met()
	function wissel(d, x) {
		const oud = x.st, oudP = H.lees(CADEAU), p = Array.isArray(oudP) ? oudP : [];
		x.st = "klaar"; x.eind = Date.now(); x.nieuw = 1;
		if (!H.zet(OPSLAG, d)) { x.st = oud; throw new Error("vol"); }
		const erbij = x.geef.map(function (q) { return { id: "ruil-" + x.id, s: "-" + q[0], m: 0, f: q[1] }; }).concat(x.krijg.map(function (q) { return { id: "ruil-" + x.id, s: q[0], m: 0, f: q[1] }; }));
		if (!H.zet(CADEAU, p.concat(erbij))) { x.st = oud; x.eind = 0; x.nieuw = 0; H.zet(OPSLAG, d); throw new Error("vol"); }
		const al = H.lees(ALBUM), a = al && typeof al === "object" && !Array.isArray(al) ? al : {};      // het verzamelalbum blijft eerlijk
		x.geef.forEach(function (q) { if (ding(q[0], q[1]).ltd) a[q.join(":")] = 0; });
		x.krijg.forEach(function (q) { if (ding(q[0], q[1]).ltd) a[q.join(":")] = Date.now(); });
		H.zet(ALBUM, a);
	}

	// ---------------------------------------------------------------- met wie mag het?
	function maten() {
		const m = {}, mij = H.ik();
		if (!mij) return [];
		const zet = function (p, ken, n, aan, waar) { if (!p || p === mij.pub64 || !n) return; const x = m[p] = m[p] || { p: p, ken: ken, n: n, naam: P.naam(n), online: false, waar: [] }; x.online = x.online || aan; if (x.waar.indexOf(waar) < 0) x.waar.push(waar); };
		V.lijst().forEach(function (f) { if (f.bevestigd) zet(f.pub, f.kenmerk, f.naam, f.online, "Vriend"); });
		C.lijst().forEach(function (c) { c.leden.forEach(function (l) { zet(l.pub, l.ken, l.n, l.online, c.naam); }); });
		return Object.keys(m).map(function (p) { return m[p]; }).sort(function (a, b) { return b.online - a.online || a.naam.localeCompare(b.naam); });
	}
	function maat(p) { return maten().find(function (x) { return x.p === p; }) || null; }
	async function mag(p) {
		if (!maat(p) || C.geblokt(p)) return false;
		if (!B) return true;
		return !(B.ruilUit() || await B.waarom() || await B.isBlok(p) || (B.isWis && await B.isWis(p)));
	}
	// de eigenaar verwijderde het account van de ander: een ruil die nog loopt gaat niet door, en je houdt alles
	async function ruimWis() {
		if (!B || !B.isWis) return;
		const weg = [];
		for (const x of lees().l) if ((x.st === "open" || x.st === "vraag" || x.st === "ja") && await B.isWis(x.p)) weg.push(x.id);
		if (weg.length) await met(function (d) { weg.forEach(function (id) { const y = vind(d, id); if (y && (y.st === "open" || y.st === "vraag" || y.st === "ja")) { y.st = "weg"; y.eind = Date.now(); y.nieuw = 0; } }); });
	}
	async function waaromNiet() { if (!H.ik()) return "Maak eerst je profiel."; if (!B) return ""; await B.laad(); if (B.ruilUit()) return "Ruilen staat even uit. Probeer het later nog eens."; const w = await B.waarom(); return w ? "Dat kan nu niet: " + w + "." : ""; }

	// ---------------------------------------------------------------- berichten
	function zeg(p, o) { o.k = "ruil"; if (!o.id) o.id = ""; o.d = lees().toestel; return C.post(p, o).catch(function () {}); }
	function zegBod(x) { return zeg(x.p, { w: "bod", id: x.id, nd: x.dv, g: x.geef, v: x.krijg, tot: x.tot, b: mijnBewijs(x.geef) }); }
	// wat de ander van deze ruil moet weten
	function zegStand(x) {
		if (x.van) { if (x.st === "open") return zegBod(x); const o = { w: x.st === "klaar" ? "ok" : "stop", id: x.id, nd: x.dv }; if (x.st === "klaar" && x.uitB) o.s = x.uitB; return zeg(x.p, o); }
		const w = { vraag: "gezien", ja: "ja", klaar: "dank" }[x.st] || "nee", o = { w: w, id: x.id, nd: x.dv };
		if (w === "ja") o.b = mijnBewijs(x.geef);      // (mijn bewijzen voor de Limited Editions die ik geef)
		if (w === "dank" && x.uitB) o.s = x.uitB;      // (de schakels: nu horen ze bij jou)
		return zeg(x.p, o);
	}
	async function kreeg(p, o) {
		if (typeof o.w !== "string" || !/^[a-z0-9]{10}$/.test(o.d)) return;
		const ik = lees().toestel;
		if (o.w === "kijk") {
			if (Date.now() - (antwT.get(p) || 0) < 1200) return;
			antwT.set(p, Date.now());
			const d = lees(), ok = !d.uit && d.stil.indexOf(p) < 0 && await mag(p), b = bezit().heb, v = vast(d).geef, l = {};
			if (!ok) { if (maat(p)) zeg(p, { w: "toon", nd: o.d, uit: 1 }); return; }
			Object.keys(b).forEach(function (k) { const q = k.split(":"); (l[q[0]] = l[q[0]] || []).push(q[1] + (v[k] ? "!" : "")); });      // ! = ligt al in een andere ruil
			zeg(p, { w: "toon", nd: o.d, l: l, kent: Object.keys(bezit().kent) });
			return;
		}
		if (o.nd !== ik) return;      // voor een ander toestel met hetzelfde profiel
		if (o.w === "toon") {
			const oud = beeld.get(p), r = { d: o.d, t: Date.now(), uit: !!o.uit, heb: {}, bezet: {} };
			if (!vraagT.has(p) || (oud && oud.d !== o.d && Date.now() - oud.t < 15000 && !oud.uit)) return;      // (twee toestellen: het eerste dat antwoordt telt)
			if (o.l && typeof o.l === "object") Object.keys(o.l).slice(0, 12).forEach(function (s) { (Array.isArray(o.l[s]) ? o.l[s] : []).slice(0, 60).forEach(function (f) { f = String(f); const b = f.slice(-1) === "!"; if (b) f = f.slice(0, -1); if (ding(s, f)) { r.heb[s + ":" + f] = 1; if (b) r.bezet[s + ":" + f] = 1; } }); });
			beeld.set(p, r); meld();
			return;
		}
		if (!/^[a-z0-9]{12}$/.test(o.id)) return;
		if (o.w === "bod") { await kreegBod(p, o); return; }
		let x = vind(lees(), o.id);
		if (x && (x.p !== p || x.dv !== o.d)) return;
		if (!x) { if (o.w === "ja") zeg(p, { w: "stop", id: o.id, nd: o.d }); return; }
		if (o.w === "ja" && x.van) {
			const inB = x.st === "open" ? await keurInkomend(x.krijg, o.b, p) : null;
			const goed = x.st === "open" && Date.now() < x.tot && inB && await mag(p);
			const uitB = goed ? await geefSchakels(x.geef, p) : null;
			const r = await met(function (d) {
				const y = vind(d, o.id); let nu = 0;
				if (y.st === "open") { if (goed && uitB && !kan(d, y.geef, y.krijg, y.id)) { y.inB = inB; y.uitB = uitB; wissel(d, y); nu = 1; } else { y.st = "mis"; y.eind = Date.now(); y.nieuw = 1; } }
				x = y; return nu;
			});
			zegStand(x);
			if (r) { geefWeg(x.geef); setTimeout(function () { zegStand(x); }, 700); vier(x); }
		} else if (o.w === "ok" && !x.van) {
			const uitB = (x.st === "ja" || (x.st === "op" && x.jaT)) && !x.uitB ? await geefSchakels(x.geef, p) : null;
			const r = await met(function (d) {
				const y = vind(d, o.id); x = y;
				if (y.st !== "ja" && !(y.st === "op" && y.jaT)) return 0;      // (nooit een ruil zonder dat ik zelf ja zei)
				const b = bezit().heb;
				if (!uitB || !kaal(y.geef).every(function (k) { return b[k]; })) { y.st = "mis"; y.eind = Date.now(); y.nieuw = 1; return 0; }
				y.uitB = uitB; wissel(d, y); return 1;
			});
			if (r) { geefWeg(x.geef); await neemSchakels(x, o.s); }
			if (x.st === "klaar") zegStand(x); else if (x.st !== "vraag") zeg(p, { w: "dank", id: x.id, nd: x.dv });      // (dank: de ander mag stoppen met "ok" sturen)
			if (r) vier(x);
		} else if (o.w === "dank" && x.van) { if (x.st === "klaar" && !x.af) { await neemSchakels(x, o.s); await met(function (d) { vind(d, o.id).af = 1; }); } }
		else if (o.w === "gezien" && x.van) { if (x.st === "open" && !x.gez) await met(function (d) { vind(d, o.id).gez = 1; }); }
		else if (o.w === "nee" && x.van) { if (x.st === "open") { await met(function (d) { const y = vind(d, o.id); if (y.st === "open") { y.st = "nee"; y.eind = Date.now(); y.nieuw = 1; } }); toonIets(x, "Geen ruil deze keer", P.naam(x.n) + " wil deze ruil niet doen. Je houdt alles."); } }
		else if (o.w === "stop" && !x.van) { if (x.st === "vraag" || x.st === "ja") { const was = x.st; await met(function (d) { const y = vind(d, o.id); if (y.st === "vraag" || y.st === "ja") { y.st = "weg"; y.eind = Date.now(); y.nieuw = was === "ja" ? 1 : 0; } }); if (was === "ja") toonIets(x, "De ruil gaat niet door", "Je houdt alles wat je had."); } }
	}
	async function kreegBod(p, o) {
		const al = vind(lees(), o.id);
		if (al) { if (al.p === p && !al.van) zegStand(al); return; }
		// de naam komt NOOIT uit het bericht: we tonen wat we zelf van die sleutel weten (goedgekeurde naam + kenmerk)
		const m = maat(p), n = m ? m.n : null, g = keur(o.g), v = keur(o.v), nu = Date.now();
		bodT = bodT.filter(function (t) { return nu - t < 60000; });
		if (bodT.length >= 20) return;      // (hoogstens 20 voorstellen per minuut)
		bodT.push(nu);
		const inB = g ? await keurInkomend(g, o.b, p) : null, ok = n && g && v && inB && await mag(p);
		const r = await met(function (d) {
			if (vind(d, o.id)) return "";
			const open = d.l.filter(function (x) { return x.st === "vraag"; });
			if (!ok || d.uit || d.stil.indexOf(p) >= 0 || getal(o.tot) < Date.now() || open.length >= 12 || open.filter(function (x) { return x.p === p; }).length >= 3 || kan(d, v, g)) return "nee";
			d.l.push({ id: o.id, van: 0, p: p, n: n, ken: m.ken, inB: inB, dv: o.d, geef: v, krijg: g, t: Date.now(), tot: Math.min(getal(o.tot), Date.now() + GELDIG + 3600000), st: "vraag", eind: 0, nieuw: 1 });
			return "gezien";
		});
		if (!r) return;
		zeg(p, { w: r, id: o.id, nd: o.d });
		if (r === "gezien") toonIets({ id: o.id, n: n }, P.naam(n) + " wil ruilen!", "Jij krijgt " + opsom(g) + " en jij geeft " + opsom(v) + ".", 1);
	}
	// ---------------------------------------------------------------- bewijzen voor Limited Editions
	function isLtd(q) { const d = ding(q[0], q[1]); return !!d && d.ltd; }
	function mijnBewijs(l) { const b = B && B.bewijzen ? B.bewijzen() : {}, r = {}; l.filter(isLtd).forEach(function (q) { const k = q.join(":"); if (b[k]) r[k] = b[k]; }); return r; }
	let tekenK = null, tekenV = "";
	async function teken(pre, obj) {
		const mij = H.ik();
		if (!tekenK || tekenV !== mij.pub64) { const w = H.jwk(); tekenK = await crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", x: w.x, y: w.y, d: w.d, ext: true }, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]); tekenV = mij.pub64; }
		const j = JSON.stringify(obj);
		return { p: mij.pub64, j: j, g: H.b64(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, tekenK, new TextEncoder().encode(pre + j))) };
	}
	async function klopt(pre, r) {
		try {
			const k = await crypto.subtle.importKey("raw", H.vanB64(r.p), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
			return await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, k, H.vanB64(r.g), new TextEncoder().encode(pre + r.j));
		} catch (e) { return false; }
	}
	// de ketting nakijken: bewijs van de eigenaar, dan elke schakel ondertekend door wie het toen had. Geeft wie het NU heeft, of ""
	async function houder(bw, s, f) {
		if (!B || !B.echtGrant || !bw || typeof bw !== "object" || !Array.isArray(bw.l) || bw.l.length > 20) return "";
		const o = await B.echtGrant(bw.g);
		if (!o || o.s !== s || o.f !== f) return "";
		let wie = o.p;
		for (let i = 0; i < bw.l.length; i++) {
			const r = bw.l[i];
			if (!r || r.p !== wie || typeof r.j !== "string" || r.j.length > 400 || typeof r.g !== "string" || !await klopt("zaptor-ltdgeef|", r)) return "";
			let j; try { j = JSON.parse(r.j); } catch (e) { return ""; }
			if (!j || j.k !== "geef" || j.g !== o.id || j.n !== i || typeof j.naar !== "string" || j.naar.length !== 88) return "";
			wie = j.naar;
		}
		return wie;
	}
	// de Limited Editions die de ander geeft: heeft hij voor elk een ketting die bij HEM eindigt? Geeft { sleutel: bewijs } of null
	async function keurInkomend(l, b, p) {
		const r = {};
		for (const q of (l || []).filter(isLtd)) { const k = q.join(":"), bw = b && typeof b === "object" ? b[k] : null; if (await houder(bw, q[0], q[1]) !== p) return null; r[k] = bw; }
		return r;
	}
	async function geefSchakels(l, naar) {      // ik geef ze weg: ondertekende schakels naar de ander
		const b = B && B.bewijzen ? B.bewijzen() : {}, r = {};
		for (const q of l.filter(isLtd)) {
			const k = q.join(":"), bw = b[k];
			if (!bw || await houder(bw, q[0], q[1]) !== H.ik().pub64) return null;
			const o = await B.echtGrant(bw.g);
			r[k] = await teken("zaptor-ltdgeef|", { k: "geef", g: o.id, n: bw.l.length, naar: naar, t: Date.now() });
		}
		return r;
	}
	function geefWeg(l) { if (!B || !B.bewijzen) return; const b = B.bewijzen(); l.filter(isLtd).forEach(function (q) { delete b[q.join(":")]; ltdOk.delete(q.join(":")); }); B.zetBewijzen(b); }
	async function neemSchakels(x, s) {      // ik kreeg ze: ketting + schakel, en zelf nakijken dat ze nu bij MIJ horen
		if (!B || !B.bewijzen || !x.inB) return;
		const b = B.bewijzen(), mij = H.ik().pub64;
		for (const q of x.krijg.filter(isLtd)) {
			const k = q.join(":"), basis = x.inB[k], sc = s && typeof s === "object" ? s[k] : null;
			if (!basis || !sc) continue;
			const nieuw = { g: basis.g, l: basis.l.concat([sc]) };
			if (await houder(nieuw, q[0], q[1]) === mij) { b[k] = nieuw; ltdOk.add(k); }
		}
		B.zetBewijzen(b); meld();
	}
	let keurBezig = false;
	async function keurBewijzen() {      // welke Limited Editions in deze browser hebben een ketting die bij mij eindigt?
		if (keurBezig || !B || !B.bewijzen || !H.ik()) return;
		keurBezig = true;
		try {
			const b = B.bewijzen(), mij = H.ik().pub64, was = Array.from(ltdOk).sort().join();
			ltdOk.clear();
			for (const k of Object.keys(b).slice(0, 60)) { const q = k.split(":"); if (q.length === 2 && isLtd(q) && await houder(b[k], q[0], q[1]) === mij) ltdOk.add(k); }
			if (was !== Array.from(ltdOk).sort().join()) meld();
		} catch (e) {}
		keurBezig = false;
	}

	function opsom(l) { const n = l.map(function (x) { return naam(x.join(":")); }); return n.length > 1 ? n.slice(0, -1).join(", ") + " en " + n[n.length - 1] : n[0]; }
	function opPagina() { return /\/ruilen(\.html)?$/.test(location.pathname); }
	// niet storen tijdens een spel: dan alleen het bolletje
	function toonIets(x, titel, tekst, lang) {
		if (H.spel() || H.isBezig() || opPagina()) return;
		H.venster(titel, tekst, [["Bekijken", function () { location.href = "ruilen.html#" + x.id; }], [lang ? "Later" : "OK", null]], P.avatar(x.n));
		if (!lang) setTimeout(function () { const b = document.querySelector(".zv:not([hidden]) b"); if (b && b.textContent === titel) H.venster(); }, 9000);
	}
	function vier(x) { toonIets(x, "Geruild!", "Je kreeg " + opsom(x.krijg) + " van " + P.naam(x.n) + ". Open de game, dan ligt het klaar."); }

	// ---------------------------------------------------------------- blijven proberen tot allebei hetzelfde weten
	let tikBezig = false, stuurT = new Map();
	async function tik(nu) {
		if (tikBezig || !H.ik() || (document.hidden && !nu)) return;
		tikBezig = true;
		try {
			const t = Date.now(), d = lees(), verlopen = d.l.filter(function (x) { return (x.st === "open" || x.st === "vraag") && t > x.tot || (x.st === "ja" && t > x.jaT + 14 * DAG); });
			if (verlopen.length) await met(function (q) { verlopen.forEach(function (x) { const y = vind(q, x.id); if (y && y.st === x.st) { y.nieuw = y.st === "vraag" ? 0 : 1; y.st = "op"; y.eind = t; } }); });
			for (const x of lees().l) {
				if (!(x.st === "open" || x.st === "ja" || (x.st === "klaar" && x.van && !x.af))) continue;
				const s = stuurT.get(x.id) || { t: 0, n: 0 };
				if (!nu && t - s.t < (s.n < 12 ? 8000 : 45000)) continue;
				stuurT.set(x.id, { t: t, n: s.n + 1 });
				zegStand(x);
			}
		} catch (e) {}
		tikBezig = false;
	}

	// ---------------------------------------------------------------- voor de pagina's
	window.ZAPTOR_RUIL = {
		max: MAX, ding: ding, alles: alles, weeg: weeg, maten: maten, opsom: opsom, kreeg: kreeg, waarom: waaromNiet,
		op: function (f) { luister.push(f); },
		tik: function () { tik(true); },
		bezit: function () { const b = bezit(); b.vast = vast(lees()).geef; return b; },
		// Limited Editions: opnieuw nakijken, en wie een ketting NU heeft ("" = klopt niet)
		keur: function () { return keurBewijzen(); }, houder: houder,
		lijst: function () { return lees().l.slice().sort(function (a, b) { return b.t - a.t; }); },
		// moet de postbus open blijven? (ook als je intussen geen vrienden meer hebt)
		loopt: function () { return lees().l.some(function (x) { return LOOPT[x.st] || (x.st === "klaar" && x.van && !x.af); }); },
		nieuw: function () { return lees().l.filter(function (x) { return x.st === "vraag"; }).length; },
		kijk: function (p) { const t = vraagT.get(p) || 0; if (Date.now() - t > 1500) { vraagT.set(p, Date.now()); zeg(p, { w: "kijk" }); } },
		beeld: function (p) { const b = beeld.get(p); return b && Date.now() - b.t < 60000 ? b : null; },
		// "" = voorgesteld, anders de reden
		stelVoor: async function (p, geef, krijg) {
			const fout = await waaromNiet(), m = maat(p), b = beeld.get(p); geef = keur(geef); krijg = keur(krijg);
			if (fout) return fout;
			if (!m || !await mag(p)) return "Je kan alleen ruilen met vrienden en met spelers uit je groep of klas.";
			if (!geef || !krijg) return "Leg aan elke kant 1 tot " + MAX + " dingen.";
			if (!b || b.uit) return m.naam + " is nu niet bereikbaar. Probeer het zo nog eens.";
			if (!kaal(krijg).every(function (k) { return b.heb[k] && !b.bezet[k]; })) return m.naam + " heeft dat niet meer.";
			if (kaal(geef).some(function (k) { return b.heb[k]; })) return m.naam + " heeft dat al.";
			let x = null;
			const r = await met(function (d) {
				const w = kan(d, geef, krijg); if (w) return w;
				if (d.l.filter(function (y) { return y.st === "open"; }).length >= 5) return "Je hebt al 5 voorstellen open staan. Wacht even op antwoord.";
				x = { id: H.toeval(12), van: 1, p: p, n: m.n, ken: m.ken, dv: b.d, geef: geef, krijg: krijg, t: Date.now(), tot: Date.now() + GELDIG, st: "open", eind: 0, nieuw: 0 };
				d.l.push(x); return "";
			});
			if (!r) { stuurT.set(x.id, { t: Date.now(), n: 1 }); zegBod(x); C.regel(); }
			return r;
		},
		// antwoorden op een voorstel. "" = gelukt
		antwoord: async function (id, ja) {
			const x = vind(lees(), id), fout = ja ? await waaromNiet() : "";
			if (fout) return fout;
			if (!x || x.st !== "vraag") return "Dit voorstel is er niet meer.";
			if (ja && !await mag(x.p)) return "Je kan alleen ruilen met vrienden en met spelers uit je groep of klas.";
			let y = null;
			const r = await met(function (d) {
				y = vind(d, id); if (!y || y.st !== "vraag") return "Dit voorstel is er niet meer.";
				if (!ja) { y.st = "nee"; y.eind = Date.now(); return ""; }
				if (Date.now() > y.tot) { y.st = "op"; y.eind = Date.now(); return "Dit voorstel is te oud."; }
				const w = kan(d, y.geef, y.krijg, id); if (w) return w;
				y.st = "ja"; y.jaT = Date.now(); return "";
			});
			if (!r) { stuurT.set(id, { t: Date.now(), n: 1 }); zegStand(y); C.regel(); }
			return r;
		},
		// mijn eigen voorstel intrekken (kan zolang de ander nog geen ja zei)
		trekIn: async function (id) { let y = null; await met(function (d) { y = vind(d, id); if (y && y.van && y.st === "open") { y.st = "weg"; y.eind = Date.now(); } }); if (y) zegStand(y); },
		gezien: function (id) { return met(function (d) { const y = vind(d, id); if (y) y.nieuw = 0; }); },
		aan: function (w) { if (w === undefined) return !lees().uit; return met(function (d) { d.uit = w ? 0 : 1; }); },
		stil: function (p, w) { if (w === undefined) return lees().stil.indexOf(p) >= 0; return met(function (d) { d.stil = d.stil.filter(function (q) { return q !== p; }); if (w) { d.stil = d.stil.concat([p]).slice(-100); d.l.forEach(function (x) { if (x.p === p && x.st === "vraag") { x.st = "nee"; x.eind = Date.now(); zegStand(x); } }); } }); },
		wis: function () { try { localStorage.removeItem(OPSLAG); } catch (e) {} beeld.clear(); meld(); }
	};
	function start() {
		if (gestart) return; gestart = true;
		setInterval(function () { tik(false); }, 4000);
		window.addEventListener("storage", function (e) { if (e.key === "zaptor_ltdbewijs") keurBewijzen(); if (e.key === OPSLAG || e.key === CADEAU || (e.key || "").indexOf("zaptor_bezit_") === 0) meld(); });
		V.op(meld); C.op(meld); if (B) B.op(function () { meld(); ruimWis().catch(function () {}); keurBewijzen(); });
		keurBewijzen();
		C.regel();
		meld();
		window.dispatchEvent(new Event("zaptor-ruil"));
	}
	if (window.ZAPTOR_CADEAUS) start();
	else { const s = document.createElement("script"); s.src = "cadeaus.js"; s.onload = start; document.head.appendChild(s); }
})();
