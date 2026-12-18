/* Zaptor Games: online spelen met een kamercode.
 * Twee spelers vinden elkaar en praten met elkaar langs VERSCHILLENDE wegen tegelijk, zodat het
 * altijd blijft werken, ook als één weg geblokkeerd of even weg is:
 *  - zoeken: met een code via de "makelaar" van PeerJS (0.peerjs.com) EN via gratis openbare doorgeefservers
 *    (MQTT en Nostr over een beveiligde websocket). Eén daarvan volstaat. Zonder code ALLEEN via de doorgeefservers
 *    (een wachtzaal, zie "zoeken zonder code"): de makelaar remt af als er veel spelers van één adres komen.
 *    De Nostr-servers werken ook op een netwerk met alleen IPv6 of alleen poort 443. Ze zijn de laatste
 *    keuze voor spelberichten: we bundelen alles (hoogstens 12 berichtjes per seconde) en niets wordt bewaard.
 *  - spelen: ALTIJD via een doorgeefserver, nooit rechtstreeks (geen WebRTC). Zo kan geen enkele andere speler je
 *    IP-adres te weten komen. Valt een doorgeefserver weg, dan neemt een andere het over.
 *  - alles wat spelers naar elkaar sturen is VERSLEUTELD (ECDH + AES-GCM, een nieuwe sleutel per potje): de doorgeefservers
 *    kunnen het niet lezen of veranderen. Bij een uitnodiging zit de geheime kamer mee in de sleutel.
 *  - berichten van hetzelfde beeldje gaan samen in één pakketje, en na elk ontvangen pakketje geven we de server een klein
 *    seintje: anders houdt hij kleine pakketjes soms tot 200 ms vast.
 *  - "zekere" berichten (doelpunt, start, einde...) worden genummerd en opnieuw gestuurd tot de ander
 *    ze bevestigt: ze komen altijd aan, één keer, in de juiste volgorde, ook als de weg wisselt.
 *  - pas als er 20 seconden helemaal niets meer van de ander komt (of hij stopt), is de verbinding "weg".
 *  - grenzen (veiligheid): één bericht hoogstens 64 KB (groter: stuur() geeft false, en bij de ontvanger weg), één pakketje
 *    van een server hoogstens 1 MB, en elke buffer (inbox, wachtende zekere berichten in en uit) hoogstens 2 MB.
 * Er is geen chat en er worden geen namen of accounts gebruikt; alleen spelgegevens (posities, score).
 *
 * Kamers met meer spelers (max 6: 1 host + 5 gasten) zijn een ster: elke gast praat alleen met de host,
 * net zoals bij twee spelers (eigen sleutel, eigen nummering, eigen bevestigingen per gast). Gasten praten nooit
 * met elkaar: het spel bij de host stuurt door wat de anderen moeten weten. De host deelt zijn verbindingen met de
 * doorgeefservers met alle gasten (geen extra websockets), en via Nostr gaan de berichten voor alle gasten samen
 * in één bericht (dus nog altijd hoogstens 12 per seconde per server).
 *
 * Gebruikt vanuit Godot (online.gd) via window.zaptorOnline:
 *   maak(spel, max)       -> maak een kamer, de code staat daarna in status(). max = 2 (standaard) tot 6 spelers
 *   doeMee(spel, code)    -> doe mee met een kamer
 *   zoek(spel, max)       -> ZONDER code: wie allebei zoekt in hetzelfde spel wordt aan elkaar gekoppeld
 *                            Wie host of gast wordt, staat in status().rol zodra s = verbinden of verbonden
 *                            (met max > 2 blijft de host nieuwe gasten opnemen zolang de kamer open en niet vol is)
 *   status()              -> JSON-tekst {s, code, rol, fout, weg, n, spelers, open, nr}
 *                            s = uit | server | wachten | verbinden | verbonden | weg | fout
 *                            weg = "relay" (alles loopt via een doorgeefserver)
 *                            n = aantal verbonden gasten (host), spelers = hun nummers (1..5, blijven vast zolang ze er zijn)
 *                            open = nemen we nog gasten op (host), nr = mijn nummer bij de host (gast in een kamer met max > 2)
 *   stuur(tekst, zeker)   -> stuur een bericht (zeker=true: komt altijd aan, in volgorde). Host: naar ALLE gasten
 *   stuurNaar(k, tekst, zeker) -> host: alleen naar gast k
 *   lees()                -> JSON-tekst met een lijst van ontvangen berichten (tekst);
 *                            bij de host van een kamer met max > 2 is elk bericht [k, tekst] (k = nummer van de gast)
 *   sluit() / open()      -> host: geen nieuwe gasten meer opnemen (bv. als de race start) / weer wel (in de wachtkamer)
 *   stop()
 */
