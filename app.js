/* Zaptor Games als app (APP). Op elke pagina, bovenaan in <head>: <script src="app.js"></script>
   1. zet de helper aan (app_sw.js): snel starten en een slechte verbinding overleven, nooit een oude game;
   2. de strook "Zet Zaptor op je gsm" (Android/pc: installeerknop; iPhone/iPad: korte uitleg), alleen in <div id="app-strook" hidden></div>;
      in de app zelf wordt dat de strook "Verder spelen" (1 tik);
   3. starten vanuit de app: ./?app=1 (gewoon), ./?app=verder (meteen je laatste game), ./?app=kijker (meteen de topgame);
   4. de topgame in de kijker (uitgelicht.json, gekozen door de eigenaar in Zaptor Beheer) in <section id="app-kijker" hidden></section>.
   Er wordt NIETS verstuurd. Wat onthouden wordt, staat alleen in deze browser (localStorage zaptor_app_*).
   In de Zaptor Launcher doet dit bestand niets met de helper of de installeerknop (die heeft zijn eigen bestanden en venster). */
(function () {
	"use strict";
	if (window.ZAPTOR_APP) return;
	var script = document.currentScript, basis = script && script.src ? new URL("./", script.src).href : new URL("./", location.href).href;
	var launcher = !!window.zaptorLauncher || location.port === "47615" || location.port === "47699";
	var WEG_DAGEN = 14;

	// De vaste zinnen bij de topgame. Zaptor Beheer leest DEZE lijst (AppUitgelicht.cs): alleen hier aanpassen.
	// APP_ZINNEN_BEGIN
	var ZINNEN = {
		"nieuw": "Gloednieuw! Wees bij de eersten die het spelen.",
		"update": "Grote update: er is veel nieuws om te ontdekken!",
		"week": "De topgame van de week. Speel je mee?",
		"record": "Kan jij het record breken?",
		"samen": "Leuk om samen met je vrienden te spelen.",
		"kort": "Even tijd? Een potje duurt maar een paar minuten.",
		"event": "Er is nu iets speciaals te doen in deze game!"
	};
	// APP_ZINNEN_EINDE

	function lees(k, s) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? s : v; } catch (e) { return s; } }
	function schrijf(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
	function goedId(x) { return typeof x === "string" && /^[a-z0-9-]{2,24}$/.test(x); }
	function Z() { return window.ZAPTOR || null; }
	function game(id) { var z = Z(); return z && goedId(id) ? z.game(id) : null; }
	function speel(id) { return new URL("speel.html?game=" + encodeURIComponent(id), basis).href; }
	function isApp() { try { return navigator.standalone === true || matchMedia("(display-mode: standalone)").matches || matchMedia("(display-mode: minimal-ui)").matches; } catch (e) { return false; } }
	function isIos() { var u = navigator.userAgent || ""; return /iPhone|iPad|iPod/.test(u) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1); }
	function el(tag, cls, tekst) { var e = document.createElement(tag); if (cls) e.className = cls; if (tekst != null) e.textContent = tekst; return e; }

	// ------------------------------------------------------------ de topgame (uitgelicht.json)
	// {"soort":"zaptor-uitgelicht","v":1,"game":"<id of leeg>","zin":"<sleutel uit ZINNEN of leeg>","t":<ms>}
	function goedKijker(j) {
		if (!j || j.soort !== "zaptor-uitgelicht" || j.v !== 1) return null;
		var g = goedId(j.game) ? j.game : "";
		return { game: g, zin: Object.prototype.hasOwnProperty.call(ZINNEN, j.zin) ? j.zin : "", t: +j.t || 0 };
	}
	function bewaardeKijker() { return goedKijker(lees("zaptor_app_kijker", null) && Object.assign({ soort: "zaptor-uitgelicht", v: 1 }, lees("zaptor_app_kijker", null))); }
	function haalKijker() {
		return fetch(new URL("uitgelicht.json", basis).href, { cache: "no-cache" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (j) {
			var k = goedKijker(j); if (k) schrijf("zaptor_app_kijker", k); else if (j === null) { try { localStorage.removeItem("zaptor_app_kijker"); } catch (e) {} }
			return k;
		}).catch(function () { return bewaardeKijker(); });
	}

	// ------------------------------------------------------------ 3. starten vanuit de app
	var vraag = null;
	try { vraag = new URLSearchParams(location.search).get("app"); } catch (e) {}
	var opStart = /(^|\/)(index(\.html)?)?$/.test(location.pathname);
	if (vraag && opStart) {
		try { history.replaceState(null, "", location.pathname + location.hash); } catch (e) {}
		if (vraag === "verder" || vraag === "kijker") {
			var laatst = lees("zaptor_recent", [])[0], k0 = bewaardeKijker();
			var kies = function (k) {
				var id = vraag === "kijker" ? (k && k.game) || laatst : laatst || (k && k.game);
				if (goedId(id)) location.replace(speel(id)); else document.documentElement.style.visibility = "";      // (nog niets gespeeld en geen topgame: gewoon de startpagina)
			};
			document.documentElement.style.visibility = "hidden";     // (geen flits van de startpagina)
			setTimeout(function () { document.documentElement.style.visibility = ""; }, 4000);
			if (vraag === "kijker" && !(k0 && k0.game)) haalKijker().then(kies); else kies(k0);
		} else { try { sessionStorage.setItem("zaptor_app_start", "1"); } catch (e) {} }
	}

	// ------------------------------------------------------------ 1. de helper (service worker)
	if ("serviceWorker" in navigator && /^https?:$/.test(location.protocol)) {
		if (launcher) {
			// (in de launcher nooit: die toont zijn eigen kopie van de site; een oude helper van vroeger ruimen we op)
			navigator.serviceWorker.getRegistrations().then(function (l) { l.forEach(function (r) { var s = r.active || r.waiting || r.installing; if (s && /\/app_sw\.js$/.test(s.scriptURL)) r.unregister(); }); }).catch(function () {});
		} else {
			var zetAan = function () { navigator.serviceWorker.register(new URL("app_sw.js", basis).href, { scope: basis }).catch(function () {}); };
			if (document.readyState === "complete") zetAan(); else addEventListener("load", zetAan);
			navigator.serviceWorker.addEventListener("message", function (e) { if (e.data && e.data.zaptorApp === "nieuw") window.ZAPTOR_APP.versie = String(e.data.v || ""); });
		}
	}

	// ------------------------------------------------------------ 2. installeren
	var uitnodiging = null;
	addEventListener("beforeinstallprompt", function (e) {
		e.preventDefault();                 // (geen pop-up van de browser over een game heen: alleen onze eigen strook)
		if (launcher) return;
		uitnodiging = e; strook();
	});
	addEventListener("appinstalled", function () { uitnodiging = null; schrijf("zaptor_app_op_toestel", Date.now()); strook(); });

	function weg() { var t = +lees("zaptor_app_weg", 0); return t && Date.now() - t < WEG_DAGEN * 86400000; }
	function maakKnop(tekst, cls, doe) { var b = el("button", cls, tekst); b.type = "button"; b.addEventListener("click", doe); return b; }

	// (nep = alleen voor app_voorbeeld.html: "installeer", "ios" of "verder" tonen zonder echte gsm)
	var vastNep = null;
	function strook(nep, nepId) {
		var vak = document.getElementById("app-strook");
		if (!vak || launcher) return;
		if (typeof nep === "string") vastNep = [nep, nepId]; else if (vastNep) { nep = vastNep[0]; nepId = vastNep[1]; } else nep = "";
		vak.textContent = ""; vak.className = "app-strook"; vak.hidden = true;
		var app = nep === "verder" || (!nep && (isApp() || sessionStorage.getItem("zaptor_app_start") === "1"));
		if (app) {
			// in de app: met 1 tik verder met de laatste game (of de topgame)
			var id = (nep && nepId) || lees("zaptor_recent", [])[0], k = bewaardeKijker(), g = game(id) || game(k && k.game);
			if (!g) return;
			var a = el("a", "app-strook-k"); a.href = speel(g.id); a.style.setProperty("--k", g.kleur || "#c6ff3d");
			var im = el("img"); im.src = g.icoon; im.alt = ""; im.width = 44; im.height = 44;
			var s = el("span"); s.appendChild(el("small", null, game(id) ? "Verder spelen" : "Topgame in de kijker")); s.appendChild(el("b", "titel", g.naam));
			a.appendChild(im); a.appendChild(s); a.appendChild(el("em", "titel", "Speel"));
			vak.classList.add("app-verder"); vak.style.setProperty("--k", g.kleur || "#c6ff3d"); vak.appendChild(a); vak.hidden = false; return;
		}
		if (!nep && weg()) return;
		var t = el("span", "app-strook-t"), ic = el("img"); ic.src = new URL("beelden/app/app_icoon_96.png", basis).href; ic.alt = ""; ic.width = 44; ic.height = 44;
		if ((uitnodiging && !nep) || nep === "installeer") {
			t.appendChild(el("b", "titel", "Zaptor als app")); t.appendChild(el("small", null, "Speel met 1 tik vanaf je beginscherm. Gratis, geen account."));
			vak.appendChild(ic); vak.appendChild(t);
			vak.appendChild(maakKnop("Installeer", "app-knop titel", function () {
				var u = uitnodiging; uitnodiging = null; if (!u) return;
				u.prompt(); (u.userChoice || Promise.resolve({})).then(function (c) { if (c && c.outcome === "accepted") schrijf("zaptor_app_op_toestel", Date.now()); strook(); });
			}));
		} else if (nep === "ios" || (!nep && isIos())) {
			t.appendChild(el("b", "titel", "Zaptor op je beginscherm"));
			var u = el("small"); u.appendChild(document.createTextNode("Tik onderaan op ")); var d = el("i", "app-delen"); d.setAttribute("aria-label", "Delen"); u.appendChild(d);
			u.appendChild(document.createTextNode(" Delen en dan op ")); u.appendChild(el("b", null, "Zet op beginscherm")); u.appendChild(document.createTextNode("."));
			t.appendChild(u); vak.appendChild(ic); vak.appendChild(t);
		} else return;
		vak.appendChild(maakKnop("Niet nu", "app-knop zacht", function () { schrijf("zaptor_app_weg", Date.now()); vak.hidden = true; }));
		vak.hidden = false;
	}

	// ------------------------------------------------------------ 4. de topgame in de kijker
	function kijker(k) {
		var vak = document.getElementById("app-kijker");
		if (!vak) return;
		var g = k && game(k.game);
		if (!g) { vak.hidden = true; vak.textContent = ""; return; }
		if (vak.getAttribute("data-game") === g.id + "|" + k.zin && !vak.hidden) return;
		vak.setAttribute("data-game", g.id + "|" + k.zin);
		vak.textContent = ""; vak.className = "app-kijker"; vak.style.setProperty("--k", g.kleur || "#c6ff3d"); vak.setAttribute("aria-label", "Topgame in de kijker: " + g.naam);
		var foto = el("img", "app-kijker-foto"); foto.src = g.banner || g.beeld; foto.alt = ""; foto.decoding = "async";
		var t = el("div", "app-kijker-t");
		t.appendChild(el("span", "app-kijker-badge titel", "TOPGAME IN DE KIJKER"));
		var h = el("h2", "titel"); var ic = el("img"); ic.src = g.icoon; ic.alt = ""; ic.width = 56; ic.height = 56; h.appendChild(ic); h.appendChild(el("span", null, g.naam)); t.appendChild(h);
		t.appendChild(el("p", null, k.zin ? ZINNEN[k.zin] : g.kort));
		var kn = el("div", "app-kijker-knoppen");
		var a = el("a", "knop app-kijker-speel"); a.href = speel(g.id); a.appendChild(el("span", "pijl")); a.appendChild(document.createTextNode("Speel nu")); kn.appendChild(a);
		if (g.info) { var m = el("a", "knop zacht"); m.href = new URL(g.info, basis).href; m.textContent = "Meer over de game"; kn.appendChild(m); }
		t.appendChild(kn);
		var groot = el("img", "app-kijker-icoon"); groot.src = g.icoon; groot.alt = ""; groot.setAttribute("aria-hidden", "true");
		vak.appendChild(foto); vak.appendChild(t); vak.appendChild(groot);
		vak.hidden = false;
	}

	// ------------------------------------------------------------ opmaak (alleen voor de strook en de kijker)
	var css = ".app-strook{display:flex;align-items:center;gap:12px;margin-top:16px;padding:10px 12px 10px 14px;border-radius:8px;background:#151925;border:1px solid #232a3b;color:#fff;font-family:'Segoe UI',system-ui,-apple-system,Roboto,sans-serif}" +
		".app-strook[hidden],.app-kijker[hidden]{display:none}" +
		".app-strook>img{width:44px;height:44px;border-radius:6px;flex:none}" +
		".app-strook-t{flex:1;min-width:0}.app-strook-t>b{display:block;font-size:16px;font-weight:700;line-height:1.2}.app-strook-t small{display:block;font-size:14px;color:#aab2c5;line-height:1.4;margin-top:3px}" +
		".app-strook-t small b{color:#fff}.app-delen{display:inline-block;width:14px;height:14px;vertical-align:-2px;border:2px solid currentColor;border-top:0;border-radius:0 0 3px 3px;position:relative;margin:0 2px}" +
		".app-delen::before{content:'';position:absolute;left:50%;top:-5px;width:2px;height:11px;margin-left:-1px;background:currentColor}.app-delen::after{content:'';position:absolute;left:50%;top:-5px;width:6px;height:6px;margin-left:-4px;border:2px solid currentColor;border-right:0;border-bottom:0;transform:rotate(45deg)}" +
		".app-strook .app-knop{flex:none;min-height:38px;font:700 14px 'Segoe UI',system-ui,-apple-system,Roboto,sans-serif;padding:0 16px;border-radius:6px;border:1px solid #3d8bff;cursor:pointer;background:#3d8bff;color:#fff}.app-knop:hover{background:#5c9dff;border-color:#5c9dff}" +
		".app-strook .app-knop.zacht{background:transparent;color:#cfd5e2;border-color:#2c3448;font-weight:600}.app-knop.zacht:hover{background:rgba(255,255,255,.05);color:#fff}.app-knop:focus-visible,.app-strook-k:focus-visible{outline:2px solid #3d8bff;outline-offset:2px}" +
		".app-strook.app-verder{padding:0}" +
		".app-strook-k{flex:1;display:flex;align-items:center;gap:12px;padding:9px 10px 9px 12px;text-decoration:none;color:#fff;min-width:0}.app-strook-k img{width:44px;height:44px;border-radius:6px;flex:none}" +
		".app-strook-k span{flex:1;min-width:0}.app-strook-k small{display:block;font-size:13px;color:#6b748a}.app-strook-k b{display:block;font-size:16px;font-weight:700;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}" +
		".app-strook-k em{flex:none;font-style:normal;font-size:14px;font-weight:700;padding:9px 18px;border-radius:6px;background:#3d8bff;color:#fff}" +
		"@media (max-width:520px){.app-strook{gap:9px;padding:8px 8px 8px 10px}.app-strook>img{width:38px;height:38px}.app-strook-t>b{font-size:15px}.app-strook-t small{font-size:13px}.app-strook .app-knop{padding:0 11px}.app-strook .app-knop.zacht{font-size:13px;padding:0 9px}}" +
		"@media (max-width:560px){.app-strook{flex-wrap:wrap}.app-strook-t{flex-basis:calc(100% - 56px)}.app-strook .app-knop{flex:1 1 0;min-height:40px}}" +
		".app-kijker{position:relative;display:flex;align-items:flex-end;min-height:400px;margin-top:16px;padding:0 48px 52px;border-radius:8px;overflow:hidden;isolation:isolate;background:#151925;color:#fff;font-family:'Segoe UI',system-ui,-apple-system,Roboto,sans-serif}" +
		".app-kijker-foto{position:absolute;inset:0;z-index:-2;width:100%;height:100%;object-fit:cover}" +
		".app-kijker::before{content:'';position:absolute;inset:0;z-index:-1;background:linear-gradient(90deg,#0b0d12 0%,rgba(11,13,18,.78) 38%,rgba(11,13,18,0) 72%),linear-gradient(0deg,rgba(11,13,18,.55),transparent 35%)}" +
		".app-kijker-t{position:relative;max-width:460px;min-width:0}" +
		".app-kijker-badge{display:inline-block;font-size:12px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:#3d8bff}" +
		".app-kijker h2{display:flex;align-items:center;gap:12px;font-size:52px;font-weight:800;line-height:1;letter-spacing:-1px;margin:12px 0 14px}" +
		".app-kijker h2 span{min-width:0;overflow-wrap:anywhere}.app-kijker p{margin:0;color:#aab2c5;font-size:16px;line-height:1.5;max-width:460px}" +
		".app-kijker-knoppen{display:flex;flex-wrap:wrap;gap:10px;margin-top:24px}.app-kijker .knop{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:0 24px;text-decoration:none;font-size:15px;font-weight:700;border-radius:6px;border:1px solid #3d8bff;background:#3d8bff;color:#fff;white-space:nowrap}.app-kijker .knop:hover{background:#5c9dff;border-color:#5c9dff}" +
		".app-kijker .knop.zacht{background:transparent;border-color:#2c3448;color:#cfd5e2;font-weight:600}.app-kijker .knop.zacht:hover{background:rgba(255,255,255,.05);color:#fff}.app-kijker .knop:focus-visible{outline:2px solid #3d8bff;outline-offset:2px}" +
		".app-kijker .pijl{width:0;height:0;border-left:9px solid currentColor;border-top:6px solid transparent;border-bottom:6px solid transparent}" +
		".app-kijker .app-kijker-icoon,.app-kijker h2 img{display:none}" +
		"@media (max-width:700px){.app-kijker{min-height:400px;padding:0 18px 40px}.app-kijker::before{background:linear-gradient(180deg,rgba(11,13,18,0) 20%,rgba(11,13,18,.8) 55%,#0b0d12 100%)}" +
		".app-kijker h2{font-size:34px;margin:8px 0}.app-kijker p{font-size:15px}.app-kijker-knoppen{margin-top:16px}.app-kijker .knop{flex:1 1 auto;padding:0 14px}}" +
		"@media (max-width:360px){.app-kijker h2{font-size:30px}}";

	function start() {
		if (document.getElementById("app-strook") || document.getElementById("app-kijker")) {
			var s = document.createElement("style"); s.textContent = css; document.head.appendChild(s);
		}
		strook();
		if (document.getElementById("app-kijker")) { kijker(bewaardeKijker()); haalKijker().then(function (k) { if (!window.ZAPTOR_APP.vast) kijker(k); }); }
	}
	if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();

	window.ZAPTOR_APP = { zinnen: ZINNEN, kijker: kijker, strook: strook, isApp: isApp, versie: "", launcher: launcher };
})();
