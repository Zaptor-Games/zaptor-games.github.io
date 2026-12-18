/* Zaptor Games: vrienden met een vriendcode (zonder account en zonder eigen server).
   - Bij je profiel hoort een eigen sleutelpaar (P-256), dat alleen in deze browser staat. Je vriendcode en het kenmerk
     achter je naam (#AB12C) worden uit je publieke sleutel berekend: niemand kan jouw code of kenmerk namaken.
   - Je bent pas vrienden als je ALLEBEI elkaars code toevoegde. Daarvoor komt er niets aan.
   - Naam, Ziggy, badges en "ik ben online" gaan via gratis openbare doorgeefservers (Nostr, vluchtige berichten die
     niet bewaard worden), versleuteld met AES-GCM. De buitenste sleutel komt uit de twee vriendcodes, de binnenste uit
     ECDH: alleen jullie twee kunnen het lezen, ook niet een andere vriend die jullie codes kent.
   - Er is geen chat. We laden dit netwerkdeel pas als je een profiel hebt en een vriend, groep of klas, of vindbaar bent op je naam.
   Groepen, klassen en zoeken op naam staan in clubs.js. */
(function () {
	var P = window.ZAPTOR_PROFIEL, Z = window.ZAPTOR;
	var IK = "zaptor_ik", LIJST = "zaptor_vrienden", UITN = "zaptor_uitnodiging", MAX = 20;
	// "Ik ben online": om de 90 s naar elke vriend, naar 2 van de 3 servers (we luisteren wel op alle 3). Wie 200 s niets
	// stuurde, is offline (2 keer gemist + marge). Een vriend met een OUDE vrienden.js (zonder "a" in zijn bericht) rekent nog met
	// 70 s: die krijgt van ons nog om de 25 s een bericht, tot hij de nieuwe site heeft.
	// Het volledige profiel (naam, Ziggy, schaak/voetbal) gaat maar mee als het veranderde, om de 10 minuten, of als hij erom vraagt.
	var T32 = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ", KLOP = 90000, KLOP_OUD = 25000, WEG = 200000, VOL = 600000, SERVERS_UIT = 2, VERSIE = 2;
	var kan = !!(window.crypto && crypto.subtle && window.TextEncoder && window.WebSocket && window.BigInt && window.Promise);
	var ik = null, vrienden = [], luister = [], gestart = false, netten = [], laatsteT = 0;
	var extra = {}, extraOp = [], extraTik = null;   // kanalen van groepen, klassen en zoeken op naam (clubs.js)
	var BH = window.ZAPTOR_BEHEER && window.ZAPTOR_BEHEER.kan ? window.ZAPTOR_BEHEER : null, dicht = false;
	var uit = null, inn = null, klaar;      // een uitnodiging die ik stuurde / kreeg
	var enc = kan ? new TextEncoder() : null, dec = kan ? new TextDecoder() : null;

	// ---------------------------------------------------------------- hulpjes
	function leesOpslag(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
	function zetOpslag(k, w) { try { localStorage.setItem(k, JSON.stringify(w)); return true; } catch (e) { return false; } }
	function b64(u) { var t = ""; u = new Uint8Array(u); for (var i = 0; i < u.length; i++) t += String.fromCharCode(u[i]); return btoa(t); }
	function vanB64(t) { var b = atob(t), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
	function url64(t) { t = t.replace(/-/g, "+").replace(/_/g, "/"); while (t.length % 4) t += "="; return vanB64(t); }
	function hash(tekst, bytes) {
		var a = enc.encode(tekst), u = new Uint8Array(a.length + (bytes ? bytes.length : 0));
		u.set(a); if (bytes) u.set(bytes, a.length);
		return crypto.subtle.digest("SHA-256", u).then(function (h) { return new Uint8Array(h); });
	}
	function naar32(u, n) { var bits = 0, w = 0, t = "", i = 0; while (t.length < n) { if (bits < 5) { w = (w << 8 | u[i++]) & 0xffff; bits += 8; } bits -= 5; t += T32[w >> bits & 31]; } return t; }
	function controle(c) { var s = 3; for (var i = 0; i < 11; i++) s = (s + T32.indexOf(c[i]) * (2 * i + 1) + i) % 32; return T32[s]; }
	function netjes(c) { return c.slice(0, 4) + "-" + c.slice(4, 8) + "-" + c.slice(8); }
	function leesCode(t) {
		var c = String(t).toUpperCase().replace(/[^0-9A-Z]/g, "");
		if (c.length !== 12) return null;
		for (var i = 0; i < 12; i++) if (T32.indexOf(c[i]) < 0) return null;
		return controle(c) === c[11] ? c : null;
	}
	function wieIs(pub) {   // publieke sleutel -> vriendcode en kenmerk
		return Promise.all([hash("zaptor-vriend|", pub), hash("zaptor-naam|", pub)]).then(function (h) {
			var c = naar32(h[0], 11);
			return { code: c + controle(c), kenmerk: naar32(h[1], 5) };
		});
	}
	function aes(ruw) { return crypto.subtle.importKey("raw", ruw, "AES-GCM", false, ["encrypt", "decrypt"]); }
	function sluitDicht(k, obj) {
		var iv = crypto.getRandomValues(new Uint8Array(12));
		return crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, k, enc.encode(JSON.stringify(obj))).then(function (c) {
			var u = new Uint8Array(12 + c.byteLength); u.set(iv); u.set(new Uint8Array(c), 12); return b64(u);
		});
	}
	function maakOpen(k, t) {
		var u = vanB64(t);
		return crypto.subtle.decrypt({ name: "AES-GCM", iv: u.slice(0, 12) }, k, u.slice(12)).then(function (p) { return JSON.parse(dec.decode(p)); });
	}

	// ---------------------------------------------------------------- mijn sleutel
	function laadIk(jwk) {
		var pub = new Uint8Array(65); pub[0] = 4; pub.set(url64(jwk.x), 1); pub.set(url64(jwk.y), 33);
		return crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", x: jwk.x, y: jwk.y, d: jwk.d, ext: true }, { name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"])
			.then(function (k) { return wieIs(pub).then(function (w) { return { priv: k, pub: pub, pub64: b64(pub), code: w.code, kenmerk: w.kenmerk }; }); });
	}
	function zorgIk() {
		if (!kan || !P || !P.lees()) return Promise.resolve(null);
		var j = leesOpslag(IK);
		var nieuw = function () {
			return crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]).then(function (k) { return crypto.subtle.exportKey("jwk", k.privateKey); })
				.then(function (w) { w = { x: w.x, y: w.y, d: w.d }; return zetOpslag(IK, w) ? laadIk(w) : null; });
		};
		return j && j.x && j.y && j.d ? laadIk(j).catch(nieuw) : nieuw();
	}

	// ---------------------------------------------------------------- de vriendenlijst
	// bewaard: { code, pub, kenmerk, naam: profiel, badges: [0/1], keer, reeks, gezien, t }
	function schoonVriend(v) {
		var c = v && leesCode(v.code);
		if (!c) return null;
		return { code: c, pub: typeof v.pub === "string" ? v.pub : "", kenmerk: /^[2-9A-Z]{5}$/.test(v.kenmerk) ? v.kenmerk : "", naam: P.schoon(v.naam),
			badges: Array.isArray(v.badges) ? v.badges.slice(0, 12).map(function (b) { return b ? 1 : 0; }) : [], keer: getal(v.keer), reeks: getal(v.reeks), gezien: getal(v.gezien), t: getal(v.t), wisT: getal(v.wisT), online: 0, spel: "", gehoord: 0, elo: schoonElo(v.elo), fv: schoonFv(v.fv) };
	}
	function getal(x) { return typeof x === "number" && isFinite(x) && x > 0 ? Math.floor(x) : 0; }
	// Ziggy Schaak: het korte bewijs [punten, partijen, lengte ketting, laatste schakel] of null. Dat is GEEN getal om te tonen:
	// schaak_elo.js rekent de hele ketting van ondertekende partijen zelf na (vraagKeten). Een oud los getal telt niet meer.
	function schoonElo(e) { var S = window.zaptorSchaak; return S && S.isClaim(e) ? e.slice() : (Array.isArray(e) && e.length === 4 && typeof e[3] === "string" && e[3].length <= 12 && [0, 1, 2].every(function (i) { return typeof e[i] === "number" && Math.floor(e[i]) === e[i] && e[i] >= 0 && e[i] <= 999999; }) ? e.slice() : null); }
	function mijnElo() { return window.zaptorSchaak ? window.zaptorSchaak.claim() : null; }
	// heeft een vriend een langere ketting dan wij al nakeken? Vraag de schakels die we missen (ek); hij stuurt ze (ke)
	function vraagKeten(f) {
		var S = window.zaptorSchaak;
		if (!S || !f.elo || !f.pub || f.wisT) return;
		var v = S.nodig(f.pub, f.elo);
		if (v < 0 || Date.now() - (f.ketenT || 0) < 4000) return;
		f.ketenT = Date.now();
		stuurNaar(f, { ek: v });
	}
	function ketenBinnen(f, b) {
		var S = window.zaptorSchaak;
		if (!S) return;
		if (typeof b.ek === "number" && Date.now() - (f.keT || 0) > 800) { var l = S.stuk(b.ek); if (l.length) { f.keT = Date.now(); stuurNaar(f, { ke: { v: b.ek, l: l } }); } }
		if (b.ke && typeof b.ke.v === "number" && Array.isArray(b.ke.l)) S.neem(f.pub, b.ke.v, b.ke.l.slice(0, 20)).then(function (ok) { if (ok) { f.ketenT = 0; vraagKeten(f); } meldAan(); });
	}
	// The Football Game: de Zaptor-rang (voetbal_rang.js). Hetzelfde als hierboven, met eigen namen. Geen oud los getal: alleen een echt bewijs.
	function schoonFv(e) { var V = window.zaptorVoetbal; return V && V.isClaim(e) ? e.slice() : null; }
	function mijnFv() { return window.zaptorVoetbal ? window.zaptorVoetbal.claim() : null; }
	// heeft een vriend een langere voetbalketting dan wij al nakeken? Vraag de schakels die we missen (vk); hij stuurt ze (kv)
	function vraagVoetbalKeten(f) {
		var V = window.zaptorVoetbal;
		if (!V || !f.fv || !f.pub || f.wisT) return;
		var v = V.nodig(f.pub, f.fv);
		if (v < 0 || Date.now() - (f.vkT || 0) < 4000) return;
		f.vkT = Date.now();
		stuurNaar(f, { vk: v });
	}
	function voetbalKetenBinnen(f, b) {
		var V = window.zaptorVoetbal;
		if (!V) return;
		if (typeof b.vk === "number" && Date.now() - (f.kvT || 0) > 800) { var l = V.stuk(b.vk); if (l.length) { f.kvT = Date.now(); stuurNaar(f, { kv: { v: b.vk, l: l } }); } }
		if (b.kv && typeof b.kv.v === "number" && Array.isArray(b.kv.l)) V.neem(f.pub, b.kv.v, b.kv.l.slice(0, 20)).then(function (ok) { if (ok) { f.vkT = 0; vraagVoetbalKeten(f); } meldAan(); });
	}
	function laadLijst() {
		var oud = {}, l = leesOpslag(LIJST);
		vrienden.forEach(function (f) { oud[f.code] = f; });
		vrienden = (Array.isArray(l) ? l : []).map(schoonVriend).filter(Boolean).slice(0, MAX).map(function (f) {
			var o = oud[f.code];
			if (o) { f.online = o.online; f.spel = o.spel; f.gehoord = o.gehoord; f.k0 = o.k0; f.topic = o.topic; f.k1 = f.pub === o.pub ? o.k1 : null; f.t = Math.max(f.t, o.t); f.klopT = o.klopT; f.volT = o.volT; f.volP = o.volP; f.oud = o.oud; }
			return f;
		});
	}
	function bewaarLijst() {
		return zetOpslag(LIJST, vrienden.map(function (f) { var o = { code: f.code, pub: f.pub, kenmerk: f.kenmerk, naam: f.naam, badges: f.badges, keer: f.keer, reeks: f.reeks, gezien: f.gezien, t: f.t }; if (f.wisT) o.wisT = f.wisT; if (f.elo) o.elo = f.elo; if (f.fv) o.fv = f.fv; return o; }));
	}
	function zoekVriend(c) { for (var i = 0; i < vrienden.length; i++) if (vrienden[i].code === c) return vrienden[i]; return null; }
	function isOnline(f) { return !f.wisT && Date.now() - f.online < WEG; }
	// de naam van een vriend zoals we ze TONEN: pas de echte naam als de eigenaar ze goedkeurde, anders "Speler #AB12C" (beheer.js)
	function zie(f) { return f.naam && BH && BH.zicht ? BH.zicht(f.naam, f.pub, f.kenmerk) : f.naam; }
	function echt() { return vrienden.filter(function (f) { return !f.wisT; }); }
	// de eigenaar verwijderde het account van een vriend (beheer.js): meteen weg uit de lijst. We verbergen het eerst 30 dagen
	// (wisT): maakt de eigenaar het binnen die tijd ongedaan, dan is de vriend er gewoon weer. Daarna is het echt weg.
	var wisBezig = false;
	function kijkWis() {
		if (!BH || !BH.isWis || wisBezig) return Promise.resolve();
		wisBezig = true;
		var anders = false;
		return Promise.all(vrienden.map(function (f) {
			return f.pub || f.kenmerk ? BH.isWis(f.pub || f.kenmerk).then(function (w) {
				if (w && !f.wisT) { f.wisT = Date.now(); f.online = 0; f.spel = ""; anders = true; }
				else if (!w && f.wisT) { f.wisT = 0; anders = true; }
			}) : null;
		})).then(function () {
			var nu = Date.now(), oud = vrienden.filter(function (f) { return f.wisT && nu - f.wisT > 30 * 86400000; });
			if (oud.length) { vrienden = vrienden.filter(function (f) { return oud.indexOf(f) < 0; }); anders = true; }
			wisBezig = false;
			if (anders) { bewaarLijst(); if (gestart) netten.forEach(abonneer); meldAan(); }
		}).catch(function () { wisBezig = false; });
	}
	function meldAan() { luister.forEach(function (f) { try { f(); } catch (e) {} }); toonStip(); }

	function sleutels(f) {   // buitenste sleutel en onderwerp (uit de twee codes), binnenste sleutel (ECDH)
		var twee = [ik.code, f.code].sort().join("|"), w = Promise.resolve();
		if (!f.k0) w = Promise.all([hash("zv0|" + twee), hash("zvt|" + twee)]).then(function (h) {
			f.topic = "zaptorgames/v2/vr/" + naar32(h[1], 24).toLowerCase();
			return aes(h[0]).then(function (k) { f.k0 = k; });
		});
		return w.then(function () {
			if (f.k1 || !f.pub) return;
			return crypto.subtle.importKey("raw", vanB64(f.pub), { name: "ECDH", namedCurve: "P-256" }, false, [])
				.then(function (p) { return crypto.subtle.deriveBits({ name: "ECDH", public: p }, ik.priv, 256); })
				.then(function (b) { return hash("zv1|" + twee, new Uint8Array(b)); }).then(aes).then(function (k) { f.k1 = k; });
		}).then(function () { return f; });
	}

	// ---------------------------------------------------------------- versturen en ontvangen
	function welkSpel() {
		// (Netlify maakt van speel.html ook /speel)
		var g = Z && /\/speel(\.html)?$/.test(location.pathname) ? Z.game(new URLSearchParams(location.search).get("game")) : null;
		return g ? g.id : "";
	}
	// naar welke servers: "alleen" die ene, anders de eerste SERVERS_UIT die open zijn (de volgorde is per pagina door elkaar
	// geschud, zo krijgt niet altijd dezelfde server alles). Uitnodigingen en antwoorden (extra) gaan naar alle open servers.
	function naarWelke(alleen, overal) { if (alleen) return [alleen]; var o = netten.filter(function (n) { return n.open; }); return overal ? o : o.slice(0, SERVERS_UIT); }
	function stuurNaar(f, extra, alleen) {
		var mij = ik, prof = P.lees();
		if (!mij || !prof) return Promise.resolve();
		delete prof.sinds;
		f.klopT = Date.now();
		return sleutels(f).then(function () {
			if (!f.k1) return "";
			laatsteT = Math.max(laatsteT + 1, Date.now());
			var c = P.cijfers(), b = { t: laatsteT, a: VERSIE, d: P.badges().map(function (x) { return x.nu >= x.doel ? 1 : 0; }), c: [c.totaal, c.dagen], s: welkSpel() }, e = mijnElo(), fv = mijnFv();
			// het volledige profiel alleen als het nodig is (zie bovenaan); een klein "ik ben er" is genoeg om online te tonen
			var pt = JSON.stringify([prof, e, fv]);
			if (extra || !f.volT || Date.now() - f.volT > VOL || f.volP !== pt) {
				b.n = prof; if (e) b.e = e; if (fv) b.fv = fv;
				f.volT = Date.now(); f.volP = pt;
			}
			if (extra) for (var k in extra) b[k] = extra[k];
			return sluitDicht(f.k1, b);
		}).then(function (b) { return sluitDicht(f.k0, { p: mij.pub64, b: b }); }).then(function (tekst) {
			var ev = window.zaptorNet.maak(f.topic, tekst);
			naarWelke(alleen, !!extra).forEach(function (n) { if (n.open) try { n.ws.send(ev); } catch (e) {} });
		}).catch(function () {});
	}
	function allen(extra, alleen) { echt().forEach(function (f) { stuurNaar(f, extra, alleen); }); }
	// de hartslag (om de 25 s kijken): wie aan de beurt is, krijgt een klein "ik ben er"
	var allenT = 0;
	function klop(dwing) {
		if (document.hidden) return;
		var nu = Date.now();
		if (dwing) { if (nu - allenT < 20000) return; allenT = nu; }
		echt().forEach(function (f) { if (dwing || nu - (f.klopT || 0) >= (f.oud ? KLOP_OUD : KLOP) - 3000) stuurNaar(f); });
	}
	function kreeg(topic, tekst) {
		var f = null;
		if (extra[topic]) { if (tekst.length < 90000) extra[topic](tekst); return; }
		vrienden.forEach(function (x) { if (x.topic === topic) f = x; });
		if (!f || !f.k0 || tekst.length > 40000) return;      // (groter dan vroeger: schakels van een schaakketting)
		maakOpen(f.k0, tekst).then(function (m) {
			if (!m || typeof m.p !== "string" || m.p === ik.pub64) return;
			var eerst = Promise.resolve();
			if (f.pub !== m.p) {   // eerste keer: hoort deze sleutel echt bij de code van mijn vriend?
				if (f.pub) return;
				var ruw = vanB64(m.p);
				eerst = ruw.length !== 65 ? Promise.reject() : wieIs(ruw).then(function (w) {
					if (w.code !== f.code) throw 0;
					f.pub = m.p; f.kenmerk = w.kenmerk; f.k1 = null;
					return sleutels(f).then(bewaarLijst);
				});
			}
			return eerst.then(function () { return BH ? Promise.all([BH.isBlok(f.pub), BH.isWis ? BH.isWis(f.pub) : false]) : [false, false]; }).then(function (x) {
				if (x[1]) { f.online = 0; if (!f.wisT) kijkWis(); return; }      // (verwijderd account)
				if (x[0]) { f.online = 0; return; }
				if (!m.b) { antwoord(f); return; }       // hij kent mijn sleutel nog niet
				return maakOpen(f.k1, m.b).then(function (b) { verwerk(f, b); });
			});
		}).catch(function () {});
	}
	function antwoord(f) {
		if (Date.now() - (f.antwoordT || 0) < 1500) return;
		f.antwoordT = Date.now();
		stuurNaar(f);
	}
	function verwerk(f, b) {
		if (!b || typeof b.t !== "number" || b.t <= f.t) return;   // oud of dubbel bericht
		f.t = b.t;
		if (b.w) { f.online = 0; f.spel = ""; bewaarLijst(); meldAan(); return; }
		var was = isOnline(f), v = schoonVriend({ code: f.code, naam: b.n, badges: b.d, keer: Array.isArray(b.c) ? b.c[0] : 0, reeks: Array.isArray(b.c) ? b.c[1] : 0 });
		// (een klein "ik ben er" heeft geen naam: dan blijft wat we al wisten)
		f.naam = v.naam || f.naam; if (Array.isArray(b.d)) f.badges = v.badges; if (Array.isArray(b.c)) { f.keer = v.keer; f.reeks = v.reeks; } f.elo = schoonElo(b.e) || f.elo; f.fv = schoonFv(b.fv) || f.fv;
		f.oud = b.a !== VERSIE && !(typeof b.a === "number" && b.a > VERSIE);      // (oude vrienden.js: die heeft om de 25 s iets nodig)
		if (b.vol) f.volT = 0;      // (hij vraagt mijn volledige profiel)
		if (!b.n && !f.naam && !b.vol && Date.now() - (f.volVraagT || 0) > 30000) { f.volVraagT = Date.now(); stuurNaar(f, { vol: 1 }); }
		f.spel = Z.game(b.s) ? b.s : "";
		f.online = Date.now();
		ketenBinnen(f, b);
		vraagKeten(f);
		voetbalKetenBinnen(f, b);
		vraagVoetbalKeten(f);
		if (!was || Date.now() - f.gezien > 60000) { f.gezien = Date.now(); bewaarLijst(); }
		if (!was || b.h || b.vol) antwoord(f);
		if (b.m && typeof b.m === "object" && /^[a-z0-9]{12}$/.test(b.m.id)) uitnodiging(f, b.m);
		meldAan();
	}

	// ---------------------------------------------------------------- doorgeefservers
	// door de eigenaar geblokkeerd, of online staat uit: dan geen verbinding met vrienden, groepen en klassen (beheer.js)
	function kijkBeheer() {
		if (!BH) return;
		kijkWis();
		BH.waarom().then(function (w) {
			if (!!w === dicht) return;
			dicht = !!w;
			if (dicht) { netten.forEach(function (n) { n.open = false; try { n.ws.close(); } catch (e) {} }); vrienden.forEach(function (f) { f.online = 0; }); meldAan(); }
			else if (gestart) netten.forEach(verbind); else start();
		});
	}
	function start() {
		if (gestart || dicht || !ik || !(vrienden.length || Object.keys(extra).length)) return;
		gestart = true;
		if (BH) { BH.ververs(false); setInterval(function () { if (!document.hidden) BH.ververs(false); }, 330000); setTimeout(BH.hier, 5000); setInterval(BH.hier, 60000); }
		var aan = function () {
			if (!window.zaptorNet || !window.zaptorNet.kan()) return;
			// (de volgorde door elkaar: zo gaat "ik ben er" niet bij iedereen naar dezelfde 2 servers)
			var rl = window.zaptorNet.relays.slice(); for (var i = rl.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), x = rl[i]; rl[i] = rl[j]; rl[j] = x; }
			rl.forEach(function (u) { var n = { url: u, ws: null, open: false, fout: 0, abo: "", subs: {}, oks: {} }; netten.push(n); verbind(n); });
			setInterval(function () { klop(false); meldAan(); }, KLOP_OUD);
		};
		if (window.zaptorNet) { aan(); return; }
		var s = document.createElement("script"); s.src = "online.js"; s.onload = aan; document.head.appendChild(s);
	}
	function verbind(n) {
		var w;
		if (dicht) return;
		try { w = new WebSocket(n.url); } catch (e) { return; }
		n.ws = w;
		w.onopen = function () { n.open = true; abonneer(n); };
		w.onclose = function () {
			n.open = false; n.fout++;
			// (wie nog op deze verbinding wachtte (beheer.js, toernooi.js...), krijgt meteen "niet gelukt" en probeert het zelf)
			Object.keys(n.subs).forEach(function (k) { var f = n.subs[k]; delete n.subs[k]; f(null); }); Object.keys(n.oks).forEach(function (k) { var f = n.oks[k]; delete n.oks[k]; f(null); });
			if (n.ws === w) setTimeout(function () { verbind(n); }, Math.min(60000, 2000 * Math.pow(2, n.fout)));
		};
		w.onmessage = function (e) {
			var d; try { d = JSON.parse(e.data); } catch (x) { return; }
			if (!Array.isArray(d)) return;
			if (d[0] === "OK" && n.oks[d[1]]) { var ok = n.oks[d[1]]; delete n.oks[d[1]]; ok(d[2] === true); return; }
			if (n.subs[d[1]]) { n.subs[d[1]](d); return; }      // (een vraag van beheer.js, toernooi.js... via relais)
			if (d[1] !== n.abo) return;
			if (d[0] === "EOSE") {      // h: ik kom net binnen, wie is er? (bij de eerste 2 servers die antwoorden)
				n.fout = 0;
				if (Date.now() - hRonde.t > 5000) hRonde = { t: Date.now(), n: 0 };
				if (!document.hidden && hRonde.n++ < SERVERS_UIT) allen({ h: 1 }, n);
				extraOp.forEach(function (g) { g(); });
			}
			else if (d[0] === "EVENT" && d[2] && Array.isArray(d[2].tags) && typeof d[2].content === "string") {
				var x = d[2].tags.filter(function (t) { return t && t[0] === "x"; })[0];
				if (x) kreeg(x[1], d[2].content);
			}
		};
	}
	var hRonde = { t: 0, n: 0 };
	// Voor beheer.js, toernooi.js en teller.js: een vraag of bericht over MIJN open verbinding met die server, in plaats van telkens
	// een nieuwe. null als we geen open verbinding hebben (dan maken ze zelf een). vraag: op(event) per event, klaar(true) bij EOSE,
	// false bij te lang wachten, null als de verbinding wegviel. zend: true/false van de server, null als het niet lukte.
	function relais(u) {
		var n = netten.filter(function (x) { return x.url === u && x.open && x.ws && x.ws.readyState === 1; })[0];
		if (!n) return null;
		return {
			vraag: function (filter, op, ms) {
				return new Promise(function (klaar) {
					var id = "q" + Math.random().toString(36).slice(2, 10), af = false;
					var stop = function (ok) { if (af) return; af = true; delete n.subs[id]; if (ok !== null) try { n.ws.send(JSON.stringify(["CLOSE", id])); } catch (e) {} klaar(ok); };
					n.subs[id] = function (d) { if (!d) stop(null); else if (d[0] === "EVENT") { try { op(d[2]); } catch (e) {} } else if (d[0] === "EOSE" || d[0] === "CLOSED") stop(d[0] === "EOSE"); };
					setTimeout(function () { stop(false); }, ms || 6000);
					try { n.ws.send(JSON.stringify(["REQ", id, filter])); } catch (e) { stop(null); }
				});
			},
			zend: function (ev, ms) {
				return new Promise(function (klaar) {
					var id = ""; try { id = JSON.parse(ev)[1].id; } catch (e) {}
					if (!id) { klaar(null); return; }
					var af = false, t = setTimeout(function () { if (!af) { af = true; delete n.oks[id]; klaar(null); } }, ms || 6000);
					n.oks[id] = function (ok) { if (af) return; af = true; clearTimeout(t); klaar(ok); };
					try { n.ws.send(ev); } catch (e) { delete n.oks[id]; af = true; clearTimeout(t); klaar(null); }
				});
			}
		};
	}
	function abonneer(n) {
		if (!n.open) return;
		Promise.all(vrienden.map(sleutels)).then(function () {
			if (!n.open) return;
			if (n.abo) n.ws.send(JSON.stringify(["CLOSE", n.abo]));
			n.abo = "v" + Math.random().toString(36).slice(2, 10);
			var xs = echt().map(function (f) { return f.topic; }).concat(Object.keys(extra));
			if (xs.length) n.ws.send(JSON.stringify(["REQ", n.abo, { kinds: [window.zaptorNet.soort], "#x": xs, limit: 0 }]));
		}).catch(function () {});
	}
	function herlaad() { laadLijst(); start(); if (gestart) netten.forEach(abonneer); meldAan(); }

	// ---------------------------------------------------------------- uitnodigen
	// ik stuur "u" tot de ander "ja" of "nee" zegt; op "ja" antwoord ik "ok" en gaan we allebei naar het spel
	function toeval(n) { var t = "", r = crypto.getRandomValues(new Uint8Array(n)); for (var i = 0; i < n; i++) t += "abcdefghijklmnopqrstuvwxyz012345"[r[i] & 31]; return t; }
	function nodigUit(code, spel) {
		var f = zoekVriend(code);
		if (!f || !isOnline(f) || !Z.game(spel)) return false;
		annuleer();
		uit = { f: f, m: { k: "u", id: toeval(12), spel: spel, kamer: toeval(16) }, tot: Date.now() + 60000 };
		var u = uit, stuur = function () {
			if (uit !== u) return;
			if (Date.now() > u.tot) { annuleer(); venster("Geen antwoord", P.naam(zie(f)) + " antwoordde niet. Probeer het later nog eens.", [["OK", null]]); return; }
			stuurNaar(f, { m: u.m }); u.timer = setTimeout(stuur, 3000);
		};
		stuur();
		venster("Uitnodiging verstuurd", "Wachten op " + P.naam(zie(f)) + " voor " + Z.game(spel).naam + "...", [["Annuleren", annuleer]]);
		return true;
	}
	function annuleer() {
		if (!uit) return;
		var u = uit; uit = null; clearTimeout(u.timer);
		stuurNaar(u.f, { m: { k: "stop", id: u.m.id } });
		venster();
	}
	function naarSpel(f, spel, kamer, rol) {
		try { localStorage.removeItem("zaptor_match"); } catch (e) {}      // (alleen clubs.js zet een toernooiwedstrijd klaar)
		zetOpslag(UITN, { spel: spel, kamer: kamer, rol: rol, naam: f.naam ? P.kort(zie(f)) : "VRIEND", t: Date.now() });
		location.href = Z.speelLink(Z.game(spel));
	}
	function uitnodiging(f, m) {
		if (m.k === "u") {
			if (inn && inn.m.id === m.id) { inn.gehoord = Date.now(); if (inn.nee) stuurNaar(f, { m: { k: "nee", id: m.id } }); return; }
			if (inn && !inn.nee && Date.now() - inn.gehoord < 10000) return;           // eerst de vorige beantwoorden
			if (!Z.game(m.spel) || !/^[a-z0-9]{16}$/.test(m.kamer)) return;
			var i = inn = { f: f, m: { id: m.id, spel: m.spel, kamer: m.kamer }, gehoord: Date.now(), nee: false, ja: false };
			venster(P.naam(zie(f)) + " nodigt je uit!", "Samen " + Z.game(m.spel).naam + " spelen?" + (welkSpel() ? " Je huidige spel stopt dan." : ""), [["Ja, spelen!", function () { zegJa(i); }], ["Nee, nu niet", function () { i.nee = true; stuurNaar(f, { m: { k: "nee", id: m.id } }); venster(); }]], P.avatar(f.naam));
			var kijk = setInterval(function () { if (inn !== i || i.nee || i.ja) clearInterval(kijk); else if (Date.now() - i.gehoord > 10000) { clearInterval(kijk); inn = null; venster(); } }, 1000);
		} else if (m.k === "stop" && inn && inn.m.id === m.id) { if (!inn.ja) { inn = null; venster(); } }
		else if (m.k === "nee" && uit && uit.m.id === m.id && uit.f === f) { clearTimeout(uit.timer); uit = null; venster("Nu niet", P.naam(zie(f)) + " kan nu niet meespelen.", [["OK", null]]); }
		else if (m.k === "ja" && uit && uit.m.id === m.id && uit.f === f) {
			var u = uit; uit = null; clearTimeout(u.timer);
			var ok = { m: { k: "ok", id: m.id } };
			stuurNaar(f, ok); setTimeout(function () { stuurNaar(f, ok); }, 350);
			setTimeout(function () { naarSpel(f, u.m.spel, u.m.kamer, "host"); }, 900);
		} else if (m.k === "ok" && inn && inn.ja && inn.m.id === m.id && inn.f === f) inn.ok = true;
	}
	function zegJa(i) {
		if (uit) { clearTimeout(uit.timer); uit = null; }
		i.ja = true;
		venster("Even verbinden...", "Het spel start zo.", []);
		var n = 0, t = setInterval(function () {
			if (i.ok || n >= 8) { clearInterval(t); naarSpel(i.f, i.m.spel, i.m.kamer, "gast"); return; }
			if (n++ % 2 === 0) stuurNaar(i.f, { m: { k: "ja", id: i.m.id } });
		}, 500);
		stuurNaar(i.f, { m: { k: "ja", id: i.m.id } });
	}

	// ---------------------------------------------------------------- venstertje en het groene bolletje
	var stijl = document.createElement("style");
	// stijl "Strak" (zelfde kleuren als zaptor.css)
	stijl.textContent = ".zv{position:fixed;right:16px;bottom:16px;z-index:1200;width:min(360px,calc(100vw - 32px));background:#151925;color:#fff;border:1px solid #2c3448;border-left:3px solid #3d8bff;border-radius:8px;padding:16px;box-shadow:0 16px 40px rgba(0,0,0,.55);font-family:'Segoe UI',system-ui,-apple-system,Roboto,sans-serif;font-weight:400;line-height:1.45;text-align:left;display:grid;grid-template-columns:auto 1fr;gap:4px 12px;max-height:calc(100dvh - 32px);overflow-y:auto;overscroll-behavior:contain}" +
		".zv[hidden]{display:none}.zv .zv-foto{grid-row:1/3;width:48px;height:48px;border-radius:6px;overflow:hidden}.zv .zv-foto:empty{display:none}.zv .zv-foto svg{display:block;width:100%;height:100%}.zv b{font-size:15px;font-weight:700;overflow-wrap:anywhere;grid-column:2}.zv p{margin:0;font-size:14px;color:#aab2c5;grid-column:2}" +
		".zv .zv-knoppen{grid-column:1/-1;display:flex;gap:8px;margin-top:10px}.zv .zv-knoppen:empty{display:none}.zv button{flex:1;min-height:40px;cursor:pointer;border:1px solid #2c3448;border-radius:6px;padding:0 12px;font:inherit;font-weight:600;font-size:14px;color:#cfd5e2;background:transparent}.zv button:hover{background:rgba(255,255,255,.05);color:#fff}.zv button:first-child{background:#3d8bff;border-color:#3d8bff;color:#fff}.zv button:first-child:hover{background:#5c9dff}.zv button:focus-visible{outline:2px solid #3d8bff;outline-offset:2px}" +
		".zp-knop{position:relative}.zp-stip{position:absolute;right:-5px;top:-6px;min-width:18px;height:18px;border-radius:9px;background:#34c46e;color:#05170c;font-size:11px;font-weight:700;line-height:18px;text-align:center;padding:0 4px}";
	document.head.appendChild(stijl);
	var vak = null;
	function venster(titel, tekst, knoppen, foto) {
		if (!vak) { vak = document.createElement("div"); vak.className = "zv"; vak.setAttribute("role", "alertdialog"); vak.setAttribute("aria-live", "assertive"); vak.innerHTML = '<div class="zv-foto"></div><b></b><p></p><div class="zv-knoppen"></div>'; document.body.appendChild(vak); }
		vak.hidden = !titel;
		if (!titel) return;
		vak.setAttribute("aria-label", titel);
		vak.querySelector(".zv-foto").innerHTML = foto || "";
		vak.querySelector("b").textContent = titel;
		vak.querySelector("p").textContent = tekst;
		var k = vak.querySelector(".zv-knoppen"); k.innerHTML = "";
		(knoppen || []).forEach(function (x) {
			var b = document.createElement("button"); b.type = "button"; b.textContent = x[0];
			b.addEventListener("click", function () { if (x[1]) x[1](); else venster(); }); k.appendChild(b);
		});
	}
	function toonStip() {
		var k = document.querySelector(".zp-knop"), n = vrienden.filter(isOnline).length;
		if (!k) return;
		var s = k.querySelector(".zp-stip");
		if (!n) { if (s) s.remove(); return; }
		if (!s) { s = document.createElement("span"); s.className = "zp-stip"; k.appendChild(s); }
		s.textContent = n; s.title = n === 1 ? "1 vriend online" : n + " vrienden online";
	}

	// ---------------------------------------------------------------- voor de profielpagina
	function clubsLaden() {      // groepen, klassen en zoeken op naam (alleen wie een profiel heeft)
		if (!ik || document.querySelector("script[data-clubs]")) return;
		var s = document.createElement("script"); s.src = "clubs.js"; s.setAttribute("data-clubs", ""); document.head.appendChild(s);
	}
	function opstarten() {
		if (!kan) return Promise.resolve(null);
		return zorgIk().then(function (x) { if (x && !leesOpslag(IK)) x = null; /* intussen gewist: niet terugzetten */ ik = x; if (!BH || !x) return x; BH.mij(x.pub64, x.kenmerk); return BH.waarom().then(function (w) { dicht = !!w; return x; }); }).then(function (x) { laadLijst(); kijkWis(); start(); meldAan(); if (window.ZAPTOR_CLUBS) window.ZAPTOR_CLUBS.start(); else clubsLaden(); return x; }).catch(function () { ik = null; return null; });
	}
	window.ZAPTOR_VRIENDEN = {
		kan: kan, max: MAX,
		ik: function () { return ik ? { code: netjes(ik.code), kenmerk: ik.kenmerk } : null; },
		opnieuw: function () { klaar = opstarten(); if (window.zaptorSchaak) window.zaptorSchaak.opnieuw(); if (window.zaptorVoetbal) window.zaptorVoetbal.opnieuw(); return klaar; },   // na het maken of terugzetten van een profiel
		mijnElo: mijnElo,   // Ziggy Schaak: het korte bewijs (zie schoonElo) of null
		mijnFv: mijnFv,     // The Football Game: het korte bewijs van de Zaptor-rang (zie schoonFv) of null
		// Ziggy Schaak-ranglijst: rijen { naam, pub, elo: bewijs, ik } -> { naam, ik, r, n } (nagerekend) of { naam, ik, niet: true }
		// ("niet bevestigd", nooit een getal). Zonder wie nog niet schaakte, geblokkeerd of verwijderd is. Hoogste eerst.
		eloRang: function (rijen) {
			var S = window.zaptorSchaak;
			if (!S) return Promise.resolve([]);
			return Promise.all(rijen.map(function (r) {
				if (!r) return null;
				var s = r.ik ? S.mijn() : S.stand(r.pub, schoonElo(r.elo));
				if (!s) return null;
				return (r.ik ? Promise.resolve(false) : S.geweerd(r.pub)).then(function (weg) {
					if (weg) return null;
					if (s.niet) return { naam: r.naam, ik: !!r.ik, niet: true };
					return S.zonderGeweerd(s).then(function (z) { return z ? { naam: r.naam, ik: !!r.ik, r: z.r, n: z.n } : null; });
				});
			})).then(function (l) { return l.filter(Boolean).sort(function (a, b) { return ((a.niet ? 1 : 0) - (b.niet ? 1 : 0)) || ((b.r || 0) - (a.r || 0)) || ((b.n || 0) - (a.n || 0)); }); });
		},
		// The Football Game: Zaptor-rang, net als eloRang. Rijen { naam, pub, fv: bewijs, ik } -> { naam, ik, r, n, div } (nagerekend)
		// of { naam, ik, niet: true } ("niet bevestigd", nooit een getal). Zonder wie nog niet speelde, geblokkeerd of verwijderd is.
		voetbalRang: function (rijen) {
			var V = window.zaptorVoetbal;
			if (!V) return Promise.resolve([]);
			return Promise.all(rijen.map(function (r) {
				if (!r) return null;
				var s = r.ik ? V.mijn() : V.stand(r.pub, schoonFv(r.fv));
				if (!s) return null;
				return (r.ik ? Promise.resolve(false) : V.geweerd(r.pub)).then(function (weg) {
					if (weg) return null;
					if (s.niet) return { naam: r.naam, ik: !!r.ik, niet: true };
					return V.zonderGeweerd(s).then(function (z) { return z ? { naam: r.naam, ik: !!r.ik, r: z.r, n: z.n, div: z.div } : null; });
				});
			})).then(function (l) { return l.filter(Boolean).sort(function (a, b) { return ((a.niet ? 1 : 0) - (b.niet ? 1 : 0)) || ((b.r || 0) - (a.r || 0)) || ((b.n || 0) - (a.n || 0)); }); });
		},
		lijst: function () { return echt().map(function (f) { return { code: f.code, pub: f.pub, naam: zie(f), kenmerk: f.kenmerk, badges: f.badges, keer: f.keer, reeks: f.reeks, gezien: f.gezien, bevestigd: !!f.naam, online: isOnline(f), spel: f.spel, elo: f.elo, fv: f.fv }; }); },
		// "" = gelukt, anders de reden
		voegToe: function (tekst) {
			var c = leesCode(tekst);
			if (!ik) return "Maak eerst je profiel.";
			if (!c) return "Die code klopt niet. Kijk ze nog eens na.";
			if (c === ik.code) return "Dat is je eigen code!";
			if (zoekVriend(c)) return "Die vriend staat al in je lijst.";
			if (vrienden.length >= MAX) return "Je hebt al " + MAX + " vrienden.";
			vrienden.push(schoonVriend({ code: c }));
			if (!bewaarLijst()) { vrienden.pop(); return "Je browser laat ons niets bewaren (privévenster?)."; }
			herlaad();
			return "";
		},
		verwijder: function (c) {
			var f = zoekVriend(c);
			if (!f) return;
			if (f.k1 && gestart) stuurNaar(f, { w: 1 });
			vrienden = vrienden.filter(function (x) { return x !== f; });
			bewaarLijst(); herlaad();
		},
		nodigUit: nodigUit,
		op: function (f) { luister.push(f); },
		stip: toonStip,
		// voor clubs.js: kanalen op dezelfde doorgeefservers, en dezelfde hulpjes
		net: {
			ik: function () { return ik; }, jwk: function () { return leesOpslag(IK); }, lees: leesOpslag, zet: zetOpslag, b64: b64, vanB64: vanB64, hash: hash, naar32: naar32, wieIs: wieIs, aes: aes, dicht: sluitDicht, open: maakOpen,
			relais: relais,      // (gedeelde verbindingen, zie relais())
			toeval: toeval, venster: venster, naarSpel: naarSpel, spel: welkSpel, t32: T32, netjes: netjes, leesCode: leesCode, vriend: function (c) { return !!zoekVriend(c); }, isBezig: function () { return !!(uit || (inn && !inn.nee && Date.now() - inn.gehoord < 10000)); },
			kanalen: function (nieuw, op) {
				extra = nieuw; extraOp = [op];
				start();
				clearTimeout(extraTik); extraTik = setTimeout(function () { if (gestart) netten.forEach(abonneer); }, 60);
			},
			stuur: function (topic, tekst) {
				var ev = null, n = 0;
				netten.forEach(function (x) { if (x.open && x.abo) { ev = ev || window.zaptorNet.maak(topic, tekst); try { x.ws.send(ev); n++; } catch (e) {} } });
				return n;
			}
		},
		// alles om je profiel op een ander toestel te zetten (met je geheime sleutel!)
		bundel: function () { return { p: P.lees(), ik: leesOpslag(IK), v: echt().map(function (f) { return f.code; }), c: (leesOpslag("zaptor_clubs") || []).filter(function (c) { return !c.weg; }).map(function (c) { return Object.assign({}, c, { k: {}, st: [], oud: [] }); }), zs: leesOpslag("zaptor_schaak_keten") }; },
		zetBundel: function (b) {
			if (!b || !b.ik || !b.ik.d || !Array.isArray(b.v)) return Promise.reject();
			var w = { x: String(b.ik.x), y: String(b.ik.y), d: String(b.ik.d) };
			return laadIk(w).then(function () {
				if (!P.bewaar(b.p)) throw 0;
				zetOpslag(IK, w); vrienden = [];
				zetOpslag(LIJST, b.v.slice(0, MAX).map(function (c) { return { code: c }; }));
				zetOpslag("zaptor_clubs", Array.isArray(b.c) ? b.c : []);
				// je Ziggy Schaak-ketting gaat mee (die wordt op het nieuwe toestel opnieuw helemaal nagekeken)
				if (b.zs && Array.isArray(b.zs.l)) { zetOpslag("zaptor_schaak_keten", b.zs); try { localStorage.removeItem("zaptor_schaak_mijn"); } catch (e) {} }
			});
		},
		wis: function () { if (BH) BH.weg(); if (window.ZAPTOR_CLUBS) window.ZAPTOR_CLUBS.wis(); try { [IK, LIJST, UITN].forEach(function (k) { localStorage.removeItem(k); }); } catch (e) {} vrienden.forEach(function (f) { if (f.k1 && gestart) stuurNaar(f, { w: 1 }); }); vrienden = []; ik = null; meldAan(); }
	};
	window.addEventListener("storage", function (e) {
		if (e.key === LIJST) herlaad();
		// in een ander tabblad werd het profiel gewist (bv. door de eigenaar, zie beheer.js): hier ook niets meer bewaren of sturen
		if (e.key === IK && e.newValue === null && ik) { if (window.ZAPTOR_CLUBS) try { window.ZAPTOR_CLUBS.wis(); } catch (x) {} vrienden = []; ik = null; meldAan(); }
	});
	document.addEventListener("visibilitychange", function () { if (gestart && !document.hidden) klop(true); });      // (terug op de pagina: meteen "ik ben er", hoogstens om de 20 s)
	if (BH) BH.op(kijkBeheer);
	if (BH && BH.opNaam) BH.opNaam(meldAan);      // (een naam is net goedgekeurd: opnieuw tonen)
	// Ziggy Schaak: de punten-ketting (schaak_elo.js). Verandert mijn bewijs (bv. na een partij), dan meteen naar mijn vrienden
	var vorigBewijs = "";
	function schaakKlaar() {
		window.zaptorSchaak.op(function () {
			var c = JSON.stringify(mijnElo());
			if (c !== vorigBewijs) { var was = vorigBewijs; vorigBewijs = c; if (was && gestart) allen(); }
			meldAan();
		});
		vorigBewijs = JSON.stringify(mijnElo());
	}
	if (window.zaptorSchaak) schaakKlaar();
	else if (kan) { var zs = document.createElement("script"); zs.src = "schaak_elo.js"; zs.onload = schaakKlaar; document.head.appendChild(zs); }
	// The Football Game: de Zaptor-rang (voetbal_rang.js). Verandert mijn bewijs (bv. na een match), dan meteen naar mijn vrienden
	var vorigFv = "";
	function voetbalKlaar() {
		window.zaptorVoetbal.op(function () {
			var c = JSON.stringify(mijnFv());
			if (c !== vorigFv) { var was = vorigFv; vorigFv = c; if (was && gestart) allen(); }
			meldAan();
		});
		vorigFv = JSON.stringify(mijnFv());
	}
	if (window.zaptorVoetbal) voetbalKlaar();
	else if (kan) { var zv = document.createElement("script"); zv.src = "voetbal_rang.js"; zv.onload = voetbalKlaar; document.head.appendChild(zv); }
	klaar = opstarten();
})();
