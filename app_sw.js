/* Zaptor Games als app (APP): de "helper" van de browser (service worker).
   Doel: de site start snel en overleeft een slechte verbinding, MAAR toont nooit een oude game na "Zet site online".

   Hoe:
   - app_versie.json (gemaakt bij Zet site online, door Zaptor Beheer: een afdruk van alle bestanden) zegt welke versie er online staat.
     Bij elke pagina die opent kijkt de helper dat na (zonder cache). Is de versie anders, dan gooit hij ALLES weg wat hij bewaard had.
   - Pagina's, scripts, games (.pck, .wasm, .js): eerst van het net (altijd nagekeken bij de server), en alleen als dat niet lukt
     de bewaarde kopie. Een pagina die te lang (3,5 s) op zich laat wachten, komt uit het bewaarde (dezelfde versie), de nieuwe
     komt dan de volgende keer.
   - Plaatjes en lettertypes: uit het bewaarde (ze horen bij de bewaarde versie en worden mee weggegooid bij een nieuwe versie).
   - GROTE bestanden (de webmotor index.wasm.gz, de .pck van elke game, grote plaatjes en scripts) hebben een afdruk (SHA-256)
     in afdruk.json (gemaakt door bouw_website.ps1 en opnieuw door Zet site online, met dezelfde "v" als app_versie.json).
     Die bewaren we in een aparte kast (app-afdruk) die NIET weggegooid wordt bij een nieuwe versie: staat de afdruk van nu
     al in de kast, dan komt het bestand meteen daaruit, zonder internet. We bewaren alleen wat precies de afdruk heeft
     (nagerekend), en gooien alleen weg wat niet meer in afdruk.json staat. Zo downloadt na "Zet site online" niemand
     de webmotor (6 MB) of een game opnieuw als die niet veranderde. De adressen blijven gewoon dezelfde (oude pagina's werken).
   - Zonder internet en zonder bewaarde kopie: app_offline.html.
   - Nooit: andere websites (relays, ...), de Zaptor Launcher (/zl/, /groot/), app_versie.json zelf, posts.
   - Raakt nooit de caches van anderen aan (bv. die van de Godot-helper van Zombiewoud in /spel/).
   Er wordt niets verstuurd: alles blijft in de browser van de speler. */
"use strict";

var VOOR = "app-v-";                 // onze caches heten app-v-<versie>
var META = "app-meta";               // hierin onthouden we welke versie we hebben
var BASIS = self.registration.scope; // (de map van de site)
var VERSIE_URL = new URL("app_versie.json", BASIS).href;
var OFFLINE_URL = new URL("app_offline.html", BASIS).href;
var SCHIL = ["./", "index.html", "speel.html", "app_offline.html", "games.js", "zaptor.css", "app.js", "evenement.js", "evenement_opdrachten.js", "winterweken.js", "winterweken.html", "zaptorlevel.js", "zaptorlevel.html","instellingen.js", "app.webmanifest",
	"beelden/zaptor_logo.png", "beelden/app/app_icoon_192.png", "fonts/LilitaOne.woff2", "fonts/Nunito-ExtraBold.woff2"];
var NAV_WACHT = 3500;                // zo lang wachten op een pagina voor we de bewaarde tonen
var VERSIE_WACHT = 4000;             // zo lang wachten op app_versie.json
var MAX_BEWAAR = 20 * 1024 * 1024;   // grotere bestanden (de gewone index.wasm van 26 MB) niet bewaren: de browser heeft die al
var BEELD = /\.(png|jpe?g|webp|gif|svg|ico|woff2?)$/i;
var NOOIT = /^\/(zl|groot)(\/|$)/;   // de Zaptor Launcher heeft zijn eigen bestanden
var AFDRUK = "app-afdruk";           // grote bestanden met een afdruk: blijven over versies heen bewaard
var AFDRUK_URL = new URL("afdruk.json", BASIS).href;
var GROOT = /\.(wasm|pck|gz|js|png|jpe?g|webp|woff2|ogg|mp3|wav)$/i;   // (alleen wat in afdruk.json staat telt)
var NAKIJKEN = 10 * 60 * 1000;       // zo lang geloven we een versie die we bij de server nakeken

var huidig = null, bezig = null, bevestigd = "", bevestigdOp = 0, lijst = null, lijstBezig = null, lijstMis = { v: "", t: 0 };

function wacht(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }
function metTijd(p, ms) { return Promise.race([p, wacht(ms).then(function () { throw new Error("te laat"); })]); }

