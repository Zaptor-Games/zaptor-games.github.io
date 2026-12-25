/* Zaptor Games: houdt de games vlot op trage computers (wordt in elke game geladen, vóór de game start).
 * - Grafiek "Automatisch": we meten tijdens het spelen hoe vlot het loopt. Te traag? Dan tekent de 3D-game
 *   meteen met minder pixels (window.zaptorTraagStap, gelezen door online.gd) en start hij de volgende keer in "Licht".
 * - Tekent de browser zonder grafische kaart (software), dan meteen de lichte stand.
 * De games lezen window.zaptorZwak (true = lichte grafiek kiezen).
 */
(function () {
	"use strict";
	// ---- het Godot-programma (index.wasm, 25 MB) gecomprimeerd downloaden: index.wasm.gz is maar ~6 MB.
	// De browser pakt het zelf uit. Lukt dat niet (oude browser, bestand ontbreekt...), dan gewoon het gewone bestand.
	// ZWAAR: het adres bij GitHub (Zaptor Beheer vult het in bij Zet online). Via het oude adres halen we de zware
	// bestanden rechtstreeks daar, want elke MB via Netlify kost credits. Lukt dat niet, dan gewoon van de site zelf.
	(function () {
		var ZWAAR = "https://zaptor-games.github.io/";
		if (!window.fetch || !window.Response) return;
		var gewoon = window.fetch.bind(window), geenGz = !window.DecompressionStream || !window.ReadableStream, geenVer = false;
		function ver(u) {
			if (!ZWAAR || geenVer) return "";
			try { var a = new URL(u, location.href); return a.origin !== location.origin || a.origin === new URL(ZWAAR).origin ? "" : ZWAAR + a.pathname.slice(1); } catch (e) { return ""; }
		}
		function goed(r) { if (!r.ok) throw new Error("niet gevonden"); return r; }
		function haal(u, init) {
			if (geenGz || !/index\.wasm$/.test(u)) return gewoon(u, init);
			return gewoon(u + ".gz").then(function (r) {
				if (!r.ok || !r.body) throw new Error("geen gz");
				// heeft de server het al uitgepakt (Content-Encoding: gzip)? dan is het al gewone wasm
				var s = /gzip/i.test(r.headers.get("Content-Encoding") || "") ? r.body : r.body.pipeThrough(new DecompressionStream("gzip"));
				var lezer = s.getReader();
				var veilig = new ReadableStream({
					pull: function (c) {
						return lezer.read().then(function (x) { if (x.done) c.close(); else c.enqueue(x.value); },
							function (e) { geenGz = true; geenVer = true; c.error(e); });   // bij een fout probeert Godot opnieuw, dan zonder gz
					}
				});
				return new Response(veilig, { status: 200, headers: { "Content-Type": "application/wasm" } });
			}).catch(function () { if (ZWAAR && u.indexOf(ZWAAR) === 0) throw new Error("ver lukt niet"); geenGz = true; return gewoon(u, init); });
		}
		window.fetch = function (url, init) {
			var u = typeof url === "string" ? url : "";
			if (init || !/(^|\/)index\.(wasm|pck)$/.test(u)) return gewoon(url, init);   // alleen de lader van Godot
			var v = ver(u);
			return v ? haal(v).then(goed).catch(function () { geenVer = true; return haal(u); }) : haal(u);
		};
	})();
	var S = "zaptor_instellingen", T = "zaptor_traag";
	var inst = {};
	try { inst = JSON.parse(localStorage.getItem(S) || "{}") || {}; } catch (e) {}
	// de keuze in de game zelf (zaptor_grafiek, per map: scripts/grafiek.gd) gaat voor op die van de site
	var perGame = "";
	try { perGame = (JSON.parse(localStorage.getItem("zaptor_grafiek") || "{}") || {})[location.pathname.split("/").slice(-2)[0]] || ""; } catch (e) {}
	var keuze = ["auto", "licht", "mooi", "ultra"].indexOf(perGame) >= 0 ? perGame : inst.grafiek === "licht" || inst.grafiek === "mooi" ? inst.grafiek : "auto";
	var fps30 = inst.fps === 30;

	// ---- meetstand (alleen voor tests): ?bench=1&grafiek=licht|mooi
	// de game start dan meteen een potje dat vanzelf speelt; hier tellen we hoe lang elk beeld duurt
	var q = {};
	try { location.search.replace(/^\?/, "").split("&").forEach(function (d) { var p = d.split("="); if (p[0]) q[p[0]] = decodeURIComponent(p[1] || ""); }); } catch (e) {}
	if (q.bench) {
		window.zaptorBench = true;
		if (q.grafiek === "licht" || q.grafiek === "mooi" || q.grafiek === "ultra") keuze = q.grafiek;
		var m = window.zaptorMeting = { tijden: [], start: 0 };
		var vb = 0;
		(function meet(nu) {
			var s = document.getElementById("status");
			var loopt = !!document.querySelector("canvas") && (!s || s.style.visibility === "hidden" || s.style.display === "none");
			if (loopt && !document.hidden) {
				if (!m.start) m.start = nu;
				if (vb) m.tijden.push(Math.round((nu - vb) * 10) / 10);
				vb = nu;
			} else vb = 0;
			requestAnimationFrame(meet);
		})(0);
		// samenvatting vanaf een bepaald moment (ms na de start van het spel)
		m.samen = function (vanafMs) {
			var t = [], som = 0, tot = 0, i;
			for (i = 0; i < m.tijden.length; i++) { tot += m.tijden[i]; if (tot >= vanafMs) t.push(m.tijden[i]); }
			if (!t.length) return { beelden: 0 };
			var s2 = t.slice().sort(function (a, b) { return a - b; });
			for (i = 0; i < t.length; i++) som += t[i];
			return { beelden: t.length, sec: Math.round(som / 100) / 10, fps: Math.round(t.length / (som / 1000) * 10) / 10,
				mediaan: s2[Math.floor(s2.length / 2)], p95: s2[Math.floor(s2.length * 0.95)], max: s2[s2.length - 1],
				boven50: t.filter(function (x) { return x > 50; }).length, boven100: t.filter(function (x) { return x > 100; }).length,
				boven250: t.filter(function (x) { return x > 250; }).length };
		};
	}

	function softwareTekenen() {
		try {
			var c = document.createElement("canvas");
			var gl = c.getContext("webgl");
			if (!gl) return true;
			var i = gl.getExtension("WEBGL_debug_renderer_info");
			var r = i ? String(gl.getParameter(i.UNMASKED_RENDERER_WEBGL)) : "";
			var weg = gl.getExtension("WEBGL_lose_context");
			if (weg) weg.loseContext();
			return /swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic/i.test(r);
		} catch (e) { return false; }
	}

	var traag = false;
	try { traag = localStorage.getItem(T) === "1"; } catch (e) {}
	var software = keuze !== "mooi" && keuze !== "ultra" && softwareTekenen();
	window.zaptorGrafiek = keuze;
	window.zaptorZwak = keuze === "licht" || (keuze === "auto" && (traag || software));
	window.zaptorTraagStap = 0;

	if (keuze !== "auto" || q.bench) return;

	// ---- meten tijdens het spelen
	var grens = fps30 ? 45 : 24;      // ms per beeld: trager dan ~40 beelden/s (of ~22 bij de 30-stand)
	var stappen = 2;
	var stap = 0, vorig = 0, tijden = [], vanaf = 0;
	function gameLoopt() {
		var s = document.getElementById("status");
		return !!document.querySelector("canvas") && (!s || s.style.visibility === "hidden" || s.style.display === "none");
	}
	function melding(tekst) {
		try {
			var m = document.createElement("div");
			m.textContent = tekst;
			m.style.cssText = "position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:99;background:rgba(10,18,32,.88);color:#f4f7fb;font:800 14px Nunito,system-ui,sans-serif;padding:8px 14px;border-radius:999px;border:1px solid rgba(198,255,61,.5);pointer-events:none;transition:opacity .6s";
			document.body.appendChild(m);
			setTimeout(function () { m.style.opacity = "0"; }, 3500);
			setTimeout(function () { m.remove(); }, 4300);
		} catch (e) {}
	}
	function tik(nu) {
		if (stap >= stappen) return;
		if (document.hidden || !gameLoopt()) { vorig = 0; vanaf = 0; tijden = []; requestAnimationFrame(tik); return; }
		if (!vanaf) vanaf = nu + 4000;               // eerst 4 s laten opwarmen
		if (vorig && nu > vanaf) {
			var d = nu - vorig;
			if (d < 250) tijden.push(d);             // grote haperingen (laden, tabblad wissel) niet meetellen
			if (tijden.length >= 150) {
				var s = tijden.slice().sort(function (a, b) { return a - b; });
				if (s[Math.floor(s.length / 2)] > grens) {
					stap++;
					window.zaptorTraagStap = stap;
					window.zaptorZwak = true;
					try { localStorage.setItem(T, "1"); } catch (e) {}
					melding(stap === 1 ? "Het spel liep traag: we zetten de grafiek lichter" : "Nog wat lichter gezet. Volgende keer start het spel in de lichte grafiek.");
					vanaf = nu + 3000;
				}
				tijden = [];
			}
		}
		vorig = nu;
		requestAnimationFrame(tik);
	}
	requestAnimationFrame(tik);
})();

