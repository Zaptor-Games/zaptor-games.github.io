/* Zaptor Games: "Daag een vriend uit" met een link en een QR-code (zonder server).
   - Na een rit of wedstrijd maakt de game een uitdaging: welke game, welke modus/dag/zaad, je score of tijd, bij Zap Rally je
     spookauto (samengeperst), je sleutel (pub) en eventueel je naam uit de STUKJES (nooit een zelf getypte naam: geen vrije tekst).
     Alles is ondertekend met de sleutel van je profiel (ECDSA P-256): wie de score in de link verandert, krijgt "klopt niet".
   - De link: https://zaptor-games.github.io/uitdaag.html#<code>. De QR-code tekenen we zelf (geen dienst van buiten).
   - Je vriend ziet: "Coole Draak 12 daagt je uit: 0:56.2 op Rit #12". De naam enkel als de eigenaar ze goedkeurde (beheer.js),
     anders "Speler #AB12C". SPELEN zet de uitdaging klaar in dit tabblad (sessionStorage "zaptor_uitdaag") en start de game.
   - Uitnodigingscadeau: wie via een link NIEUW is (nog nooit een profiel in deze browser), een profiel maakt en een echte ronde
     speelt, krijgt de Vriendschap-look in 6 games. Zijn browser stuurt dan een ondertekend en versleuteld berichtje "kwam erbij
     via jou" naar de uitdager (ECDH naar zijn pub + AES-GCM, met proof-of-work, via de relays). De uitdager krijgt dezelfde look.
     Grenzen: hoogstens 5 beloonde uitnodigingen per maand, elke nieuwe pub maar 1 keer, enkel voor links die je zelf maakte.
     Eerlijk: zonder server is dit nooit 100% sluitend (een tweede browser kan "nieuw" lijken); de beloning is daarom klein.
   - Er gaat nooit een bericht of vrije tekst mee. */