// ------------------------------------------------------------ versie
function leesVersie() {
	if (huidig) return Promise.resolve(huidig);
	return caches.open(META).then(function (c) { return c.match("versie"); }).then(function (r) { return r ? r.text() : null; })
		.then(function (v) { if (v) huidig = v; return v; }).catch(function () { return null; });
}
function zetVersie(v) {
	huidig = v;
	return caches.open(META).then(function (c) { return c.put("versie", new Response(v, { headers: { "Content-Type": "text/plain" } })); });
}
// de versie die NU online staat (null = weten we niet, bv. geen internet; "geen" = er is geen app_versie.json, zoals lokaal)
function haalVersie() {
	return metTijd(fetch(VERSIE_URL, { cache: "no-store", credentials: "same-origin" }), VERSIE_WACHT).then(function (r) {
		if (r.status === 404) return "geen";
		if (!r.ok) return null;
		return r.json().then(function (j) { var v = j && typeof j.v === "string" ? j.v.slice(0, 80) : ""; return /^[A-Za-z0-9._-]+$/.test(v) ? v : null; });
	}).catch(function () { return null; });
}
function ruimOp(v) {
	return caches.keys().then(function (l) {
		return Promise.all(l.filter(function (k) { return k.indexOf(VOOR) === 0 && k !== VOOR + v; }).map(function (k) { return caches.delete(k); }));
	});
}
// kijk na of er een nieuwe versie online staat; zo ja: alles van vroeger weg (en de open pagina's horen het)
function kijkVersie() {
	if (bezig) return bezig;
	bezig = Promise.all([haalVersie(), leesVersie()]).then(function (x) {
		var nu = x[0], oud = x[1];
		if (!nu) return { v: oud || "geen", onbekend: true };
		bevestigd = nu; bevestigdOp = Date.now();
		if (nu === oud) return { v: nu };
		return zetVersie(nu).then(function () { return ruimOp(nu); }).then(function () {
			return self.clients.matchAll({ type: "window" }).then(function (l) { l.forEach(function (c) { c.postMessage({ zaptorApp: "nieuw", v: nu }); }); });
		}).then(function () { return { v: nu, veranderd: true }; });
	}).then(function (r) { bezig = null; return r; }, function () { bezig = null; return { v: huidig || "geen", onbekend: true }; });
	return bezig;
}
function bak() { return leesVersie().then(function (v) { return caches.open(VOOR + (v || "geen")); }); }

