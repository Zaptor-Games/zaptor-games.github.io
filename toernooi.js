/* Zaptor Games: TOERNOOIEN. Alleen de eigenaar start een toernooi, in Zaptor Beheer (blad Toernooien). Niets start vanzelf.
   - De lijst met toernooien is ONDERTEKEND door de eigenaar (dezelfde sleutel als beheer.js, maar met "zaptor-toernooi|"
     ervoor). Ze komt via de doorgeefservers, en als reserve uit toernooi_lijst.js (dat zet Beheer mee online).
   - Een toernooi: individueel, klas tegen klas of groep tegen groep; één game, één uitdaging uit een vaste lijst
     (toernooi_uitdagingen.js), een begin en een einde, en een beloning die je VOORAF ziet. Geen pakjes, geen gokken.
   - Meedoen = een profiel hebben. Je uitslag wordt ondertekend met de sleutel van je profiel (wie je bent = je volledige
     publieke sleutel) en met een klein bewijs van werk op de doorgeefservers gezet. Per toernooi staat er van jou maar één
     bericht (je beste): een nieuw vervangt het oude. Er staat GEEN naam in, geen chat, geen vrije tekst.
   - Iedereen rekent de stand zelf na met dezelfde regels als Zaptor Beheer: handtekening, bewijs van werk, grenzen per
     uitdaging. Zap Rally: je rit gaat mee als spoor (10 standen per seconde) en dat spoor moet bij je tijd passen.
     Schaak en voetbal online: alleen uitslagen die ALLEBEI de spelers ondertekenden. Zelf gemelde scores hebben een plafond
     per dag; wat raar hoog is, kijkt de eigenaar na. Zonder server is dit nooit 100% sluitend: de eigenaar beslist wie wint.
   - Klas tegen klas / groep tegen groep: de eigenaar zet bij de start vast wie in welke klas of groep zit (uit wat de leiders
     doorgaven). In de lijst staat per lid alleen een korte afdruk, nooit een sleutel of naam. De beste N van elke ploeg tellen.
   - Namen: je ziet "Speler #AB12C", behalve als de eigenaar die naam goedkeurde (dan staat ze in de ondertekende lijst).
   - De games melden een uitslag in localStorage "zaptor_toern_uit" (zie scripts/toernooi.gd); welke toernooien lopen staat
     voor de games in "zaptor_toern_actief". */
