/* Zaptor Games: "Daag een vriend uit" — een game delen met een vriend.
 * Op een gsm: het gewone deelmenu van je toestel. Anders: WhatsApp of de link kopiëren.
 * Zet zichzelf onder het spel (bij .onder of na #spelen). Er wordt niets bijgehouden of verstuurd naar ons.
 */
(function () {
	"use strict";
	// (strakke stijl "A", dezelfde kleuren als zaptor.css; werkt ook op pagina's zonder zaptor.css)
	var css =
		".delen{display:flex;width:fit-content;gap:10px;align-items:center;justify-content:center;flex-wrap:wrap;margin:14px auto 0;position:relative}" +
		".delen svg{width:16px;height:16px;flex:none;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}" +
		".delen .dknop{display:inline-flex;align-items:center;justify-content:center;gap:8px;cursor:pointer;min-height:44px;padding:0 20px;border-radius:6px;border:1px solid #2c3448;background:transparent;color:#cfd5e2;font:600 15px 'Segoe UI',system-ui,-apple-system,Roboto,sans-serif;white-space:nowrap;transition:background .15s,border-color .15s,color .15s}" +
		".delen .dknop svg{color:#3d8bff}" +
		".delen .dknop:hover{background:rgba(255,255,255,.05);border-color:#3d4760;color:#fff}" +
		".delen .menu{position:absolute;bottom:calc(100% + 8px);left:50%;transform:translateX(-50%);z-index:40;display:none;flex-direction:column;gap:4px;min-width:230px;padding:8px;border-radius:8px;background:#1c2030;border:1px solid #2c3448;box-shadow:0 16px 40px rgba(0,0,0,.55)}" +
		".delen .menu.open{display:flex}" +
		".delen .menu a,.delen .menu button{display:flex;align-items:center;gap:10px;text-decoration:none;cursor:pointer;border:0;background:transparent;color:#fff;font:600 14px 'Segoe UI',system-ui,-apple-system,Roboto,sans-serif;padding:9px 10px;border-radius:6px;text-align:left}" +
		".delen .menu a svg,.delen .menu button svg{color:#5c9dff}" +
		".delen .menu a:hover,.delen .menu button:hover{background:rgba(61,139,255,.14)}" +
		".delen .ok{font:600 13px 'Segoe UI',system-ui,-apple-system,Roboto,sans-serif;color:#5c9dff;min-height:1em}";
	// lijniconen (geen emoji als icoon)
	var IC_DELEN = '<svg class="z-ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5.5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/><path d="M8.2 10.8l7.6-4M8.2 13.2l7.6 4"/></svg>';
	var IC_BERICHT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H9l-5 4z"/></svg>';
	var IC_LINK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/></svg>';
	function canonical() {
		var c = document.querySelector('link[rel="canonical"]');
		return c ? c.href : location.href.split("#")[0];
	}
	function gameNaam() {
		// (de speelpagina vult haar titel pas later in: daarom lezen we die pas bij het klikken)
		var t = document.title.split(":")[0].split("·")[0].trim();
		return t && t !== "Spelen" ? t : "Zaptor Games";
	}
	function teksten() {
		var naam = gameNaam(), url = canonical();
		var tekst = naam === "Zaptor Games"
			? "Gratis games in je browser, meteen spelen: Zaptor Games! 🎮"
			: "Ik speel " + naam + " op Zaptor Games. Kan jij beter? 🎮";
		return { naam: naam, url: url, tekst: tekst };
	}

	function maak(plek, naPlek) {
		var st = document.createElement("style");
		st.textContent = css;
		document.head.appendChild(st);
		var d = document.createElement("div");
		d.className = "delen";
		d.innerHTML =
			'<button class="dknop" type="button">' + IC_DELEN + 'Daag een vriend uit</button>' +
			'<div class="menu" role="menu">' +
			'<a role="menuitem" target="_blank" rel="noopener" href="#" data-wa>' + IC_BERICHT + 'Via WhatsApp</a>' +
			'<button role="menuitem" type="button" data-kopie>' + IC_LINK + 'Link kopiëren</button>' +
			'<span class="ok" aria-live="polite"></span></div>';
		var knop = d.querySelector(".dknop"), menu = d.querySelector(".menu"), ok = d.querySelector(".ok");
		knop.addEventListener("click", function (e) {
			e.stopPropagation();
			var s = teksten();
			var gsm = window.matchMedia("(pointer: coarse)").matches;
			if (navigator.share && gsm) {
				navigator.share({ title: s.naam, text: s.tekst, url: s.url }).catch(function () {});
				return;
			}
			d.querySelector("[data-wa]").href = "https://wa.me/?text=" + encodeURIComponent(s.tekst + " " + s.url);
			menu.classList.toggle("open");
			ok.textContent = "";
		});
		d.querySelector("[data-kopie]").addEventListener("click", function () {
			var url = teksten().url;
			var klaar = function () { ok.textContent = "Gekopieerd! Plak de link in een chat."; };
			if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(klaar, function () { ok.textContent = url; });
			else ok.textContent = url;
		});
		document.addEventListener("click", function (e) { if (!d.contains(e.target)) menu.classList.remove("open"); });
		if (naPlek) plek.parentNode.insertBefore(d, plek.nextSibling); else plek.appendChild(d);
	}

	function start() {
		if (document.querySelector(".delen")) return;
		var onder = document.querySelector("#spelen .onder") || document.querySelector(".onder");
		if (onder) { maak(onder, true); return; }
		var spelen = document.getElementById("spelen");
		if (spelen) { maak(spelen, true); return; }
		var vak = document.querySelector("[data-delen]");   // (eigen plek op een pagina)
		if (vak) maak(vak, false);
	}
	if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