// ------------------------------------------------------------ grote bestanden met een afdruk (afdruk.json)
// het pad van een adres binnen de site ("spel/index.wasm.gz"), zonder ?...
function padVan(url) {
	try {
		var u = new URL(url), b = new URL(BASIS);
		if (u.origin !== b.origin || u.pathname.indexOf(b.pathname) !== 0) return "";
		return decodeURIComponent(u.pathname.slice(b.pathname.length));
	} catch (e) { return ""; }
}
function afdrukAdres(pad, h) { return new URL(pad, BASIS).href + "?zh=" + h; }
function hex(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (x) { return (x < 16 ? "0" : "") + x.toString(16); }).join(""); }
function netjesLijst(j, v) {
	if (!j || j.v !== v || !j.a || typeof j.a !== "object") return null;
	var a = {};
	Object.keys(j.a).forEach(function (p) { if (typeof j.a[p] === "string" && /^[0-9a-f]{32}$/.test(j.a[p]) && p.length < 300) a[p] = j.a[p]; });
	return { v: v, a: a };
}
// de afdrukken van versie v (null = weten we niet: dan doen we zoals vroeger)
function leesLijst(v) {
	if (!v || v === "geen") return Promise.resolve(null);
	if (lijst && lijst.v === v) return Promise.resolve(lijst);
	if (lijstBezig && lijstBezig.v === v) return lijstBezig.p;
	if (lijstMis.v === v && Date.now() - lijstMis.t < 60000) return Promise.resolve(null);   // (net mislukt: niet bij elk bestand opnieuw vragen)
	var p = caches.open(META).then(function (c) { return c.match("afdruk"); }).then(function (r) { return r ? r.json() : null; }).catch(function () { return null; })
		.then(function (j) {
			var l = netjesLijst(j, v);
			if (l) return (lijst = l);
			return metTijd(fetch(AFDRUK_URL, { cache: "no-store", credentials: "same-origin" }), VERSIE_WACHT).then(function (r) { return r.ok ? r.json() : null; }).then(function (j2) {
				var l2 = netjesLijst(j2, v);
				if (!l2) return null;      // (geen afdruk.json, of nog die van een andere versie: niets geloven)
				lijst = l2;
				return caches.open(META).then(function (c) { return c.put("afdruk", new Response(JSON.stringify(l2), { headers: { "Content-Type": "application/json" } })); })
					.then(function () { return snoei(l2); }).then(function () { return l2; }, function () { return l2; });
			}).catch(function () { return null; });
		}).then(function (l) { if (lijstBezig && lijstBezig.p === p) lijstBezig = null; if (!l) lijstMis = { v: v, t: Date.now() }; return l; });
	lijstBezig = { v: v, p: p };
	return p;
}
// alleen weggooien wat niet meer gebruikt wordt (niet meer met die afdruk in de lijst staat)
function snoei(l) {
	return caches.open(AFDRUK).then(function (c) {
		return c.keys().then(function (ks) {
			return Promise.all(ks.map(function (k) {
				var u = new URL(k.url), h = u.searchParams.get("zh") || "", p = padVan(k.url);
				if (l.a[p] !== h) return c.delete(k);
			}));
		});
	}).catch(function () {});
}
// de versie die nu online staat (zonder elke keer bij de server te vragen)
function versieNu() {
	if (bezig) return bezig;
	if (bevestigd && Date.now() - bevestigdOp < NAKIJKEN) return Promise.resolve({ v: bevestigd });
	return kijkVersie();
}
function bewaarAfdruk(pad, h, res) {
	if (!res || !res.ok || res.type !== "basic" || res.redirected) return Promise.resolve();
	if (+(res.headers.get("Content-Length") || 0) > MAX_BEWAAR) return Promise.resolve();
	return res.arrayBuffer().then(function (buf) {
		if (buf.byteLength > MAX_BEWAAR) return;
		return crypto.subtle.digest("SHA-256", buf).then(function (d) {
			if (hex(d).slice(0, 32) !== h) return;      // niet precies wat in de lijst staat (bv. net een nieuwere versie): niet bewaren
			return caches.open(AFDRUK).then(function (c) {
				var kop = { "Content-Type": res.headers.get("Content-Type") || "application/octet-stream", "Content-Length": String(buf.byteLength) };
				return c.put(afdrukAdres(pad, h), new Response(buf, { status: 200, headers: kop })).then(function () {
					// de vorige versie van dit bestand mag weg
					return c.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return padVan(k.url) === pad && k.url !== afdrukAdres(pad, h); }).map(function (k) { return c.delete(k); })); });
				});
			});
		});
	}).catch(function () {});
}
// een groot bestand: uit de afdruk-kast als de afdruk van nu er al in zit, anders van het net (en dan bewaren)
function groot(e, pad) {
	var req = e.request;
	// (niet te lang wachten: trage verbinding = gewoon zoals vroeger, eerst het net)
	var lijstNu = versieNu().then(function (info) { return info && !info.onbekend ? leesLijst(info.v) : null; }, function () { return null; });
	return Promise.race([lijstNu, wacht(2500).then(function () { return null; })]).then(function (l) {
		var h = l && l.a[pad];
		if (!h) return BEELD.test(pad) ? beeld(e) : eerstNet(e);      // (geen lijst, bv. trage verbinding: zoals vroeger)
		return caches.open(AFDRUK).then(function (c) { return c.match(afdrukAdres(pad, h)); }).catch(function () { return null; }).then(function (b) {
			if (b) return b;
			var vraag;
			try { vraag = new Request(req, { cache: "no-cache" }); } catch (x) { vraag = req; }
			return fetch(vraag).then(function (r) {
				if (r.ok) e.waitUntil(bewaarAfdruk(pad, h, r.clone()));
				return r;
			}, function (fout) {
				return bewaard(req.url, false).then(function (b2) { return b2 || afdrukZonderNet(req.url); }).then(function (b3) { if (b3) return b3; throw fout; });
			});
		});
	});
}
// zonder internet: elke bewaarde versie van dit bestand is beter dan niets
function afdrukZonderNet(url) {
	return caches.open(AFDRUK).then(function (c) { return c.match(new URL(padVan(url) || "-", BASIS).href, { ignoreSearch: true }); }).catch(function () { return null; });
}

// ------------------------------------------------------------ bewaren en terugvinden
function bewaar(url, res) {
	if (!res || !res.ok || res.type !== "basic" || res.redirected) return Promise.resolve();
	var n = +(res.headers.get("Content-Length") || 0);
	if (n > MAX_BEWAAR) return Promise.resolve();
	return bak().then(function (c) {
		// grote bestanden niet elke keer opnieuw wegschrijven als ze niet veranderd zijn
		if (n < 1000000) return c.put(url, res);
		return c.match(url).then(function (oud) {
			var h = function (r, k) { return r.headers.get(k) || ""; };
			if (oud && h(oud, "Content-Length") === h(res, "Content-Length") && h(oud, "ETag") === h(res, "ETag") && h(oud, "Last-Modified") === h(res, "Last-Modified")) return;
			return c.put(url, res);
		});
	}).catch(function () {});
}
function bewaard(url, losVraag) {
	return bak().then(function (c) {
		return c.match(url).then(function (r) { return r || (losVraag ? c.match(url, { ignoreSearch: true }) : null); });
	}).catch(function () { return null; });
}