(function () {
	"use strict";
	if (window.ZAPTOR_TOERNOOI) return;
	const SOORT = 30078, DOEL = "zaptor-toernooi", BITS = 18, DAG = 86400000, MAX_INHOUD = 60000;
	const RELAYS = ["wss://relay.primal.net", "wss://relay.ditto.pub", "wss://nostr.data.haus"];
	const OPSLAG = "zaptor_toern", ACTIEF = "zaptor_toern_actief", UIT = "zaptor_toern_uit", MIJN = "zaptor_toern_mijn";
	const SCHAAK_TELT = ["mat", "opgegeven", "tijd", "tijd_remise", "pat", "herhaling", "vijftig", "materiaal", "akkoord", "weg"];
	const VOETBAL_TELT = ["einde", "golden", "strafschoppen", "opgegeven", "weg"];
	const kan = !!(window.crypto && crypto.subtle && window.TextEncoder && window.WebSocket && window.Promise);
	const enc = kan ? new TextEncoder() : null, basis = document.currentScript ? document.currentScript.src.replace(/[^/]*$/, "") : "";
	let lijst = { v: 0, l: [] }, geladen = null, bezig = null, luister = [], inzT = {}, inzP = {};

	// ---------------------------------------------------------------- hulpjes
	function leesO(k, d) { try { const o = JSON.parse(localStorage.getItem(k)); return o === null ? d : o; } catch (e) { return d; } }
	function zetO(k, w) { try { localStorage.setItem(k, JSON.stringify(w)); return true; } catch (e) { return false; } }
	function b64(u) { let t = ""; u = new Uint8Array(u); for (let i = 0; i < u.length; i++) t += String.fromCharCode(u[i]); return btoa(t); }
	function van(t) { const b = atob(t), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
	function url64(t) { t = t.replace(/-/g, "+").replace(/_/g, "/"); while (t.length % 4) t += "="; return van(t); }
	function hex(u) { let t = ""; for (let i = 0; i < u.length; i++) t += (u[i] < 16 ? "0" : "") + u[i].toString(16); return t; }
	function hash(t) { return crypto.subtle.digest("SHA-256", typeof t === "string" ? enc.encode(t) : t).then(function (h) { return new Uint8Array(h); }); }
	function isPub(p) { return typeof p === "string" && p.length === 88 && /^B[A-P][A-Za-z0-9+/]{85}=$/.test(p); }
	function isInt(x, a, b) { return typeof x === "number" && Math.floor(x) === x && x >= a && x <= b; }
	function heeft(o, k) { return o && typeof k === "string" && Object.prototype.hasOwnProperty.call(o, k); }
	function script(naam) { return new Promise(function (klaar) { const s = document.createElement("script"); s.src = basis + naam; s.onload = s.onerror = klaar; document.head.appendChild(s); }); }
	function K() { return window.ZAPTOR_BEHEERSLEUTEL; }
	function B() { return window.ZAPTOR_BEHEER; }
	function U() { return window.ZAPTOR_TOERNOOI_UITDAGINGEN || { uitdagingen: {}, woordA: [], woordB: [] }; }
	let klaarP = null;
	function klaarzetten() {      // de publieke sleutel, de uitdagingen, cadeaus.js (namen van beloningen) en de reservelijst
		if (!klaarP) klaarP = Promise.all([
			window.ZAPTOR_BEHEERSLEUTEL ? 1 : script("beheer_sleutel.js"),
			window.ZAPTOR_TOERNOOI_UITDAGINGEN ? 1 : script("toernooi_uitdagingen.js"),
			window.ZAPTOR_CADEAUS ? 1 : script("cadeaus.js"),
			window.ZAPTOR_TOERNOOI_BASIS !== undefined ? 1 : script("toernooi_lijst.js")
		]).then(function () { return window.ZAPTOR_BEHEER || !K() ? 1 : script("beheer.js"); });
		return klaarP;
	}
	function nu() { const b = B(); return b && b.nu ? b.nu() : Date.now(); }
	function dagSleutel(t) { const d = new Date(t); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); }
	// (zelfde als Kern.cs: de korte afdruk van een speler in een toernooi. Alleen na te maken als je zijn sleutel al kent)
	const tagC = new Map();
	async function tag(tid, pub) { const k = tid + pub; if (!tagC.has(k)) { if (tagC.size > 5000) tagC.clear(); tagC.set(k, b64((await hash("zt-lid|" + tid + "|" + pub)).slice(0, 9))); } return tagC.get(k); }
	function heeftTag(s, t) { if (typeof s !== "string") return false; for (let i = 0; i + 12 <= s.length; i += 12) if (s.substr(i, 12) === t) return true; return false; }

	// ---------------------------------------------------------------- SHA-256 zonder wachten (voor het bewijs van werk), zoals beheer.js
	const KS = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
		0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
		0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
		0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
	function sha256(b) {
		const n = ((b.length + 9 + 63) >> 6) << 6, m = new Uint8Array(n), w = new Int32Array(64), bits = b.length * 8, h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
		m.set(b); m[b.length] = 0x80; m[n - 4] = bits >>> 24; m[n - 3] = bits >>> 16 & 255; m[n - 2] = bits >>> 8 & 255; m[n - 1] = bits & 255;
		for (let o = 0; o < n; o += 64) {
			for (let i = 0; i < 16; i++) w[i] = m[o + 4 * i] << 24 | m[o + 4 * i + 1] << 16 | m[o + 4 * i + 2] << 8 | m[o + 4 * i + 3];
			for (let i = 16; i < 64; i++) { const x = w[i - 15], y = w[i - 2]; w[i] = w[i - 16] + ((x >>> 7 | x << 25) ^ (x >>> 18 | x << 14) ^ (x >>> 3)) + w[i - 7] + ((y >>> 17 | y << 15) ^ (y >>> 19 | y << 13) ^ (y >>> 10)) | 0; }
			let a = h[0], bb = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], k = h[7];
			for (let i = 0; i < 64; i++) {
				const t1 = k + ((e >>> 6 | e << 26) ^ (e >>> 11 | e << 21) ^ (e >>> 25 | e << 7)) + ((e & f) ^ (~e & g)) + KS[i] + w[i] | 0;
				const t2 = ((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + ((a & bb) ^ (a & c) ^ (bb & c)) | 0;
				k = g; g = f; f = e; e = d + t1 | 0; d = c; c = bb; bb = a; a = t1 + t2 | 0;
			}
			h[0] = h[0] + a | 0; h[1] = h[1] + bb | 0; h[2] = h[2] + c | 0; h[3] = h[3] + d | 0; h[4] = h[4] + e | 0; h[5] = h[5] + f | 0; h[6] = h[6] + g | 0; h[7] = h[7] + k | 0;
		}
		const u = new Uint8Array(32); for (let i = 0; i < 8; i++) { u[4 * i] = h[i] >>> 24; u[4 * i + 1] = h[i] >>> 16 & 255; u[4 * i + 2] = h[i] >>> 8 & 255; u[4 * i + 3] = h[i] & 255; }
		return u;
	}
	function genoegWerk(u) { return u[0] === 0 && u[1] === 0 && (u[2] & 0xc0) === 0; }      // (de eerste 18 bits zijn 0)
	async function werk(j) {
		const d = hex(await hash(j));
		for (let w = 0; ; w++) {
			if (genoegWerk(sha256(enc.encode("zpow|" + d + "|" + w)))) return String(w);
			if (w % 20000 === 19999) await new Promise(function (r) { setTimeout(r, 0); });
		}
	}
	async function werkOk(j, w) { return typeof w === "string" && /^[0-9]{1,12}$/.test(w) && genoegWerk(sha256(enc.encode("zpow|" + hex(await hash(j)) + "|" + w))); }

	// ---------------------------------------------------------------- de ondertekende lijst van de eigenaar
	function schoonToernooi(x) {
		const UD = U(), u = x && heeft(UD.uitdagingen, x.u) ? UD.uitdagingen[x.u] : null, G = window.ZAPTOR_CADEAUS || {};
		if (!u || typeof x.id !== "string" || !/^[a-z0-9]{6,16}$/.test(x.id) || u.spel !== x.s || ["ind", "klas", "groep"].indexOf(x.so) < 0) return null;
		if (!isInt(x.a, 0, 9e15) || !isInt(x.e, x.a + 60000, 9e15)) return null;
		const n = typeof x.n === "string" ? x.n : "", d = n.split(" ");
		const o = { id: x.id, so: x.so, s: x.s, u: x.u, uit: u, p: isInt(x.p, 0, 100000) ? x.p : 0, a: x.a, e: x.e, k: x.k === 1, z: x.z === 1, bn: isInt(x.bn, 1, 30) ? x.bn : 5, bm: isInt(x.bm, 0, 999999999) ? x.bm : 0,
			naam: d.length === 2 && UD.woordA.indexOf(d[0]) >= 0 && UD.woordB.indexOf(d[1]) >= 0 ? n : "", b: null, pl: [], st: {}, dq: typeof x.dq === "string" ? x.dq : "", w: Array.isArray(x.w) ? x.w.filter(function (y) { return typeof y === "string" && y.length <= 16; }).slice(0, 30) : [] };
		const b = x.b, g = b && G[b.s];
		if (g) {
			const f = typeof b.f === "string" && (heeft(g.fig, b.f) || heeft(g.ltd, b.f)) ? b.f : "";
			o.b = { s: b.s, f: f, ltd: !!f && heeft(g.ltd, f), m: isInt(b.m, 0, 999999999) ? b.m : 0, x: isInt(b.x, 1, 10) ? b.x : 1, spel: g.naam, munt: g.munt, ding: f ? (g.fig[f] || g.ltd[f]) : "" };
			if (!o.b.f && !o.b.m) o.b = null;
		}
		if (o.so !== "ind" && Array.isArray(x.pl)) o.pl = x.pl.slice(0, 200).filter(function (p) { return p && typeof p.i === "string" && /^[a-z0-9]{1,8}$/.test(p.i) && typeof p.l === "string" && p.l.length % 12 === 0 && p.l.length <= 12 * 60; })
			.map(function (p) { const N = window.ZAPTOR_NAMEN; return { i: p.i, n: typeof p.n === "string" && p.n && p.n.length <= 40 && (!N || N.keur(p.n) === "") ? p.n : (o.so === "klas" ? "Klas " : "Groep ") + p.i.replace(/^p/, ""), l: p.l }; });
		if (Array.isArray(x.st)) x.st.slice(0, 100).forEach(function (q) { const N = window.ZAPTOR_NAMEN; if (Array.isArray(q) && typeof q[0] === "string" && q[0].length === 12 && typeof q[1] === "string" && q[1].length <= 40 && (!N || N.keur(q[1]) === "")) o.st[q[0]] = q[1]; });
		return o;
	}
	async function echt(r) {
		const k = K();
		if (!kan || !k || !r || typeof r.j !== "string" || typeof r.g !== "string" || r.j.length > MAX_INHOUD) return null;
		try {
			const s = await crypto.subtle.importKey("raw", van(k.t), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
			if (!await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, s, van(r.g), enc.encode("zaptor-toernooi|" + r.j))) return null;
			const o = JSON.parse(r.j);
			if (!o || !isInt(o.v, 1, 9e15) || !Array.isArray(o.l)) return null;
			return { v: o.v, l: o.l.slice(0, 20).map(schoonToernooi).filter(Boolean) };
		} catch (e) { return null; }
	}
	async function neem(r, bewaar) {
		const l = await echt(r);
		if (!l || l.v <= lijst.v) return false;
		lijst = l; if (bewaar) zetO(OPSLAG, { j: r.j, g: r.g });
		schrijfActief(); meld();
		return true;
	}
	function laad() {
		if (!geladen) geladen = klaarzetten().then(function () { return neem(leesO(OPSLAG, null), false); }).then(function () { return neem(window.ZAPTOR_TOERNOOI_BASIS, false); }).catch(function () {});
		return geladen;
	}
	function vraag(u, filter, max) {      // [{ content, created_at }] van één server, of null
		// (via beheer.js: dan gebruiken we de open verbinding van vrienden.js als die er is, in plaats van een nieuwe)
		const Bh = B();
		if (Bh && Bh.relais) return Bh.relais.vraag(u, filter, max, 6000).then(function (l) { return l ? l.filter(function (e) { return e.content.length <= MAX_INHOUD; }).map(function (e) { return { c: e.content, t: Number(e.created_at) || 0 }; }) : null; });
		return new Promise(function (klaar) {
			let w, uit = [], af = false;
			const stop = function (ok) { if (af) return; af = true; try { w.close(); } catch (e) {} klaar(ok ? uit : null); };
			try { w = new WebSocket(u); } catch (e) { klaar(null); return; }
			setTimeout(function () { stop(uit.length > 0); }, 6000);
			w.onopen = function () { w.send(JSON.stringify(["REQ", "t", filter])); };
			w.onerror = function () { stop(false); };
			w.onmessage = function (e) {
				let d; try { d = JSON.parse(e.data); } catch (x) { return; }
				if (d[0] === "EVENT" && d[2] && typeof d[2].content === "string" && d[2].content.length <= MAX_INHOUD && uit.length < max) uit.push({ c: d[2].content, t: Number(d[2].created_at) || 0 });
				else if (d[0] === "EOSE" || d[0] === "CLOSED") stop(d[0] === "EOSE");
			};
		});
	}
	// de nieuwste lijst ophalen (hoogstens om de 2 minuten, behalve als het moet)
	function ververs(dwing) {
		if (!kan) return Promise.resolve(false);
		if (bezig) return bezig;
		const t = leesO(OPSLAG + "_t", 0);
		if (!dwing && Date.now() - t < 120000 && t <= Date.now()) return laad().then(function () { return true; });
		bezig = laad().then(function () {
			const k = K(); if (!k || !k.n) return [false];
			return Promise.all(RELAYS.map(function (u) { return vraag(u, { kinds: [SOORT], authors: [k.n], "#d": [DOEL], limit: 2 }, 3).then(async function (l) { if (!l) return false; for (const x of l) { try { await neem(JSON.parse(x.c), true); } catch (e) {} } return true; }); }));
		}).then(function (a) { bezig = null; const ok = a.some(Boolean); if (ok) zetO(OPSLAG + "_t", Date.now()); schrijfActief(); return ok; }, function () { bezig = null; return false; });
		return bezig;
	}
	function stand(t) { const n = nu(); return t.k ? "klaar" : n < t.a ? "straks" : n < t.e ? "nu" : "voorbij"; }
	// voor de games: welke toernooien lopen er nu (de game toont dan een knop of een bordje)
	function schrijfActief() {
		const n = nu(), l = lijst.l.filter(function (t) { return !t.k && t.a <= n && n < t.e; }).map(function (t) { return { id: t.id, s: t.s, u: t.u, p: t.p, e: t.e, naam: t.naam || t.uit.naam }; });
		const oud = localStorage.getItem(ACTIEF), nieuw = JSON.stringify(l);
		if (oud !== nieuw) try { localStorage.setItem(ACTIEF, nieuw); } catch (e) {}
	}
	function meld() { luister.forEach(function (f) { try { f(); } catch (e) {} }); }

	// ---------------------------------------------------------------- mijn sleutel (het profiel in DEZE browser)
	let ikC = null, ikId = "";
	async function ik() {
		const j = leesO("zaptor_ik", null);
		if (!kan || !j || typeof j.x !== "string" || typeof j.y !== "string" || typeof j.d !== "string") return null;
		if (ikC && ikId === j.x + j.y + j.d) return ikC;
		try {
			const pub = new Uint8Array(65); pub[0] = 4; pub.set(url64(j.x), 1); pub.set(url64(j.y), 33);
			const priv = await crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", x: j.x, y: j.y, d: j.d, ext: true }, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
			ikC = { pub: b64(pub), priv: priv, d: j.d }; ikId = j.x + j.y + j.d; return ikC;
		} catch (e) { return null; }
	}
	const sleutels = new Map();
	async function klopt(pub, tekst, g) {
		if (!isPub(pub) || typeof g !== "string" || g.length !== 88 || typeof tekst !== "string") return false;
		try {
			let s = sleutels.get(pub);
			if (!s) { s = await crypto.subtle.importKey("raw", van(pub), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]); if (sleutels.size > 2000) sleutels.clear(); sleutels.set(pub, s); }
			return await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, s, van(g), enc.encode(tekst));
		} catch (e) { return false; }
	}

	// ---------------------------------------------------------------- de bewijzen nakijken (ZELFDE regels als Toernooi.cs)
	// Zap Rally: het spoor [x, y, z, hoek] om de 0,1 s (8 bytes per stand, zie Kaart.spoor_naar_tekst). Een stand bij de start,
	// dan om de 0,1 s, en een bij de finish. Hoogstens 7 m per 0,1 s (70 m/s), anders is het een sprong terug (teruggezet).
	function spookFout(g, sc) {
		if (typeof g !== "string" || g.length > 40000 || g.length < 40) return "geen spoor";
		let b; try { b = van(g); } catch (e) { return "spoor kapot"; }
		const n = Math.floor(b.length / 8), dv = new DataView(b.buffer), tienden = Math.floor(sc / 100);
		if (b.length % 8 || n < tienden - 1 || n > tienden + 4) return "spoor past niet bij de tijd";
		let sprong = 0, weg = 0;
		for (let i = 1; i < n; i++) {
			const dx = (dv.getInt16(i * 8, true) - dv.getInt16(i * 8 - 8, true)) / 20, dz = (dv.getInt16(i * 8 + 4, true) - dv.getInt16(i * 8 - 4, true)) / 20, d = Math.sqrt(dx * dx + dz * dz);
			if (d > 7.0) { if (++sprong > 40 || d > 600) return "te veel of te grote sprongen in het spoor"; } else weg += d;
		}
		if (weg < 800) return "te kort gereden";
		if (weg / (sc / 1000) > 52) return "gemiddeld te snel";
		return "";
	}
	// schaak en voetbal online: elke uitslag ondertekend door ALLEBEI (zoals in de ketting van schaak_elo.js / voetbal_rang.js)
	async function zegeFout(t, pub, l, soort, sc) {
		if (!Array.isArray(l) || l.length !== sc || l.length > 60) return "bewijs past niet bij de score";
		const ids = {}, tegen = {};
		for (const e of l) {
			let b = null; try { b = e && typeof e.j === "string" && e.j.length < 4000 ? JSON.parse(e.j) : null; } catch (x) { b = null; }
			if (!b || b.t !== "u" || (soort === "schaak" ? b.zs !== 1 : b.zv !== 1) || typeof b.id !== "string" || ids[b.id] || !Array.isArray(e.g) || e.g.length !== 2) return "uitslag klopt niet";
			if (!isInt(b.d, t.a - 60000, t.e + 60000) || !isPub(b.w) || !isPub(b.z) || b.w === b.z) return "uitslag buiten het toernooi";
			const kant = b.w === pub ? 0 : b.z === pub ? 1 : -1, ander = kant === 0 ? b.z : b.w;
			if (kant < 0 || b.u !== (kant === 0 ? 1 : 0)) return "geen zege";
			if (soort === "schaak" ? SCHAAK_TELT.indexOf(b.r) < 0 || !isInt(b.n, 4, 5000) : VOETBAL_TELT.indexOf(b.r) < 0 || !isInt(b.s, 60, 7200)) return "deze partij telt niet";
			if ((tegen[ander] = (tegen[ander] || 0) + 1) > 3) return "meer dan 3 tegen dezelfde speler";
			if (!await klopt(b.w, e.j, e.g[0]) || !await klopt(b.z, e.j, e.g[1])) return "handtekening klopt niet";
			ids[b.id] = 1;
		}
		return "";
	}
	// een zelf gemelde som: per dag, met een plafond per dag
	function somFout(t, b, sc) {
		const u = t.uit, d = b && b.d; if (!d || typeof d !== "object" || Array.isArray(d)) return "geen dagen";
		const van0 = dagSleutel(t.a - DAG), tot0 = dagSleutel(t.e + DAG); let som = 0, n = 0;
		for (const k in d) { const dk = Number(k); if (!isInt(dk, van0, tot0) || !isInt(d[k], 0, u.dagMax || 0) || ++n > 40) return "dagen kloppen niet"; som += d[k]; }
		return som === sc ? "" : "som klopt niet";
	}
	// één inzending nakijken: { pub, sc, tm, verdacht } of null (met de reden in .fout, voor de tests)
	async function keur(t, inhoud, sec) {
		let o, j;
		try { o = JSON.parse(inhoud); j = JSON.parse(o.j); } catch (e) { return { fout: "geen json" }; }
		const u = t.uit;
		if (!o || !isPub(o.p) || typeof o.j !== "string" || o.j.length > MAX_INHOUD || !j || j.k !== "zt" || j.t !== t.id || j.u !== t.u) return { fout: "vorm" };
		if (!isInt(j.sc, u.min, u.max)) return { fout: "score buiten de grenzen" };
		if (!isInt(j.tm, t.a - 300000, t.e + 600000) || (sec && (sec * 1000 < t.a - 300000 || sec * 1000 > t.e + 7200000))) return { fout: "buiten de tijd" };
		if (!await werkOk(o.j, o.w)) return { fout: "geen bewijs van werk" };
		if (!await klopt(o.p, "zaptor-toern|" + o.j, o.g)) return { fout: "handtekening" };
		const b = j.b || {};
		let f = "";
		if (u.bewijs === "spook") f = spookFout(b.g, j.sc);
		else if (u.bewijs === "schaak" || u.bewijs === "voetbal") f = await zegeFout(t, o.p, b.l, u.bewijs, j.sc);
		else if (u.soort === "som") f = somFout(t, b, j.sc);
		if (f) return { fout: f };
		const tg = await tag(t.id, o.p);
		if (heeftTag(t.dq, tg)) return { fout: "gediskwalificeerd" };
		return { pub: o.p, tag: tg, sc: j.sc, tm: j.tm, verdacht: u.laag ? j.sc < u.verdacht : j.sc > u.verdacht };
	}
	function beter(u, a, b) { return u.laag ? a < b : a > b; }

	// ---------------------------------------------------------------- de stand (iedereen rekent ze zelf)
	async function inzendingen(t, dwing) {
		if (inzP[t.id]) return inzP[t.id];
		if (!dwing && inzT[t.id] && Date.now() - inzT[t.id].t < 45000) return inzT[t.id].l;
		inzP[t.id] = (async function () {
			// in bladzijden van nieuw naar oud (een server geeft er hoogstens een paar honderd tegelijk): zo telt elke inzending mee,
			// ook als er duizenden zijn. Hoogstens 40 bladzijden per server.
			const a = await Promise.all(RELAYS.map(async function (u) {
				let alles = null, tot = 0; const al = new Set();
				for (let blad = 0; blad < 40; blad++) {
					const f = { kinds: [SOORT], "#x": ["zaptorgames/toern/" + t.id], limit: 500 }; if (tot) f.until = tot;
					const l = await vraag(u, f, 500);
					if (!l) break;
					alles = alles || [];
					let nieuw = 0, oudst = Infinity;
					for (const x of l) { oudst = Math.min(oudst, x.t); if (!al.has(x.c)) { al.add(x.c); alles.push(x); nieuw++; } }
					if (l.length < 100 || !nieuw || !isFinite(oudst)) break;
					tot = oudst < tot || !tot ? oudst : oudst - 1;
				}
				return alles;
			}));
			const gezien = new Set(), per = new Map(), Bh = B();
			for (const l of a) for (const x of l || []) {
				if (gezien.has(x.c)) continue; gezien.add(x.c);
				const r = await keur(t, x.c, x.t);
				if (!r || r.fout) continue;
				const oud = per.get(r.pub);
				if (!oud || beter(t.uit, r.sc, oud.sc) || (r.sc === oud.sc && r.tm < oud.tm)) per.set(r.pub, r);
			}
			const uit = [];
			for (const r of per.values()) { if (Bh && (await Bh.isBlok(r.pub) || await Bh.isWis(r.pub))) continue; uit.push(r); }
			uit.sort(function (p, q) { return p.sc === q.sc ? p.tm - q.tm : (t.uit.laag ? p.sc - q.sc : q.sc - p.sc); });
			inzT[t.id] = { t: Date.now(), l: uit, ok: a.some(Boolean) };
			return uit;
		})().finally(function () { delete inzP[t.id]; });
		return inzP[t.id];
	}
	async function rijen(t, dwing) {
		const l = await inzendingen(t, dwing), mij = await ik(), Bh = B();
		const ind = [];
		for (let i = 0; i < l.length; i++) {
			const r = l[i], ken = Bh && Bh.kenVan ? await Bh.kenVan(r.pub) : "";
			ind.push({ plek: i + 1, pub: r.pub, tag: r.tag, sc: r.sc, tekst: toon(t.uit, r.sc), ik: !!mij && mij.pub === r.pub, naam: t.st[r.tag] || "Speler #" + ken, verdacht: r.verdacht, wint: t.so === "ind" && t.w.indexOf(r.tag) >= 0 });
		}
		let ploegen = [];
		if (t.so !== "ind") {
			ploegen = t.pl.map(function (p) {
				const leden = ind.filter(function (r) { return heeftTag(p.l, r.tag); }), tel = leden.slice(0, t.bn);
				const som = tel.reduce(function (s, r) { return s + r.sc; }, 0);
				return { i: p.i, naam: p.n, leden: leden, tellen: tel.length, som: som, ik: leden.some(function (r) { return r.ik; }), wint: t.w.indexOf(p.i) >= 0, tekst: t.uit.laag ? (tel.length ? toon(t.uit, Math.round(som / tel.length)) + " gemiddeld" : "nog geen tijd") : toon(t.uit, som) };
			});
			ploegen.sort(function (p, q) { return t.uit.laag ? (q.tellen - p.tellen) || (p.som - q.som) : q.som - p.som; });
			ploegen.forEach(function (p, i) { p.plek = i + 1; });
		}
		return { ind: ind, ploegen: ploegen, ok: !!(inzT[t.id] && inzT[t.id].ok) };
	}
	function toon(u, sc) {
		if (u.eenheid === "tijd") { const s = sc / 1000, m = Math.floor(s / 60), r = s - m * 60; return (m ? m + ":" + (r < 10 ? "0" : "") : "") + r.toFixed(3).replace(".", ",") + (m ? "" : " s"); }
		return String(sc).replace(/\B(?=(\d{3})+$)/g, ".") + " " + (u.eenheid === "meter" ? "m" : u.eenheid);
	}

	// ---------------------------------------------------------------- meedoen: een uitslag versturen
	function metNet() {
		return (window.zaptorNet ? Promise.resolve() : script("online.js")).then(function () { if (!window.zaptorNet || !window.zaptorNet.kan()) throw new Error("geen net"); });
	}
	function mijn() { const m = leesO(MIJN, {}); return m && typeof m === "object" && !Array.isArray(m) ? m : {}; }
	function zetMijn(m) { const k = Object.keys(m); if (k.length > 30) k.sort(function (a, b) { return (m[a].t || 0) - (m[b].t || 0); }).slice(0, k.length - 30).forEach(function (x) { delete m[x]; }); zetO(MIJN, m); }
	async function verstuur(ev) {
		const Bh = B();
		if (Bh && Bh.relais) return (await Promise.all(RELAYS.map(function (u) { return Bh.relais.zend(u, ev, 8000); }))).some(Boolean);      // (gedeelde verbinding als die er is)
		const a = await Promise.all(RELAYS.map(function (u) {
			return new Promise(function (klaar) {
				let q; const tm = setTimeout(function () { try { q.close(); } catch (e) {} klaar(false); }, 8000);
				try { q = new WebSocket(u); } catch (e) { klaar(false); return; }
				q.onopen = function () { q.send(ev); };
				q.onerror = function () { klaar(false); };
				q.onmessage = function (e) { let d; try { d = JSON.parse(e.data); } catch (x) { return; } if (d[0] === "OK") { clearTimeout(tm); q.close(); klaar(d[2] === true); } };
			});
		}));
		return a.some(Boolean);
	}
	// teken en stuur mijn (nieuwe) beste uitslag voor toernooi t. "" = gelukt, anders de reden
	async function stuur(t, sc, bewijs) {
		const z = await ik(); if (!z) return "Maak eerst je profiel om mee te doen.";
		const Bh = B(); if (Bh && Bh.waarom) { const w = await Bh.waarom(); if (w) return "Dat kan nu niet: " + w + "."; }
		const j = JSON.stringify({ k: "zt", t: t.id, u: t.u, sc: sc, b: bewijs || {}, tm: Math.min(nu(), t.e - 1000) });
		if (j.length > MAX_INHOUD - 2000) return "Te groot om te versturen.";
		const g = b64(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, z.priv, enc.encode("zaptor-toern|" + j)));
		const inhoud = JSON.stringify({ p: z.pub, j: j, g: g, w: await werk(j) });
		await metNet();
		// een eigen adres per speler en per toernooi: zo vervangt een nieuwe uitslag de vorige, en is het niet te koppelen aan iets anders
		const n = window.zaptorNet.sleutel(hex(await hash("zt-nostr|" + z.d + "|" + t.id)));
		const ev = window.zaptorNet.maak("zaptorgames/toern/" + t.id, inhoud, SOORT, [["d", "zt-" + t.id], ["expiration", String(Math.floor((t.e + 30 * DAG) / 1000))]], n);
		return await verstuur(ev) ? "" : "Versturen lukte niet. Is er internet? We proberen het straks opnieuw.";
	}
	// de bewijzen voor online zeges: uit mijn eigen ketting in deze browser
	function zegesUitKetting(t, soort, pub) {
		const k = leesO(soort === "schaak" ? "zaptor_schaak_keten" : "zaptor_voetbal_keten", null), l = [], tegen = {};
		if (!k || k.p !== pub || !Array.isArray(k.l)) return l;
		for (const e of k.l) {
			let b = null; try { b = JSON.parse(e.j); } catch (x) { continue; }
			if (!b || b.t !== "u" || !Array.isArray(e.g) || e.g.length !== 2 || !isInt(b.d, t.a, t.e)) continue;
			const kant = b.w === pub ? 0 : b.z === pub ? 1 : -1, ander = kant === 0 ? b.z : b.w;
			if (kant < 0 || b.u !== (kant === 0 ? 1 : 0)) continue;
			if (soort === "schaak" ? SCHAAK_TELT.indexOf(b.r) < 0 || !isInt(b.n, 4, 5000) : VOETBAL_TELT.indexOf(b.r) < 0 || !isInt(b.s, 60, 7200)) continue;
			if ((tegen[ander] = (tegen[ander] || 0) + 1) > 3) continue;
			l.push({ j: e.j, g: e.g });
			if (l.length >= t.uit.max) break;
		}
		return l;
	}
	// alles wat de games meldden verwerken, en de online zeges nakijken. Wordt vanzelf gedaan op elke pagina met toernooi.js
	let werkBezig = false, laatsteTekst = "";
	async function verwerk() {
		if (werkBezig || !kan) return;
		werkBezig = true;
		try {
			await ververs(false);
			const z = await ik(), n = nu(), m = mijn(), rij = leesO(UIT, []);
			const loopt = lijst.l.filter(function (t) { return !t.k && t.a <= n && n < t.e + 60000; });
			let rest = Array.isArray(rij) ? rij.slice(-50) : [];
			try { localStorage.removeItem(UIT); } catch (e) {}
			if (!z) { if (rest.length && loopt.some(function (t) { return rest.some(function (x) { return x && x.s === t.s; }); })) toast("Er loopt een toernooi! Maak een profiel om mee te doen."); return; }
			for (const t of loopt) {
				const u = t.uit, mt = m[t.id] || { t: n, beste: null, d: {}, vers: 0, sc: null };
				let nieuw = null, bewijs = null;
				for (const x of rest) {
					if (!x || x.s !== t.s || x.u !== t.u || !isInt(x.sc, u.min, u.max) || (u.p && x.p !== t.p) || !isInt(x.t, t.a - 60000, Math.min(t.e, n) + 60000)) continue;
					if (u.soort === "som") {
						const dk = dagSleutel(x.t); mt.d[dk] = Math.min(u.dagMax || 0, (mt.d[dk] || 0) + x.sc);
					} else if (mt.beste === null || beter(u, x.sc, mt.beste)) {
						if (u.bewijs === "spook" && spookFout(x.b && x.b.g, x.sc)) continue;
						mt.beste = x.sc; mt.bewijs = x.b || {}; mt.vers = 0;
					}
				}
				if (u.bewijs === "schaak" || u.bewijs === "voetbal") {
					const l = zegesUitKetting(t, u.bewijs, z.pub);
					if (l.length && l.length !== mt.sc) { nieuw = l.length; bewijs = { l: l }; }
				} else if (u.soort === "som") {
					let s = 0; for (const k in mt.d) s += mt.d[k];
					if (s >= u.min && s !== mt.sc) { nieuw = s; bewijs = { d: mt.d }; }
				} else if (mt.beste !== null && !mt.vers) { nieuw = mt.beste; bewijs = mt.bewijs; }
				m[t.id] = mt;
				if (nieuw === null || n >= t.e) continue;
				if (Date.now() - (mt.vt || 0) < 15000) { setTimeout(verwerk, 16000); continue; }      // (niet te vaak: zo dadelijk opnieuw)
				mt.vt = Date.now(); zetMijn(m);
				const f = await stuur(t, nieuw, bewijs);
				if (!f) { mt.sc = nieuw; mt.vers = 1; inzT[t.id] = null; toast("Je score telt mee voor" + (t.naam || u.naam) + ": " + toon(u, nieuw)); meld(); }
				else if (f !== laatsteTekst) { laatsteTekst = f; toast(f); }
			}
			zetMijn(m);
		} catch (e) {} finally { werkBezig = false; }
	}
	function mijnScore(t) { const mt = mijn()[t.id]; return mt && mt.sc !== null && mt.sc !== undefined ? toon(t.uit, mt.sc) : ""; }

	// ---------------------------------------------------------------- een klein berichtje en het bordje op de startpagina
	function toast(tekst) {
		if (!document.body) return;
		const d = document.createElement("div"); d.setAttribute("role", "status");
		d.style.cssText = "position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:1400;max-width:min(520px,calc(100% - 24px));background:#151925;color:#fff;border:1px solid #2c3448;border-left:3px solid #3d8bff;border-radius:0 8px 8px 0;padding:12px 18px;font:600 15px/1.4 'Segoe UI',system-ui,-apple-system,Roboto,sans-serif;box-shadow:0 16px 40px rgba(0,0,0,.55)";
		d.textContent = tekst; document.body.appendChild(d);
		setTimeout(function () { d.remove(); }, 6500);
	}
	function beloningTekst(t) {
		const b = t.b, l = [];
		if (b) { if (b.ding) l.push((b.ltd ? "Limited Edition: " : "") + b.ding + " (" + b.spel + ")"); if (b.m) l.push(String(b.m).replace(/\B(?=(\d{3})+$)/g, ".") + " " + b.munt + " in " + b.spel); }
		return l.join(" + ");
	}
	function wieWint(t) {
		const b = t.b; if (!b) return "";
		if (t.so === "ind") return b.x === 1 ? "De winnaar krijgt" : "De beste " + b.x + " krijgen";
		return "Iedereen van de winnende " + (t.so === "klas" ? "klas" : "groep") + " die meedeed, krijgt";
	}
	function duur(ms) {
		if (ms <= 0) return "0 min";
		const d = Math.floor(ms / DAG), u = Math.floor(ms % DAG / 3600000), m = Math.floor(ms % 3600000 / 60000);
		return d ? d + (d === 1 ? " dag " : " dagen ") + u + " u" : u ? u + " u " + m + " min" : Math.max(1, m) + " min";
	}
	// het bordje (index.html: <div id="toernooi-bordje" hidden></div>)
	function bordje() {
		const el = document.getElementById("toernooi-bordje"); if (!el) return;
		const n = nu(), Z = window.ZAPTOR, l = lijst.l.filter(function (t) { return !t.k && n < t.e && t.a - 3 * DAG < n; }).sort(function (a, b) { return a.a - b.a; }), t = l[0];
		if (!t) { el.hidden = true; return; }
		const g = Z && Z.game ? Z.game(t.s) : null, nuBezig = t.a <= n;
		el.hidden = false;
		el.innerHTML = '<a class="tb-in" href="toernooi.html"><span class="tb-beker" aria-hidden="true"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 21h8"/><path d="M12 16v5"/><path d="M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 6h3v1.5A3.5 3.5 0 0 1 16.6 11"/><path d="M7 6H4v1.5A3.5 3.5 0 0 0 7.4 11"/></svg></span><span class="tb-tekst"><b></b><small></small></span><span class="tb-klok"></span></a>';
		el.querySelector("b").textContent = (t.z ? "Zaptor Zaterdag: " : "") + (t.naam || t.uit.naam) + (g ? " · " + g.naam : "");
		el.querySelector("small").textContent = (nuBezig ? "Nu bezig! " : "Binnenkort. ") + t.uit.naam + (t.so === "klas" ? " · klas tegen klas" : t.so === "groep" ? " · groep tegen groep" : "") + (beloningTekst(t) ? " · Te winnen: " + beloningTekst(t) : "");
		el.querySelector(".tb-klok").textContent = nuBezig ? "nog " + duur(t.e - n) : "start over " + duur(t.a - n);
		if (!document.getElementById("tb-stijl")) {
			const s = document.createElement("style"); s.id = "tb-stijl";
			s.textContent = "#toernooi-bordje{margin:16px 0}#toernooi-bordje .tb-in{display:flex;align-items:center;gap:14px;text-decoration:none;color:#fff;background:#151925;border:1px solid #1c2030;border-left:3px solid #3d8bff;border-radius:0 8px 8px 0;padding:12px 18px;font-family:\"Segoe UI\",system-ui,-apple-system,Roboto,sans-serif}#toernooi-bordje .tb-in:hover{border-color:#2c3448;border-left-color:#3d8bff}#toernooi-bordje .tb-beker{flex:none;display:grid;place-items:center;width:42px;height:42px;border-radius:6px;background:#1c2030;color:#3d8bff}#toernooi-bordje .tb-tekst{display:flex;flex-direction:column;min-width:0;flex:1}#toernooi-bordje b{font-size:16px;font-weight:700;overflow-wrap:anywhere}#toernooi-bordje small{color:#aab2c5;font-size:13px;overflow-wrap:anywhere}#toernooi-bordje .tb-klok{flex:none;border:1px solid #2c3448;border-radius:6px;padding:6px 12px;font-size:14px;font-weight:600;font-variant-numeric:tabular-nums;white-space:nowrap}@media(max-width:520px){#toernooi-bordje .tb-klok{display:none}}";
			document.head.appendChild(s);
		}
	}

	window.ZAPTOR_TOERNOOI = {
		kan: kan, laad: laad, ververs: ververs, op: function (f) { luister.push(f); },
		lijst: function () { return lijst.l.slice(); }, stand: stand, rijen: rijen, toon: toon, beloning: beloningTekst, wieWint: wieWint, duur: duur, nu: nu,
		mijnScore: mijnScore, verwerk: verwerk, bordje: bordje, ik: function () { return ik().then(function (z) { return z ? z.pub : ""; }); }, tag: tag,
		_keur: keur, _stuur: stuur, _spookFout: spookFout, _werk: werk      // (voor de tests)
	};
	if (!kan) return;
	// de games melden een uitslag in localStorage: in een andere pagina (de game in speel.html) of later (gsm: de game op een eigen pagina)
	window.addEventListener("storage", function (e) { if (e.key === UIT && e.newValue) setTimeout(verwerk, 300); });
	luister.push(bordje);
	laad().then(function () { bordje(); return ververs(false); }).then(function () { bordje(); setTimeout(verwerk, 1500); });
	setInterval(function () { if (!document.hidden) { bordje(); ververs(false).then(verwerk); } }, 60000);      // (ook de online zeges uit de kettingen, die veranderen zonder melding)
})();
