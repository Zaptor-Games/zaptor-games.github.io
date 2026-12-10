/* Zaptor Games: instellingen voor ALLE games.
   Een tandwielknop bovenaan elke pagina opent een paneel. Wat je kiest wordt in de browser
   bewaard (localStorage "zaptor_instellingen") en elke game leest dat bij het opstarten. */
(function () {
	var SLEUTEL = "zaptor_instellingen";
	var STANDAARD = { grafiek: "auto", geluid: true, fps: 60 };

	function lees() {
		var o = {};
		try { o = JSON.parse(localStorage.getItem(SLEUTEL) || "{}") || {}; } catch (e) {}
		return {
			grafiek: ["auto", "licht", "mooi"].indexOf(o.grafiek) >= 0 ? o.grafiek : STANDAARD.grafiek,
			geluid: typeof o.geluid === "boolean" ? o.geluid : STANDAARD.geluid,
			fps: o.fps === 30 ? 30 : 60
		};
	}
	function schrijf(o) {
		try {
			localStorage.setItem(SLEUTEL, JSON.stringify(o));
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
		".zi-knop{flex:none;display:inline-flex;align-items:center;gap:7px;cursor:pointer;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.06);color:inherit;font:inherit;font-weight:800;font-size:14px;padding:7px 12px;border-radius:999px;transition:background .2s,transform .2s}" +
		".zi-knop:hover{background:rgba(198,255,61,.16);transform:translateY(-1px)}" +
		".zi-knop svg{width:18px;height:18px;transition:transform .5s}.zi-knop:hover svg{transform:rotate(90deg)}" +
		"@media (max-width:640px){.zi-knop .zi-tekst{display:none}.zi-knop{padding:8px}}" +
		"@media (max-width:480px){header.balk nav .nieuw{display:none}.zi-knop{padding:6px}}" +
		"header.balk.zi-krap .breed{gap:8px}header.balk.zi-krap .logo,header.balk.zi-krap img{flex:none}header.balk.zi-krap nav a{font-size:13px}header.balk.zi-krap .naam{font-size:18px}" +
		".zi-achter{position:fixed;inset:0;z-index:1000;background:rgba(3,7,15,.66);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);display:none;align-items:center;justify-content:center;padding:16px}" +
		".zi-achter.open{display:flex;animation:ziIn .2s ease}" +
		"@keyframes ziIn{from{opacity:0}to{opacity:1}}" +
		".zi-paneel{width:min(460px,100%);max-height:calc(100vh - 32px);max-height:calc(100dvh - 32px);overflow:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;background:#111c30;color:#f4f7fb;border:1px solid rgba(255,255,255,.1);border-radius:22px;padding:22px;box-shadow:0 24px 60px rgba(0,0,0,.5);font-family:Nunito,system-ui,sans-serif}" +
		".zi-kop{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:4px}" +
		".zi-kop h2{margin:0;font-family:'Lilita One',system-ui,sans-serif;font-weight:400;font-size:28px;letter-spacing:.5px}" +
		".zi-dicht{border:0;background:rgba(255,255,255,.08);color:#f4f7fb;width:36px;height:36px;border-radius:50%;font-size:20px;cursor:pointer}" +
		".zi-sub{margin:0 0 16px;color:#9fb0c8;font-size:14px}" +
		".zi-groep{margin:14px 0}.zi-groep h3{margin:0 0 8px;font-size:15px;font-weight:900}" +
		".zi-keuzes{display:grid;gap:8px}.zi-keuzes.twee{grid-template-columns:1fr 1fr}" +
		".zi-keuze{display:block;text-align:left;cursor:pointer;border:2px solid rgba(255,255,255,.1);background:rgba(255,255,255,.04);color:inherit;font:inherit;padding:10px 12px;border-radius:14px;transition:border-color .15s,background .15s}" +
		".zi-keuze b{display:block;font-size:15px}.zi-keuze span{display:block;font-size:12.5px;color:#9fb0c8;margin-top:2px}" +
		".zi-keuze:hover{border-color:rgba(198,255,61,.5)}" +
		".zi-keuze.aan{border-color:#c6ff3d;background:rgba(198,255,61,.1)}.zi-keuze.aan b::after{content:' \\2713';color:#c6ff3d}" +
		".zi-tip{margin:14px 0 0;padding:10px 12px;border-radius:12px;background:rgba(79,179,255,.1);color:#cfe6ff;font-size:13px}" +
		".zi-klaar{margin-top:16px;width:100%;border:0;cursor:pointer;background:#c6ff3d;color:#0a1220;font-family:'Lilita One',system-ui,sans-serif;font-size:20px;padding:12px;border-radius:14px;box-shadow:0 5px 0 #7fae14;transition:transform .1s}" +
		".zi-klaar:active{transform:translateY(3px);box-shadow:0 2px 0 #7fae14}" +
		".zi-melding{position:fixed;left:50%;bottom:22px;transform:translateX(-50%) translateY(20px);opacity:0;z-index:1001;background:#c6ff3d;color:#0a1220;font-weight:900;padding:10px 18px;border-radius:999px;transition:all .3s;pointer-events:none;font-family:Nunito,system-ui,sans-serif}" +
		".zi-melding.toon{opacity:1;transform:translateX(-50%) translateY(0)}";
	var stijl = document.createElement("style");
	stijl.textContent = css;
	document.head.appendChild(stijl);

	var tandwiel = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>';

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
			'<p class="zi-sub">Geldt meteen voor alle Zaptor-games, zodat iedereen vlot kan spelen.</p>' +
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
		// draait er al een game op deze pagina? Dan herstarten, zodat de nieuwe instellingen gelden
		var spel = document.querySelector(".scherm iframe");
		if (spel) {
			spel.src = spel.src;
			meld("Opgeslagen! Het spel start opnieuw.");
		} else {
			meld("Opgeslagen voor alle games!");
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
})();