// ------------------------------------------------------------ installeren: de schil van de site al bewaren
self.addEventListener("install", function (e) {
	e.waitUntil(haalVersie().then(function (v) {
		return leesVersie().then(function (oud) { return v || oud || "geen"; });
	}).then(function (v) {
		return zetVersie(v).then(function () { return caches.open(VOOR + v); });
	}).then(function (c) {
		return Promise.all(SCHIL.map(function (u) {
			var url = new URL(u, BASIS).href;
			return fetch(url, { cache: "no-cache", credentials: "same-origin" }).then(function (r) { if (r.ok && !r.redirected) return c.put(url, r); }).catch(function () {});
		}));
	}).then(function () { return self.skipWaiting(); }));
});
self.addEventListener("activate", function (e) {
	e.waitUntil(leesVersie().then(function (v) { return ruimOp(v || "geen"); }).then(function () { return self.clients.claim(); }));
});

// ------------------------------------------------------------ elke vraag van een pagina
self.addEventListener("fetch", function (e) {
	var req = e.request;
	if (req.method !== "GET" || req.headers.has("range")) return;
	var url = new URL(req.url);
	if (url.origin !== self.location.origin) return;                 // relays, andere sites: niet aankomen
	if (NOOIT.test(url.pathname)) return;
	if (url.href.split("?")[0] === VERSIE_URL || /\/app_sw\.js$/.test(url.pathname)) return;
	if (req.mode === "navigate") { e.respondWith(pagina(e)); return; }
	if (url.href.split("?")[0] === AFDRUK_URL) return;
	var pad = GROOT.test(url.pathname) ? padVan(url.href) : "";
	if (pad) { e.respondWith(groot(e, pad)); return; }
	if (BEELD.test(url.pathname)) { e.respondWith(beeld(e)); return; }
	e.respondWith(eerstNet(e));
});

// een pagina (ook de game in het speelvenster): eerst het net, de versie meteen mee nakijken
function pagina(e) {
	var url = e.request.url;
	var versie = kijkVersie();
	e.waitUntil(versie);
	var net = fetch(url, { cache: "no-cache", credentials: "include", redirect: "follow" });
	var TE_LAAT = {};
	function klaar(r) {
		if (r.redirected) return Response.redirect(r.url, 302);      // (bv. /voetbal -> /voetbal/: de browser moet het nieuwe adres kennen)
		if (r.ok) { var kopie = r.clone(); e.waitUntil(versie.then(function () { return bewaar(url, kopie); })); }
		return r;
	}
	function zonderNet() {
		return bewaard(url, true).then(function (b) { return b || caches.match(OFFLINE_URL); }).then(function (b) {
			return b || new Response("<!doctype html><meta charset=\"utf-8\"><p>Geen internet. Probeer het zo nog eens.</p>", { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } });
		});
	}
	return Promise.race([net, wacht(NAV_WACHT).then(function () { return TE_LAAT; })]).then(function (r) {
		if (r !== TE_LAAT) return klaar(r);
		// het net is traag: de bewaarde kopie, behalve als er net een nieuwe versie bleek te zijn
		return Promise.race([versie, wacht(200).then(function () { return null; })]).then(function (info) {
			if (info && info.veranderd) return net.then(klaar, zonderNet);
			return bewaard(url, true).then(function (b) {
				if (!b) return net.then(klaar, zonderNet);
				e.waitUntil(net.then(function (r2) { if (r2.ok && !r2.redirected) return versie.then(function () { return bewaar(url, r2); }); }).catch(function () {}));
				return b;
			});
		});
	}, zonderNet);
}

// scripts, games, json: altijd eerst het net (nagekeken bij de server: geen oude game), bewaarde kopie alleen zonder net
function eerstNet(e) {
	var req = e.request, vraag;
	try { vraag = new Request(req, { cache: "no-cache" }); } catch (x) { vraag = req; }
	return fetch(vraag).then(function (r) {
		e.waitUntil(bewaar(req.url, r.clone()));
		return r;
	}, function (fout) {
		return bewaard(req.url, false).then(function (b) { return b || afdrukZonderNet(req.url); }).then(function (b) { if (b) return b; throw fout; });
	});
}

// plaatjes en lettertypes: eerst het bewaarde (van deze versie), anders het net
function beeld(e) {
	var req = e.request;
	return Promise.resolve(bezig).then(function () { return bewaard(req.url, false); }).then(function (b) {
		if (b) return b;
		return fetch(req).then(function (r) { e.waitUntil(bewaar(req.url, r.clone())); return r; });
	});
}