/* Schuiven in de games: het muiswieltje, de touchpad en je vinger moeten bij de game komen, niet bij de pagina.
 * - Godot laat het eerste wieltje vallen als de game nog niet "aangeklikt" is (dan schoof de pagina erachter).
 *   Daarom geven we de game de focus zodra de muis erboven draait, en schuift de pagina nooit mee.
 * - Op een gsm of aanraakscherm: niet inzoomen met twee vingers, niet terugveren en niet "omlaag trekken om te vernieuwen".
 */
(function () {
	"use strict";
	var stijl = document.createElement("style");
	stijl.textContent = "html,body{overscroll-behavior:none;touch-action:none}#canvas{touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}";
	(document.head || document.documentElement).appendChild(stijl);
	function canvas(e) { return e && e.target && e.target.id === "canvas" ? e.target : null; }
	function focus(c) { if (c && document.activeElement !== c) { try { c.focus({ preventScroll: true }); } catch (x) { c.focus(); } } }
	// (vóór Godot zelf: in de "capture"-fase van het venster)
	window.addEventListener("wheel", function (e) { var c = canvas(e); if (!c) return; focus(c); e.preventDefault(); }, { capture: true, passive: false });
	window.addEventListener("pointerdown", function (e) { focus(canvas(e)); }, true);
	// Safari: knijpen om in te zoomen
	["gesturestart", "gesturechange"].forEach(function (n) { document.addEventListener(n, function (e) { e.preventDefault(); }, { passive: false }); });
	// twee vingers op het spel: nooit de pagina laten zoomen
	document.addEventListener("touchmove", function (e) { if (e.touches && e.touches.length > 1 && canvas(e)) e.preventDefault(); }, { passive: false });
})();

/* De anonieme teller (teller.js): telt in de game (alleen na een JA op de site), verstuurt nooit tijdens het spelen. */
(function () {
	if (window.ZAPTOR_TELLER) return;
	var c = document.currentScript;
	if (!c || !c.src) return;
	var s = document.createElement("script");
	s.src = c.src.replace(/[^\/]*$/, "") + "teller.js";
	s.async = true;
	document.head.appendChild(s);
})();