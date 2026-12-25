/* Zaptor Games: instellingen voor ALLE games.
   Een tandwielknop bovenaan elke pagina opent een paneel. Wat je kiest wordt in de browser
   bewaard (localStorage "zaptor_instellingen") en elke game leest dat bij het opstarten. */
(function () {
	var SLEUTEL = "zaptor_instellingen";
	var STANDAARD = { grafiek: "auto", geluid: true, fps: 60 };
	var HIER = document.currentScript && document.currentScript.src ? document.currentScript.src.replace(/[^\/]*$/, "") : "";
	// de anonieme teller (teller.js): staat hij aan in deze browser? (eerst vragen: pas aan na een JA)
	function tellerAan() {
		try {
			if (window.ZAPTOR_TELLER) return !window.ZAPTOR_TELLER.uit();
			return localStorage.getItem("zaptor_teller_keuze") === "ja" && navigator.globalPrivacyControl !== true;
		} catch (e) { return false; }
	}

	function lees() {
		var o = {};
		try { o = JSON.parse(localStorage.getItem(SLEUTEL) || "{}") || {}; } catch (e) {}
		return {
			grafiek: ["auto", "licht", "mooi"].indexOf(o.grafiek) >= 0 ? o.grafiek : STANDAARD.grafiek,
			geluid: typeof o.geluid === "boolean" ? o.geluid : STANDAARD.geluid,
			fps: o.fps === 30 ? 30 : 60,
			teller: tellerAan()
		};
	}
	function schrijf(o) {
		try {
			localStorage.setItem(SLEUTEL, JSON.stringify({ grafiek: o.grafiek, geluid: o.geluid, fps: o.fps }));
			if (o.teller !== tellerAan()) {      // (alleen als je het zelf veranderde: anders blijft "nog niet gevraagd" staan)
				if (window.ZAPTOR_TELLER) window.ZAPTOR_TELLER.zetUit(o.teller === false);
				else { localStorage.setItem("zaptor_teller_keuze", o.teller === false ? "nee" : "ja"); localStorage.removeItem("zaptor_teller_uit"); if (o.teller === false) localStorage.removeItem("zaptor_teller"); }
			}
			// zelf "Mooi" kiezen = de meting "dit toestel is traag" vergeten
			if (o.grafiek === "mooi") localStorage.removeItem("zaptor_traag");
			return true;
		} catch (e) { return false; }
	}
	function gemetenTraag() { try { return localStorage.getItem("zaptor_traag") === "1"; } catch (e) { return false; } }
	// dezelfde test als in de games: gsm, tablet, Chromebook of weinig rekenkracht = lichte stand
	function zwak() {
		return (navigator.hardwareConcurrency || 2) <= 4 || (navigator.deviceMemory || 8) <= 4 ||
			/CrOS|Android|iPhone|iPad/.test(navigator.userAgent) || (navigator.maxTouchPoints || 0) > 0;
	}

	var css = "" +
		// stijl "Strak" (zelfde kleuren als zaptor.css: bijna zwart, één blauw accent, de letter van het toestel)
		".zi-knop{flex:none;display:inline-flex;align-items:center;gap:7px;cursor:pointer;border:1px solid #232a3b;background:transparent;color:#aab2c5;font:inherit;font-weight:600;font-size:14px;height:38px;padding:0 12px;border-radius:6px;transition:background .15s,color .15s}" +
		".zi-knop:hover{background:#151925;color:#fff}.zi-knop:focus-visible{outline:2px solid #3d8bff;outline-offset:2px}" +
		".zi-knop svg{width:18px;height:18px}" +
		"@media (max-width:640px){.zi-knop .zi-tekst{display:none}.zi-knop{padding:0 9px}}" +
		"@media (max-width:480px){header.balk nav .nieuw{display:none}.zi-knop{padding:0 8px}}" +
		"header.balk.zi-krap .breed{gap:8px}header.balk.zi-krap .logo,header.balk.zi-krap img{flex:none}header.balk.zi-krap nav a{font-size:13px}header.balk.zi-krap .naam{font-size:18px}" +
		".zi-achter{position:fixed;inset:0;z-index:1000;background:rgba(5,7,10,.72);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);display:none;align-items:center;justify-content:center;padding:16px}" +
		".zi-achter.open{display:flex;animation:ziIn .15s ease}" +
		"@keyframes ziIn{from{opacity:0}to{opacity:1}}" +
		".zi-paneel{width:min(460px,100%);max-height:calc(100vh - 32px);max-height:calc(100dvh - 32px);overflow:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;background:#151925;color:#fff;border:1px solid #2c3448;border-radius:8px;padding:22px;box-shadow:0 24px 60px rgba(0,0,0,.55);font-family:'Segoe UI',system-ui,-apple-system,Roboto,sans-serif;line-height:1.5;text-align:left}" +
		".zi-paneel button:focus-visible,.zi-paneel a:focus-visible{outline:2px solid #3d8bff;outline-offset:2px}" +
		".zi-kop{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:4px}" +
		".zi-kop h2{margin:0;font-family:inherit;font-weight:700;font-size:20px;letter-spacing:0}" +
		".zi-dicht{border:1px solid #2c3448;background:transparent;color:#aab2c5;width:34px;height:34px;border-radius:6px;font-size:20px;line-height:1;cursor:pointer}.zi-dicht:hover{color:#fff;background:#1c2030}" +
		".zi-sub{margin:0 0 16px;color:#aab2c5;font-size:14px}" +
		".zi-groep{margin:16px 0}.zi-groep h3{margin:0 0 8px;font-size:12px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:#6b748a}" +
		".zi-keuzes{display:grid;gap:8px}.zi-keuzes.twee{grid-template-columns:1fr 1fr}" +
		".zi-keuze{display:block;text-align:left;cursor:pointer;border:1px solid #232a3b;background:transparent;color:inherit;font:inherit;padding:10px 12px;border-radius:6px;transition:border-color .15s,background .15s}" +
		".zi-keuze b{display:block;font-size:15px;font-weight:600}.zi-keuze span{display:block;font-size:12.5px;color:#8a93a8;margin-top:2px}" +
		".zi-keuze:hover{border-color:#2c3448;background:rgba(255,255,255,.03)}" +
		".zi-keuze.aan{border-color:#3d8bff;background:rgba(61,139,255,.14)}.zi-keuze.aan b::after{content:' \\2713';color:#5c9dff}" +
		".zi-tip{margin:14px 0 0;padding:10px 12px;border-radius:6px;background:#1c2030;color:#aab2c5;font-size:13px}" +
		".zi-klaar{margin-top:16px;width:100%;min-height:44px;border:1px solid #3d8bff;cursor:pointer;background:#3d8bff;color:#fff;font-family:inherit;font-weight:700;font-size:15px;padding:0 16px;border-radius:6px;transition:background .15s}" +
		".zi-klaar:hover{background:#5c9dff;border-color:#5c9dff}" +
		".zi-melding{position:fixed;left:50%;bottom:22px;transform:translateX(-50%) translateY(20px);opacity:0;z-index:1001;max-width:calc(100vw - 32px);background:#1c2030;color:#fff;border:1px solid #2c3448;border-left:3px solid #3d8bff;font-weight:600;font-size:14px;padding:10px 16px;border-radius:6px;box-shadow:0 12px 32px rgba(0,0,0,.5);transition:all .25s;pointer-events:none;font-family:'Segoe UI',system-ui,-apple-system,Roboto,sans-serif}" +
		".zi-melding.toon{opacity:1;transform:translateX(-50%) translateY(0)}";
	var stijl = document.createElement("style");
	stijl.textContent = css;
	document.head.appendChild(stijl);

	var tandwiel = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>';

	function keuze(groep, waarde, titel, uitleg) {
		return '<button type="button" class="zi-keuze" data-groep="' + groep + '" data-waarde="' + waarde + '"><b>' + titel + '</b>' + (uitleg ? '<span>' + uitleg + '</span>' : '') + '</button>';
	}

	var achter = document.createElement("div");
	achter.className = "zi-achter";
	achter.setAttribute("role", "dialog");
	achter.setAttribute("aria-modal", "true");
	achter.setAttribute("aria-label", "Instellingen");
	achter.innerHTML =
		'<div class="zi-paneel">' +
			'<div class="zi-kop"><h2>Instellingen</h2><button type="button" class="zi-dicht" aria-label="Sluiten">&times;</button></div>' +
			'<p class="zi-sub">Geldt voor alle Zaptor-games. De grafiek kan je ook per game kiezen: tandwiel in het spel. Die keuze gaat dan voor.</p>' +
			'<div class="zi-groep"><h3>Grafiek</h3><div class="zi-keuzes">' +
				keuze("grafiek", "auto", "Automatisch", "Het spel kiest zelf wat het best past bij jouw toestel") +
				keuze("grafiek", "licht", "Licht", "Voor een trage schoollaptop of een oude gsm: veel vlotter") +
				keuze("grafiek", "mooi", "Mooi", "Alle effecten aan, voor een snelle computer") +
			'</div></div>' +
			'<div class="zi-groep"><h3>Geluid</h3><div class="zi-keuzes twee">' +
				keuze("geluid", "true", "Aan", "") + keuze("geluid", "false", "Uit", "") +
			'</div></div>' +
			'<div class="zi-groep"><h3>Beelden per seconde</h3><div class="zi-keuzes twee">' +
				keuze("fps", "60", "60", "Super vloeiend") + keuze("fps", "30", "30", "Spaart je batterij") +
			'</div></div>' +
			'<div class="zi-groep"><h3>Anoniem meetellen</h3><div class="zi-keuzes twee">' +
				keuze("teller", "true", "Aan", "Helpt ons de games beter maken") + keuze("teller", "false", "Uit", "Je browser telt niets") +
			'</div><p class="zi-sub" style="margin:8px 0 0">We tellen alleen hoe vaak en hoe lang een game gespeeld wordt en waar je stopt. Zonder naam, zonder profiel. Pas na een JA van jou. <a href="' + HIER + 'licenties.html#meetellen" style="color:#5c9dff">Meer uitleg</a></p></div>' +
			'<p class="zi-tip"></p>' +
			'<button type="button" class="zi-klaar">Klaar!</button>' +
		'</div>';
	document.body.appendChild(achter);

	var melding = document.createElement("div");
	melding.className = "zi-melding";
	document.body.appendChild(melding);

	var nu = lees();
	var bij_openen = "";

	function toon_keuzes() {
		achter.querySelectorAll(".zi-keuze").forEach(function (b) {
			b.classList.toggle("aan", String(nu[b.dataset.groep]) === b.dataset.waarde);
		});
		var tip = achter.querySelector(".zi-tip");
		if (nu.grafiek === "auto") {
			tip.textContent = gemetenTraag()
				? "De games liepen traag op dit toestel: ze starten nu in de lichte stand. Kies Mooi om dat terug te zetten."
				: zwak()
				? "Jouw toestel lijkt niet zo snel: de games starten in de lichte stand."
				: "Jouw toestel lijkt snel genoeg: de games starten in de mooie stand.";
		} else {
			tip.textContent = nu.grafiek === "licht"
				? "Hapert het nog? Zet ook Beelden per seconde op 30."
				: "Hapert het spel? Kies dan Licht of Automatisch.";
		}
	}

	achter.addEventListener("click", function (e) {
		var b = e.target.closest(".zi-keuze");
		if (b) {
			var w = b.dataset.waarde;
			nu[b.dataset.groep] = b.dataset.groep === "fps" ? Number(w) : (w === "true" ? true : w === "false" ? false : w);
			toon_keuzes();
			return;
		}
		if (e.target === achter || e.target.closest(".zi-dicht") || e.target.closest(".zi-klaar")) sluit();
	});
	document.addEventListener("keydown", function (e) {
		if (e.key === "Escape" && achter.classList.contains("open")) sluit();
	});

	function open() {
		nu = lees();
		bij_openen = JSON.stringify(nu);
		toon_keuzes();
		achter.classList.add("open");
		achter.querySelector(".zi-klaar").focus();
	}

	function sluit() {
		achter.classList.remove("open");
		if (JSON.stringify(nu) === bij_openen) return;
		if (!schrijf(nu)) {
			meld("Je browser laat ons niets bewaren (privévenster?)");
			return;
		}
		// draait er al een game op deze pagina? Dan herstarten, zodat de nieuwe instellingen gelden (niet als alleen de teller veranderde)
		var oud = JSON.parse(bij_openen), alleenTeller = oud.grafiek === nu.grafiek && oud.geluid === nu.geluid && oud.fps === nu.fps;
		var spel = document.querySelector(".scherm iframe");
		if (spel && !alleenTeller) {
			spel.src = spel.src;
			meld("Opgeslagen! Het spel start opnieuw.");
		} else {
			meld(alleenTeller ? (nu.teller ? "Anoniem meetellen staat aan. Dank je!" : "Anoniem meetellen staat uit.") : "Opgeslagen voor alle games!");
		}
	}

	var meld_t;
	function meld(t) {
		melding.textContent = t;
		melding.classList.add("toon");
		clearTimeout(meld_t);
		meld_t = setTimeout(function () { melding.classList.remove("toon"); }, 2600);
	}

	// de knop in de balk bovenaan (en elke link met data-instellingen opent het paneel ook)
	var nav = document.querySelector("header.balk nav");
	var knop = document.createElement("button");
	knop.type = "button";
	knop.className = "zi-knop";
	knop.title = "Instellingen voor alle games";
	knop.innerHTML = tandwiel + '<span class="zi-tekst">Instellingen</span>';
	knop.addEventListener("click", open);
	// naast het menu (op een gsm is dat menu soms verborgen: dan schuift de knop zelf naar rechts)
	if (nav) {
		nav.parentNode.insertBefore(knop, nav.nextSibling);
		var plaats = function () {
			var weg = getComputedStyle(nav).display === "none";
			knop.style.marginLeft = weg ? "auto" : (window.innerWidth <= 480 ? "2px" : "14px");
			// smalle gsm mét menu: alles in de balk een tikje kleiner, zodat het logo niet platgedrukt wordt
			var balk = document.querySelector("header.balk");
			if (balk) balk.classList.toggle("zi-krap", !weg && window.innerWidth <= 420);
		};
		plaats();
		window.addEventListener("resize", plaats);
	} else {
		document.body.appendChild(knop);
	}
	document.querySelectorAll("[data-instellingen]").forEach(function (a) {
		a.addEventListener("click", function (e) { e.preventDefault(); open(); });
	});
	window.zaptorInstellingen = { open: open };
	// Zaptor Winterweken: een link in het menu, alleen zolang er een evenement loopt (zaptor_evenement, gezet door beheer.js;
	// op localhost ook ?evenement=kerst zoals evenement.js). Op een smalle gsm niet (daar staat de strook op de startpagina).
	function evTest() {
		try { if (!/^(localhost|127\.0\.0\.1)$/.test(location.hostname) || location.port === "47615" || window.zaptorLauncher) return ""; var t = new URLSearchParams(location.search).get("evenement") || ""; return /^[a-z]{1,20}$/.test(t) ? t : ""; } catch (e) { return ""; }
	}
	// (?evdag=N van het blad Testen in Beheer gaat mee, alleen op localhost)
	function evDagTest() {
		try { var n = new URLSearchParams(location.search).get("evdag") || ""; return /^\d{1,2}$/.test(n) ? "&evdag=" + n : ""; } catch (e) { return ""; }
	}
	function evLoopt() {
		if (evTest()) return true;
		try { var d = JSON.parse(localStorage.getItem("zaptor_evenement") || "null"), n = Date.now(); return !!d && typeof d.thema === "string" && typeof d.van === "number" && typeof d.tot === "number" && n >= d.van && n < d.tot; } catch (e) { return false; }
	}
	function evNav() {
		if (!nav) return;
		var a = document.getElementById("nav-winter"), moet = evLoopt();
		if (!moet) { if (a) a.remove(); return; }
		if (a) return;
		if (!document.getElementById("nav-winter-stijl")) { var st = document.createElement("style"); st.id = "nav-winter-stijl"; st.textContent = "@media (max-width:560px){#nav-winter{display:none}}"; document.head.appendChild(st); }
		a = document.createElement("a"); a.id = "nav-winter"; a.href = "winterweken.html" + (evTest() ? "?evenement=" + evTest() + evDagTest() : ""); a.textContent = "Winterweken";
		if (/winterweken(\.html)?$/.test(location.pathname)) { a.className = "nu"; a.setAttribute("aria-current", "page"); }
		var eerste = nav.querySelector("a");
		nav.insertBefore(a, eerste ? eerste.nextSibling : null);
	}
	// Zaptor-level (zaptorlevel.html): ALTIJD in het menu, net na "Games" (vóór Winterweken komt er dan tussen); op een smalle
	// gsm schuift het menu zoals de andere woorden. Op localhost gaat ?evenement=...&evdag=N mee (zoals bij Winterweken).
	function lvNav() {
		if (!nav || document.getElementById("nav-level")) return;
		var a = document.createElement("a"); a.id = "nav-level"; a.href = "zaptorlevel.html" + (evTest() ? "?evenement=" + evTest() + evDagTest() : ""); a.textContent = "Zaptor-level";
		if (/zaptorlevel(\.html)?$/.test(location.pathname)) { a.className = "nu"; a.setAttribute("aria-current", "page"); }
		var eerste = nav.querySelector("a");
		nav.insertBefore(a, eerste ? eerste.nextSibling : null);
	}
	lvNav();
	evNav();
	document.addEventListener("DOMContentLoaded", function () { lvNav(); evNav(); if (window.ZAPTOR_BEHEER && window.ZAPTOR_BEHEER.opEvenement) window.ZAPTOR_BEHEER.opEvenement(evNav); });
	window.addEventListener("storage", function (e) { if (e.key === "zaptor_evenement" || e.key === null) evNav(); });
	setInterval(evNav, 60000);
	// de anonieme teller (teller.js) op elke pagina van de site (telt pas na een JA)
	if (!window.ZAPTOR_TELLER) { var ts = document.createElement("script"); ts.src = HIER + "teller.js"; ts.async = true; document.head.appendChild(ts); }
})();