(function () {
	"use strict";
	if (window.zaptorUitdaag) return;
	const enc = new TextEncoder(), dec = new TextDecoder();
	const kan = !!(window.crypto && crypto.subtle && window.TextEncoder);
	const basis = document.currentScript ? document.currentScript.src.replace(/[^/]*$/, "") : "";
	const LIVE = "https://zaptor-games.github.io/uitdaag.html";
	const SPELLEN = ["ziggyrit", "zapkart", "voetbal", "ziggyschaak", "zombiewoud", "kasteelwacht", "sterrenjacht", "zapjump", "rungame"];
	const KAMP = [["vrijetrap", "Vrije trap", "punten"], ["dribbel", "Dribbelparcours", "s"], ["keeper", "Keeper tegen het kanon", "reddingen"], ["mikken", "Mikken op doelen", "punten"], ["pass", "Pass-kettinkje", "passes"]];
	const BANEN = ["Velmora Night Circuit", "Monte Arduin", "Kaldera Canyon", "Port Ostrand", "Costa Solera", "Selva Tarani", "Valdoro Heuvels", "Ignara Vulkaan"];
	const NIVEAU = ["Makkelijk", "Normaal", "Moeilijk"];
	// het uitnodigingscadeau: dezelfde look in 6 games (in de games staat het met "ltd": true, dus niet in de winkel)
	const LOOK = "vriend", LOOK_NAAM = "Vriendschap-look";
	const LOOK_SPELLEN = { ziggyrit: "Kleur Vriendschap", zapkart: "Kleur Vriendschap", sterrenjacht: "Verf Vriendschap", zapjump: "Vriendschap-Ziggy", rungame: "Vriendschapspet", ziggyschaak: "Bord Vriendschap" };
	const LOOK_ID = { ziggyschaak: "bord_vriend" };
	const MAX_MAAND = 5, DAG = 86400000, T0 = Date.UTC(2026, 11, 1);
	const RELAYS = ["wss://relay.primal.net", "wss://relay.ditto.pub", "wss://nostr.data.haus"], SOORT = 30078;
	const K = { via: "zaptor_uitdaag_via", ronde: "zaptor_uitdaag_ronde", mijn: "zaptor_uitdaag_mijn", beloond: "zaptor_uitdaag_beloond", kijkT: "zaptor_uitdaag_kijkT", sessie: "zaptor_uitdaag" };
	const test = function () { return window.zaptorUitdaagTest || {}; };

	// ---------------------------------------------------------------- hulpjes
	function leesO(k, d) { try { const o = JSON.parse(localStorage.getItem(k)); return o === null ? d : o; } catch (e) { return d; } }
	function zetO(k, w) { try { localStorage.setItem(k, JSON.stringify(w)); return true; } catch (e) { return false; } }
	function b64(u) { let t = ""; u = new Uint8Array(u); for (let i = 0; i < u.length; i++) t += String.fromCharCode(u[i]); return btoa(t); }
	function van64(t) { const b = atob(t), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
	function url64(u) { return b64(u).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); }
	function vanUrl64(t) { t = String(t).replace(/-/g, "+").replace(/_/g, "/"); while (t.length % 4) t += "="; return van64(t); }
	function plak(a, b) { const u = new Uint8Array(a.length + b.length); u.set(a); u.set(b, a.length); return u; }
	async function hash(x) { return new Uint8Array(await crypto.subtle.digest("SHA-256", typeof x === "string" ? enc.encode(x) : x)); }
	const T32 = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
	function naar32(u, n) { let bits = 0, w = 0, t = "", i = 0; while (t.length < n) { if (bits < 5) { w = (w << 8 | u[i++]) & 0xffff; bits += 8; } bits -= 5; t += T32[w >> bits & 31]; } return t; }
	async function kenmerk(pubRaw) { return naar32(await hash(plak(enc.encode("zaptor-naam|"), pubRaw)), 5); }
	function isPub64(p) { return typeof p === "string" && p.length === 88 && /^B[A-P][A-Za-z0-9+/]{85}=$/.test(p); }
	function toeval(n) { return url64(crypto.getRandomValues(new Uint8Array(n))); }

	// bytes schrijven en lezen (varint = 7 bits per byte)
	function Schrijf() { this.b = []; }
	Schrijf.prototype.byte = function (v) { this.b.push(v & 255); };
	Schrijf.prototype.uint = function (v) { v = Math.max(0, Math.floor(v)); while (v >= 128) { this.b.push((v % 128) | 128); v = Math.floor(v / 128); } this.b.push(v); };
	Schrijf.prototype.int = function (v) { this.uint(v < 0 ? -2 * v - 1 : 2 * v); };
	Schrijf.prototype.bytes = function (u) { for (let i = 0; i < u.length; i++) this.b.push(u[i]); };
	Schrijf.prototype.klaar = function () { return new Uint8Array(this.b); };
	function Lees(u) { this.u = u; this.i = 0; }
	Lees.prototype.byte = function () { if (this.i >= this.u.length) throw new Error("kort"); return this.u[this.i++]; };
	Lees.prototype.uint = function () { let v = 0, m = 1, b, n = 0; do { b = this.byte(); v += (b & 127) * m; m *= 128; if (++n > 8) throw new Error("lang"); } while (b & 128); return v; };
	Lees.prototype.int = function () { const v = this.uint(); return v % 2 ? -(v + 1) / 2 : v / 2; };
	Lees.prototype.bytes = function (n) { if (this.i + n > this.u.length) throw new Error("kort"); const r = this.u.slice(this.i, this.i + n); this.i += n; return r; };

	// ---------------------------------------------------------------- de spookauto van Zap Rally, samengeperst
	// Het formaat van de game (Kaart.spoor_naar_tekst): base64 van [x*20, y*20, z*20, hoek*10000] als int16 (little endian),
	// om de 0,1 s. In de link: om de STAP*0,1 s, plaats op 0,5 m, hoek in 256 stapjes, tweede verschillen als varint.
	function spoorUit(tekst) {
		const u = van64(tekst), n = Math.floor(u.length / 8), dv = new DataView(u.buffer, u.byteOffset, u.length), l = [];
		for (let i = 0; i < n; i++) l.push([dv.getInt16(i * 8, true) / 20, dv.getInt16(i * 8 + 2, true) / 20, dv.getInt16(i * 8 + 4, true) / 20, dv.getInt16(i * 8 + 6, true) / 10000]);
		return l;
	}
	function spoorIn(l) {
		const u = new Uint8Array(l.length * 8), dv = new DataView(u.buffer), k = function (v) { return Math.max(-32767, Math.min(32767, Math.round(v))); };
		l.forEach(function (p, i) { dv.setInt16(i * 8, k(p[0] * 20), true); dv.setInt16(i * 8 + 2, k(p[1] * 20), true); dv.setInt16(i * 8 + 4, k(p[2] * 20), true); dv.setInt16(i * 8 + 6, k(Math.atan2(Math.sin(p[3]), Math.cos(p[3])) * 10000), true); });
		return b64(u);
	}
	function spookPers(tekst, stap) {
		const l = spoorUit(tekst);
		if (l.length < 8) return null;
		const keus = []; for (let i = 0; i < l.length; i += stap) keus.push(l[i]);
		if ((l.length - 1) % stap) keus.push(l[l.length - 1]);      // (de laatste stand: aan de finish)
		const w = new Schrijf(); w.uint(stap); w.uint(keus.length); w.uint(l.length);
		const v = [[0, 0], [0, 0], [0, 0]]; let ha = 0;
		keus.forEach(function (p, i) {
			for (let a = 0; a < 3; a++) {
				const q = Math.round(p[a] * 2), voorspel = i === 0 ? 0 : i === 1 ? v[a][0] : 2 * v[a][0] - v[a][1];
				w.int(q - voorspel); v[a][1] = v[a][0]; v[a][0] = q;
			}
			const h = Math.round(p[3] / (2 * Math.PI) * 256) & 255, d = ((h - ha + 384) & 255) - 128;
			w.int(d); ha = h;
		});
		return w.klaar();
	}
	function spookUitpak(u) {
		const r = new Lees(u), stap = r.uint(), n = r.uint(), totaal = r.uint();
		if (stap < 1 || stap > 50 || n < 2 || n > 20000 || totaal > 40000) throw new Error("spook");
		const v = [[0, 0], [0, 0], [0, 0]], keus = []; let ha = 0;
		for (let i = 0; i < n; i++) {
			const p = [];
			for (let a = 0; a < 3; a++) { const voorspel = i === 0 ? 0 : i === 1 ? v[a][0] : 2 * v[a][0] - v[a][1], q = voorspel + r.int(); v[a][1] = v[a][0]; v[a][0] = q; p.push(q / 2); }
			ha = (ha + r.int()) & 255; p.push((ha > 127 ? ha - 256 : ha) / 256 * 2 * Math.PI); keus.push(p);
		}
		// terug naar standen om de 0,1 s (rechte lijn tussen twee gekozen standen; de hoek langs de korte kant)
		const uit = [];
		for (let i = 0; i < totaal; i++) {
			let j = Math.min(n - 2, Math.floor(i / stap)), f = (i - j * stap) / stap;
			if (j === n - 2 && i >= (n - 2) * stap) { const rest = Math.max(1, totaal - 1 - (n - 2) * stap); f = Math.min(1, (i - (n - 2) * stap) / rest); }
			const a = keus[j], b = keus[j + 1];
			let dh = b[3] - a[3]; while (dh > Math.PI) dh -= 2 * Math.PI; while (dh < -Math.PI) dh += 2 * Math.PI;
			uit.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f, a[3] + dh * f]);
		}
		return spoorIn(uit);
	}
	async function pers(u, inpakken) {
		const S = inpakken ? window.CompressionStream : window.DecompressionStream;
		if (!S) return null;
		try {
			const s = new Blob([u]).stream().pipeThrough(new S("deflate-raw"));
			return new Uint8Array(await new Response(s).arrayBuffer());
		} catch (e) { return null; }
	}

	// ---------------------------------------------------------------- mijn sleutel (dezelfde als vriendcode en #kenmerk)
	async function ik() {
		const j = leesO("zaptor_ik", null);
		if (!kan || !j || typeof j.x !== "string" || typeof j.y !== "string" || typeof j.d !== "string") return null;
		try {
			const pub = new Uint8Array(65); pub[0] = 4; pub.set(vanUrl64(j.x), 1); pub.set(vanUrl64(j.y), 33);
			const jwk = { kty: "EC", crv: "P-256", x: j.x, y: j.y, d: j.d, ext: true };
			const teken = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
			const dh = await crypto.subtle.importKey("jwk", jwk, { name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
			return { pub: pub, pub64: b64(pub), teken: teken, dh: dh, ken: await kenmerk(pub) };
		} catch (e) { return null; }
	}
	function profiel() { const p = leesO("zaptor_profiel", null); return p && typeof p === "object" ? p : null; }

	// ---------------------------------------------------------------- de uitdaging als bytes
	// [1 versie][spel][vlaggen] varint m, z, x, score, minuten sinds 1 dec 2026 | naam a b n | pub (65) | spook | handtekening (64)
	// vlaggen: 1 = lager is beter, 2 = score is een tijd (ms), 4 = naam uit stukjes, 8 = spook, 16 = spook ingepakt (deflate)
	async function maakCode(o, mij, spook) {
		const w = new Schrijf(), s = SPELLEN.indexOf(o.s), p = profiel();
		if (s < 0) throw new Error("spel");
		const naam = p && p.eigen === undefined && [p.a, p.b, p.n].every(function (x) { return typeof x === "number" && x >= 0 && x < 100; });
		let vl = (o.lager ? 1 : 0) | (o.tijd ? 2 : 0) | (naam ? 4 : 0);
		let g = null, ingepakt = false;
		if (spook) { g = spook.u; ingepakt = spook.dicht; vl |= 8 | (ingepakt ? 16 : 0); }
		w.byte(1); w.byte(s); w.byte(vl);
		w.uint(o.m || 0); w.uint(o.z || 0); w.uint(o.x || 0); w.uint(o.sc || 0); w.uint(Math.max(0, Math.floor((Date.now() - T0) / 60000)));
		if (naam) { w.byte(p.a); w.byte(p.b); w.byte(p.n); }
		w.bytes(mij.pub);
		if (g) { w.uint(g.length); w.bytes(g); }
		const romp = w.klaar(), sig = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, mij.teken, plak(enc.encode("zaptor-uitdaag|"), romp)));
		return url64(plak(romp, sig));
	}
	// een code uit een link lezen en NAKIJKEN. Geeft { ok, fout, ... }
	async function leesCode(code) {
		if (!kan) return { ok: false, fout: "Deze browser kan geen uitdagingen openen." };
		let u;
		try { u = vanUrl64(String(code).replace(/[^A-Za-z0-9_-]/g, "")); } catch (e) { return { ok: false, fout: "Deze link is kapot." }; }
		if (u.length < 140 || u.length > 6000) return { ok: false, fout: "Deze link is kapot of niet volledig." };
		const romp = u.slice(0, u.length - 64), sig = u.slice(u.length - 64);
		let o;
		try {
			const r = new Lees(romp);
			if (r.byte() !== 1) return { ok: false, fout: "Deze link is van een nieuwere versie. Vernieuw de pagina." };
			const s = SPELLEN[r.byte()], vl = r.byte();
			if (!s) throw new Error("spel");
			o = { s: s, lager: !!(vl & 1), tijd: !!(vl & 2), m: r.uint(), z: r.uint(), x: r.uint(), sc: r.uint(), t: T0 + r.uint() * 60000 };
			if (vl & 4) o.naam = { a: r.byte(), b: r.byte(), n: r.byte() };
			o.pubRaw = r.bytes(65); o.pub = b64(o.pubRaw);
			if (vl & 8) { const n = r.uint(); o.spookRuw = r.bytes(n); o.spookDicht = !!(vl & 16); }
			if (r.i !== romp.length) throw new Error("rest");
		} catch (e) { return { ok: false, fout: "Deze link is kapot of niet volledig." }; }
		let echt = false;
		try {
			const k = await crypto.subtle.importKey("raw", o.pubRaw, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
			echt = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, k, sig, plak(enc.encode("zaptor-uitdaag|"), romp));
		} catch (e) { echt = false; }
		if (!echt) return { ok: false, fout: "Deze uitdaging klopt niet: iemand heeft aan de link geprutst." };
		if (o.t > Date.now() + 2 * DAG) return { ok: false, fout: "Deze uitdaging klopt niet." };
		o.ok = true;
		o.id = url64((await hash(sig)).slice(0, 9));
		o.ken = await kenmerk(o.pubRaw);
		o.spook = "";
		if (o.spookRuw) {
			try { const ruw = o.spookDicht ? await pers(o.spookRuw, false) : o.spookRuw; if (ruw) o.spook = spookUitpak(ruw); } catch (e) { o.spook = ""; }
		}
		return o;
	}

	// ---------------------------------------------------------------- teksten
	function tijdTekst(ms) { const t = Math.max(0, Math.round(ms / 100)), m = Math.floor(t / 600), s = (t % 600) / 10; return m + ":" + (s < 10 ? "0" : "") + s.toFixed(1); }
	function scoreTekst(o) {
		if (o.tijd) return tijdTekst(o.sc);
		const n = String(o.sc).replace(/\B(?=(\d{3})+$)/g, ".");
		const een = { zombiewoud: o.m === 1 ? "zombies" : "golven", kasteelwacht: "golven", sterrenjacht: "punten", zapjump: "punten", rungame: "meter", voetbal: (KAMP[o.z] || [])[2] || "punten" }[o.s] || "punten";
		return n + " " + een;
	}
	function waarTekst(o) {
		switch (o.s) {
			case "ziggyrit": return o.m === 2 ? "verrassingseiland " + o.z : "Rit #" + o.z;
			case "zapkart": return (BANEN[o.z] || "Zap Racing") + " (" + (NIVEAU[o.x] || "Normaal") + ")";
			case "ziggyschaak": return "Puzzel #" + (o.z + 1);
			case "voetbal": return "Trainingskamp " + ((KAMP[o.z] || [])[1] || "") + ", niveau " + o.x;
			case "zombiewoud": return "Zombiewoud" + (o.m === 1 ? " (tijdrace)" : " (eindeloos)");
			case "kasteelwacht": return "Kasteelwacht (eindeloos)";
			case "sterrenjacht": return "Sterrenjacht" + (o.m === 1 ? " (overleven)" : o.m === 2 ? " (level " + Math.floor(o.z / 100) + "-" + (o.z % 100) + ")" : " (eindeloos)");
			case "zapjump": return o.m === 1 ? "Zap Jump level " + Math.floor(o.z / 100) + "-" + (o.z % 100) : "Zap Jump (Zoef)";
			case "rungame": return "The Run Game";
		}
		return "Zaptor Games";
	}
	function spelNaam(s) { const Z = window.ZAPTOR, g = Z && Z.game ? Z.game(s) : null; return g ? g.naam : s; }
	// de naam om te TONEN: alleen uit stukjes en enkel als de eigenaar ze goedkeurde (beheer.js), anders "Speler #AB12C"
	async function wieTekst(o) {
		const P = window.ZAPTOR_PROFIEL, BH = window.ZAPTOR_BEHEER, anoniem = "Speler #" + o.ken;
		if (!o.naam || !P || !BH || !BH.naamOk) return anoniem;
		const p = { a: o.naam.a, b: o.naam.b, n: o.naam.n, kleur: 0, achter: 0, hoed: 0, bril: 0 };
		if (!P.schoon(p)) return anoniem;
		const naam = P.echt(p);
		try { return await BH.naamOk(o.pub, naam) ? naam : anoniem; } catch (e) { return anoniem; }
	}

	// ---------------------------------------------------------------- QR-code (zelf gemaakt: bytes, foutcorrectie L of M)
	const QR = (function () {
		const ECC = { L: [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
			M: [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28] };
		const BLOK = { L: [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
			M: [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49] };
		const FORMAAT = { L: 1, M: 0 };
		function ruw(v) { let r = (16 * v + 128) * v + 64; if (v >= 2) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; } return r; }
		function data(v, e) { return Math.floor(ruw(v) / 8) - ECC[e][v] * BLOK[e][v]; }
		function mul(x, y) { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z & 255; }
		function deler(n) { const r = new Array(n).fill(0); r[n - 1] = 1; let w = 1; for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) { r[j] = mul(r[j], w); if (j + 1 < n) r[j] ^= r[j + 1]; } w = mul(w, 2); } return r; }
		function rest(d, del) { const r = new Array(del.length).fill(0); d.forEach(function (b) { const f = b ^ r.shift(); r.push(0); del.forEach(function (c, i) { r[i] ^= mul(c, f); }); }); return r; }
		function uitlijn(v) { if (v === 1) return []; const n = Math.floor(v / 7) + 2, stap = v === 32 ? 26 : Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2, r = [6]; for (let p = v * 4 + 10; r.length < n; p -= stap) r.splice(1, 0, p); return r; }
		function maak(bytes, e) {
			e = e || "M";
			let v = 1;
			for (; v <= 40; v++) if (4 + (v < 10 ? 8 : 16) + bytes.length * 8 <= data(v, e) * 8) break;
			if (v > 40) return null;
			// bits: modus "bytes", lengte, de bytes, afsluiter, opvulling
			const bits = [], zet = function (w, n) { for (let i = n - 1; i >= 0; i--) bits.push((w >>> i) & 1); };
			zet(4, 4); zet(bytes.length, v < 10 ? 8 : 16); bytes.forEach(function (b) { zet(b, 8); });
			const cap = data(v, e) * 8;
			zet(0, Math.min(4, cap - bits.length)); zet(0, (8 - bits.length % 8) % 8);
			for (let p = 0xec; bits.length < cap; p ^= 0xec ^ 0x11) zet(p, 8);
			const cw = []; for (let i = 0; i < bits.length; i += 8) { let b = 0; for (let j = 0; j < 8; j++) b = b << 1 | bits[i + j]; cw.push(b); }
			// blokken met foutcorrectie, door elkaar
			const nb = BLOK[e][v], ne = ECC[e][v], rc = Math.floor(ruw(v) / 8), kort = nb - rc % nb, kl = Math.floor(rc / nb), del = deler(ne), blokken = [];
			for (let i = 0, k = 0; i < nb; i++) { const d = cw.slice(k, k + kl - ne + (i < kort ? 0 : 1)); k += d.length; const c = rest(d, del); if (i < kort) d.push(0); blokken.push(d.concat(c)); }
			const alles = [];
			for (let i = 0; i < blokken[0].length; i++) blokken.forEach(function (b, j) { if (i !== kl - ne || j >= kort) alles.push(b[i]); });
			// het vierkant
			const n = v * 4 + 17, mod = [], vast = [];
			for (let y = 0; y < n; y++) { mod.push(new Array(n).fill(false)); vast.push(new Array(n).fill(false)); }
			const f = function (x, y, d) { mod[y][x] = d; vast[y][x] = true; };
			for (let i = 0; i < n; i++) { f(6, i, i % 2 === 0); f(i, 6, i % 2 === 0); }
			[[3, 3], [n - 4, 3], [3, n - 4]].forEach(function (c) { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const x = c[0] + dx, y = c[1] + dy, d = Math.max(Math.abs(dx), Math.abs(dy)); if (x >= 0 && x < n && y >= 0 && y < n) f(x, y, d !== 2 && d !== 4); } });
			const al = uitlijn(v), la = al.length - 1;
			al.forEach(function (ax, i) { al.forEach(function (ay, j) { if ((i === 0 && j === 0) || (i === 0 && j === la) || (i === la && j === 0)) return; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) f(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }); });
			const formaat = function (m) {
				const d = FORMAAT[e] << 3 | m; let r = d; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
				const b = (d << 10 | r) ^ 0x5412, bit = function (i) { return ((b >>> i) & 1) !== 0; };
				for (let i = 0; i <= 5; i++) f(8, i, bit(i));
				f(8, 7, bit(6)); f(8, 8, bit(7)); f(7, 8, bit(8));
				for (let i = 9; i < 15; i++) f(14 - i, 8, bit(i));
				for (let i = 0; i < 8; i++) f(n - 1 - i, 8, bit(i));
				for (let i = 8; i < 15; i++) f(8, n - 15 + i, bit(i));
				f(8, n - 8, true);
			};
			formaat(0);
			if (v >= 7) { let r = v; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25); const b = v << 12 | r; for (let i = 0; i < 18; i++) { const bit = ((b >>> i) & 1) !== 0, a = n - 11 + i % 3, c = Math.floor(i / 3); f(a, c, bit); f(c, a, bit); } }
			let i = 0;
			for (let r = n - 1; r >= 1; r -= 2) {
				if (r === 6) r = 5;
				for (let w = 0; w < n; w++) for (let j = 0; j < 2; j++) {
					const x = r - j, op = ((r + 1) & 2) === 0, y = op ? n - 1 - w : w;
					if (!vast[y][x] && i < alles.length * 8) { mod[y][x] = ((alles[i >>> 3] >>> (7 - (i & 7))) & 1) !== 0; i++; }
				}
			}
			const masker = [function (x, y) { return (x + y) % 2 === 0; }, function (x, y) { return y % 2 === 0; }, function (x) { return x % 3 === 0; }, function (x, y) { return (x + y) % 3 === 0; },
				function (x, y) { return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; }, function (x, y) { return x * y % 2 + x * y % 3 === 0; }, function (x, y) { return (x * y % 2 + x * y % 3) % 2 === 0; }, function (x, y) { return ((x + y) % 2 + x * y % 3) % 2 === 0; }];
			const pas = function (m) { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!vast[y][x] && masker[m](x, y)) mod[y][x] = !mod[y][x]; };
			const straf = function () {      // (eenvoudig: lange rijen, 2x2-blokken en evenwicht)
				let s = 0, donker = 0;
				for (let y = 0; y < n; y++) for (let k = 0; k < 2; k++) { let lop = 1; for (let x = 1; x <= n; x++) { const a = x < n && (k ? mod[x][y] : mod[y][x]) === (k ? mod[x - 1][y] : mod[y][x - 1]); if (a) lop++; else { if (lop >= 5) s += lop - 2; lop = 1; } } }
				for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) { const c = mod[y][x]; if (c === mod[y][x + 1] && c === mod[y + 1][x] && c === mod[y + 1][x + 1]) s += 3; }
				for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (mod[y][x]) donker++;
				return s + Math.floor(Math.abs(donker * 20 - n * n * 10) / (n * n)) * 10;
			};
			let beste = 0, laag = Infinity;
			for (let m = 0; m < 8; m++) { pas(m); formaat(m); const s = straf(); if (s < laag) { laag = s; beste = m; } pas(m); }
			pas(beste); formaat(beste);
			return { n: n, v: v, mod: mod };
		}
		function teken(canvas, q, px) {
			const rand = 4, maat = (q.n + rand * 2) * px;
			canvas.width = maat; canvas.height = maat;
			const c = canvas.getContext("2d");
			c.fillStyle = "#fff"; c.fillRect(0, 0, maat, maat); c.fillStyle = "#000";
			for (let y = 0; y < q.n; y++) for (let x = 0; x < q.n; x++) if (q.mod[y][x]) c.fillRect((x + rand) * px, (y + rand) * px, px, px);
		}
		return { maak: maak, teken: teken };
	})();

	// ---------------------------------------------------------------- een uitdaging MAKEN (de game roept deel() op)
	function linkBasis() {
		const h = location.hostname;
		if (!window.zaptorLauncher && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(h)) return location.origin + basis.replace(location.origin, "").replace(/[^/]*$/, "") + "uitdaag.html";      // (testen op de eigen pc)
		return LIVE;
	}
	function schoon(o) {
		if (!o || typeof o !== "object" || SPELLEN.indexOf(o.s) < 0) return null;
		const g = function (v, max) { v = Math.floor(Number(v) || 0); return v >= 0 && v <= max ? v : -1; };
		const r = { s: o.s, m: g(o.m, 255), z: g(o.z, 1e9), x: g(o.x, 1e6), sc: g(o.sc, 1e10), lager: !!o.lager, tijd: !!o.tijd, gh: typeof o.gh === "string" && o.gh.length < 400000 ? o.gh : "" };
		return r.m < 0 || r.z < 0 || r.x < 0 || r.sc < 0 ? null : r;
	}
	// { ok, link, qrLink, fout, mijn } en onthoudt het id (voor het uitnodigingscadeau)
	async function maak(o) {
		o = schoon(o);
		if (!o) return { fout: "Er ging iets mis met je score." };
		const mij = await ik();
		if (!mij) return { fout: "profiel" };
		let spook = null, link = "", kort = "";
		if (o.gh) {
			for (const stap of [5, 8, 12]) {
				let u = spookPers(o.gh, stap); if (!u) break;
				const p = await pers(u, true), dicht = !!(p && p.length < u.length);
				spook = { u: dicht ? p : u, dicht: dicht };
				link = linkBasis() + "#" + await maakCode(o, mij, spook);
				if (link.length <= 2600) break;
				spook = null; link = "";
			}
		}
		kort = linkBasis() + "#" + await maakCode(o, mij, null);
		if (!link) link = kort;
		const l = await leesCode(link.split("#")[1]);
		if (!l.ok) return { fout: "Er ging iets mis met je uitdaging." };
		const mijn = leesO(K.mijn, []), lijst = (Array.isArray(mijn) ? mijn : []).filter(function (x) { return x && Date.now() - x.t < 90 * DAG; });
		const k = await leesCode(kort.split("#")[1]);
		lijst.push({ id: l.id, t: Date.now(), s: o.s }); if (k.ok && k.id !== l.id) lijst.push({ id: k.id, t: Date.now(), s: o.s });
		zetO(K.mijn, lijst.slice(-200));
		return { ok: true, link: link, qrLink: link.length <= 900 ? link : kort, spook: !!spook, wat: scoreTekst(o) + " op " + waarTekst(o), o: o };
	}

	// ---------------------------------------------------------------- het venster (op de site en in de game zelf)
	const CSS = ".zu-bg{position:fixed;inset:0;z-index:2000;background:rgba(5,7,12,.78);display:flex;align-items:center;justify-content:center;padding:12px;font-family:'Segoe UI',system-ui,-apple-system,Roboto,sans-serif;font-weight:400;color:#fff}" +
		".zu-v{width:min(560px,100%);max-height:100%;overflow:auto;background:#151925;border:1px solid #2c3448;border-top:3px solid #3d8bff;border-radius:8px;padding:18px 20px;display:grid;gap:12px;box-shadow:0 20px 50px rgba(0,0,0,.6)}" +
		".zu-v h2{margin:0;font:700 20px 'Segoe UI',system-ui,-apple-system,Roboto,sans-serif;color:#fff}.zu-v p{margin:0;font-size:15px;color:#aab2c5;line-height:1.45}" +
		".zu-rij{display:flex;gap:14px;align-items:center;flex-wrap:wrap;justify-content:center}.zu-qr{background:#fff;border-radius:6px;padding:4px;width:min(240px,46vh);height:auto;image-rendering:pixelated}" +
		".zu-k{display:flex;flex-direction:column;gap:8px;min-width:180px;flex:1}.zu-k button,.zu-k a,.zu-dicht{cursor:pointer;min-height:44px;display:flex;align-items:center;justify-content:center;border:1px solid #3d8bff;border-radius:6px;padding:0 14px;font:700 15px 'Segoe UI',system-ui,-apple-system,Roboto,sans-serif;text-align:center;text-decoration:none;color:#fff;background:#3d8bff;box-sizing:border-box}" +
		".zu-k button:hover,.zu-k a:hover{background:#5c9dff;border-color:#5c9dff}.zu-k .zu-2{background:transparent;border-color:#2c3448;color:#cfd5e2;font-weight:600}.zu-k .zu-2:hover{background:rgba(255,255,255,.05);border-color:#3d4760;color:#fff}" +
		".zu-dicht{background:transparent;border-color:transparent;color:#aab2c5;font-weight:600}.zu-dicht:hover{color:#fff}.zu-bg button:focus-visible,.zu-bg a:focus-visible{outline:2px solid #3d8bff;outline-offset:2px}" +
		".zu-link{width:100%;font:13px ui-monospace,Consolas,monospace;padding:8px;border-radius:6px;border:1px solid #232a3b;background:#0b0d12;color:#aab2c5;box-sizing:border-box}" +
		".zu-ok{color:#5c9dff;font-size:14px;min-height:1em}.zu-cad{font-size:14px;color:#aab2c5;padding:10px 12px;border-radius:6px;background:rgba(61,139,255,.14)}";
	let stijl = false;
	function venster() {
		if (!stijl) { const s = document.createElement("style"); s.textContent = CSS; document.head.appendChild(s); stijl = true; }
		const oud = document.querySelector(".zu-bg"); if (oud) oud.remove();
		const bg = document.createElement("div"); bg.className = "zu-bg"; bg.setAttribute("role", "dialog"); bg.setAttribute("aria-modal", "true");
		const v = document.createElement("div"); v.className = "zu-v"; bg.appendChild(v);
		const weg = function () { bg.remove(); try { const c = document.getElementById("canvas"); if (c) c.focus(); } catch (e) {} };
		bg.addEventListener("click", function (e) { if (e.target === bg) weg(); });
		bg.addEventListener("keydown", function (e) { if (e.key === "Escape") weg(); e.stopPropagation(); });
		document.body.appendChild(bg);
		return { bg: bg, v: v, weg: weg };
	}
	function el(t, kl, tekst) { const e = document.createElement(t); if (kl) e.className = kl; if (tekst !== undefined) e.textContent = tekst; return e; }
	async function deel(o) {
		if (typeof o === "string") { try { o = JSON.parse(o); } catch (e) { o = null; } }
		const w = venster();
		w.v.appendChild(el("h2", "", "Daag een vriend uit"));
		const bezig = el("p", "", "Even je uitdaging klaarmaken..."); w.v.appendChild(bezig);
		const r = await maak(o);
		bezig.remove();
		if (!r.ok) {
			if (r.fout === "profiel") {
				w.v.appendChild(el("p", "", "Maak eerst je profiel (gratis, zonder e-mail). Dan ondertekenen we je score, zodat niemand ze kan veranderen."));
				const a = el("a", "zu-dicht", "Profiel maken"); a.href = basis + "profiel.html"; a.target = "_blank"; a.rel = "noopener"; a.style.background = "#3d8bff"; a.style.borderColor = "#3d8bff"; a.style.color = "#fff"; w.v.appendChild(a);
			} else w.v.appendChild(el("p", "", r.fout));
			const d = el("button", "zu-dicht", "Sluiten"); d.type = "button"; d.addEventListener("click", w.weg); w.v.appendChild(d); d.focus();
			return r;
		}
		w.v.appendChild(el("p", "", "Jouw score: " + r.wat + ". Je vriend speelt meteen tegen jou" + (r.spook ? " (met je spookauto)." : ".")));
		const rij = el("div", "zu-rij"), cv = el("canvas", "zu-qr"), q = QR.maak(Array.from(enc.encode(r.qrLink)), r.qrLink.length > 600 ? "L" : "M");
		if (q) { QR.teken(cv, q, 4); cv.setAttribute("aria-label", "QR-code van je uitdaging"); cv.dataset.versie = q.v; rij.appendChild(cv); }
		const k = el("div", "zu-k"); rij.appendChild(k); w.v.appendChild(rij);
		const ok = el("div", "zu-ok"); ok.setAttribute("aria-live", "polite");
		const tekst = "Ik daag je uit op Zaptor Games: " + r.wat + ". Kan jij beter? 🎮";
		if (navigator.share) { const b = el("button", "", "Delen"); b.type = "button"; b.addEventListener("click", function () { navigator.share({ title: "Zaptor Games", text: tekst, url: r.link }).catch(function () {}); }); k.appendChild(b); }
		const wa = el("a", "zu-2", "Via WhatsApp"); wa.href = "https://wa.me/?text=" + encodeURIComponent(tekst + " " + r.link); wa.target = "_blank"; wa.rel = "noopener"; k.appendChild(wa);
		const kp = el("button", "zu-2", "Link kopiëren"); kp.type = "button";
		const veld = el("input", "zu-link"); veld.readOnly = true; veld.value = r.link; veld.setAttribute("aria-label", "Je uitdagingslink");
		kp.addEventListener("click", function () {
			const klaar = function () { ok.textContent = "Gekopieerd! Plak de link in een chat."; };
			if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(r.link).then(klaar, function () { veld.select(); ok.textContent = "Kopieer de link hieronder."; });
			else { veld.select(); try { document.execCommand("copy"); klaar(); } catch (e) {} }
		});
		k.appendChild(kp);
		w.v.appendChild(veld); w.v.appendChild(ok);
		if (r.qrLink !== r.link) w.v.appendChild(el("p", "", "In de QR-code zit alleen je tijd. Deel de link om ook je spookauto mee te sturen."));
		w.v.appendChild(el("p", "zu-cad", "Is je vriend nieuw op Zaptor Games? Maakt hij een profiel en speelt hij een ronde, dan krijgen jullie allebei de " + LOOK_NAAM + " (in " + Object.keys(LOOK_SPELLEN).length + " games). Je ziet altijd wat je krijgt."));
		const d = el("button", "zu-dicht", "Sluiten"); d.type = "button"; d.addEventListener("click", w.weg); w.v.appendChild(d);
		window.zaptorUitdaagLaatste = r;      // (voor de tests)
		return r;
	}

	// ---------------------------------------------------------------- een uitdaging OPENEN (uitdaag.html)
	function isNieuw() {
		if (leesO("zaptor_ik", null) || leesO("zaptor_profiel", null)) return false;
		const l = leesO("zaptor_ikken", []); return !(Array.isArray(l) && l.length);
	}
	// de vriend drukt op SPELEN: klaarzetten voor de game (dit tabblad) en onthouden via wie hij kwam (als hij nieuw is)
	function klaarzetten(o, wie) {
		const s = { s: o.s, m: o.m, z: o.z, x: o.x, sc: o.sc, lager: o.lager, tijd: o.tijd, gh: o.spook || "", wie: wie, id: o.id, t: Date.now() };
		try { sessionStorage.setItem(K.sessie, JSON.stringify(s)); } catch (e) {}
		const mij = leesO("zaptor_ik", null);
		const via = leesO(K.via, null);
		if (isNieuw() && (!via || Date.now() - via.t > 30 * DAG) && !(mij && mij.x)) zetO(K.via, { p: o.pub, c: o.id, s: o.s, t: Date.now(), nieuw: 1 });
	}

	// ---------------------------------------------------------------- het uitnodigingscadeau
	const KS = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
		0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
		0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
		0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
	function sha256(b) {      // (gewone SHA-256 zonder wachten, zoals in beheer.js: voor het bewijs van werk)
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
	async function hexHash(t) { return Array.from(await hash(t)).map(function (x) { return ("0" + x.toString(16)).slice(-2); }).join(""); }
	async function werk(c) {
		const d = await hexHash(c);
		for (let w = 0; ; w++) { const u = sha256(enc.encode("zpow|" + d + "|" + w)); if (u[0] === 0 && u[1] === 0) return String(w); if (w % 20000 === 19999) await new Promise(function (r) { setTimeout(r, 0); }); }
	}
	async function werkOk(c, w) { if (!/^[0-9]{1,9}$/.test(String(w))) return false; const u = sha256(enc.encode("zpow|" + await hexHash(c) + "|" + w)); return u[0] === 0 && u[1] === 0; }
	async function onderwerp(pub64) { return "zu/" + url64((await hash("zaptor-uitdaag-bij|" + pub64)).slice(0, 16)); }
	function metNet() {
		return new Promise(function (ja, nee) {
			if (window.zaptorNet) { ja(); return; }
			const s = document.createElement("script"); s.src = basis + "online.js"; s.onload = ja; s.onerror = nee; document.head.appendChild(s);
		}).then(function () { if (!window.zaptorNet || !window.zaptorNet.kan()) throw new Error("net"); });
	}
	function verstuur(ev) {
		return Promise.all(RELAYS.map(function (u) {
			return new Promise(function (klaar) {
				let q; const tm = setTimeout(function () { try { q.close(); } catch (e) {} klaar(false); }, 7000);
				try { q = new WebSocket(u); } catch (e) { klaar(false); return; }
				q.onopen = function () { q.send(ev); };
				q.onerror = function () { clearTimeout(tm); klaar(false); };
				q.onmessage = function (e) { let d; try { d = JSON.parse(e.data); } catch (x) { return; } if (d[0] === "OK") { clearTimeout(tm); try { q.close(); } catch (x) {} klaar(d[2] === true); } };
			});
		})).then(function (a) { return a.some(Boolean); });
	}
	function vraagOp(topic, sinds) {
		return Promise.all(RELAYS.map(function (u) {
			return new Promise(function (klaar) {
				let w; const l = []; let af = false;
				const stop = function () { if (af) return; af = true; try { w.close(); } catch (e) {} klaar(l); };
				try { w = new WebSocket(u); } catch (e) { klaar(l); return; }
				setTimeout(stop, 5000);
				w.onopen = function () { w.send(JSON.stringify(["REQ", "u", { kinds: [SOORT], "#x": [topic], since: Math.floor(sinds / 1000), limit: 60 }])); };
				w.onerror = stop;
				w.onmessage = function (e) { let d; try { d = JSON.parse(e.data); } catch (x) { return; } if (d[0] === "EVENT" && d[2] && typeof d[2].content === "string" && l.length < 60) l.push(d[2]); else if (d[0] === "EOSE" || d[0] === "CLOSED") stop(); };
			});
		})).then(function (a) { const zag = {}, uit = []; a.forEach(function (l) { l.forEach(function (e) { if (!zag[e.id]) { zag[e.id] = 1; uit.push(e); } }); }); return uit; });
	}
	function geefLook(waarom) {
		const post = leesO("zaptor_cadeau", []), l = Array.isArray(post) ? post : [];
		Object.keys(LOOK_SPELLEN).forEach(function (s) { l.push({ id: "uitd-" + waarom, s: s, m: 0, f: LOOK_ID[s] || LOOK }); });
		return zetO("zaptor_cadeau", l);
	}
	function melding(titel, tekst) {
		const V = window.ZAPTOR_VRIENDEN;
		if (/\/(spel|voetbal|race|springen|loper|ruimte|kasteel|rit|schaak)\//.test(location.pathname)) return;      // (nooit midden in een game)
		if (V && V.net && V.net.venster) { V.net.venster(titel, tekst, [["Leuk!", null]]); return; }
		const w = venster(); w.v.appendChild(el("h2", "", titel)); w.v.appendChild(el("p", "", tekst)); const d = el("button", "zu-dicht", "Leuk!"); d.type = "button"; d.addEventListener("click", w.weg); w.v.appendChild(d);
	}
	// de VRIEND: kwam hij nieuw via een link, maakte hij een profiel en speelde hij een ronde? Dan zijn cadeau en het berichtje
	async function kijkVriend() {
		const via = leesO(K.via, null), r = leesO(K.ronde, null);
		if (!via || !via.nieuw || via.klaar === 2 || !isPub64(via.p)) return "";
		if (Date.now() - via.t > 30 * DAG) { localStorage.removeItem(K.via); return "te laat"; }
		if (!r || !(r.t > via.t)) return "nog geen ronde";
		const mij = await ik();
		if (!mij) return "nog geen profiel";
		if (mij.pub64 === via.p) { via.klaar = 2; zetO(K.via, via); return "zelf"; }
		if (!via.klaar) {      // (eerst het eigen cadeau, één keer)
			geefLook(via.c); via.klaar = 1; zetO(K.via, via);
			melding("Welkom bij Zaptor Games!", "Je kwam via een uitdaging van een vriend. Jullie krijgen allebei de " + LOOK_NAAM + ". Kijk in Zap Rally, Zap Racing, Sterrenjacht, Zap Jump, The Run Game en Ziggy Schaak!");
		}
		// het berichtje naar de uitdager: ondertekend door mij, versleuteld voor hem, met bewijs van werk
		try {
			const j = JSON.stringify({ k: "bij", v: via.p, n: mij.pub64, c: via.c, s: via.s, t: Date.now(), r: { s: String(r.s || "").slice(0, 20), t: r.t } });
			const g = b64(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, mij.teken, enc.encode("zaptor-uitdaag-bij|" + j)));
			const los = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
			const hem = await crypto.subtle.importKey("raw", van64(via.p), { name: "ECDH", namedCurve: "P-256" }, false, []);
			const geheim = await hash(plak(enc.encode("zub1|"), new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: hem }, los.privateKey, 256))));
			const k = await crypto.subtle.importKey("raw", geheim, "AES-GCM", false, ["encrypt"]), iv = crypto.getRandomValues(new Uint8Array(12));
			const c = b64(await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, k, enc.encode(JSON.stringify({ j: j, g: g }))));
			const inhoud = JSON.stringify({ e: b64(await crypto.subtle.exportKey("raw", los.publicKey)), i: b64(iv), c: c, w: await werk(c) });
			await metNet();
			const N = window.zaptorNet, sleutel = N.sleutel(Array.from(crypto.getRandomValues(new Uint8Array(32))).map(function (x) { return ("0" + x.toString(16)).slice(-2); }).join(""));
			const ev = N.maak(await onderwerp(via.p), inhoud, SOORT, [["d", "zu-" + toeval(9)], ["expiration", String(Math.floor((Date.now() + 40 * DAG) / 1000))]], sleutel);
			if (await verstuur(ev)) { via.klaar = 2; zetO(K.via, via); return "verstuurd"; }
		} catch (e) {}
		return "later opnieuw";
	}
	// de UITDAGER: wie kwam erbij via mijn links? (hoogstens om de 10 minuten, enkel als ik de laatste 60 dagen een link maakte)
	async function kijkUitdager(dwing) {
		const mijn = (leesO(K.mijn, []) || []).filter(function (x) { return x && Date.now() - x.t < 60 * DAG; });
		if (!mijn.length) return { n: 0 };
		const tk = leesO(K.kijkT, 0);
		if (!dwing && !test().kijkNu && Date.now() - tk < 600000 && tk <= Date.now()) return { n: 0, wacht: true };
		const mij = await ik();
		if (!mij) return { n: 0 };
		zetO(K.kijkT, Date.now());
		const evs = await vraagOp(await onderwerp(mij.pub64), Date.now() - 61 * DAG);
		let bel = leesO(K.beloond, { l: [], zag: [] });
		if (!bel || !Array.isArray(bel.l)) bel = { l: [], zag: [] };
		if (!Array.isArray(bel.zag)) bel.zag = [];
		const ikken = leesO("zaptor_ikken", []), BH = window.ZAPTOR_BEHEER, nieuw = [];
		let vol = false;
		for (const ev of evs) {
			if (bel.zag.indexOf(ev.id) >= 0) continue;
			const x = await openBij(ev, mij, mijn);
			bel.zag.push(ev.id); bel.zag = bel.zag.slice(-300);
			if (!x) continue;
			if (x.n === mij.pub64 || (Array.isArray(ikken) && ikken.indexOf(x.n) >= 0)) continue;      // (eigen browser)
			if (bel.l.some(function (y) { return y.p === x.n; })) continue;      // (elke nieuwe speler maar 1 keer)
			if (BH && BH.kan) { try { if (await BH.isBlok(x.n) || await BH.isWis(x.n)) continue; } catch (e) {} }
			const m = new Date().toISOString().slice(0, 7);
			if (bel.l.filter(function (y) { return y.m === m; }).length >= MAX_MAAND) { vol = true; continue; }
			bel.l.push({ p: x.n, t: Date.now(), m: m, c: x.c });
			bel.l = bel.l.slice(-200);
			geefLook("b" + x.c + toeval(3));
			nieuw.push(await kenmerk(van64(x.n)));
		}
		zetO(K.beloond, bel);
		if (nieuw.length) melding("Je vriend kwam erbij!", (nieuw.length > 1 ? nieuw.length + " nieuwe spelers kwamen" : "Speler #" + nieuw[0] + " kwam") + " bij Zaptor Games via jouw uitdaging. Jullie krijgen allebei de " + LOOK_NAAM + " (heb je hem al, dan krijg je munten in de plaats).");
		else if (vol) melding("Bedankt voor het uitnodigen!", "Deze maand kreeg je al " + MAX_MAAND + " cadeaus voor uitnodigingen. Volgende maand kan het weer.");
		return { n: nieuw.length, vol: vol };
	}
	async function openBij(ev, mij, mijn) {
		try {
			const o = JSON.parse(ev.content);
			if (!o || typeof o.c !== "string" || o.c.length > 4000 || !await werkOk(o.c, o.w)) return null;
			const los = await crypto.subtle.importKey("raw", van64(o.e), { name: "ECDH", namedCurve: "P-256" }, false, []);
			const geheim = await hash(plak(enc.encode("zub1|"), new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: los }, mij.dh, 256))));
			const k = await crypto.subtle.importKey("raw", geheim, "AES-GCM", false, ["decrypt"]);
			const b = JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: van64(o.i) }, k, van64(o.c))));
			if (!b || typeof b.j !== "string" || typeof b.g !== "string" || b.j.length > 1000) return null;
			const j = JSON.parse(b.j);
			if (!j || j.k !== "bij" || j.v !== mij.pub64 || !isPub64(j.n)) return null;
			const sl = await crypto.subtle.importKey("raw", van64(j.n), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
			if (!await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, sl, van64(b.g), enc.encode("zaptor-uitdaag-bij|" + b.j))) return null;
			const mijnC = mijn.find(function (x) { return x.id === j.c; });      // (alleen links die IK maakte)
			if (!mijnC || !(j.t >= mijnC.t) || j.t > Date.now() + DAG) return null;
			if (!j.r || !(j.r.t >= mijnC.t)) return null;      // (hij speelde een echte ronde na mijn link)
			return { n: j.n, c: j.c };
		} catch (e) { return null; }
	}
	let kijkBezig = null;
	function kijk(dwing) {
		if (!kan) return Promise.resolve();
		if (!kijkBezig) kijkBezig = kijkVriend().then(function (v) { return kijkUitdager(dwing).then(function (u) { kijkBezig = null; return { vriend: v, uitdager: u }; }); }).catch(function () { kijkBezig = null; return {}; });
		return kijkBezig;
	}

	window.zaptorUitdaag = {
		kan: kan, maak: maak, deel: deel, lees: leesCode, klaarzetten: klaarzetten, isNieuw: isNieuw, wie: wieTekst, kijk: kijk,
		scoreTekst: scoreTekst, waarTekst: waarTekst, spelNaam: spelNaam, tijdTekst: tijdTekst, qr: QR, look: { id: LOOK, naam: LOOK_NAAM, spellen: LOOK_SPELLEN, ids: LOOK_ID }, max: MAX_MAAND,
		// de game: een echte ronde gespeeld (telt voor het uitnodigingscadeau)
		ronde: function (s) { zetO(K.ronde, { s: String(s || "").slice(0, 20), t: Date.now() }); setTimeout(function () { kijk(false); }, 1500); },
		// de game: welke uitdaging staat klaar in dit tabblad? (JSON of "")
		klaar: function (s) { try { const o = JSON.parse(sessionStorage.getItem(K.sessie) || "null"); return o && o.s === s && Date.now() - o.t < 12 * 3600000 ? JSON.stringify(o) : ""; } catch (e) { return ""; } },
		stop: function () { try { sessionStorage.removeItem(K.sessie); } catch (e) {} },
		_spook: { pers: spookPers, uitpak: spookUitpak, uit: spoorUit }
	};
	if (kan && !test().stil) {
		const start = function () { setTimeout(function () { kijk(false); }, 2500); };
		if (document.readyState === "complete") start(); else window.addEventListener("load", start);
	}
})();
