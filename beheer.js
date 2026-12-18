/* Zaptor Games: de kant van de SITE voor het programma "Zaptor Beheer" op de computer van de eigenaar.
   - De eigenaar maakt één lijst: codes, waarschuwingen, blokkeringen, antwoorden. Die lijst is ONDERTEKEND (ECDSA P-256).
     De geheime sleutel zit in de veiligheidschip van die ene computer. Deze site kent alleen de publieke sleutel
     (beheer_sleutel.js) en negeert elke lijst waarvan de handtekening niet klopt of die ouder is dan wat we al hadden.
   - In de lijst staan geen namen en geen leesbare codes: alleen afdrukken (SHA-256). Wat een code geeft, kan je pas lezen
     als je de code zelf hebt.
   - WIE iemand is, is altijd de volledige publieke sleutel van zijn profiel (het kenmerk #AB12C is alleen om te tonen: dat kan
     je namaken). Blokkeren en verwijderen staan als afdruk van die sleutel in de lijst. Waarschuwingen, weggehaalde namen en
     cadeaus kan alleen de speler zelf vinden en lezen: daarvoor gebruiken we een geheim dat alleen zijn toestel en de computer
     van de eigenaar kennen (ECDH tussen zijn sleutel en de postsleutel van de eigenaar). Een cadeau is bovendien versleuteld
     met een wegwerpsleutel van de eigenaar naar de sleutel van de speler (ECDH P-256 + AES-GCM).
   - NAMEN: elke naam (uit de woorden of zelf getypt) is voor anderen pas zichtbaar als de eigenaar ze goedkeurde. In de lijst
     staat per goedgekeurde naam een korte afdruk van (sleutel + naam). Tot dan zien anderen "Speler #AB12C".
   - We halen de lijst pas op als dat nodig is: je vult een code in, je wacht op antwoord, of je speelt online / hebt vrienden.
   - Aanvragen en meldingen zijn versleuteld: alleen de computer van de eigenaar kan ze openen. Ze verdwijnen na 14 dagen.
   - Spelerslijst (om namen en groepen na te kijken): wie een profiel maakt, meldt zich versleuteld aan bij de eigenaar. Speel je
     alleen offline: enkel je verzonnen naam, kenmerk en kleur, hoogstens een keer per dag. Doe je iets online: ook welke game en
     hoeveel je speelde. De leider van een groep of klas stuurt het ondertekende clubblad mee (naam, leden), zo kan de eigenaar
     nakijken dat hij echt de leider is. NOOIT de sleutel van de club of de stickers. Wie geen profiel heeft, meldt zich nooit.
   - Account verwijderd (lijst "wis"): op het toestel van die speler gaat het profiel weg (niet de munten en skins), en elke
     andere browser laat dat account weg. Er is geen server: het gebeurt pas als een browser de nieuwe lijst heeft. */
