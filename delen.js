/* Zaptor Games: "Daag een vriend uit" — een game delen met een vriend.
 * Op een gsm: het gewone deelmenu van je toestel. Anders: WhatsApp of de link kopiëren.
 * Zet zichzelf onder het spel (bij .onder of na #spelen). Er wordt niets bijgehouden of verstuurd naar ons.
 */
(function () {
	"use strict";
	var css =
		".delen{display:flex;width:fit-content;gap:10px;align-items:center;justify-content:center;flex-wrap:wrap;margin:14px auto 0;position:relative}" +
		".delen .dknop{display:inline-flex;align-items:center;gap:9px;cursor:pointer;border:0;font-family:'Lilita One',sans-serif;font-size:18px;padding:11px 20px;border-radius:14px;background:#ff4fa3;color:#0a1220;box-shadow:0 5px 0 #a8266a,0 12px 26px rgba(255,79,163,.28);transition:transform .12s,box-shadow .12s}" +
		".delen .dknop:hover{transform:translateY(-2px)}.delen .dknop:active{transform:translateY(3px);box-shadow:0 2px 0 #a8266a}" +
		".delen .menu{position:absolute;bottom:calc(100% + 10px);left:50%;transform:translateX(-50%);z-index:40;display:none;flex-direction:column;gap:6px;min-width:230px;padding:10px;border-radius:16px;background:#111c30;border:1px solid rgba(255,255,255,.14);box-shadow:0 18px 40px rgba(0,0,0,.5)}" +
		".delen .menu.open{display:flex}" +
		".delen .menu a,.delen .menu button{display:flex;align-items:center;gap:10px;text-decoration:none;cursor:pointer;border:0;background:rgba(255,255,255,.06);color:#f4f7fb;font:800 15px Nunito,system-ui,sans-serif;padding:10px 12px;border-radius:10px;text-align:left}" +
		".delen .menu a:hover,.delen .menu button:hover{background:rgba(198,255,61,.16)}" +
		".delen .ok{font:800 14px Nunito,system-ui,sans-serif;color:#c6ff3d;min-height:1em}";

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
			'<button class="dknop" type="button">📣 Daag een vriend uit</button>' +
			'<div class="menu" role="menu">' +
			'<a role="menuitem" target="_blank" rel="noopener" href="#" data-wa>💬 Via WhatsApp</a>' +
			'<button role="menuitem" type="button" data-kopie>🔗 Link kopiëren</button>' +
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