(function () {
	"use strict";
	var PEERJS = "wss://0.peerjs.com:443/peerjs", SLEUTEL = "peerjs";
	var RELAYS = ["wss://test.mosquitto.org:8081/mqtt", "wss://broker.hivemq.com:8884/mqtt",
		"wss://relay.primal.net", "wss://relay.ditto.pub", "wss://nostr.data.haus"];   // zonder /mqtt = Nostr, de beste eerst
	var NOSTR_SOORT = 22473;    // Nostr: "vluchtig" bericht (20000-29999), wordt doorgegeven maar niet bewaard
	var NOSTR_ELKE = 80;        // Nostr: zo vaak (ms) sturen we hoogstens een bundel
	var NOSTR_TRAAG = 160;      // ... en zo vaak bij een server die ons al eens afremde
	var ZAAL = "wz1";           // zoeken zonder code: naam van de wachtzaal (per spel, en per kamergrootte "wz1m6").
	                            // (oude versies zochten bij de makelaar op "open1..8": oud en nieuw vinden elkaar nooit, ook niet half)
	var ZAAL_ROEP = 3000;       // wie wacht, roept om de 3 à 5 s "ik wacht" in de wachtzaal
	var ZAAL_VERS = 7000;       // een "ik wacht" geloven we zo lang
	var MAX_BERICHT = 65536;    // één spelbericht (tekens). De grootste echte berichten zijn een paar KB; groter = weggooien
	var MAX_PAKKET = 1048576;   // één pakketje van een doorgeefserver (bytes/tekens). Groter = weggooien (of de server opnieuw)
	var MAX_BUFFER = 2097152;   // totaal per buffer (inbox, wachtende zekere berichten in en uit): zo kan niemand je browser vullen
	var ZOEK_WACHT = 15000;     // gast: zo lang de kamer zoeken
	var VERBIND_WACHT = 30000;  // gevonden maar nog niet verbonden na zo lang: opgeven
	var STIL_WEG = 20000;       // zo lang helemaal niets gehoord: de ander is weg
	var MAX_SPELERS = 6;        // 1 host + 5 gasten
	var LETTERS = "abcdefghijklmnopqrstuvwxyz0123456789";
	// tekens vooraan elk bericht: 1 = regelbericht, 2 = zeker bericht, 3 = bevestiging, 4 = snel bericht
	// een versleuteld pakketje begint met byte 6 (via Nostr: teken 6 en dan base64)
	var C = "\u0001", Z = "\u0002", B = "\u0003", V = "\u0004", P6 = "\u0006";
	var kanSleutel = !!(window.crypto && crypto.subtle && window.Promise);

	// S = de huidige sessie (wat de host met al zijn gasten deelt: doorgeefservers, makelaar, kamercode, eigen sleutel).
	// Per tegenspeler is er een "paar" (S.paren): eigen gid, sleutel, nummering en bevestigingen.
	// Een gast heeft altijd precies één paar (met de host); een host één per gast.
	var S = null;
	var st = leegSt();
	var inbox = [], inboxGroot = 0;
	var enc = window.TextEncoder ? new TextEncoder() : null, dec = window.TextDecoder ? new TextDecoder() : null;

	function leegSt() { return { s: "uit", code: "", rol: "", fout: "", weg: "", n: 0, spelers: [] }; }
	function nu() { return Date.now(); }
	function zet(s, fout) { st.s = s; st.fout = fout || ""; }
	function willekeurig(n, tekens) { var u = ""; for (var i = 0; i < n; i++) u += tekens[Math.floor(Math.random() * tekens.length)]; return u; }
	function maxVan(m) { m = parseInt(m, 10); return m > 2 ? Math.min(m, MAX_SPELERS) : 2; }
	function veel(s) { return s.max > 2 && s.rol === "host"; }      // host van een kamer met meer dan 2 spelers
	// een bericht voor het spel klaarleggen. Te groot, of ligt er al te veel (het spel leest niet, of iemand overspoelt ons)? Weg ermee.
	function leg(s, p, t) {
		if (!t.length || t.length > MAX_BERICHT || inbox.length >= 5000 || inboxGroot + t.length > MAX_BUFFER) return;
		inboxGroot += t.length;
		inbox.push(veel(s) ? [p.nr, t] : t);
	}
	// oplopend wachten met wat toeval (1, 2, 4... tot max ms): dan proberen niet alle spelers tegelijk opnieuw
	function terugval(n, max) { return Math.min(max, 1000 * Math.pow(2, Math.max(0, n - 1))) * (0.75 + Math.random() * 0.5); }

	function nieuweSessie(rol, spel, max) {
		stopSessie();
		inbox = []; inboxGroot = 0;
		var s = {
			rol: rol, spel: String(spel).replace(/[^a-z0-9]/gi, ""), T: window.zaptorOnlineTest || {}, max: maxVan(max), open: true,
			code: "", codeVast: false, mijnId: "", verbId: "", start: nu(), deadline: 0, ooitOp: false,
			ws: null, hart: null, pjOpen: false, pjWeg: false, pogingen: 0, sluitPj: null,
			relays: [], gevondenT: 0, tik: null, paren: [], vrijT: {},
			ik: null, geheim: "",
			// zoeken zonder code: fase luister | wacht | klop, wie we hoorden wachten, wie "vol" zei of zweeg, mijn kamer-id
			zoek: false, fase: "", faseT: 0, wachters: {}, dood: {}, mijnK: "", klopK: "", luisterTot: 0, luisterDuur: 0,
			roepT: 0, roepWacht: 0, roepN: 0, samenT: 0, klopT: 0, klopN: 0, klopWacht: 0
		};
		S = s;
		maakSleutelpaar(s);
		st = leegSt(); st.s = "server"; st.rol = rol;
		if (s.rol === "host" && s.max > 2) st.open = true;
		s.tik = setInterval(function () { tik(s); }, 200);
		return s;
	}
	function nieuwPaar(gid) {
		return {
			gid: gid, ander: "", nr: 0, code: "", verb: false, weg: false, gevondenT: 0, gehoord: 0, relayGehoord: 0, bevestigd: false,
			uitN: 1, uit: [], uitGroot: 0, inN: 1, inBuf: {}, inBufN: 0, inBufGroot: 0, dubbelS: 0, dubbelN: 0, ackNodig: false, ackT: 0, snelN: 1, snelIn: 0,
			pingT: 0, relayPingT: 0, nostrPingT: 0, viaNostr: false, hoiT: 0, vast: null, vastT: 0, nrT: 0,
			sleutel: null, dag: null, sleutelBezig: false, bundel: [], bundelWacht: false, dubbelTot: 0, vraagT: 0, dataT: 0, gat: 100,
			rs: []      // per doorgeefserver: wanneer laatst iets gehoord, heen-en-terugtijd, wanneer laatst een antwoord
		};
	}
	function rs(p, i) { return p.rs[i] || (p.rs[i] = { laatst: 0, rtt: 0, pongT: 0 }); }
	function paarVan(s, gid) { for (var i = 0; i < s.paren.length; i++) if (s.paren[i].gid === gid) return s.paren[i]; return null; }
	function gast(s) { return s.rol === "gast" ? s.paren[0] || null : null; }
	function paarCode(s, p) { return p.code || s.code; }
	function stopSessie() {
		var s = S;
		if (!s) return;
		S = null;
		clearInterval(s.tik);
		if (s.sluitPj) clearTimeout(s.sluitPj);
		pjStop(s);
		for (var i = 0; i < s.relays.length; i++) { var r = s.relays[i]; if (r.opnieuw) clearTimeout(r.opnieuw); r.opnieuw = null; relayDicht(r); }
		for (i = 0; i < s.paren.length; i++) s.paren[i].weg = true;
		st.n = 0; st.spelers = [];
	}
	function fout(s, tekst) { if (S === s) { stopSessie(); zet("fout", tekst); } }
	function spelersBij(s) {
		var l = [];
		for (var i = 0; i < s.paren.length; i++) if (s.paren[i].verb && s.paren[i].nr) l.push(s.paren[i].nr);
		st.spelers = s.rol === "host" ? l.sort() : [];
		st.n = st.spelers.length;
	}
	// de host neemt deze gast niet meer op (weg, of hij zwijgt): bij een kamer met meer spelers spelen de anderen gewoon verder
	function paarLos(s, p) {
		var i = s.paren.indexOf(p);
		if (i < 0) return;
		s.paren.splice(i, 1);
		p.weg = true; p.bundel = [];
		if (p.nr) s.vrijT[p.nr] = nu();
		spelersBij(s);
		abonneerAlle(s);
	}
	// de andere speler is weg (of komt niet)
	function andereWeg(s, p) {
		if (S !== s || !p || s.paren.indexOf(p) < 0) return;
		if (veel(s)) {
			var rest = 0, restVerb = 0;
			for (var i = 0; i < s.paren.length; i++) if (s.paren[i] !== p) { rest++; if (s.paren[i].verb) restVerb++; }
			if (restVerb || (rest && st.s !== "verbonden")) { paarLos(s, p); return; }
			// (met een code: de eerste gast ging weg voor hij binnen was; de kamer blijft gewoon wachten)
			if (!s.zoek && st.s !== "verbonden") { paarLos(s, p); zet("wachten"); return; }
		}
		var was = st.s;
		if (s.zoek && was !== "verbonden") {
			// zonder code: de wachtende blijft gewoon wachten; een gast zoekt verder in de wachtzaal
			if (s.rol === "host" && s.fase === "wacht") { paarLos(s, p); if (!s.paren.length) zet("wachten"); }
			else { s.dood[s.code] = nu(); zaalLuister(s, 300 + Math.random() * 700); }
			return;
		}
		stopSessie();
		if (was === "verbonden") zet("weg"); else zet("fout", "de andere speler is weg");
	}
	function gevonden(s, p) {
		if (p.gevondenT) return;
		p.gevondenT = nu();
		if (!s.gevondenT) s.gevondenT = p.gevondenT;
		if (st.s !== "verbonden") { st.rol = s.rol; zet("verbinden"); }
	}
	// vrij nummer voor een nieuwe gast: het kleinste, maar liefst niet een dat net vrijkwam (dan haalt het spel ze niet door elkaar)
	function vrijNr(s) {
		var bezet = {}, i, reserve = 0;
		for (i = 0; i < s.paren.length; i++) bezet[s.paren[i].nr] = true;
		for (i = 1; i < s.max; i++) {
			if (bezet[i]) continue;
			if (nu() - (s.vrijT[i] || 0) > 3000) return i;
			if (!reserve) reserve = i;
		}
		return reserve;
	}
	function kamerVrij(s) { return s.open && s.paren.length < s.max - 1; }
	function aantalVerb(s) { var n = 0; for (var i = 0; i < s.paren.length; i++) if (s.paren[i].verb) n++; return n; }
	// host: een nieuwe gast meldt zich. Is er plaats, dan krijgt hij een paar; anders hoort hij dat de kamer vol is
	function nieuweGast(s, gid, ri) {
		if (!gid) return null;
		if (!kamerVrij(s)) {
			// alleen vol door gasten die nog aan het binnenkomen zijn (misschien iemand die al weg is)? Dan zeggen we niets:
			// hij klopt over een seconde opnieuw, en wie niet echt binnenkomt laten we snel los (zie paarTik)
			if (veel(s) && s.open && aantalVerb(s) < s.max - 1) return null;
			relayNaar(s, s.relays[ri], gid, C + "vol", s.code);
			return null;
		}
		var p = nieuwPaar(gid);
		p.ander = "zaptor3-g-" + gid;
		p.nr = vrijNr(s);
		s.paren.push(p);
		gevonden(s, p);
		abonneerAlle(s);
		return p;
	}
	function paarVerbonden(s, p, weg) {
		if (p.verb) return;
		p.verb = true;
		p.dubbelTot = nu() + 6000;      // (de eerste seconden altijd dubbel: dan is het begin meteen vlot)
		p.gehoord = nu();
		spelersBij(s);
		if (st.s === "verbonden") return;
		zet("verbonden");
		if (s.vriend) uitnodigingWeg();
		st.weg = weg;
		// de makelaar is niet meer nodig: niemand anders kan nog binnenkomen
		// (bij een kamer met meer spelers houden we hem zolang de kamer open is, zie tik)
		if (s.max <= 2) s.sluitPj = setTimeout(function () { if (S === s) pjStop(s); }, 1500);
	}

	// ---------------------------------------------------------------- zoeken zonder code (een wachtzaal op de doorgeefservers)
	// Hiervoor is geen makelaar nodig: elk spel (en elke kamergrootte) heeft een "wachtzaal", een onderwerp op alle doorgeefservers.
	//  - luister: wie begint, luistert 1 à 2,5 s in de wachtzaal en vraagt één keer "wie wacht?" (wie wacht, antwoordt meteen).
	//  - klop:    hoort hij iemand wachten, dan klopt hij daar aan (gast), zoals met een kamercode (de kamer-id van de wachtende).
	//  - wacht:   hoort hij niemand, dan wacht hij zelf (host) met een toevallige kamer-id en roept hij om de 3 à 5 s (toeval)
	//             "ik wacht" in de wachtzaal. Wie eerst aanklopt komt binnen; wie later klopt, hoort "vol" en zoekt verder.
	//             Een kamer met meer spelers blijft roepen zolang ze open en niet vol is (ook tijdens het spel in de wachtkamer).
	//  - twee wachtenden die elkaar horen: wie nog alleen is en de grootste kamer-id heeft, klopt aan bij de andere
	//    (bij een kamer die al gasten heeft, klopt een alleen-wachtende altijd aan).
	// Roepen, vragen en aankloppen gaan telkens via 1 à 2 servers (om de beurt); we luisteren op alle. Na het aankloppen gaat
	// alles zoals met een kamercode (eigen sleutel, nummering...). Er is geen makelaar, dus ook geen afremming per IP-adres.
	function zaalNaam(s) { return ZAAL + (s.max > 2 ? "m" + s.max : ""); }
	function zaalTopic(s) { return basis(s, zaalNaam(s)) + "w"; }
	// luisteren we in de wachtzaal? (tijdens een potje niet: dat kost alleen maar)
	function zaalAan(s) { return s.zoek && (s.fase === "luister" || (s.fase === "wacht" && s.codeVast && kamerVrij(s))); }
	function zoekSchoon(s) {
		for (var i = 0; i < s.paren.length; i++) s.paren[i].weg = true;
		s.paren = []; s.vrijT = {};
		s.codeVast = false; s.code = s.mijnK = s.klopK = "";
		s.gevondenT = s.deadline = 0;
		spelersBij(s);
	}
	function zaalLuister(s, duur) {
		zoekSchoon(s);
		s.fase = "luister"; s.rol = "host"; s.faseT = nu(); s.luisterTot = 0; s.luisterDuur = duur;
		st.rol = "host"; if (s.max > 2) st.open = s.open; delete st.nr;
		if (st.s !== "server") zet("wachten");
		abonneerAlle(s);
	}
	function zaalWacht(s) {
		zoekSchoon(s);
		s.fase = "wacht"; s.rol = "host"; s.faseT = nu();
		s.code = s.mijnK = willekeurig(12, LETTERS); s.codeVast = true;
		s.roepT = 0; s.roepWacht = 0; s.samenT = nu() + 400 + Math.random() * 1600;
		st.rol = "host"; if (s.max > 2) st.open = s.open;
		zet("wachten");
		abonneerAlle(s);
	}
	function zaalKlop(s, k) {
		zoekSchoon(s);
		s.fase = "klop"; s.rol = "gast"; s.faseT = nu();
		s.code = s.klopK = k; s.codeVast = true;
		delete st.open;
		s.deadline = nu() + 6000;
		s.klopT = 0; s.klopN = 0; s.klopWacht = 0;
		gastStart(s, "");
		abonneerAlle(s);
	}
	// een kort bericht in de wachtzaal, via 1 à 2 servers (om de beurt; niet via een server die ons net afremde)
	function zaalRoep(s, tekst) {
		var kl = [], i, t = nu();
		for (i = 0; i < s.relays.length; i++) { var r = s.relays[i]; if (r.klaar && r.ws && r.ws.readyState === 1 && t - (r.geweigerdT || 0) > 10000) kl.push(r); }
		if (!kl.length) return false;
		for (i = 0; i < Math.min(2, kl.length); i++) {
			var x = kl[(s.roepN + i) % kl.length];
			try {
				if (x.nostr) { x.ws.send(nostrBericht(zaalTopic(s), nostrInhoud({ g: "~w", n: willekeurig(6, LETTERS), m: [tekst] }))); x.ev = (x.ev || 0) + 1; }
				else x.ws.send(mqPakket(0x30, [mqStr(zaalTopic(s)), enc.encode(tekst)]));
				x.tel++;
			} catch (e) {}
		}
		s.roepN += 2;
		return true;
	}
	function zaalRoepWacht(s) {
		s.roepT = nu();
		s.roepWacht = ZAAL_ROEP + Math.random() * 2000;
		zaalRoep(s, C + "w" + s.mijnK + "|" + s.paren.length);
	}
	// iets gehoord in de wachtzaal: "ik wacht" (kamer-id en aantal gasten) of "wie wacht?"
	function zaalLees(s, r, tekst) {
		if (!s.zoek || typeof tekst !== "string" || tekst.length > 40 || tekst.charAt(0) !== C) return;
		var t = nu();
		if (tekst === C + "?") {
			if (s.fase === "wacht" && s.codeVast && kamerVrij(s) && t - s.roepT > 700) zaalRoepWacht(s);
			return;
		}
		if (tekst.charAt(1) !== "w") return;
		var d = tekst.slice(2).split("|"), k = d[0], n = parseInt(d[1], 10) || 0;
		if (!/^[a-z0-9]{12}$/.test(k) || k === s.mijnK) return;
		var w = s.wachters;
		if (!w[k]) {
			var aantal = 0;
			for (var x in w) { if (t - w[x].t > ZAAL_VERS) delete w[x]; else aantal++; }
			if (aantal >= 100) return;      // (zoveel tegelijk is al veel: zo kan niemand ons geheugen vullen)
		}
		w[k] = { t: t, ri: r.i, n: n };
	}
	// een wachtende kiezen: liefst een kamer die al spelers heeft (zo vullen kamers met meer spelers zich), anders een toevallige
	// (een toevallige: dan kloppen niet alle zoekers bij dezelfde aan). kleiner: alleen kamer-id's kleiner dan deze, of met gasten
	function zaalKies(s, t, kleiner) {
		var l = [], vol = [], k, w;
		for (k in s.wachters) {
			w = s.wachters[k];
			if (t - w.t > ZAAL_VERS) { delete s.wachters[k]; continue; }
			if (t - (s.dood[k] || 0) < 30000) continue;
			if (kleiner && !(w.n > 0 || k < kleiner)) continue;
			(w.n > 0 ? vol : l).push(k);
		}
		l = vol.length ? vol : l;
		return l.length ? l[Math.floor(Math.random() * l.length)] : "";
	}
	function zoekTik(s, t) {
		if (st.s === "verbonden") {
			// kamer met meer spelers: blijven roepen zolang ze open en niet vol is
			if (veel(s) && s.fase === "wacht" && kamerVrij(s) && t - s.roepT >= s.roepWacht) zaalRoepWacht(s);
			return;
		}
		if (!relayKlaar(s)) {
			if (t - s.start > 15000 && !s.ooitOp) fout(s, "geen internet");
			return;
		}
		if (st.s === "server") zet("wachten");
		var i, p, gev = false;
		for (i = s.paren.length - 1; i >= 0; i--) {
			p = s.paren[i];
			if (!p.gevondenT) continue;
			gev = true;
			// gevonden, maar de ander zwijgt: wie wacht, laat hem los; een gast zoekt verder
			if (t - p.gevondenT > 8000 && t - p.relayGehoord > 6000) {
				if (s.rol === "host") { paarLos(s, p); if (!s.paren.length) zet("wachten"); }
				else { s.dood[s.code] = t; zaalLuister(s, 300 + Math.random() * 700); return; }
			}
		}
		if (s.fase === "luister") {
			if (!s.luisterTot) { s.luisterTot = t + s.luisterDuur; zaalRoep(s, C + "?"); }
			var k = zaalKies(s, t, "");
			if (k) zaalKlop(s, k);
			else if (t > s.luisterTot) zaalWacht(s);
		} else if (s.fase === "wacht") {
			if (kamerVrij(s) && t - s.roepT >= s.roepWacht) zaalRoepWacht(s);
			// nog alleen en hoort hij een andere wachtende? Dan worden we het samen eens (zie boven)
			if (!s.paren.length && t > s.samenT) { var k2 = zaalKies(s, t, s.mijnK); if (k2) zaalKlop(s, k2); }
		} else if (s.fase === "klop" && !gev) {
			// aankloppen: telkens 1 à 2 servers (eerst die waarop we hem hoorden), steeds wat trager met toeval (0,6 s tot 3 s)
			var g = gast(s);
			if (g && s.ik && t - s.klopT >= s.klopWacht) {
				var kl = [], w = s.wachters[s.klopK], begin = 0;
				for (i = 0; i < s.relays.length; i++) if (s.relays[i].klaar) { if (w && s.relays[i].i === w.ri) begin = kl.length; kl.push(s.relays[i]); }
				if (kl.length) {
					s.klopT = t;
					s.klopWacht = Math.min(3000, 600 * Math.pow(1.6, s.klopN)) * (0.8 + Math.random() * 0.4);
					for (i = 0; i < Math.min(2, kl.length); i++) relayNaar(s, kl[(begin + s.klopN * 2 + i) % kl.length], g.gid, C + "hoi" + s.ik.pub);
					s.klopN++;
				}
			}
			if (t > s.deadline) { s.dood[s.klopK] = t; zaalLuister(s, 300 + Math.random() * 700); }
		}
	}

	// ---------------------------------------------------------------- makelaar (PeerJS)
	// berichten in hetzelfde formaat als PeerJS zelf (anders sluit de makelaar de verbinding)
	function pjStart(s) {
		if (s.T.geenPeerjs) { s.pjWeg = true; return; }
		var w;
		try { w = new WebSocket(PEERJS + "?key=" + SLEUTEL + "&id=" + encodeURIComponent(s.mijnId) + "&token=" + willekeurig(12, LETTERS) + "&version=1.5.4"); }
		catch (e) { s.pjWeg = true; return; }
		s.ws = w;
		w.onerror = w.onclose = function () { if (S === s && s.ws === w) { pjStop(s); s.pjWeg = true; } };
		w.onmessage = function (e) { if (S !== s || s.ws !== w) return; var m; try { m = JSON.parse(e.data); } catch (x) { return; } pjBericht(s, m); };
	}
	function pjStop(s) {
		if (s.hart) { clearInterval(s.hart); s.hart = null; }
		if (s.ws) { var w = s.ws; s.ws = null; w.onclose = w.onerror = w.onmessage = null; try { w.close(); } catch (e) {} }
		s.pjOpen = false;
	}
	function pjZend(s, dst, type, payload) {
		if (!s.ws || s.ws.readyState !== 1 || !dst) return;
		payload.type = "data";
		payload.connectionId = s.verbId;
		try { s.ws.send(JSON.stringify({ type: type, dst: dst, payload: payload })); } catch (e) {}
	}
	function pjBericht(s, m) {
		switch (m.type) {
			case "OPEN":
				s.pjOpen = s.ooitPj = s.ooitOp = true;
				s.hart = setInterval(function () { if (s.ws && s.ws.readyState === 1) s.ws.send('{"type":"HEARTBEAT"}'); }, 5000);
				if (s.rol === "gast") break;
				codeVast(s);
				break;
			case "ID-TAKEN":
				pjStop(s);
				// (zonder code gebruiken we de makelaar niet meer: zie "zoeken zonder code")
				if (s.vriend) s.pjWeg = true;      // (nog bezet door een vorige poging: de doorgeefservers werken ook)
				else if (s.rol === "host" && !s.codeVast && s.pogingen < 6) { s.pogingen++; nieuweCode(s); pjStart(s); } else s.pjWeg = true;
				break;
			case "ERROR": case "INVALID-KEY": pjStop(s); s.pjWeg = true; break;
			case "LEAVE":
				for (var i = 0; i < s.paren.length; i++) if (s.paren[i].ander && m.src === s.paren[i].ander) { andereWeg(s, s.paren[i]); break; }
				break;
		}
	}

	// ---------------------------------------------------------------- doorgeefservers (MQTT 3.1.1 over websocket)
	function lengteBytes(n) { var b = []; do { var x = n % 128; n = Math.floor(n / 128); if (n > 0) x |= 128; b.push(x); } while (n > 0); return b; }
	function mqStr(t) { var b = enc.encode(t); var u = new Uint8Array(2 + b.length); u[0] = b.length >> 8; u[1] = b.length & 255; u.set(b, 2); return u; }
	function mqPakket(kop, delen) {
		var tot = 0, i;
		for (i = 0; i < delen.length; i++) tot += delen[i].length;
		var l = lengteBytes(tot), u = new Uint8Array(1 + l.length + tot), o = 1 + l.length;
		u[0] = kop; u.set(l, 1);
		for (i = 0; i < delen.length; i++) { u.set(delen[i], o); o += delen[i].length; }
		return u;
	}
	function basis(s, code) { return "zaptorgames/v3/" + s.spel + "/" + (code || s.code) + "/"; }
	function relaysStart(s) {
		if (!enc || !dec || !window.WebSocket) return;
		var lijst = s.T.relays || RELAYS;
		if (nostrKan()) { nostrStart(); klok(); }
		for (var i = 0; i < lijst.length; i++) {
			var nostr = !/mqtt$/.test(lijst[i]);
			if (nostr && !nostrKan()) continue;
			var r = { i: s.relays.length, nostr: nostr, rij: [], rijT: null, url: lijst[i], ws: null, buf: new Uint8Array(0), verb: false, sub: "", mq: [], klaar: false, fouten: 0, wacht: null, ping: null, opnieuw: null, tel: 0 };
			s.relays.push(r);
			relayVerbind(s, r);
		}
	}
	function relayVerbind(s, r) {
		r.opnieuw = null;
		if (S !== s) return;
		var w;
		try { w = r.nostr ? new WebSocket(r.url) : new WebSocket(r.url, "mqtt"); } catch (e) { relayFout(s, r); return; }
		r.ws = w; r.abo = ""; r.buf = new Uint8Array(0); r.verb = r.klaar = false; r.sub = ""; r.mq = [];
		w.binaryType = "arraybuffer";
		r.wacht = setTimeout(function () { if (r.ws === w) relayFout(s, r); }, 8000);
		w.onopen = function () { if (r.ws === w) w.send(mqPakket(0x10, [mqStr("MQTT"), new Uint8Array([4, 2, 0, 60]), mqStr("zg" + willekeurig(14, LETTERS))])); };
		w.onerror = w.onclose = function () { if (r.ws === w) relayFout(s, r); };
		if (r.nostr) {
			w.onopen = function () {
				if (r.ws !== w || S !== s) return;
				clearTimeout(r.wacht); r.wacht = null;
				r.verb = true; relayAbonneer(s, r);
			};
			w.onmessage = function (e) { if (r.ws === w && S === s && !(e.data && e.data.length > MAX_PAKKET * 1.4)) nostrLees(s, r, String(e.data)); };
			return;
		}
		w.onmessage = function (e) { if (r.ws === w && S === s) relayLees(s, r, new Uint8Array(e.data)); };
	}
	function relayDicht(r) {
		if (r.nostr) { if (r.klaar) nostrLeeg(r); if (r.rijT) { clearTimeout(r.rijT); r.rijT = null; } r.rij = []; }
		if (r.wacht) { clearTimeout(r.wacht); r.wacht = null; }
		if (r.ping) { clearInterval(r.ping); r.ping = null; }
		if (r.ws) {
			var w = r.ws; r.ws = null;
			w.onopen = w.onclose = w.onerror = w.onmessage = null;
			try { if (w.readyState === 1 && !r.nostr) w.send(new Uint8Array([0xE0, 0])); w.close(); } catch (e) {}
		}
		r.verb = r.klaar = false; r.sub = ""; r.mq = [];
	}
	// weggevallen of niet bereikbaar: na een tijdje opnieuw proberen (zolang de sessie loopt)
	// Hoe vaker het misloopt, hoe langer we wachten (2, 4, 8 tot 15 s, met toeval: niet alle spelers tegelijk terug).
	// Pas als de server minstens 30 s goed werkte, begint het tellen opnieuw (MQTT en Nostr hetzelfde): een server die ons
	// telkens meteen weer buitengooit, kloppen we zo niet elke 2 s opnieuw aan.
	function relayFout(s, r) {
		var goed = r.goedT && nu() - r.goedT > 30000;
		relayDicht(r);
		if (S !== s) return;
		if (goed) r.fouten = 0;
		r.goedT = 0;
		r.fouten++;
		r.opnieuw = setTimeout(function () { relayVerbind(s, r); }, terugval(r.fouten + 1, 15000));
	}
	function relayGoed(s, r) { r.klaar = true; if (!r.goedT) r.goedT = nu(); s.ooitOp = true; }
	// op welke onderwerpen luisteren we? Gast: zijn eigen bij de kamercode. Host: de kamercode (zonder code: zijn kamer-id).
	// Daarbij zonder code soms ook de wachtzaal (zie zaalAan).
	function luisterCodes(s) { return s.codeVast ? [s.code] : []; }
	function abonneerAlle(s) { for (var i = 0; i < s.relays.length; i++) relayAbonneer(s, s.relays[i]); }
	function relayAbonneer(s, r) {
		if (!r.verb || !r.ws) return;
		var l = luisterCodes(s), zaal = zaalAan(s), k = l.join(" ") + (zaal ? " +zaal" : "");
		if ((!l.length && !zaal) || r.sub === k) return;
		var eerst = !r.sub;
		r.sub = k;
		var g = gast(s), i;
		if (r.nostr) {   // limit 0: geen oude berichten, alleen wat vanaf nu komt
			if (r.abo) r.ws.send(JSON.stringify(["CLOSE", r.abo]));
			r.abo = "z" + willekeurig(6, LETTERS);
			var xs = l.map(function (c) { return nostrTopic(s, s.rol === "host", g ? g.gid : "", c); });
			if (zaal) xs.push(zaalTopic(s));
			r.ws.send(JSON.stringify(["REQ", r.abo, { kinds: [NOSTR_SOORT], "#x": xs, limit: 0 }]));
			return;
		}
		var nieuw = l.map(function (c) { return s.rol === "host" ? basis(s, c) + "+/h" : basis(s, c) + (g ? g.gid : "") + "/g"; });
		if (zaal) nieuw.push(zaalTopic(s));
		var bij = nieuw.filter(function (o) { return r.mq.indexOf(o) < 0; }), af = r.mq.filter(function (o) { return nieuw.indexOf(o) < 0; });
		r.mq = nieuw;
		if (eerst || s.max <= 2) r.klaar = false;      // (zoals vroeger: pas na het antwoord van de server sturen we weer)
		if (bij.length) {
			var d = [new Uint8Array([0, 1])];
			for (i = 0; i < bij.length; i++) d.push(mqStr(bij[i]), new Uint8Array([0]));
			r.ws.send(mqPakket(0x82, d));
		} else r.klaar = r.klaar || !eerst;
		if (af.length) {      // (niet meer luisteren naar wat we niet nodig hebben, bv. de wachtzaal tijdens het spel)
			var u = [new Uint8Array([0, 2])];
			for (i = 0; i < af.length; i++) u.push(mqStr(af[i]));
			r.ws.send(mqPakket(0xA2, u));
		}
	}
	function relayLees(s, r, nieuw) {
		var b = new Uint8Array(r.buf.length + nieuw.length);
		b.set(r.buf, 0); b.set(nieuw, r.buf.length);
		var p = 0;
		while (b.length - p >= 2) {
			var mult = 1, len = 0, i = p + 1, x;
			do { if (i >= b.length || i - p > 5) { r.buf = b.slice(p); if (i - p > 5) relayFout(s, r); return; } x = b[i++]; len += (x & 127) * mult; mult *= 128; } while (x & 128);
			// een pakketje dat groter is dan wat een spel ooit stuurt: niet verzamelen (dat vult het geheugen), de server opnieuw
			if (len > MAX_PAKKET) { relayFout(s, r); return; }
			if (b.length - i < len) break;
			relayPakket(s, r, b[p], b.subarray(i, i + len));
			if (S !== s || !r.ws) return;
			p = i + len;
		}
		r.buf = b.slice(p);
	}
	function relayPakket(s, r, kop, d) {
		var soort = kop >> 4;
		if (soort === 2) {            // CONNACK
			if (d.length >= 2 && d[1] === 0) {
				if (r.wacht) { clearTimeout(r.wacht); r.wacht = null; }
				r.verb = true;
				r.ping = setInterval(function () { if (r.ws && r.ws.readyState === 1) r.ws.send(new Uint8Array([0xC0, 0])); }, 20000);
				relayAbonneer(s, r);
			} else relayFout(s, r);
		} else if (soort === 9) {     // SUBACK: we luisteren
			for (var i = 2; i < d.length; i++) if (d[i] === 0x80) { relayFout(s, r); return; }
			relayGoed(s, r);
			var g = gast(s);
			if (g && s.ik && (!s.zoek || g.gevondenT)) relayNaar(s, r, g.gid, C + "hoi" + s.ik.pub);      // (zonder code klopt zoekTik zuinig aan)
		} else if (soort === 3) {     // PUBLISH
			var tl = (d[0] << 8) | d[1], o = 2 + tl;
			var onderwerp = dec.decode(d.subarray(2, 2 + tl)), delen = onderwerp.split("/");
			if (((kop >> 1) & 3) > 0) o += 2;
			if (s.zoek && onderwerp === zaalTopic(s)) { if (d.length - o < 64) zaalLees(s, r, dec.decode(d.subarray(o))); return; }
			ontvangRuw(s, d.subarray(o), r.i, delen[delen.length - 2] || "");
			duwtje(s, r);
		}
	}
	function relayNaar(s, r, gid, tekst, code) {
		if (!r || !r.klaar || !r.ws || r.ws.readyState !== 1 || !gid) return false;
		r.tel++;
		if (r.nostr) return nostrRij(s, r, gid, tekst, code);
		try { r.ws.send(mqPakket(0x30, [mqStr(basis(s, code) + gid + (s.rol === "host" ? "/g" : "/h")), typeof tekst === "string" ? enc.encode(tekst) : tekst])); r.zondT = nu(); return true; } catch (e) { return false; }
	}
	function relayAlle(s, p, tekst, geenNostr) {
		var ok = false;
		for (var i = 0; i < s.relays.length; i++) if (!(geenNostr && s.relays[i].nostr) && relayNaar(s, s.relays[i], p.gid, tekst, paarCode(s, p))) ok = true;
		return ok;
	}
	// Welke doorgeefserver? We sturen op elke server een seintje met de tijd, de ander kaatst het op dezelfde server terug.
	// Zo weten we zeker dat hij in beide richtingen werkt en hoe snel hij is. We houden de snelste vast
	// (springen tussen servers gooit de volgorde door elkaar). Dat gebeurt per tegenspeler.
	function besteRelay(s, p, t) {
		var best = null, nuBest = null, i, r, x;
		for (i = 0; i < s.relays.length; i++) {
			r = s.relays[i]; x = rs(p, i);
			if (!r.klaar || !x.rtt || t - x.pongT > 5000 || t - (r.geweigerdT || 0) < 10000) continue;
			if (r === p.vast) nuBest = r;
			if (!best || x.rtt < rs(p, best.i).rtt) best = r;
		}
		if (nuBest && rs(p, best.i).rtt > rs(p, nuBest.i).rtt * 0.6) best = nuBest;
		if (best !== p.vast) { p.vast = best; p.vastT = t; }
		p.viaNostr = !best || best.nostr;
		return best;
	}
	// spelberichten verzamelen we tot het einde van dit beeldje: dan gaan ze samen in één versleuteld pakketje
	function dataZend(s, p, tekst, zeker, alle) {
		if (!zeker && p.vast && !p.vast.nostr && p.vast.ws && p.vast.ws.bufferedAmount > 32000) return false;      // te druk: oude standen overslaan
		p.bundel.push({ m: tekst, z: zeker, a: alle });
		if (!p.bundelWacht) { p.bundelWacht = true; Promise.resolve().then(function () { bundelWeg(s, p); }); }
		return true;
	}
	function bundelWeg(s, p) {
		p.bundelWacht = false;
		if (S !== s || p.weg || !p.sleutel || !p.bundel.length) return;
		var l = p.bundel, alle = 0, zeker = false, i, t = nu();
		p.bundel = [];
		for (i = 0; i < l.length; i++) { alle = Math.max(alle, l[i].a === true ? 2 : l[i].a || 0); zeker = zeker || l[i].z; }
		if (p.ackNodig) { p.ackNodig = false; p.ackT = t; l.push({ m: B + p.inN }); }      // de bevestiging rijdt gratis mee
		if (veel(s) && p.nr && t - p.nrT > 3000) { p.nrT = t; l.push({ m: C + "n" + p.nr }); }      // (zo kent de gast zijn nummer)
		dicht(p, JSON.stringify(l.map(function (x) { return x.m; }))).then(function (u) {
			if (S !== s || p.weg) return;
			u.snel = !zeker;
			var best = besteRelay(s, p, nu());
			if (alle === 2 || !best) { relayAlle(s, p, u); return; }
			relayNaar(s, best, p.gid, u, paarCode(s, p));
			// hapert het bij de ander (of horen we even niets)? Dan ook langs de tweede beste server: wat het eerst aankomt, telt.
			// Op een goede lijn is dat niet nodig, en zo belasten we de gratis servers niet voor niets.
			// Dubbel gaat hoogstens 12 keer per seconde (per tegenspeler); een opnieuw gestuurd zeker bericht altijd.
			var b = rs(p, best.i), t2 = nu();
			if (alle || t2 < p.dubbelTot || t2 - b.laatst > Math.max(450, b.rtt * 3)) {
				if (Math.floor(t2 / 1000) !== p.dubbelS) { p.dubbelS = Math.floor(t2 / 1000); p.dubbelN = 0; }
				if (alle || p.dubbelN < 12) { var r2 = tweedeRelay(s, p, best); if (r2) { p.dubbelN++; relayNaar(s, r2, p.gid, u, paarCode(s, p)); } }
			}
		}).catch(function () {});
	}
	function tweedeRelay(s, p, best) {
		var r2 = null, t = nu();
		for (var i = 0; i < s.relays.length; i++) {
			var r = s.relays[i], x = rs(p, i);
			if (r !== best && r.klaar && x.rtt && t - x.pongT < 8000 && t - (r.geweigerdT || 0) > 10000 && (!r2 || x.rtt < rs(p, r2.i).rtt)) r2 = r;
		}
		return r2;
	}
	// Een server houdt een klein pakketje soms vast tot wij het vorige bevestigd hebben, en ons toestel wacht daar soms tot 200 ms
	// mee. Sturen we zelf iets (2 bytes is genoeg), dan rijdt die bevestiging meteen mee.
	function duwtje(s, r) {
		var t = nu();
		if (st.s !== "verbonden" || t - (r.zondT || 0) < 25 || t - (r.duwT || 0) < 25) return;
		for (var i = 0; i < s.paren.length; i++) if (s.paren[i].vast === r) {
			r.duwT = t;
			try { r.ws.send(new Uint8Array([0xC0, 0])); } catch (e) {}
			return;
		}
	}

	// ---------------------------------------------------------------- versleutelen (elk potje een nieuwe sleutel, per gast een andere)
	function b64(u) { var t = ""; for (var i = 0; i < u.length; i++) t += String.fromCharCode(u[i]); return btoa(t); }
	function vanB64(t) { var b = atob(t), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
	function maakSleutelpaar(s) {
		if (!kanSleutel) return;
		crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, false, ["deriveBits"]).then(function (k) {
			return crypto.subtle.exportKey("raw", k.publicKey).then(function (p) { s.ik = { priv: k.privateKey, pub: b64(new Uint8Array(p)) }; });
		}).catch(function () { if (S === s) fout(s, "deze browser kan niet veilig verbinden"); });
	}
	// de eerste sleutel van de ander telt (later kan niemand er nog tussen komen)
	function anderSleutel(s, p, pub) {
		if (p.sleutel || p.sleutelBezig || !s.ik || !/^[A-Za-z0-9+\/]{87}=$/.test(pub)) return;
		p.sleutelBezig = true;
		var gid = p.gid, zout = enc.encode("zaptor3|" + s.spel + "|" + s.geheim + "|" + gid);
		crypto.subtle.importKey("raw", vanB64(pub), { name: "ECDH", namedCurve: "P-256" }, false, [])
			.then(function (k) { return crypto.subtle.deriveBits({ name: "ECDH", public: k }, s.ik.priv, 256); })
			.then(function (b) { return crypto.subtle.importKey("raw", sha256(plak([new Uint8Array(b), zout])), "AES-GCM", false, ["encrypt", "decrypt"]); })
			.then(function (k) { if (S === s && !p.weg) {
				p.sleutel = k;
				dicht(p, JSON.stringify([C + "bye"])).then(function (u) { if (p.sleutel === k) p.dag = u; });
				if (p.bundel.length) bundelWeg(s, p);
			} })
			.catch(function () { p.sleutelBezig = false; });
	}
	function dicht(p, tekst) {
		var iv = crypto.getRandomValues(new Uint8Array(12));
		return crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, p.sleutel, enc.encode(tekst)).then(function (c) { return plak([new Uint8Array([6]), iv, new Uint8Array(c)]); });
	}
	function ontvangRuw(s, d, ri, gid) {
		// alleen voor tests: een slechte verbinding nabootsen (vertraging, schommeling, verlies)
		if (s.T.verlies && Math.random() < s.T.verlies) return;
		if (s.T.vertraag) { if (typeof d !== "string") d = d.slice(); setTimeout(function () { if (S === s) lees6(s, d, ri, gid); }, s.T.vertraag + Math.random() * (s.T.schommel || 0)); return; }
		lees6(s, d, ri, gid);
	}
	function lees6(s, d, ri, gid) {
		var tekst = typeof d === "string";
		if (d.length > MAX_PAKKET * (tekst ? 1.4 : 1)) return;      // (te groot: weg, nog voor we het ontcijferen)
		if (tekst ? d.charAt(0) !== P6 : d[0] !== 6) { if (d.length < 1024) ontvang(s, tekst ? d : dec.decode(d), ri, gid); return; }
		var p = s.rol === "host" ? paarVan(s, gid) : gast(s);
		if (!p || !p.sleutel) return;
		var u; try { u = tekst ? vanB64(d.slice(1)) : d.slice(1); } catch (e) { return; }
		if (tekst) u = u.subarray(1);      // (het eerste teken is de 6 zelf)
		crypto.subtle.decrypt({ name: "AES-GCM", iv: u.slice(0, 12) }, p.sleutel, u.slice(12)).then(function (b) {
			if (S !== s || p.weg) return;
			var l = JSON.parse(dec.decode(b)), t = nu();
			p.gehoord = t; rs(p, ri).laatst = t; p.relayGehoord = t;
			// kwam dit pakketje veel later dan normaal? Dan ging er iets verloren op de lijn: vraag de ander om even dubbel te sturen
			var gat = t - p.dataT;
			if (p.dataT && gat < 4000) {
				if (gat > Math.max(130, p.gat * 2.2) && p.gat < 160 && t - p.vraagT > 4000) { p.vraagT = t; dataZend(s, p, C + "d", true); }
				p.gat = p.gat * 0.95 + Math.min(gat, 400) * 0.05;
			}
			p.dataT = t;
			for (var i = 0; Array.isArray(l) && i < l.length && i < 2000 && S === s && !p.weg; i++) ontvangData(s, p, String(l[i]));
		}).catch(function () {});
	}
	// ---------------------------------------------------------------- doorgeefservers (Nostr)
	// Elk bericht moet ondertekend zijn (schnorr, secp256k1). De sleutel is toevallig en geldt voor één sessie.
	var N0 = null;
	function nostrKan() { return !!(window.BigInt && window.crypto && crypto.getRandomValues && window.btoa); }
	function sha256(u) {
		if (!sha256.K) {
			var K = [], H0 = [], p, n = 2;
			while (K.length < 64) {
				for (p = 2; p * p <= n; p++) if (n % p === 0) break;
				if (p * p > n) { if (H0.length < 8) H0.push((Math.pow(n, 1 / 2) % 1) * 4294967296 | 0); K.push((Math.pow(n, 1 / 3) % 1) * 4294967296 | 0); }
				n++;
			}
			sha256.K = K; sha256.H = H0;
		}
		var k = sha256.K, h = sha256.H.slice(), L = u.length, m = new Uint8Array(((L + 72) >> 6) << 6), v = new DataView(m.buffer), w = new Int32Array(64), i, o;
		m.set(u); m[L] = 128; v.setUint32(m.length - 4, L * 8); v.setUint32(m.length - 8, Math.floor(L / 536870912));
		for (o = 0; o < m.length; o += 64) {
			for (i = 0; i < 64; i++) {
				if (i < 16) { w[i] = v.getInt32(o + i * 4); continue; }
				var x = w[i - 15], y = w[i - 2];
				w[i] = w[i - 16] + w[i - 7] + ((x >>> 7 | x << 25) ^ (x >>> 18 | x << 14) ^ x >>> 3) + ((y >>> 17 | y << 15) ^ (y >>> 19 | y << 13) ^ y >>> 10);
			}
			var a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], j = h[7];
			for (i = 0; i < 64; i++) {
				var t1 = j + ((e >>> 6 | e << 26) ^ (e >>> 11 | e << 21) ^ (e >>> 25 | e << 7)) + (e & f ^ ~e & g) + k[i] + w[i] | 0;
				var t2 = ((a >>> 2 | a << 30) ^ (a >>> 13 | a << 19) ^ (a >>> 22 | a << 10)) + (a & b ^ a & c ^ b & c) | 0;
				j = g; g = f; f = e; e = d + t1 | 0; d = c; c = b; b = a; a = t1 + t2 | 0;
			}
			h[0] = h[0] + a | 0; h[1] = h[1] + b | 0; h[2] = h[2] + c | 0; h[3] = h[3] + d | 0;
			h[4] = h[4] + e | 0; h[5] = h[5] + f | 0; h[6] = h[6] + g | 0; h[7] = h[7] + j | 0;
		}
		var uit = new Uint8Array(32), uv = new DataView(uit.buffer);
		for (i = 0; i < 8; i++) uv.setInt32(i * 4, h[i]);
		return uit;
	}
	function hex(u) { var t = ""; for (var i = 0; i < u.length; i++) t += (u[i] < 16 ? "0" : "") + u[i].toString(16); return t; }
	function groot(u) { return BigInt("0x" + hex(u)); }
	function bytes32(g) { var h = g.toString(16), u = new Uint8Array(32); while (h.length < 64) h = "0" + h; for (var i = 0; i < 32; i++) u[i] = parseInt(h.substr(i * 2, 2), 16); return u; }
	function plak(l) { var n = 0, i, o = 0; for (i = 0; i < l.length; i++) n += l[i].length; var u = new Uint8Array(n); for (i = 0; i < l.length; i++) { u.set(l[i], o); o += l[i].length; } return u; }
	function tagHash(tag, l) { var t = sha256(enc.encode(tag)); return sha256(plak([t, t].concat(l))); }
	function nostrStart() {
		if (N0) return;
		var B = BigInt, p = B("0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc2f"), n = B("0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141");
		var o = B(0), een = B(1), twee = B(2), drie = B(3), acht = B(8);
		function mod(a) { a %= p; return a < o ? a + p : a; }
		function inv(a) { var r0 = p, r1 = mod(a), s0 = o, s1 = een, q, h; while (r1 > o) { q = r0 / r1; h = r0 - q * r1; r0 = r1; r1 = h; h = s0 - q * s1; s0 = s1; s1 = h; } return mod(s0); }
		// tabel met G, 2G, 4G, 8G... : dan is vermenigvuldigen alleen nog optellen
		var T = [], x = B("0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798"), y = B("0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8");
		for (var i = 0; i < 256; i++) {
			T.push([x, y]);
			var l = mod(drie * x * x * inv(twee * y)), nx = mod(l * l - twee * x);
			y = mod(l * (x - nx) - y); x = nx;
		}
		function keerG(k) {
			var X = o, Y = een, Z = o, i = 0;
			for (; k > o; k >>= een, i++) {
				if (!(k & een)) continue;
				var q = T[i];
				if (Z === o) { X = q[0]; Y = q[1]; Z = een; continue; }
				var zz = Z * Z % p, H = mod(q[0] * zz - X), R = mod(q[1] * zz % p * Z - Y), hh = H * H % p, hhh = hh * H % p, v = X * hh % p;
				X = mod(R * R - hhh - twee * v); Y = mod(R * (v - X) - Y * hhh); Z = Z * H % p;
			}
			var zi = inv(Z), z2 = zi * zi % p;
			return [X * z2 % p, Y * z2 % p * zi % p];
		}
		function sleutelVan(d) {
		var P = keerG(d);
		if (P[1] & een) d = n - d;
		var px = bytes32(P[0]);
		return { pub: hex(px), teken: function (m) {
			var tb = bytes32(d ^ groot(tagHash("BIP0340/aux", [crypto.getRandomValues(new Uint8Array(32))])));
			var k = groot(tagHash("BIP0340/nonce", [tb, px, m])) % n, R = keerG(k);
			if (R[1] & een) k = n - k;
			var rx = bytes32(R[0]), e = groot(tagHash("BIP0340/challenge", [rx, px, m])) % n;
			return hex(rx) + hex(bytes32((k + e * d) % n));
		} };
		}
		N0 = sleutelVan(groot(crypto.getRandomValues(new Uint8Array(32))) % (n - een) + een);
		N0.van = function (h) { return sleutelVan(B("0x" + h) % (n - een) + een); };      // (beheer.js: een vast adres, zodat een nieuw bericht het vorige vervangt)
	}
	// de servers weigeren berichten met een verkeerd uur: als de klok van dit toestel fout staat, nemen we het uur van onze site
	var klokVerschil = 0, klokGevraagd = false;
	function klok() {
		if (klokGevraagd || !window.fetch) return;
		klokGevraagd = true;
		fetch(location.pathname, { method: "HEAD", cache: "no-store" }).then(function (r) {
			var d = Date.parse(r.headers.get("date") || "");
			if (d && Math.abs(d - nu()) > 20000) klokVerschil = d - nu();
		}).catch(function () {});
	}
	function nostrTopic(s, voorHost, gid, code) { return basis(s, code) + (voorHost ? "h" : gid + "/g"); }
	function nostrRij(s, r, gid, tekst, code) {
		var snel = typeof tekst !== "string" && tekst.snel;
		if (typeof tekst !== "string") tekst = P6 + b64(tekst);
		if (r.ws.bufferedAmount > 32000 && snel) return false;
		if (snel) {   // van de snelle berichten (per tegenspeler) houden we alleen de laatste 4
			var v = [];
			for (var i = 0; i < r.rij.length; i++) if (r.rij[i].snel && r.rij[i].g === gid) v.push(i);
			if (v.length >= 4) r.rij.splice(v[0], 1);
		}
		r.rij.push({ snel: snel, g: gid, m: tekst, x: nostrTopic(s, s.rol !== "host", gid, code), h: veel(s) });
		if (!r.rijT) r.rijT = setTimeout(function () { r.rijT = null; nostrLeeg(r); }, Math.max(0, (r.geweigerdT ? NOSTR_TRAAG : NOSTR_ELKE) - (nu() - (r.rijLaatst || 0))));
		return true;
	}
	function nostrBericht(x, inhoud, soort, extra, wie) {      // (soort en extra: alleen voor beheer.js, een bericht dat wel even bewaard wordt)
		var N = wie || N0, ev = { pubkey: N.pub, created_at: Math.floor((nu() + klokVerschil) / 1000), kind: soort || NOSTR_SOORT, tags: [["x", x]].concat(extra || []), content: inhoud };
		var id = sha256(enc.encode(JSON.stringify([0, ev.pubkey, ev.created_at, ev.kind, ev.tags, ev.content])));
		ev.id = hex(id); ev.sig = N.teken(id);
		return JSON.stringify(["EVENT", ev]);
	}
	function nostrInhoud(o) { var u = enc.encode(JSON.stringify(o)), b = ""; for (var i = 0; i < u.length; i++) b += String.fromCharCode(u[i]); return btoa(b); }
	// Alles wat klaarstaat gaat in één keer weg. Een host met meer gasten stuurt de berichten voor al zijn gasten samen in
	// één bericht (met het onderwerp van elke gast erop): zo blijft het hoogstens 12 berichten per seconde per server.
	// Elke gast neemt er alleen het zijne uit (de rest kan hij toch niet lezen: elke gast heeft een andere sleutel).
	function nostrLeeg(r) {
		if (!r.rij.length || !r.ws || r.ws.readyState !== 1) return;
		var rij = r.rij, per = {}, x, samen = [], xs = [];
		r.rij = []; r.rijLaatst = nu();
		rij.forEach(function (q) { (per[q.x] = per[q.x] || { g: q.g, h: q.h, m: [] }).m.push(q.m); });
		for (x in per) {
			if (per[x].h) { xs.push(x); samen.push({ g: per[x].g, m: per[x].m }); continue; }
			try { r.ws.send(nostrBericht(x, nostrInhoud({ g: per[x].g, n: willekeurig(6, LETTERS), m: per[x].m }))); r.ev = (r.ev || 0) + 1; } catch (e) {}
		}
		if (!xs.length) return;
		var inhoud = xs.length === 1 ? { g: samen[0].g, n: willekeurig(6, LETTERS), m: samen[0].m } : { n: willekeurig(6, LETTERS), l: samen };
		try { r.ws.send(nostrBericht(xs[0], nostrInhoud(inhoud), 0, xs.slice(1).map(function (y) { return ["x", y]; }))); r.ev = (r.ev || 0) + 1; } catch (e) {}
	}
	function nostrLees(s, r, tekst) {
		var d, p, i, j, g = gast(s);
		try { d = JSON.parse(tekst); } catch (e) { return; }
		if (!Array.isArray(d)) return;
		if (d[1] !== r.abo && (d[0] === "EOSE" || d[0] === "EVENT" || d[0] === "CLOSED")) return;   // van een vorig abonnement
		if (d[0] === "EOSE") {
			relayGoed(s, r);
			if (g && s.ik && (!s.zoek || g.gevondenT)) relayNaar(s, r, g.gid, C + "hoi" + s.ik.pub);
		} else if (d[0] === "CLOSED" || d[0] === "AUTH") { if (d[0] === "CLOSED") relayFout(s, r); }
		else if (d[0] === "OK" && d[2] === false) { r.geweigerd = String(d[3]); r.geweigerdT = nu(); }
		else if (d[0] === "EVENT" && d[2] && d[2].kind === NOSTR_SOORT) {
			try {
				var b = atob(d[2].content), u = new Uint8Array(b.length);
				for (i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
				p = JSON.parse(dec.decode(u));
			} catch (e) { return; }
			if (!p) return;
			if (p.g === "~w") { if (s.zoek && Array.isArray(p.m)) for (i = 0; i < p.m.length && i < 4; i++) zaalLees(s, r, String(p.m[i])); return; }      // (de wachtzaal)
			var l = Array.isArray(p.l) ? p.l : [p];      // (een host met meer gasten stuurt ze samen)
			for (j = 0; j < l.length && S === s && r.ws; j++) {
				if (!l[j] || !Array.isArray(l[j].m) || (g && l[j].g !== g.gid)) continue;
				for (i = 0; i < l[j].m.length && S === s && r.ws; i++) ontvangRuw(s, String(l[j].m[i]), r.i, String(l[j].g));
			}
		}
	}

	// ---------------------------------------------------------------- ontvangen (van om het even welke doorgeefserver)
	function ontvang(s, tekst, ri, gid) {
		var c = tekst.charAt(0), p;
		if (s.rol === "host") {
			p = paarVan(s, gid);
			if (!p) {
				// een gast die zich meldt: hij krijgt een plaats als die er is, anders hoort hij dat de kamer vol is
				if (ri < 0 || c !== C || tekst.slice(1, 4) !== "hoi" || !s.ik) return;
				p = nieuweGast(s, gid, ri);
				if (!p) return;
			}
		} else p = gast(s);
		if (!p) return;
		var t = nu();
		p.gehoord = t;
		if (ri >= 0) { rs(p, ri).laatst = t; p.relayGehoord = t; }
		if (c === C) regel(s, p, tekst.slice(1), ri);      // (al de rest moet versleuteld zijn)
	}
	function ontvangData(s, p, tekst) {
		var c = tekst.charAt(0);
		if (tekst === C + "bye") { andereWeg(s, p); return; }
		if (tekst === C + "d") { p.dubbelTot = nu() + 15000; return; }
		if (c === C && tekst.charAt(1) === "n") { if (s.rol === "gast") { var k = parseInt(tekst.slice(2), 10); if (k > 0 && k < MAX_SPELERS) st.nr = k; } return; }
		if (c === B) {
			var a = parseInt(tekst.slice(1), 10) || 0, n0 = 0;
			while (n0 < p.uit.length && p.uit[n0].n < a) { p.uitGroot -= p.uit[n0].m.length; n0++; }
			if (n0) p.uit.splice(0, n0);
			return;
		}
		if (c !== Z && c !== V) return;
		var b = tekst.indexOf("|");
		if (b < 0) return;
		var n = parseInt(tekst.slice(1, b), 10), inhoud = tekst.slice(b + 1);
		if (!p.verb && p.gevondenT && p.sleutel) paarVerbonden(s, p, "relay");
		if (c === Z) {
			p.ackNodig = true;
			// (een te groot bericht telt wel mee in de nummering, anders blijft alles erachter hangen, maar leg() gooit het weg)
			if (n === p.inN) {
				leg(s, p, inhoud); p.inN++;
				while (p.inBuf[p.inN] !== undefined) {
					var w = p.inBuf[p.inN];
					delete p.inBuf[p.inN]; p.inBufN--; p.inBufGroot -= w.length;
					leg(s, p, w); p.inN++;
				}
			} else if (n > p.inN && n < p.inN + 2000 && p.inBuf[n] === undefined) {
				// later nummer dan verwacht: even bewaren. Te veel of te groot? Dan niet: de ander stuurt het toch opnieuw
				// (wij bevestigen alleen wat op volgorde binnen is)
				if (inhoud.length > MAX_BERICHT) inhoud = "";
				if (p.inBufN >= 2000 || p.inBufGroot + inhoud.length > MAX_BUFFER) return;
				p.inBuf[n] = inhoud; p.inBufN++; p.inBufGroot += inhoud.length;
			}
		} else if (n > p.snelIn) { p.snelIn = n; leg(s, p, inhoud); }
	}
	function regel(s, p, r, ri) {
		var rel = ri >= 0 ? s.relays[ri] : null;
		if (r.charAt(0) === "p") { if (rel && r.length > 1) relayNaar(s, rel, p.gid, C + "P" + r.slice(1), paarCode(s, p)); return; }
		if (r.charAt(0) === "P") {   // ons seintje kwam terug: deze server werkt in beide richtingen
			var d = nu() - parseInt(r.slice(1), 10);
			if (rel && d >= 0 && d < 20000) { var x = rs(p, ri); x.rtt = x.rtt ? x.rtt * 0.7 + d * 0.3 : Math.max(d, 1); x.pongT = nu(); p.bevestigd = true; }
			return;
		}
		// kennismaken: allebei sturen we onze publieke sleutel mee
		if (r.slice(0, 3) === "hoi") { if (s.rol === "host" && rel && s.ik) { anderSleutel(s, p, r.slice(3)); relayNaar(s, rel, p.gid, C + "ok" + s.ik.pub, paarCode(s, p)); } return; }
		if (r.slice(0, 2) === "ok") { if (s.rol === "gast") { anderSleutel(s, p, r.slice(2)); gevonden(s, p); } return; }
		if (r === "vol") {
			// zonder code: dan zoeken we meteen verder in de wachtzaal (een andere wachtende, of zelf wachten)
			if (s.rol === "gast" && !p.gevondenT) { if (s.zoek) { s.dood[s.code] = nu(); zaalLuister(s, 300 + Math.random() * 700); } else fout(s, "deze kamer is al vol"); }
			return;
		}
		if (r === "bye" && !p.sleutel) andereWeg(s, p);      // (later moet "dag" versleuteld zijn: een vreemde kan je potje niet stoppen)
	}

	// ---------------------------------------------------------------- de klok (5x per seconde)
	function codeVast(s) {
		if (s.codeVast) return;
		s.codeVast = true;
		if (!s.vriend) st.code = s.code;
		abonneerAlle(s);
	}
	function nieuweCode(s) { s.code = willekeurig(4, "0123456789"); s.mijnId = "zaptor3-" + s.spel + "-" + s.code; }
	function relayKlaar(s) { for (var i = 0; i < s.relays.length; i++) if (s.relays[i].klaar) return true; return false; }
	function relayVerb(s) { for (var i = 0; i < s.relays.length; i++) if (s.relays[i].verb) return true; return false; }

	function tik(s) {
		if (S !== s || s.poort) return;      // (poort: we kijken nog of je online mag, de klok loopt nog niet)
		var t = nu(), i;
		// host: de kamercode ligt vast zodra de makelaar ze goedkeurt (of na 4 s zonder makelaar)
		if (s.zoek) { zoekTik(s, t); if (S !== s) return; }
		if (!s.zoek && s.rol === "host" && !s.codeVast && (s.pjWeg || t - s.start > 4000) && relayVerb(s)) codeVast(s);
		if (st.s === "server" && !s.zoek) {
			if (s.rol === "host" ? s.codeVast : (s.pjOpen || relayKlaar(s))) zet(s.rol === "host" ? "wachten" : "verbinden");
			else if (t - s.start > 15000) { fout(s, "geen internet"); return; }
		}
		var g = gast(s);
		if (g) {
			if (!s.zoek && !g.gevondenT && t > s.deadline) { fout(s, s.ooitOp ? (s.vriend ? "je vriend kwam niet in het spel" : "geen kamer met die code") : "geen internet"); return; }
			// blijven roepen tot de host antwoordt (zonder code: pas als hij ons opnam; daarvoor klopt zoekTik zuinig aan)
			if (st.s !== "verbonden" && t - g.hoiT >= 1000 && (!s.zoek || g.gevondenT)) {
				g.hoiT = t;
				if (s.ik) relayAlle(s, g, C + "hoi" + s.ik.pub);
			}
		}
		for (i = s.paren.length - 1; i >= 0 && S === s; i--) if (s.paren[i]) paarTik(s, s.paren[i], t);
	}
	function paarTik(s, p, t) {
		if (p.gevondenT) {
			if (t - p.pingT >= (p.bevestigd ? 1000 : 400)) {
				p.pingT = t; p.ackNodig = true;
				if (t - p.relayPingT >= (p.bevestigd ? 2000 : 400)) {
					p.relayPingT = t;
					// de Nostr-servers sparen we zolang het via MQTT goed gaat
					var zuinig = p.verb && !p.viaNostr && t - p.nostrPingT < 12000;
					if (!zuinig) p.nostrPingT = t;
					relayAlle(s, p, C + "p" + t, zuinig);
				}
			}
			if (!p.verb) {
				// kamer met meer spelers: een gast die na 5 s nog nooit antwoordde en zwijgt, is er niet (meer). Hij houdt geen plaats bezet.
				if (veel(s) && !p.bevestigd && t - p.gevondenT > 5000 && t - p.relayGehoord > 2500 && (s.paren.length > 1 || st.s === "verbonden" || !s.zoek)) {
					paarLos(s, p);
					if (st.s !== "verbonden" && !s.paren.length) zet("wachten");
					return;
				}
				if (t - p.relayGehoord < 4000 && p.bevestigd && p.sleutel) paarVerbonden(s, p, "relay");
				else if (t - p.gevondenT > VERBIND_WACHT) {
					if (veel(s) && (s.paren.length > 1 || !s.zoek)) { paarLos(s, p); if (st.s !== "verbonden" && !s.paren.length) zet("wachten"); }
					else fout(s, "verbinding mislukt (netwerk blokkeert het)");
					return;
				}
			}
		}
		if (!p.verb) return;
		if (t - p.gehoord > STIL_WEG) { andereWeg(s, p); return; }
		if (p.ackNodig && t - p.ackT >= 150) dataZend(s, p, B + p.inN, true);
		var k = 0, herhaal = Math.max(700, p.vast ? rs(p, p.vast.i).rtt * 2.5 + 200 : 1500), max = 20;
		for (var i = 0; i < p.uit.length && k < max; i++) {
			var u = p.uit[i];
			// niet bevestigd: opnieuw sturen, eerst langs de twee beste servers, pas vanaf de derde keer langs allemaal
			if (t - u.t > herhaal) { u.t = t; u.k = (u.k || 0) + 1; dataZend(s, p, u.m, true, u.k >= 3 ? 2 : 1); k++; }
		}
	}

	function gastStart(s, host) {
		var p = nieuwPaar(willekeurig(10, LETTERS));
		p.ander = host;
		s.paren = [p];
		s.mijnId = "zaptor3-g-" + p.gid;
	}
	function stuurPaar(s, p, tekst, zeker) {
		if (tekst.length > MAX_BERICHT) return false;      // (de ander zou het toch weggooien)
		if (zeker) {
			var m = Z + p.uitN + "|" + tekst;
			// er wacht al te veel op een bevestiging (de ander hapert lang): dan lukt "zeker" nu niet
			if (p.uit.length >= 5000 || p.uitGroot + m.length > MAX_BUFFER) return false;
			p.uit.push({ n: p.uitN, m: m, t: nu(), k: 0 });
			p.uitGroot += m.length;
			p.uitN++;
			dataZend(s, p, m, true);
			return true;   // komt zeker aan (wordt opnieuw gestuurd tot de ander het bevestigt)
		}
		return dataZend(s, p, V + (p.snelN++) + "|" + tekst, false);
	}

	// ---------------------------------------------------------------- uitnodiging van een vriend
	// De site (vrienden.js) zet klaar met wie we spelen: een geheime kamer en wie de host is. Het spel drukt dan vanzelf
	// op SPEEL ZONDER CODE (zie online.gd) en wij gaan naar die kamer in plaats van een onbekende te zoeken.
	var UITN = "zaptor_uitnodiging";
	function uitnodiging(spel) {
		try {
			var u = JSON.parse(localStorage.getItem(UITN));
			if (!u || u.spel !== spel || !/^[a-z0-9]{16}$/.test(u.kamer) || !(nu() - u.t < 300000) || (u.rol !== "host" && u.rol !== "gast")) return null;
			return { kamer: u.kamer, rol: u.rol, naam: String(u.naam || "").replace(/[^A-Za-z0-9ï ]/g, "").slice(0, 14) };
		} catch (e) { return null; }
	}
	function uitnodigingWeg() { try { localStorage.removeItem(UITN); } catch (e) {} }
	function naarVriend(spel, u, max) {
		var s = nieuweSessie(u.rol, spel, max), host = "zaptor3-" + s.spel + "-" + u.kamer;
		s.vriend = true; st.vriend = u.naam;
		// de geheime kamer zelf komt nooit op een server: we gebruiken er een afdruk van, en de kamer zit in de sleutel.
		// Zo kan alleen wie echt uitgenodigd is meedoen of meelezen.
		s.geheim = u.kamer; s.code = hex(sha256(enc.encode("zk3|" + u.kamer))).slice(0, 20);
		if (!window.WebSocket || !kanSleutel) { fout(s, "deze browser kan niet veilig online spelen"); return; }
		poort(s, function () {
			if (u.rol === "host") s.mijnId = host;
			else { s.codeVast = true; s.deadline = nu() + 120000; gastStart(s, host); }   // de ander moet het spel ook nog laden
			s.pjWeg = true;      // (de makelaar is hier niet nodig: de geheime kamer kennen we al)
			relaysStart(s);
		});
	}

	// ---------------------------------------------------------------- voor de vriendenlijst van de site (vrienden.js)
	window.zaptorNet = {
		kan: function () { if (!nostrKan() || !enc) return false; nostrStart(); klok(); return true; },
		maak: nostrBericht, sleutel: function (h) { return N0.van(h); }, soort: NOSTR_SOORT, relays: RELAYS.filter(function (r) { return !/mqtt$/.test(r); })
	};

	// ---------------------------------------------------------------- mag je online? (beheer.js: blokkeringen en de noodknop van de eigenaar)
	var hierPad = document.currentScript && document.currentScript.src ? document.currentScript.src.replace(/[^\/]*$/, "") : "", beheerP = null;
	function scriptje(naam) { return new Promise(function (klaar) { var s = document.createElement("script"); s.src = hierPad + naam; s.onload = s.onerror = klaar; document.head.appendChild(s); }); }
	function beheer() {
		if (!beheerP) beheerP = window.ZAPTOR_BEHEER ? Promise.resolve() : scriptje("beheer_sleutel.js").then(function () { return scriptje("beheer.js"); });
		return beheerP.then(function () { return window.ZAPTOR_BEHEER; });
	}
	function poort(s, verder) {
		s.poort = true;
		try { localStorage.setItem("zaptor_onl", String(nu())); } catch (e) {}      // (de pagina rond het spel weet dan dat je online speelt)
		beheer().then(function (b) { return b ? b.magOnline() : ""; }).catch(function () { return ""; }).then(function (w) { if (S !== s) return; s.poort = false; s.start = nu(); if (w) fout(s, w); else verder(); });
	}
	// ---------------------------------------------------------------- voor Godot
	window.zaptorOnline = {
		// staat er een uitnodiging van een vriend klaar voor dit spel?
		uitgenodigd: function (spel) { return !!uitnodiging(String(spel)); },
		maak: function (spel, max) {
			var s = nieuweSessie("host", spel, max);
			if (!window.WebSocket || !kanSleutel) { fout(s, "deze browser kan niet veilig online spelen"); return; }
			poort(s, function () { nieuweCode(s); pjStart(s); relaysStart(s); });
		},
		doeMee: function (spel, code) {
			var s = nieuweSessie("gast", spel);
			s.code = st.code = String(code).replace(/[^0-9]/g, "").slice(0, 4);
			if (!window.WebSocket || !kanSleutel) { fout(s, "deze browser kan niet veilig online spelen"); return; }
			if (s.code.length !== 4) { fout(s, "de code heeft 4 cijfers"); return; }
			poort(s, function () {
				s.codeVast = true;
				s.deadline = nu() + ZOEK_WACHT;
				gastStart(s, "zaptor3-" + s.spel + "-" + s.code);
				s.pjWeg = true;
				relaysStart(s);
			});
		},
		zoek: function (spel, max) {
			var u = uitnodiging(String(spel));
			if (u) { naarVriend(spel, u, max); return; }
			var s = nieuweSessie("host", spel, max);
			if (!window.WebSocket || !kanSleutel) { fout(s, "deze browser kan niet veilig online spelen"); return; }
			poort(s, function () { s.zoek = true; s.start = nu(); zaalLuister(s, 1200 + Math.random() * 1300); relaysStart(s); });
		},
		// host: geen nieuwe gasten meer (bv. als de race begint) / weer wel (terug in de wachtkamer)
		sluit: function () { var s = S; if (!s || s.rol !== "host") return; s.open = false; if (s.max > 2) st.open = false; abonneerAlle(s); },
		open: function () { var s = S; if (!s || s.rol !== "host") return; s.open = true; if (s.max > 2) st.open = true; s.roepWacht = 0; abonneerAlle(s); },
		status: function () {
			var s = S;
			if (s && st.s === "verbonden") {
				// (host met meer gasten: hoe lang we niets hoorden van de gast die het laatst iets zei, en de gemiddelde ping)
				var stil = 1e9, ping = 0, n = 0;
				for (var i = 0; i < s.paren.length; i++) {
					var p = s.paren[i];
					if (!p.verb) continue;
					stil = Math.min(stil, nu() - p.gehoord);
					if (p.vast) { ping += rs(p, p.vast.i).rtt; n++; }
				}
				st.stil = stil < 1e9 ? stil / 1000 : 0; st.ping = n ? Math.round(ping / n) : 0;
			} else { delete st.stil; delete st.ping; }
			return JSON.stringify(st);
		},
		info: function () {
			var s = S;
			if (!s) return "geen sessie";
			var uit = st.weg + " pj:" + (s.pjOpen ? "open" : s.pjWeg ? "weg" : "-") + (s.zoek ? " zaal:" + s.fase + (s.code ? ":" + s.code : "") + (zaalAan(s) ? " luistert" : "") + (s.fase === "wacht" && kamerVrij(s) ? " roept" : "") : "");
			if (!s.paren.length) uit += " relays:" + s.relays.map(function (x) { return x.klaar ? "+" : x.verb ? "~" : "-"; }).join(" ");
			s.paren.forEach(function (p) {
				uit += (s.paren.length > 1 || veel(s) ? " [" + (p.nr || "?") + "]" : "") + " relays:" + s.relays.map(function (x) {
					var q = rs(p, x.i);
					return (x.klaar ? "+" : x.verb ? "~" : "-") + (nu() - q.laatst < 5000 ? "!" : "") + (q.rtt ? Math.round(q.rtt) : "") + (x === p.vast ? "*" : "") + (x.geweigerd ? "(" + x.geweigerd + ")" : "");
				}).join(" ") + " uit:" + p.uit.length + " in:" + p.inN;
			});
			return uit;
		},
		// hoeveel berichten stuurden we naar elke doorgeefserver (voor de tests: blijft het onder de limiet?)
		teller: function () { var s = S; return JSON.stringify(s ? s.relays.map(function (r) { return { url: r.url, naar: r.tel, ev: r.ev || 0 }; }) : []); },
		stuur: function (tekst, zeker) {
			var s = S;
			if (!s || st.s !== "verbonden") return false;
			var ok = false;
			for (var i = 0; i < s.paren.length; i++) if (s.paren[i].verb && stuurPaar(s, s.paren[i], String(tekst), zeker)) ok = true;
			return ok;
		},
		stuurNaar: function (k, tekst, zeker) {
			var s = S;
			if (!s || st.s !== "verbonden") return false;
			for (var i = 0; i < s.paren.length; i++) {
				var p = s.paren[i];
				if (p.verb && (s.rol === "gast" || p.nr === Number(k))) return stuurPaar(s, p, String(tekst), zeker);
			}
			return false;
		},
		lees: function () { var l = inbox; inbox = []; inboxGroot = 0; return JSON.stringify(l); },
		stop: function (paginaWeg) {
			var s = S;
			if (s) {
				if (s.vriend && paginaWeg !== true) uitnodigingWeg();      // zelf gestopt: niet opnieuw vanzelf verbinden
				for (var i = 0; i < s.paren.length; i++) {
					var p = s.paren[i];
					relayAlle(s, p, p.dag || C + "bye");      // ("dag" ligt al versleuteld klaar: bij het sluiten van de pagina is er geen tijd meer)
					if (p.ander && !p.verb) pjZend(s, p.ander, "LEAVE", {});
				}
			}
			stopSessie();
			inbox = []; inboxGroot = 0;
			st = leegSt();
		}
	};
	// alleen voor tests: storingen nabootsen
	if (window.zaptorOnlineTest) window.zaptorOnline._test = {
		breekRelay: function (i) { if (S && S.relays[i] && S.relays[i].ws) S.relays[i].ws.close(); },
		breekAlles: function () { if (S) { for (var i = 0; i < S.relays.length; i++) if (S.relays[i].ws) S.relays[i].ws.close(); } }
	};
	window.addEventListener("pagehide", function () { if (st.s !== "uit") window.zaptorOnline.stop(true); });
})();