(function () {
	"use strict";
	const K = window.ZAPTOR_BEHEERSLEUTEL;
	if (window.ZAPTOR_BEHEER) return;
	const SOORT = 30078, NAAM = "zaptor-beheer", OPSLAG = "zaptor_beheer", IKKEN = "zaptor_ikken", CODES = "zaptor_codes", CADEAU = "zaptor_cadeau", NAAMNEE = "zaptor_naam_nee", BEWIJS = "zaptor_ltdbewijs";
	const T32 = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ", DAG = 86400000;
	const RELAYS = ["wss://relay.primal.net", "wss://relay.ditto.pub", "wss://nostr.data.haus"];
	// de teksten staan hier vast: in de openbare lijst staat alleen een nummer
	const LETOP = ["Je naam is niet leuk voor anderen. Kies een andere naam in je profiel.", "Wees vriendelijk tegen andere spelers.", "Doe je niet voor als iemand anders.", "Dit is je laatste waarschuwing. Gebeurt het nog eens, dan kan je niet meer online spelen."];
	// (vanaf 10: vriendelijke berichten)
	const LIEF = { 10: "Goed bezig! Leuk dat je meespeelt.", 11: "Bedankt voor je melding. We hebben ernaar gekeken.", 12: "Je bent een fijne speler voor anderen. Doe zo verder!" };
	const REDEN = ["Lelijke naam", "Pest of valt lastig", "Doet zich voor als iemand anders", "Iets anders"];
	const kan = !!(K && K.t && K.e && K.n && window.crypto && crypto.subtle && window.TextEncoder && window.WebSocket);
	const enc = new TextEncoder(), dec = new TextDecoder(), basis = document.currentScript ? document.currentScript.src.replace(/[^/]*$/, "") : "";
	let lijst = leeg(), geteld = 0, bezig = null, luister = [], mijnKen = "", geladen = null;
	const blokMap = new Map(), clubMap = new Map(), wisMap = new Map(), nokC = new Map(), nokBezig = new Set(), naamLuister = [];

	function leeg() { return { v: 0, codes: [], blok: [], club: [], let: [], antw: [], cad: [], naam: [], cnaam: [], ltd: [], ev: [], deel: [], wis: [], nok: "", cok: "", uit: 0, gr: 0, bericht: null }; }
	function isPub(p) { return typeof p === "string" && p.length === 88 && /^B[A-P][A-Za-z0-9+/]{85}=$/.test(p); }
	function isKen(k) { return typeof k === "string" && /^[2-9A-HJ-NP-Z]{5}$/.test(k); }
	function plak(t, b) { const a = enc.encode(t), u = new Uint8Array(a.length + b.length); u.set(a); u.set(b, a.length); return u; }
	function leesO(k, d) { try { const o = JSON.parse(localStorage.getItem(k)); return o === null ? d : o; } catch (e) { return d; } }
	function zetO(k, w) { try { localStorage.setItem(k, JSON.stringify(w)); return true; } catch (e) { return false; } }
	function b64(u) { let t = ""; u = new Uint8Array(u); for (let i = 0; i < u.length; i++) t += String.fromCharCode(u[i]); return btoa(t); }
	function van(t) { const b = atob(t), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
	function hash(t) { return crypto.subtle.digest("SHA-256", typeof t === "string" ? enc.encode(t) : t).then(function (h) { return new Uint8Array(h); }); }
	async function afdruk(t) { return b64((await hash(t)).slice(0, 16)); }
	function toeval(n) { return b64(crypto.getRandomValues(new Uint8Array(n))).replace(/[^A-Za-z0-9]/g, "a"); }
	async function ontsluit(sleutelTekst, x) {
		const k = await crypto.subtle.importKey("raw", await hash(sleutelTekst), "AES-CBC", false, ["decrypt"]);
		return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: "AES-CBC", iv: van(x.i) }, k, van(x.c))));
	}

	// ---------------------------------------------------------------- de lijst
	async function echt(r) {      // klopt de handtekening van de eigenaar? Anders null
		if (!r || typeof r.j !== "string" || typeof r.g !== "string" || r.j.length > 60000) return null;
		try {
			const k = await crypto.subtle.importKey("raw", van(K.t), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
			if (!await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, k, van(r.g), enc.encode("zaptor-beheer|" + r.j))) return null;
			const o = JSON.parse(r.j), l = leeg();
			if (!o || typeof o.v !== "number") return null;
			for (const n in l) if (Array.isArray(l[n]) ? Array.isArray(o[n]) : o[n] !== undefined) l[n] = o[n];
			return l;
		} catch (e) { return null; }
	}
	async function neem(r, vast) {
		const l = await echt(r);
		if (!l || l.v <= lijst.v) return false;
		lijst = l; blokMap.clear(); clubMap.clear(); wisMap.clear(); nokC.clear(); cokC.clear();
		if (!vast) zetO(OPSLAG, { j: r.j, g: r.g });
		meldNaam(); zetEvenement();
		return true;
	}

	// ---------------------------------------------------------------- evenementen (kerst, ...)
	// In de ondertekende lijst staat "ev": de evenementen die lopen of gepland zijn. Hier zetten we in localStorage "zaptor_evenement"
	// het evenement dat NU loopt (bij meerdere: het eerst gestarte), of halen we de sleutel weg. De games lezen dat met
	// scripts/evenement.gd, de site met evenement.js. Er gaat niets over de speler naar buiten.
	const EVS = "zaptor_evenement", EV_THEMAS = ["kerst"], EV_GAMES = ["voetbal", "race", "zombiewoud", "rit", "springen", "schaak", "loper", "kasteel", "ruimte"];
	let evTik = null;
	const evLuister = [];
	function evGoed(x) {
		return !!x && typeof x === "object" && typeof x.id === "string" && /^[a-z0-9_]{1,40}$/.test(x.id) && EV_THEMAS.indexOf(x.thema) >= 0 && typeof x.naam === "string" && x.naam.length <= 40 &&
			typeof x.van === "number" && typeof x.tot === "number" && x.tot > x.van && (x.games === undefined || Array.isArray(x.games));
	}
	function evNu() {      // het evenement dat nu loopt volgens de lijst (of null), en wanneer er iets verandert
		const n = Date.now(); let nu = null, volgend = Infinity;
		if (kan && lijst.v) for (const x of lijst.ev) {
			if (!evGoed(x)) continue;
			if (x.van <= n && n < x.tot) { if (!nu || x.van < nu.van) nu = x; volgend = Math.min(volgend, x.tot); }
			else if (x.van > n) volgend = Math.min(volgend, x.van);
		}
		return { nu: nu && { id: nu.id, thema: nu.thema, naam: nu.naam, van: nu.van, tot: nu.tot, games: (nu.games || []).filter(function (g) { return EV_GAMES.indexOf(g) >= 0; }), opdr: nu.opdr === true }, volgend: volgend };
	}
	function zetEvenement() {
		const e = evNu();
		try {
			const t = e.nu ? JSON.stringify(e.nu) : null;
			if (localStorage.getItem(EVS) !== t) { if (t) localStorage.setItem(EVS, t); else localStorage.removeItem(EVS); }
		} catch (x) {}
		clearTimeout(evTik);
		if (e.volgend < Infinity) evTik = setTimeout(zetEvenement, Math.min(Math.max(1000, e.volgend - Date.now() + 500), 3600000));
		evLuister.forEach(function (f) { try { f(e.nu); } catch (x) {} });
		return e.nu;
	}
	// meteen (zonder te wachten op de handtekening): een bewaard evenement dat voorbij is of nog niet begon, gaat weg
	try { const o = JSON.parse(localStorage.getItem(EVS)); if (o !== null && !(evGoed(o) && o.van <= Date.now() && Date.now() < o.tot)) localStorage.removeItem(EVS); } catch (e) { try { localStorage.removeItem(EVS); } catch (x) {} }
	function laad() {
		if (!geladen) geladen = kan ? neem(leesO(OPSLAG, null), true).then(function () { return K.basis ? neem(K.basis, true) : false; }).catch(function () {}) : Promise.resolve();
		return geladen;
	}
	// Zijn er heel veel codes, cadeaus, namen, blokkeringen... dan zitten ze in losse stukken. De ondertekende lijst bevat de afdruk
	// van elk stuk; de eerste 2 tekens van een afdruk zeggen in welk stuk ze staat. (Een oude beheer.js kent in de stukken alleen
	// codes, cad en nok: daarom zet Zaptor Beheer het nieuwste van de rest ook nog bovenaan in de lijst. Wij kijken in allebei.)
	const T64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/", delen = {}, deelBezig = {}, LIJSTEN = ["codes", "cad", "naam", "cnaam", "blok", "wis", "club", "let", "antw"];
	// de rijen van soort s waar afdruk h kan staan: bovenaan in de lijst + het stuk van h
	async function rijen(s, h) {
		await laad();
		const top = Array.isArray(lijst[s]) ? lijst[s] : [];
		if (!lijst.deel.length || typeof h !== "string" || h.length < 2) return top;
		const d = await haalDeel(h);
		return d && d !== lijst && Array.isArray(d[s]) && d[s].length ? top.concat(d[s]) : top;
	}
	async function tagIn(s, t) {      // staat het stukje t (12 tekens) in "nok" of "cok"?
		await laad();
		if (heeftTag(lijst[s], t)) return true;
		if (!lijst.deel.length) return false;
		const d = await haalDeel(t); return !!d && d !== lijst && heeftTag(d[s], t);
	}
	function haalDeel(h) {      // het stuk waar iets met afdruk h in kan zitten, of null als het niet lukt
		const n = lijst.deel.length; if (!n) return Promise.resolve(lijst);
		const id = lijst.deel[(T64.indexOf(h[0]) * 64 + T64.indexOf(h[1])) % n];
		if (delen[id]) return Promise.resolve(delen[id]);
		if (!deelBezig[id]) deelBezig[id] = haalDeelNu(id).then(function (o) { delete deelBezig[id]; return o; }, function () { delete deelBezig[id]; return null; });      // (een keer tegelijk)
		return deelBezig[id];
	}
	async function haalDeelNu(id) {
		const keur = async function (t) {
			if (typeof t !== "string" || t.length > 100000 || Array.from((await hash(t)).slice(0, 16)).map(function (x) { return ("0" + x.toString(16)).slice(-2); }).join("") !== id) return null;
			try { const o = JSON.parse(t); if (!o || typeof o !== "object") return null; if (typeof o.nok !== "string") o.nok = ""; if (typeof o.cok !== "string") o.cok = ""; LIJSTEN.forEach(function (s) { if (!Array.isArray(o[s])) o[s] = []; }); return o; } catch (e) { return null; }
		};
		const bew = leesO(OPSLAG + "_deel", {}); let o = await keur(bew[id]);
		if (!o) {
			// (eerst bij 1 server, de andere pas als dat niet lukt)
			let t = "";
			for (const groep of eenEnDeRest()) {
				t = await new Promise(function (klaar) {
					let nog = groep.length;
					groep.forEach(function (u) { vraagOp(u, "zb-" + id, true).then(async function (l) { for (const x of l || []) if (await keur(x)) klaar(x); if (!--nog) klaar(""); }); });
				});
				if (t) break;
			}
			o = await keur(t); if (!o) return null;
			// (we houden er een paar bij: namen van vrienden en groepsleden kunnen in verschillende stukken staan. Hoogstens 24 stukken
			//  en ~1 MB: de nieuwste blijven)
			const oud = Object.keys(bew).filter(function (k) { return lijst.deel.indexOf(k) >= 0 && k !== id; }), l = {}; let maat = t.length;
			const hou = []; for (let i = oud.length - 1; i >= 0 && hou.length < 23; i--) { if (maat + bew[oud[i]].length > 1000000) break; maat += bew[oud[i]].length; hou.unshift(oud[i]); }
			hou.forEach(function (k) { l[k] = bew[k]; }); l[id] = t;
			if (!zetO(OPSLAG + "_deel", l)) { const k = {}; k[id] = t; zetO(OPSLAG + "_deel", k); }      // (vol: dan alleen dit stuk)
		}
		return delen[id] = o;
	}
	// eerst 1 willekeurige server, dan (als dat niet lukt) de andere samen
	function eenEnDeRest() { const i = Math.floor(Math.random() * RELAYS.length); return [[RELAYS[i]], RELAYS.filter(function (x, j) { return j !== i; })]; }
	// Staat vrienden.js al verbonden met die server? Dan gebruiken we diezelfde verbinding (geen extra verbindingen per pagina).
	// Anders een eigen verbinding die meteen weer dicht gaat. Ook voor toernooi.js en teller.js (ZAPTOR_BEHEER.relais).
	function gedeeld(u) { const V = window.ZAPTOR_VRIENDEN; try { return V && V.net && V.net.relais ? V.net.relais(u) : null; } catch (e) { return null; } }
	function relaisVraag(u, filter, max, ms) {      // [events] of null
		max = max || 50; ms = ms || 4500;
		const eigen = function () {
			return new Promise(function (klaar) {
				let w, uit = [], af = false;
				const stop = function (ok) { if (af) return; af = true; try { w.close(); } catch (e) {} klaar(ok ? uit : null); };
				try { w = new WebSocket(u); } catch (e) { klaar(null); return; }
				setTimeout(function () { stop(uit.length > 0); }, ms);
				w.onopen = function () { w.send(JSON.stringify(["REQ", "b", filter])); };
				w.onerror = function () { stop(false); };
				w.onmessage = function (e) {
					let d; try { d = JSON.parse(e.data); } catch (x) { return; }
					if (d[0] === "EVENT" && d[2] && typeof d[2].content === "string") { if (uit.length < max) uit.push(d[2]); }
					else if (d[0] === "EOSE" || d[0] === "CLOSED") stop(d[0] === "EOSE");
				};
			});
		};
		const g = gedeeld(u);
		if (!g) return eigen();
		const uit = [];
		return g.vraag(filter, function (e) { if (e && typeof e.content === "string" && uit.length < max) uit.push(e); }, ms).then(function (ok) { return ok || uit.length ? uit : eigen(); });
	}
	function relaisZend(u, ev, ms) {      // true als de server het bewaarde
		const eigen = function () {
			return new Promise(function (klaar) {
				let q; const tm = setTimeout(function () { try { q.close(); } catch (e) {} klaar(false); }, ms || 6000);
				try { q = new WebSocket(u); } catch (e) { clearTimeout(tm); klaar(false); return; }
				q.onopen = function () { q.send(ev); };
				q.onerror = function () { clearTimeout(tm); klaar(false); };
				q.onmessage = function (e) { let d; try { d = JSON.parse(e.data); } catch (x) { return; } if (d[0] === "OK") { clearTimeout(tm); try { q.close(); } catch (x) {} klaar(d[2] === true); } };
			});
		};
		const g = gedeeld(u);
		return g ? g.zend(ev, ms || 6000).then(function (ok) { return ok === null ? eigen() : ok; }) : eigen();
	}
	function vraagOp(u, naam, rauw) {
		return relaisVraag(u, { kinds: [SOORT], authors: [K.n], "#d": [naam || NAAM], limit: 1 }, 3, 4500).then(function (l) {
			if (!l) return null;
			const beste = []; l.forEach(function (e) { try { beste.push(rauw ? e.content : JSON.parse(e.content)); } catch (x) {} });
			return beste;
		});
	}
	// de nieuwste lijst ophalen (hoogstens om de 5 minuten, behalve als het moet). Geeft true als er een server antwoordde
	function ververs(dwing) {
		if (!kan) return Promise.resolve(false);
		if (bezig) return bezig;
		const t = leesO(OPSLAG + "_t", 0);
		if (!dwing && Date.now() - t < 300000 && t <= Date.now()) return laad().then(function () { return true; });
		// (eerst bij 1 willekeurige server; lukt dat niet of heeft die niets, dan bij de andere)
		const bij = function (u) { return vraagOp(u).then(async function (l) { if (!l || !l.length) return false; for (const r of l) await neem(r); return true; }); };
		bezig = laad().then(async function () { const g = eenEnDeRest(); if (await bij(g[0][0])) return [true]; return Promise.all(g[1].map(bij)); })
			.then(async function (a) {
				bezig = null;
				const ok = a.some(Boolean);
				if (ok) zetO(OPSLAG + "_t", Date.now());
				await toepassen();
				return ok;
			}).catch(function () { bezig = null; return false; });
		return bezig;
	}

	// ---------------------------------------------------------------- blokkeren
	function nog(x) { return Array.isArray(x) && (!x[1] || x[1] > Date.now()); }
	// de afdrukken waaronder iemand in de lijst kan staan: de volledige sleutel ("zb-bp|" voor blokkeren, "zb-wp|" voor verwijderen),
	// en alleen voor OUDE regels van voor deze versie nog het kenmerk ("zb-blok|", "zb-wis|"). Zaptor Beheer zet geen nieuwe regels
	// meer op een kenmerk zodra het de sleutel van die speler kent.
	async function afdrukken(soort, id) {
		const nieuw = { blok: "bp", wis: "wp" }[soort], l = [];
		if (isPub(id)) { l.push(await afdruk("zb-" + nieuw + "|" + id)); l.push(await afdruk("zb-" + soort + "|" + await kenVan(id))); }
		else if (isKen(id)) l.push(await afdruk("zb-" + soort + "|" + id));
		return l;
	}
	// (rij wordt niet meer gebruikt: we zoeken bovenaan in de lijst EN in het stuk van elke afdruk, zie rijen)
	async function zoek(map, soort, id) {
		if (!map.has(id)) {
			const h = soort === "club" ? [await afdruk("zb-club|" + id)] : await afdrukken(soort, id);
			let gevonden = null;
			for (const a of h) {
				const r = (await rijen(soort, a)).find(function (x) { return (soort === "wis" ? Array.isArray(x) : nog(x)) && x[0] === a; });
				if (r) { gevonden = r; break; }
			}
			if (map.size > 3000) map.clear();
			map.set(id, gevonden);
		}
		return map.get(id);
	}
	// id = de publieke sleutel van iemand (of, voor heel oude dingen, een kenmerk)
	function isBlok(id) { return id && kan ? laad().then(function () { return zoek(blokMap, "blok", id); }).then(Boolean) : Promise.resolve(false); }
	function isClubBlok(id) { return laad().then(function () { return zoek(clubMap, "club", id); }).then(Boolean); }
	// alle sleutels (en van vroeger: kenmerken) die deze browser ooit had: wie een nieuw profiel maakt, blijft geblokkeerd
	function ikken() { const l = leesO(IKKEN, []); return (Array.isArray(l) ? l : []).filter(function (x) { return isKen(x) || isPub(x); }); }
	function mij(pub, ken) {
		if (!kan || !isPub(pub)) return;
		mijnKen = ken || "";
		const l = ikken();
		if (l.indexOf(pub) < 0) { l.push(pub); zetO(IKKEN, l.filter(isKen).slice(-8).concat(l.filter(isPub).slice(-8))); }
		setTimeout(function () { hier(true); }, 7000);
		// wie een profiel heeft, kijkt af en toe of de eigenaar het account verwijderde (hoogstens om de 5 minuten, zie ververs)
		setTimeout(function () { if (!document.hidden) ververs(false); }, 3000);
	}
	async function waarom() {      // "" = je mag online, anders de uitleg
		if (!kan) return "";
		await laad();
		if (lijst.uit) return "online spelen staat even uit, probeer later";
		for (const k of ikken()) { const b = await zoek(blokMap, "blok", k); if (b) return b[1] ? "je mag tot " + new Date(b[1]).toLocaleDateString("nl-BE") + " niet online spelen" : "je mag niet meer online spelen"; }
		return "";
	}
	// voor online.js: eerst kijken met wat we al weten, en hoogstens 1,5 s wachten op iets nieuws
	function magOnline() {
		return Promise.race([ververs(false), new Promise(function (r) { setTimeout(r, 1500); })]).then(waarom).catch(function () { return ""; });
	}

	// ---------------------------------------------------------------- account verwijderd door de eigenaar
	// In de lijst staat alleen de afdruk van "zb-wp|" + sleutel. Elke browser laat zo'n account weg uit vrienden, groepen,
	// klassen, zoeken en ruilen (vrienden.js, clubs.js, ruilen.js). Op het toestel van die speler zelf wissen we het profiel.
	function isWis(id) {
		if (!id || !kan) return Promise.resolve(false);
		return laad().then(function () { return lijst.wis.length || lijst.deel.length ? zoek(wisMap, "wis", id).then(Boolean) : false; });
	}
	// het kenmerk bij een sleutel (zelfde berekening als vrienden.js): alleen om te TONEN
	function url64(t) { t = t.replace(/-/g, "+").replace(/_/g, "/"); while (t.length % 4) t += "="; return van(t); }
	function naar32(u, n) { let bits = 0, w = 0, t = "", i = 0; while (t.length < n) { if (bits < 5) { w = (w << 8 | u[i++]) & 0xffff; bits += 8; } bits -= 5; t += T32[w >> bits & 31]; } return t; }
	const kenC = new Map();
	async function kenVan(pub) {
		if (!kenC.has(pub)) { if (kenC.size > 2000) kenC.clear(); kenC.set(pub, naar32(await hash(plak("zaptor-naam|", van(pub))), 5)); }
		return kenC.get(pub);
	}
	// het profiel dat NU in deze browser staat (zonder te wachten op vrienden.js): sleutel, kenmerk en de geheime sleutel (ECDH)
	let zelfC = null, zelfId = "";
	async function zelf() {
		const j = leesO("zaptor_ik", null);
		if (!j || typeof j.x !== "string" || typeof j.y !== "string" || typeof j.d !== "string") return null;
		if (zelfC && zelfId === j.x + j.y + j.d) return zelfC;
		try {
			const pub = new Uint8Array(65); pub[0] = 4; pub.set(url64(j.x), 1); pub.set(url64(j.y), 33);
			const priv = await crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", x: j.x, y: j.y, d: j.d, ext: true }, { name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
			const z = { pub: b64(pub), priv: priv, T: "" }; z.ken = await kenVan(z.pub);
			zelfC = z; zelfId = j.x + j.y + j.d; return z;
		} catch (e) { return null; }
	}
	async function huidigKen() { const z = await zelf(); return z ? z.ken : ""; }
	// Een geheim dat alleen dit toestel en de computer van de eigenaar kennen (ECDH tussen mijn sleutel en de postsleutel van de
	// eigenaar). Waarschuwingen, weggehaalde namen en cadeaus staan in de openbare lijst onder een afdruk daarvan: niemand anders
	// kan zien voor wie ze zijn, ook niet wie mijn sleutel of kenmerk kent.
	async function geheim(z) {
		if (!z.T) {
			const baas = await crypto.subtle.importKey("raw", van(K.e), { name: "ECDH", namedCurve: "P-256" }, false, []);
			z.T = b64(await hash(plak("zbt1|", new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: baas }, z.priv, 256)))));
		}
		return z.T;
	}
	// een cadeau van de eigenaar: versleuteld met een wegwerpsleutel (x.p) naar MIJN sleutel (ECDH P-256 + AES-GCM)
	async function openCadeau(z, x) {
		if (!x || typeof x.p !== "string" || typeof x.i !== "string" || typeof x.c !== "string" || x.c.length > 20000) return null;
		const los = await crypto.subtle.importKey("raw", van(x.p), { name: "ECDH", namedCurve: "P-256" }, false, []);
		const s = await hash(plak("zbc1|", new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: los }, z.priv, 256))));
		const k = await crypto.subtle.importKey("raw", s, "AES-GCM", false, ["decrypt"]);
		return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv: van(x.i) }, k, van(x.c))));
	}
	// Alleen het profiel dat nu in deze browser staat telt, niet de oudere kenmerken uit ikken(): op een gedeelde computer
	// (thuis, op school) kan dat profiel van iemand anders zijn. Een blokkering geldt wel voor alle kenmerken (zie waarom()).
	// Munten, skins en wat je in de games haalde blijven: alleen het online account (profiel, sleutel, vrienden, groepen, ruilen) gaat weg.
	const WISMELD = "zaptor_gewist";
	let wisBezig = false;
	async function wisMij() {      // true = net gewist
		if (wisBezig || !kan) return false;
		wisBezig = true;
		try {
			const z = await zelf();
			if (!z || !await isWis(z.pub)) return false;
			const V = window.ZAPTOR_VRIENDEN, P = window.ZAPTOR_PROFIEL;
			try { if (V && V.wis) V.wis(); } catch (e) {}      // (vrienden, groepen, klassen, ruilen, en uit de lijst van de eigenaar)
			["zaptor_ik", "zaptor_vrienden", "zaptor_uitnodiging", "zaptor_clubs", "zaptor_post", "zaptor_week", "zaptor_ruil", "zaptor_hier", "zaptor_match"].forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
			if (P) P.wis(); else try { localStorage.removeItem("zaptor_profiel"); } catch (e) {}
			mijnKen = "";
			zetO(WISMELD, { id: "wis" + Date.now().toString(36), t: Date.now() });      // (de melding komt 1 keer, ook als je nu in een game zit)
			return true;
		} catch (e) { return false; } finally { wisBezig = false; }
	}

	// ---------------------------------------------------------------- waarschuwingen, antwoorden, bericht
	function mijnCodes() { const c = leesO(CODES, {}); return { op: c.op || {}, vraag: Array.isArray(c.vraag) ? c.vraag : [], gezien: Array.isArray(c.gezien) ? c.gezien : [] }; }
	async function toepassen() {
		await wisMij();      // (eerst: daarna is er geen profiel meer om iets mee te doen)
		const c = mijnCodes(), nieuw = [], nCad = [], z = await zelf(), T = z ? await geheim(z).catch(function () { return ""; }) : "";
		if (T) {
			const h = await afdruk("zb-let|" + T);
			(await rijen("let", h)).forEach(function (x) { const t = Array.isArray(x) && x[0] === h ? LETOP[x[1]] || LIEF[x[1]] : ""; if (t && c.gezien.indexOf(x[2]) < 0) nieuw.push({ id: x[2], titel: (LIEF[x[1]] ? "Bericht" : "Waarschuwing") + " van Zaptor Games", tekst: t }); });
			// een cadeau van de eigenaar, speciaal voor jou (alleen dit toestel kan het openen, zie openCadeau)
			const hc = await afdruk("zb-cad|" + T), stuk = await haalDeel(hc);
			for (const x of stuk ? stuk.cad : []) if (x && x.h === hc) {
				let a; try { a = await openCadeau(z, x); } catch (e) { continue; }
				if (!a || typeof a.id !== "string" || a.p !== z.pub || c.vraag.some(function (v) { return v.id === a.id; }) || c.gezien.indexOf(a.id) >= 0) continue;
				if (Array.isArray(a.g)) for (const g of a.g.slice(0, 20)) await neemGrant(g, z.pub, a.id);      // exclusieve dingen (Limited): meteen bij jou
				c.vraag.push({ id: a.id, geh: "", t: Date.now(), s: String(a.s), m: Number(a.m) || 0, f: String(a.f || ""), st: 1, code: String(a.code || "").slice(0, 24), cad: 1 });
				nCad.push(a.id);
			}
		}
		if (nCad.length) nieuw.push({ id: nCad[0], ids: nCad, titel: nCad.length > 1 ? "🎁 Je kreeg " + nCad.length + " cadeaus!" : "🎁 Je kreeg een cadeau!", tekst: "Van de maker van Zaptor Games.", link: "code.html" });
		// de eigenaar keurde je naam af: zelf getypt? Dan krijg je weer een naam uit onze woorden. Altijd: kies een andere naam
		const P = window.ZAPTOR_PROFIEL, prof = P && P.lees();
		if (prof && T) {
			const naam = P.echt(prof), hn = await afdruk("zb-naam|" + T + "|" + naam.toLowerCase());
			if ((await rijen("naam", hn)).some(function (x) { return x === hn; })) {
				const nee = leesO(NAAMNEE, []); zetO(NAAMNEE, (Array.isArray(nee) ? nee : []).filter(function (x) { return x !== naam; }).concat([naam]).slice(-20));
				if (prof.eigen !== undefined) { delete prof.eigen; P.bewaar(prof); }
				try { localStorage.removeItem("zaptor_naamT"); } catch (e) {}      // (meteen een andere naam kiezen mag)
				nieuw.push({ id: "n" + hn, titel: "Kies een andere naam", tekst: "De naam " + naam + " kan niet op Zaptor Games. Geen zorgen: kies gewoon een andere naam in je profiel. Tot dan zien anderen alleen Speler #" + z.ken + ".", link: "profiel.html" });
				meldNaam();
			}
		}
		const gw = leesO(WISMELD, null);
		if (gw && typeof gw.id === "string" && c.gezien.indexOf(gw.id) < 0) nieuw.unshift({ id: gw.id, titel: "Je profiel is verwijderd", tekst: "Je profiel is verwijderd door Zaptor Games, omdat het niet volgens de regels was. Je kan een nieuw profiel maken met een nette naam.", link: "profiel.html" });
		const bl = await waarom();
		if (bl && !lijst.uit && c.gezien.indexOf("blok" + bl) < 0) nieuw.push({ id: "blok" + bl, titel: "Online spelen kan niet", tekst: "Zaptor Games heeft je geblokkeerd: " + bl + ". Alleen spelen kan nog altijd." });
		for (const v of c.vraag) if (!v.st && v.geh) {
			const h = await afdruk("zb-antw|" + v.geh), x = (await rijen("antw", h)).find(function (y) { return y && y.h === h; });
			if (!x) continue;
			try { const a = await ontsluit("zb-ak|" + v.geh, x); v.st = a.st === 1 ? 1 : 2; v.code = a.st === 1 ? String(a.code).slice(0, 24) : ""; } catch (e) { continue; }
			nieuw.push({ id: "a" + v.id, titel: v.st === 1 ? "Je aanvraag is goedgekeurd!" : "Je aanvraag is deze keer niet goedgekeurd", tekst: v.st === 1 ? "Er staat een code voor je klaar." : "Misschien lukt het een andere keer.", link: v.st === 1 ? "code.html" : "" });
		}
		if (lijst.bericht && typeof lijst.bericht.t === "string" && c.gezien.indexOf(lijst.bericht.id) < 0) nieuw.push({ id: lijst.bericht.id, titel: "Nieuws van Zaptor Games", tekst: lijst.bericht.t.slice(0, 160) });
		const gez = mijnCodes().gezien;
		zetO(CODES, { op: mijnCodes().op, vraag: c.vraag, gezien: gez });
		luister.forEach(function (f) { try { f(bl); } catch (e) {} });
		toon(nieuw);
	}
	function toon(rij) {
		const V = window.ZAPTOR_VRIENDEN;
		if (!rij.length || !V || !V.net || V.net.isBezig() || /\/(spel|voetbal|race|springen|loper|ruimte|kasteel|rit|schaak)\//.test(location.pathname)) return;
		const x = rij.shift(), weg = function () { const c = mijnCodes(); c.gezien = c.gezien.concat(x.ids || [x.id]).slice(-500); zetO(CODES, c); V.net.venster(); setTimeout(function () { toon(rij); }, 250); };
		V.net.venster(x.titel, x.tekst, x.link && !/\/code(\.html)?$/.test(location.pathname) ? [["Bekijken", function () { weg(); location.href = x.link; }], ["Later", weg]] : [["Begrepen", weg]]);
	}

	// ---------------------------------------------------------------- een code invullen
	function leesCode(t) {
		let c = String(t).toUpperCase().replace(/[^0-9A-Z]/g, "");
		if (c.length === 15 && c.slice(0, 3) === "ZAP") c = c.slice(3);
		if (c.length !== 12) return "";
		for (let i = 0; i < 12; i++) if (T32.indexOf(c[i]) < 0) return "";
		return c;
	}
	// er is geen limiet op wat de eigenaar geeft; dit is enkel het grootste getal dat netjes op het scherm van de games past
	const TOP = 999999999;
	function getal(n) { return String(n).replace(/\B(?=(\d{3})+$)/g, "."); }
	function figs(g, t) { return String(t || "").split(",").filter(function (f, i, a) { return Object.prototype.hasOwnProperty.call(g.fig, f) && a.indexOf(f) === i; }); }
	function wat(s, m, f) {      // "500 munten en Raket"
		const g = (window.ZAPTOR_CADEAUS || {})[s]; if (!g) return "";
		const l = m ? [getal(m) + " " + g.munt] : [], n = figs(g, f).map(function (x) { return g.fig[x]; });
		return l.concat(n.length > 4 ? n.slice(0, 3).concat(["nog " + (n.length - 3) + " extra's"]) : n).join(", ").replace(/, ([^,]*)$/, " en $1");
	}
	let fout = [];
	async function gebruik(tekst) {      // { fout } of { tekst, spel }
		const c = leesCode(tekst), G = window.ZAPTOR_CADEAUS || {};
		if (!kan) return { fout: "Codes werken niet in deze browser." };
		if (!c) return { fout: "Die code klopt niet. Een code ziet er zo uit: ZAP-ABCD-EFGH-JKLM" };
		fout = fout.filter(function (t) { return Date.now() - t < 60000; });
		if (fout.length >= 5) return { fout: "Te veel foute codes. Wacht even een minuutje." };
		const h = await afdruk("zc-h|" + c), mc = mijnCodes();
		if (mc.op[h]) return { fout: "Die code heb je al gebruikt." };
		const net = await ververs(true), stuk = await haalDeel(h), x = stuk && stuk.codes.find(function (y) { return y && y.h === h; });
		// een code van de pagina Limited Editions mag je ook hier invullen
		if (!x) { const hl = await afdruk("zl-h|" + c), q = lijst.ltd.find(function (y) { return y && y.h === hl; }); if (q) return pakLtd(q.id, tekst); }
		if (!x) { if (net && stuk) fout.push(Date.now()); return { fout: net && stuk ? "Die code bestaat niet of is niet meer geldig." : "We konden de code niet nakijken. Is er internet? Probeer het zo nog eens." }; }
		let a; try { a = await ontsluit("zc-k|" + c, x); } catch (e) { return { fout: "Die code klopt niet." }; }
		const g = G[a.s];
		if (!g) return { fout: "Dit cadeau kent de site nog niet. Vernieuw de pagina." };
		if (a.tot && Date.now() > a.tot) return { fout: "Die code is niet meer geldig." };
		// alleen voor jou? Dan kijken we naar de sleutel van het profiel in DEZE browser (niet naar iets dat je zelf kan aanpassen)
		if (a.p || a.ken) { const z = await zelf(); if (!z || (a.p ? a.p !== z.pub : a.ken !== z.ken)) return { fout: "Deze code is voor iemand anders gemaakt." }; }
		const m = Math.max(0, Math.min(TOP, Math.floor(Number(a.m) || 0))), f = figs(g, a.f);
		if (!m && !f.length) return { fout: "Er zit niets in deze code." };
		const post = leesO(CADEAU, []), nu = mijnCodes();
		if (nu.op[h]) return { fout: "Die code heb je al gebruikt." };
		nu.op[h] = Date.now();
		if (!zetO(CADEAU, (Array.isArray(post) ? post : []).concat((f.length ? f : [""]).map(function (x, i) { return { id: h, s: a.s, m: i ? 0 : m, f: x }; }))) || !zetO(CODES, nu)) return { fout: "Je browser laat ons niets bewaren (privévenster?)." };
		return { spel: a.s, tekst: wat(a.s, m, a.f) + " voor " + g.naam };
	}

	// ---------------------------------------------------------------- Limited Editions: exclusieve dingen en speciale games, even te krijgen
	// De eigenaar kiest alles in Zaptor Beheer: wat, van wanneer tot wanneer, en met of zonder code. Altijd gratis.
	let klokVerschil = 0, klokT = 0;
	// de tijd van de server van de site: de klok van je toestel verzetten helpt dus niet
	async function zetKlok() {
		if (Date.now() - klokT < 600000 && Date.now() >= klokT && klokT) return;
		try { const v = Date.now(), r = await fetch(basis + "robots.txt", { method: "HEAD", cache: "no-store" }), d = Date.parse(r.headers.get("date") || ""); if (d) { klokVerschil = d + 500 - (v + Date.now()) / 2; klokT = Date.now(); } } catch (e) {}
	}
	function nu() { return Date.now() + klokVerschil; }
	function leesLtd(x) {
		const g = x && typeof x === "object" && (window.ZAPTOR_CADEAUS || {})[x.s];
		if (!g || typeof x.id !== "string" || !/^[a-z0-9]{6,20}$/.test(x.id)) return null;
		const alles = Object.assign({}, g.fig, g.ltd), heeft = function (o, k) { return typeof k === "string" && Object.prototype.hasOwnProperty.call(o, k); };
		const o = { id: x.id, s: x.s, spel: g.naam, m: Math.max(0, Math.min(TOP, Math.floor(Number(x.m) || 0))), f: heeft(alles, x.f) ? x.f : "", x: heeft(g.modi, x.x) ? x.x : "", van: Number(x.a) || 0, tot: Number(x.e) || 0, code: !!x.h, h: x.h || "", titel: String(x.n || "").slice(0, 40), tekst: String(x.t || "").slice(0, 140), eerder: x.b === 1 };
		if (!o.m && !o.f && !o.x) return null;
		const wat = []; if (o.x) wat.push("Speciale game: " + g.modi[o.x]); if (o.f) wat.push(alles[o.f]); if (o.m) wat.push(getal(o.m) + " " + g.munt);
		o.wat = wat.join(" + "); if (!o.titel) o.titel = o.x ? g.modi[o.x] : o.f ? alles[o.f] : o.wat;
		o.beeld = o.x || (o.f && g.ltd[o.f]) ? "beelden/ltd/" + o.s + "_" + (o.x || o.f) + ".jpg" : "";
		o.heb = !!mijnCodes().op["ltd-" + o.id]; if (o.heb) inAlbum(o, true);
		return o;
	}
	// wat staat er nu op de pagina? { ok: kregen we contact, lijst }
	async function limited(dwing) {
		if (!kan) return { ok: false, lijst: [] };
		const a = await Promise.all([ververs(dwing || Date.now() - leesO(OPSLAG + "_t", 0) > 20000), zetKlok()]), n = nu();
		return { ok: a[0], lijst: lijst.ltd.map(leesLtd).filter(function (o) { return o && (!o.tot || o.tot > n) && (o.van <= n || o.eerder); }).sort(function (p, q) { return (p.van > n) - (q.van > n) || (p.van > n ? p.van - q.van : (p.tot || 9e15) - (q.tot || 9e15)); }) };
	}
	// het verzamelalbum op limited.html: welke exclusieve dingen heb je? (enkel op dit toestel; 0 = had je, maar geruild, zie ruilen.js)
	function album() { const a = leesO("zaptor_album", {}); return a && typeof a === "object" && !Array.isArray(a) ? a : {}; }
	function inAlbum(o, zacht) { if (!o.f || !window.ZAPTOR_CADEAUS[o.s].ltd[o.f]) return; const a = album(), k = o.s + ":" + o.f; if (zacht ? a[k] === undefined : !a[k]) { a[k] = Date.now(); zetO("zaptor_album", a); } }
	async function pakLtd(id, tekst) {      // { fout } of { tekst, spel } of { speel, modus, tot }
		if (!kan) return { fout: "Dit werkt niet in deze browser." };
		await Promise.all([ververs(true), zetKlok()]);
		const o = lijst.ltd.map(leesLtd).find(function (x) { return x && x.id === id; }), g = o && window.ZAPTOR_CADEAUS[o.s];
		if (!o || (o.tot && nu() >= o.tot)) return { fout: "Oei, deze limited edition is voorbij." };
		if (nu() < o.van) return { fout: "Nog even geduld: dit begint pas later." };
		let mc = mijnCodes();
		if (mc.op["ltd-" + id] && !o.x) return { fout: "Deze limited edition heb je al." };
		if (o.code && !mc.op["ltd-" + id]) {
			const c = leesCode(tekst || "");
			if (!c) return { fout: "Vul de code in. Een code ziet er zo uit: ZAP-ABCD-EFGH-JKLM" };
			fout = fout.filter(function (t) { return Date.now() - t < 60000; });
			if (fout.length >= 5) return { fout: "Te veel foute codes. Wacht even een minuutje." };
			if (await afdruk("zl-h|" + c) !== o.h) { fout.push(Date.now()); return { fout: "Die code klopt niet voor deze limited edition." }; }
		}
		mc = mijnCodes();
		if (!mc.op["ltd-" + id]) {
			if (o.m || o.f) { const post = leesO(CADEAU, []); if (!zetO(CADEAU, (Array.isArray(post) ? post : []).concat([{ id: "ltd-" + id, s: o.s, m: o.m, f: o.f }]))) return { fout: "Je browser laat ons niets bewaren (privévenster?)." }; }
			mc.op["ltd-" + id] = Date.now();
			if (!zetO(CODES, mc)) return { fout: "Je browser laat ons niets bewaren (privévenster?)." };
		}
		inAlbum(o);
		if (o.x) return { speel: o.s, modus: o.x, tot: o.tot ? o.tot - klokVerschil : 0, tekst: o.wat + " voor " + g.naam };
		return { spel: o.s, tekst: o.wat + " voor " + g.naam };
	}

	// ---------------------------------------------------------------- Limited Editions met een bewijs (om te mogen ruilen)
	// De eigenaar kan een exclusief ding rechtstreeks aan een speler geven. Dan zit er een bewijs bij, ondertekend door de eigenaar:
	// "dit ding hoort bij deze sleutel". Alleen zo'n ding kan je ruilen: ruilen.js zet er bij elke ruil een schakel bij, ondertekend
	// door wie het weggeeft. Wat je op limited.html pakte, hou je gewoon, maar ruilen kan niet (dat kan niemand nakijken).
	let cadeausP = null;
	function cadeausLaden() {
		if (window.ZAPTOR_CADEAUS) return Promise.resolve();
		if (!cadeausP) cadeausP = new Promise(function (klaar) { const s = document.createElement("script"); s.src = basis + "cadeaus.js"; s.onload = s.onerror = klaar; document.head.appendChild(s); });
		return cadeausP;
	}
	async function echtGrant(r) {      // het ondertekende bewijs van de eigenaar, of null
		if (!kan || !r || typeof r.j !== "string" || typeof r.g !== "string" || r.j.length > 600) return null;
		try {
			await cadeausLaden();
			const k = await crypto.subtle.importKey("raw", van(K.t), { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);
			if (!await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, k, van(r.g), enc.encode("zaptor-ltd|" + r.j))) return null;
			const o = JSON.parse(r.j), g = (window.ZAPTOR_CADEAUS || {})[o.s];
			if (!o || o.k !== "ltd" || typeof o.id !== "string" || !/^[a-z0-9]{6,24}$/.test(o.id) || !isPub(o.p) || !g || typeof o.f !== "string" || !Object.prototype.hasOwnProperty.call(g.ltd, o.f)) return null;
			return o;
		} catch (e) { return null; }
	}
	function bewijzen() { const b = leesO(BEWIJS, {}); return b && typeof b === "object" && !Array.isArray(b) ? b : {}; }
	async function neemGrant(r, pub, waar) {
		const o = await echtGrant(r);
		if (!o || o.p !== pub) return false;
		const b = bewijzen(); b[o.s + ":" + o.f] = { g: { j: r.j, g: r.g }, l: [] }; zetO(BEWIJS, b);
		const post = leesO(CADEAU, []);
		zetO(CADEAU, (Array.isArray(post) ? post : []).concat([{ id: "ltdg-" + waar, s: o.s, m: 0, f: o.f }]));
		inAlbum({ s: o.s, f: o.f });
		return true;
	}

	// ---------------------------------------------------------------- namen: pas zichtbaar als de eigenaar ze goedkeurde
	// In de lijst staat per goedgekeurde naam 12 tekens: het begin van SHA-256("zb-nok|" + sleutel + "|" + naam). Dat kan je enkel
	// nakijken als je de sleutel EN de naam al kent, en het hoort bij precies die ene sleutel (een kopie van iemands naam en kenmerk
	// met een andere sleutel is dus niet goedgekeurd).
	function nokTag(pub, naam) { return hash("zb-nok|" + pub + "|" + naam).then(function (h) { return b64(h.slice(0, 9)); }); }
	function heeftTag(s, t) { if (typeof s !== "string") return false; for (let i = 0; i + 12 <= s.length; i += 12) if (s.substr(i, 12) === t) return true; return false; }
	async function naamOk(pub, naam) {
		if (!kan || !isPub(pub) || typeof naam !== "string" || !naam) return false;
		await laad();
		const k = pub + "|" + naam;
		if (nokC.has(k)) return nokC.get(k);
		const t = await nokTag(pub, naam);
		let ok = heeftTag(lijst.nok, t);
		if (!ok && lijst.deel.length) { const d = await haalDeel(t); ok = !!d && heeftTag(d.nok, t); }
		if (nokC.size > 3000) nokC.clear();
		nokC.set(k, ok);
		return ok;
	}
	let naamT = null;
	function meldNaam() { if (naamT) return; naamT = setTimeout(function () { naamT = null; naamLuister.forEach(function (f) { try { f(); } catch (e) {} }); }, 60); }
	// het profiel van iemand anders om te TONEN: met de echte naam als die goedgekeurd is, anders "Speler #AB12C".
	// (meteen, zonder wachten: is het nakijken klaar en is de naam goed, dan horen de pagina's het via opNaam)
	function zicht(prof, pub, ken) {
		const P = window.ZAPTOR_PROFIEL;
		if (!prof || typeof prof !== "object" || !P) return prof;
		const naam = P.echt(prof), k = pub + "|" + naam;
		if (nokC.get(k) === true) return prof;
		if (!nokC.has(k) && !nokBezig.has(k) && isPub(pub)) { nokBezig.add(k); naamOk(pub, naam).then(function (ok) { nokBezig.delete(k); if (ok) meldNaam(); }, function () { nokBezig.delete(k); }); }
		return Object.assign({}, prof, { anoniem: "Speler #" + (isKen(ken) ? ken : "?????") });
	}
	// voor de profielpagina: "ok", "wacht" (nog niet nagekeken), "nee" (afgekeurd) of "" (geen profiel)
	async function naamStand() {
		const P = window.ZAPTOR_PROFIEL, prof = P && P.lees(), z = await zelf();
		if (!prof || !z || !kan) return "";
		const naam = P.echt(prof), nee = leesO(NAAMNEE, []);
		if (Array.isArray(nee) && nee.indexOf(naam) >= 0) return "nee";
		return await naamOk(z.pub, naam) ? "ok" : "wacht";
	}

	// ---------------------------------------------------------------- namen van groepen en klassen: ook pas zichtbaar na een ja
	// Net als bij spelersnamen: in de lijst ("cok") staat per goedgekeurde naam 12 tekens van SHA-256("zb-cok|" + id + "|" + naam
	// in kleine letters). Zo hoort de goedkeuring bij precies die groep en precies die naam. Tot dan zien anderen "Groep #ABCD".
	function cokTag(id, naam) { return hash("zb-cok|" + id + "|" + String(naam).toLowerCase()).then(function (h) { return b64(h.slice(0, 9)); }); }
	const cokC = new Map(), cokBezig = new Set();
	async function isClubNaamWeg(id, naam) {
		await laad();
		if (!lijst.cnaam.length && !lijst.deel.length) return false;
		const h = await afdruk("zb-cnaam|" + id + "|" + String(naam).toLowerCase());
		return (await rijen("cnaam", h)).indexOf(h) >= 0;
	}
	async function clubNaamOk(id, naam) {
		if (!kan || typeof id !== "string" || typeof naam !== "string" || !naam) return false;
		const k = id + "|" + naam;
		if (cokC.has(k)) return cokC.get(k);
		const ok = await tagIn("cok", await cokTag(id, naam)) && !await isClubNaamWeg(id, naam);
		if (cokC.size > 2000) cokC.clear();
		cokC.set(k, ok);
		return ok;
	}
	// meteen (zonder wachten): true als de naam al goedgekeurd is. Anders false, en we kijken het na (lukt het, dan hoor je het via opNaam)
	function clubZicht(id, naam) {
		const k = id + "|" + naam;
		if (cokC.has(k)) return cokC.get(k);
		if (kan && !cokBezig.has(k) && typeof id === "string" && typeof naam === "string" && naam) { cokBezig.add(k); clubNaamOk(id, naam).then(function (ok) { cokBezig.delete(k); if (ok) meldNaam(); }, function () { cokBezig.delete(k); }); }
		return false;
	}

	// ---------------------------------------------------------------- een klein bewijs van werk bij elk bericht naar de eigenaar
	// (~65000 keer rekenen, een fractie van een seconde): wie de eigenaar met duizenden nepberichten wil overspoelen, moet dat
	// duizenden keren doen. Zaptor Beheer kijkt het na met 1 keer rekenen.
	const KS = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
		0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
		0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
		0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
	function sha256(b) {      // (gewone SHA-256, zonder te wachten; alleen voor korte stukjes)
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
	const WERK = 16;
	// zwaar: 20 bits (~1 miljoen keer rekenen, een paar seconden) voor een bericht ZONDER naam (Fout of idee): dat kan iedereen
	// sturen met een wegwerpsleutel, dus moet het duurder zijn (Zaptor Beheer geeft die berichten een eigen, klein plafond)
	async function werk(c, zwaar) {
		const d = Array.from(await hash(c)).map(function (x) { return ("0" + x.toString(16)).slice(-2); }).join("");
		for (let w = 0; ; w++) {
			const u = sha256(enc.encode("zpow|" + d + "|" + w));
			if (u[0] === 0 && u[1] === 0 && (!zwaar || (u[2] & 0xf0) === 0)) return String(w);      // (de eerste 16 of 20 bits zijn 0)
			if (w % 20000 === 19999) await new Promise(function (r) { setTimeout(r, 0); });
		}
	}

	// ---------------------------------------------------------------- aanvragen en melden (versleuteld, alleen voor de eigenaar)
	function metNet() {
		return new Promise(function (ja, nee) {
			if (window.zaptorNet) { ja(); return; }
			const s = document.createElement("script"); s.src = basis + "online.js"; s.onload = ja; s.onerror = nee; document.head.appendChild(s);
		}).then(function () { if (!window.zaptorNet || !window.zaptorNet.kan()) throw 0; });
	}
	async function pakIn(o, zonderNaam) {      // zonderNaam: met een wegwerpsleutel, dus niemand weet van wie het komt
		let tk, pub;
		o.t = Date.now();
		if (zonderNaam) {
			const eenmalig = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
			tk = eenmalig.privateKey; pub = b64(await crypto.subtle.exportKey("raw", eenmalig.publicKey));
		} else {
			const V = window.ZAPTOR_VRIENDEN, P = window.ZAPTOR_PROFIEL, w = V.net.jwk(); pub = V.net.ik().pub64; o.naam = P.echt(P.lees());
			tk = await crypto.subtle.importKey("jwk", { kty: "EC", crv: "P-256", x: w.x, y: w.y, d: w.d, ext: true }, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
		}
		const j = JSON.stringify(o);
		const brief = enc.encode(JSON.stringify({ p: pub, j: j, g: b64(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, tk, enc.encode("zaptor-post|" + j))) }));
		const los = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]);
		const baas = await crypto.subtle.importKey("raw", van(K.e), { name: "ECDH", namedCurve: "P-256" }, false, []);
		const deel = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: baas }, los.privateKey, 256)), voor = enc.encode("zbv1|"), s = new Uint8Array(voor.length + 32);
		s.set(voor); s.set(deel, voor.length);
		const iv = crypto.getRandomValues(new Uint8Array(16)), k = await crypto.subtle.importKey("raw", await hash(s), "AES-CBC", false, ["encrypt"]);
		const c = b64(await crypto.subtle.encrypt({ name: "AES-CBC", iv: iv }, k, brief));
		return JSON.stringify({ p: b64(await crypto.subtle.exportKey("raw", los.publicKey)), i: b64(iv), c: c, w: await werk(c, !!zonderNaam) });
	}
	async function naarBaas(o, zonderNaam) {
		const pak = await pakIn(o, zonderNaam);
		await metNet();
		return verstuur(window.zaptorNet.maak("zaptorgames/post/" + K.n.slice(0, 24), pak, SOORT, [["d", "zp-" + toeval(12)], ["expiration", String(Math.floor((Date.now() + 14 * DAG) / 1000))]]));
	}
	async function verstuur(ev) {
		const a = await Promise.all(RELAYS.map(function (u) { return relaisZend(u, ev, 6000); }));
		return a.some(Boolean);
	}
	function heeftProfiel() { const V = window.ZAPTOR_VRIENDEN; return !!(V && V.net && V.net.ik() && window.ZAPTOR_PROFIEL.lees()); }
	// aanmelden in de spelerslijst van de eigenaar (hoogstens om de 5 minuten; elk bericht vervangt het vorige; weg na 30 dagen)
	const HIER = "zaptor_hier";
	let hierBezig = false, hierLater = null, hierTik = null;
	async function hier(licht) {      // licht: gewoon een profiel, er is verder niets online
		licht = licht === true;
		if (!kan || hierBezig || document.hidden || !heeftProfiel()) return false;
		if (/^(localhost|127\.|\[::1\])/.test(location.hostname) && !window.zaptorBeheerTest && !window.zaptorLauncher) return false;      // (testen op de eigen computer komt nooit in de echte lijst; de Zaptor Launcher draait wel op 127.0.0.1 maar is echt)
		let h = leesO(HIER, {}); if (!h || typeof h !== "object") h = {};
		const ken = window.ZAPTOR_VRIENDEN.net.ik().kenmerk, mijnPub = window.ZAPTOR_VRIENDEN.net.ik().pub64, spel = window.ZAPTOR_VRIENDEN.net.spel();
		if (await isWis(mijnPub)) return false;      // (verwijderd account: niet terug in de spelerslijst)
		if (h.ken !== ken || !/^[0-9a-f]{64}$/.test(h.k)) h = { ken: ken, k: Array.from(crypto.getRandomValues(new Uint8Array(32))).map(function (x) { return ("0" + x.toString(16)).slice(-2); }).join(""), t: 0 };
		const P = window.ZAPTOR_PROFIEL, p = P.lees(), naam = P.echt(p), al = Date.now() - h.t;
		// mijn groepen en klassen (alleen die ik leid): het ondertekende clubblad zelf, zo kan Zaptor Beheer nakijken dat ik echt de leider ben
		const C = window.ZAPTOR_CLUBS;
		let clubs = null;
		if (C && C.klaar() && C.bladen) { let n = 0; clubs = C.bladen().filter(function (r) { n += r.j.length; return n < 24000; }).slice(0, 6); }
		const merk = clubs ? clubs.map(function (r) { return r.g; }).join() : h.c || "", anders = h.naam !== naam || merk !== (h.c || "") || (!licht && (h.l || h.s !== spel));
		if (al >= 0 && !anders && al < (licht ? 72000000 : 290000)) return false;
		if (al >= 0 && al < 15000) { if (!licht) { clearTimeout(hierLater); hierLater = setTimeout(hier, 15500 - al); } return false; }      // (net al gestuurd: zo dadelijk opnieuw)
		if (!licht && await waarom()) return false;
		hierBezig = true;
		h.t = Date.now(); h.s = spel; h.naam = naam; h.l = licht ? 1 : 0; h.c = merk;
		try {
			const c = P.cijfers(), o = licht ? { k: "hier", id: toeval(9), l: 1, kl: P.kleuren[p.kleur] } : { k: "hier", id: toeval(9), s: spel, n: Math.min(99999, c.totaal), d: Math.min(9999, c.dagen), kl: P.kleuren[p.kleur], top: c.top ? c.top.id : "" };
			if (clubs) o.c = clubs;      // (elke naam kijkt de eigenaar na, ook die uit stukjes)
			if (typeof window.zaptorLauncher === "string" && /^[0-9.]{1,16}$/.test(window.zaptorLauncher)) o.zl = window.zaptorLauncher;      // (speelt in de Zaptor Launcher: alleen het versienummer)
			const pak = await pakIn(o);
			await metNet();
			await verstuur(window.zaptorNet.maak("zaptorgames/hier/" + K.n.slice(0, 24), pak, SOORT, [["d", "zh"], ["expiration", String(Math.floor((Date.now() + 30 * DAG) / 1000))]], window.zaptorNet.sleutel(h.k)));
			zetO(HIER, h);      // (pas onthouden als het echt vertrokken is: wie meteen naar een andere pagina gaat, stuurt het daar opnieuw)
		} catch (e) {}
		hierBezig = false;
		return true;
	}
	// profiel gewist: ook uit de lijst van de eigenaar
	async function weg() {
		const h = leesO(HIER, null);
		if (!kan || !h || !h.k || !heeftProfiel()) return;
		const inpakken = pakIn({ k: "weg", id: toeval(9) });      // (meteen: zo dadelijk is de sleutel van het profiel weg)
		try { localStorage.removeItem(HIER); } catch (e) {}
		try { const pak = await inpakken; await metNet(); await verstuur(window.zaptorNet.maak("zaptorgames/hier/" + K.n.slice(0, 24), pak, SOORT, [["d", "zh"], ["expiration", String(Math.floor((Date.now() + 30 * DAG) / 1000))]], window.zaptorNet.sleutel(h.k))); } catch (e) {}
	}
	window.addEventListener("storage", function (e) { if (e.key === "zaptor_onl" && e.newValue) { setTimeout(hier, 1500); if (!hierTik) hierTik = setInterval(hier, 60000); } });
	async function vraagAan(spel, m, f) {      // "" = verstuurd
		const g = (window.ZAPTOR_CADEAUS || {})[spel], c = mijnCodes();
		if (!kan || !g) return "Dit werkt niet in deze browser.";
		if (!heeftProfiel()) return "Maak eerst je profiel.";
		if (c.vraag.some(function (v) { return !v.st && Date.now() - v.t < 14 * DAG; })) return "Je hebt al een aanvraag verstuurd. Wacht even op antwoord.";
		if (c.vraag.some(function (v) { return !v.cad && Date.now() - v.t < DAG; })) return "Je kan één aanvraag per dag versturen.";
		const w = await waarom(); if (w) return "Dat kan nu niet: " + w + ".";
		const v = { id: toeval(9), geh: toeval(24), t: Date.now(), s: spel, m: f ? 0 : Math.min(g.max, Math.max(0, Math.floor(m) || 0)), f: g.fig[f] ? f : "", st: 0, code: "" };
		if (!v.m && !v.f) return "Kies eerst wat je graag wil.";
		let ok = false; hier(); try { ok = await naarBaas({ k: "vraag", id: v.id, geh: v.geh, s: v.s, m: v.m, f: v.f }); } catch (e) {}
		if (!ok) return "Versturen lukte niet. Is er internet? Probeer het zo nog eens.";
		const nu = mijnCodes(); nu.vraag = nu.vraag.concat([v]).slice(-300); zetO(CODES, nu);
		return "";
	}
	// het formulier Fout of idee (feedback.html): altijd zonder naam, ook als je een profiel hebt. "" = verstuurd
	async function idee(soort, spel, toestel, tekst) {
		const x = String(tekst).replace(/\s+/g, " ").trim().slice(0, 1000), n = Date.now();
		if (!kan) return "Dit werkt niet in deze browser. Probeer het eens op een ander toestel.";
		if (x.length < 5) return "Schrijf eerst wat je wil vertellen.";
		const l = leesO("zaptor_idee", []), t = (Array.isArray(l) ? l : []).filter(function (y) { return n - y < DAG && y <= n; });
		if (t.length && n - t[t.length - 1] < 30000) return "Je bericht is net verstuurd. Wacht even voor je er nog een stuurt.";
		if (t.length >= 8) return "Je stuurde vandaag al veel berichten. Bedankt! Probeer het morgen weer.";
		let ok = false;
		try { ok = await naarBaas({ k: "idee", id: toeval(9), so: String(soort).slice(0, 20), sp: String(spel).slice(0, 30), to: String(toestel).slice(0, 20), x: x }, true); } catch (e) {}
		if (!ok) return "Versturen lukte niet. Is er internet? Je tekst staat er nog, probeer het zo nog eens.";
		zetO("zaptor_idee", t.concat([n]));
		return "";
	}
	let meldT = 0;
	async function meldIemand(over, reden) {      // over: { ken, naam, club, clubNaam }
		if (!kan || !heeftProfiel()) return "Dit werkt niet in deze browser.";
		if (Date.now() - meldT < 20000) return "Je melding is net verstuurd. Wacht even.";
		let ok = false;
		try { ok = await naarBaas({ k: "meld", id: toeval(9), r: reden, ken: isPub(over.pub) ? over.pub : String(over.ken || "").slice(0, 5), wie: String(over.naam || "").slice(0, 40), club: String(over.club || "").slice(0, 16), cn: String(over.clubNaam || "").slice(0, 40) }); } catch (e) {}
		if (ok) meldT = Date.now();
		return ok ? "" : "Versturen lukte niet. Probeer het zo nog eens.";
	}
	function meldVenster(over) {      // kies een reden (geen vrije tekst)
		const V = window.ZAPTOR_VRIENDEN, oud = document.querySelector(".zb-meld");
		if (oud) oud.remove();
		const d = document.createElement("div"); d.className = "zb-meld"; d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true"); d.setAttribute("aria-label", "Melden");
		d.style.cssText = "position:fixed;inset:0;z-index:1300;background:rgba(5,7,12,.78);display:flex;align-items:center;justify-content:center;padding:16px;font-family:'Segoe UI',system-ui,-apple-system,Roboto,sans-serif;font-weight:600";
		const v = document.createElement("div"); v.style.cssText = "width:min(420px,100%);max-height:100%;overflow:auto;background:#151925;color:#fff;border:1px solid #2c3448;border-top:3px solid #3d8bff;border-radius:8px;padding:20px;display:grid;gap:8px;box-shadow:0 20px 50px rgba(0,0,0,.6)";
		const h = document.createElement("b"); h.style.fontSize = "18px"; h.style.fontWeight = "700"; h.style.overflowWrap = "anywhere"; h.textContent = "Melden: " + (over.naam || over.clubNaam || "");
		const p = document.createElement("p"); p.style.cssText = "margin:0 0 6px;font-size:14px;font-weight:400;color:#aab2c5;line-height:1.45"; p.textContent = "Wat is er mis? Alleen de eigenaar van Zaptor Games ziet je melding. Vertel het ook aan een volwassene die je vertrouwt.";
		v.appendChild(h); v.appendChild(p);
		const knop = function (t, f, kl) { const b = document.createElement("button"); b.type = "button"; b.textContent = t; b.style.cssText = "cursor:pointer;min-height:44px;border:1px solid " + (kl ? "transparent" : "#2c3448") + ";border-radius:6px;padding:10px 14px;font:inherit;font-size:15px;text-align:left;color:" + (kl ? "#aab2c5" : "#fff") + ";background:" + (kl || "transparent"); b.addEventListener("click", f); v.appendChild(b); return b; };
		REDEN.forEach(function (r, i) { knop(r, function () { d.remove(); V.net.venster("Even versturen...", "", []); meldIemand(over, i).then(function (f) { V.net.venster(f ? "Niet gelukt" : "Bedankt!", f || "Je melding is veilig verstuurd.", [["OK", null]]); }); }); });
		knop("Annuleren", function () { d.remove(); }, "transparent");
		d.addEventListener("click", function (e) { if (e.target === d) d.remove(); });
		d.addEventListener("keydown", function (e) { if (e.key === "Escape") d.remove(); });
		d.appendChild(v); document.body.appendChild(d); v.querySelector("button").focus();
	}

	window.ZAPTOR_BEHEER = {
		kan: kan, mij: mij, laad: laad, ververs: ververs, isBlok: isBlok, isWis: isWis, isClubBlok: isClubBlok, ruilUit: function () { return lijst.gr === 1; }, isClubNaamWeg: isClubNaamWeg, clubNaamOk: clubNaamOk, clubZicht: clubZicht,
		waarom: waarom, magOnline: magOnline, op: function (f) { luister.push(f); },
		relais: { vraag: relaisVraag, zend: relaisZend, lijst: RELAYS.slice() },      // (gedeelde verbindingen, ook voor toernooi.js)
		naamOk: naamOk, zicht: zicht, opNaam: function (f) { naamLuister.push(f); }, naamStand: naamStand, kenVan: kenVan, echtGrant: echtGrant, bewijzen: bewijzen, zetBewijzen: function (b) { return zetO(BEWIJS, b); },
		evenement: function () { return laad().then(function () { return evNu().nu; }); }, opEvenement: function (f) { evLuister.push(f); },
		hier: hier, weg: weg, gebruik: gebruik, limited: limited, pakLtd: pakLtd, album: album, wat: wat, nu: nu, idee: idee, vraagAan: vraagAan, meld: meldVenster,
		vragen: function () { return mijnCodes().vraag.slice().reverse(); },
		gebruikt: function (code) { const c = leesCode(code); return c ? afdruk("zc-h|" + c).then(function (h) { return !!mijnCodes().op[h]; }) : Promise.resolve(false); }
	};
	// wacht er nog een antwoord op een aanvraag? Dan kijken we op elke pagina even (hoogstens om de 5 minuten)
	if (kan) laad().then(function () { if (mijnCodes().vraag.some(function (v) { return !v.st && Date.now() - v.t < 15 * DAG; })) return ververs(false); });
	// evenementen: op elke pagina (ook speel.html, voor de game start) het evenement van nu klaarzetten. Staat er een evenement in
	// de lijst, dan kijken we hoogstens om het halfuur of de eigenaar het stopte of verschoof
	laad().then(function () {
		zetEvenement();
		if (kan && lijst.ev.some(evGoed) && Date.now() - leesO(OPSLAG + "_t", 0) > 1800000) setTimeout(function () { if (!document.hidden) ververs(true); }, 2500);
	}).catch(function () {});
	if (kan) window.addEventListener("load", function () { setTimeout(function () { laad().then(function () { if (lijst.v) return toepassen(); }).catch(function () {}); }, 900); });
})();
