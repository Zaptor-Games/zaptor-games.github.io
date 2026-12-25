// Zaptor Games: herstelbestand en reservekopie (9 dec 2026).
// Alles van een speler staat in de browser: localStorage (profiel, vrienden, munten van de site, cadeaus, ...) en de
// database "/userfs" waarin de Godot-games hun saves bewaren (records, munten, skins in de game). Dit bestand pakt beide in
// en zet ze terug. Gebruikt door profiel.html (herstelbestand maken/terugzetten) en door de Zaptor Launcher (automatische
// reservekopie, zie tools/launcher). Er gaat niets naar het internet: het bestand blijft bij de speler.
(function () {
	"use strict";
	var SOORT = "zaptor-herstel", DB = "/userfs", WINKEL = "FILE_DATA", MAX = 30 * 1024 * 1024;

	function b64(u8) { var s = "", i; for (i = 0; i < u8.length; i += 32768) s += String.fromCharCode.apply(null, u8.subarray(i, i + 32768)); return btoa(s); }
	function terugB64(t) { var s = atob(t), u = new Uint8Array(s.length), i; for (i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }

	// de database van de games openen zoals Godot (Emscripten IDBFS) dat zelf doet: versie 21, winkel FILE_DATA met index timestamp
	function open() {
		return new Promise(function (ok, nee) {
			if (!window.indexedDB) { ok(null); return; }
			var r; try { r = indexedDB.open(DB, 21); } catch (e) { ok(null); return; }
			r.onupgradeneeded = function () {
				var db = r.result, w = db.objectStoreNames.contains(WINKEL) ? r.transaction.objectStore(WINKEL) : db.createObjectStore(WINKEL);
				if (!w.indexNames.contains("timestamp")) w.createIndex("timestamp", "timestamp", { unique: false });
			};
			r.onsuccess = function () { ok(r.result); };
			r.onerror = function () { ok(null); };
			r.onblocked = function () { ok(null); };
		});
	}
	function leesDb() {
		return open().then(function (db) {
			if (!db) return [];
			return new Promise(function (ok) {
				var uit = [];
				try {
					var t = db.transaction(WINKEL, "readonly"), c = t.objectStore(WINKEL).openCursor();
					c.onsuccess = function () {
						var x = c.result; if (!x) return;
						var v = x.value || {}, inh = v.contents;
						uit.push({ k: String(x.key), t: v.timestamp instanceof Date ? v.timestamp.getTime() : Number(v.timestamp) || 0, m: Number(v.mode) || 0,
							c: inh ? b64(new Uint8Array(inh.buffer || inh, inh.byteOffset || 0, inh.byteLength != null ? inh.byteLength : inh.length)) : null });
						x.continue();
					};
					t.oncomplete = function () { db.close(); ok(uit); };
					t.onerror = t.onabort = function () { db.close(); ok(uit); };
				} catch (e) { db.close(); ok(uit); }
			});
		});
	}
	function schrijfDb(lijst) {
		return open().then(function (db) {
			if (!db) throw new Error("Deze browser bewaart geen games.");
			return new Promise(function (ok, nee) {
				var t = db.transaction(WINKEL, "readwrite"), w = t.objectStore(WINKEL);
				w.clear();
				lijst.forEach(function (x) {
					if (!x || typeof x.k !== "string" || x.k.indexOf(DB + "/") !== 0 && x.k !== DB) return;
					var v = { timestamp: new Date(Number(x.t) || Date.now()), mode: Number(x.m) || 0 };
					if (typeof x.c === "string") v.contents = terugB64(x.c);
					w.put(v, x.k);
				});
				t.oncomplete = function () { db.close(); ok(); };
				t.onerror = t.onabort = function () { db.close(); nee(new Error("De saves van de games konden niet terug.")); };
			});
		});
	}

	function sleutels() { var r = [], i, k; try { for (i = 0; i < localStorage.length; i++) { k = localStorage.key(i); if (k && k.indexOf("zaptor_") === 0) r.push(k); } } catch (e) {} return r.sort(); }

	// alles inpakken: { soort, v, t, bron, ls: {sleutel: tekst}, db: [{k, t, m, c}] }
	function verzamel(bron) {
		var ls = {}; sleutels().forEach(function (k) { try { ls[k] = localStorage.getItem(k); } catch (e) {} });
		return leesDb().then(function (db) { return { soort: SOORT, v: 1, t: Date.now(), bron: String(bron || "site"), ls: ls, db: db }; });
	}
	// klopt het? (een bestand van ergens anders: we lezen alleen wat we kennen, als tekst)
	function nakijken(o) {
		if (!o || typeof o !== "object" || o.soort !== SOORT || o.v !== 1 || !o.ls || typeof o.ls !== "object" || !Array.isArray(o.db)) return "Dit is geen herstelbestand van Zaptor Games.";
		var k; for (k in o.ls) if (Object.prototype.hasOwnProperty.call(o.ls, k) && (k.indexOf("zaptor_") !== 0 || typeof o.ls[k] !== "string")) return "Dit herstelbestand is kapot.";
		return "";
	}
	// alles terugzetten: wat er nu in deze browser staat, wordt vervangen
	function zetTerug(o) {
		var f = nakijken(o); if (f) return Promise.reject(new Error(f));
		return schrijfDb(o.db).then(function () {
			sleutels().forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
			Object.keys(o.ls).forEach(function (k) { localStorage.setItem(k, o.ls[k]); });
		});
	}
	// wat staat erin? (om te tonen voor je terugzet)
	function samenvatting(o) {
		var p = null; try { p = JSON.parse(o.ls.zaptor_profiel || "null"); } catch (e) {}
		var naam = p && typeof p === "object" && typeof p.naam === "string" ? p.naam.replace(/[^\w À-ÿ#-]/g, "").slice(0, 30) : "";
		var games = {}; o.db.forEach(function (x) { var m = /\/app_userdata\/([^\/]+)\//.exec(x.k); if (m) games[m[1]] = 1; });
		return { naam: naam, wanneer: new Date(Number(o.t) || 0), sleutels: Object.keys(o.ls).length, games: Object.keys(games).length };
	}
	// Het bestand bevat de GEHEIME sleutel van het profiel: daarom deze waarschuwing overal waar het gemaakt of gebruikt wordt
	var WAARSCHUWING = "Geef dit bestand nooit aan iemand anders: wie het heeft, kan jouw profiel overnemen.";
	// is dit het herstelbestand van een ANDER profiel dan wat nu in deze browser staat? (dan vragen we het extra na)
	// "" = niet (of er staat hier nog geen profiel), anders een korte uitleg
	function anderProfiel(o) {
		var nu = null, daar = null;
		try { nu = JSON.parse(localStorage.getItem("zaptor_ik") || "null"); } catch (e) {}
		try { daar = JSON.parse(o.ls.zaptor_ik || "null"); } catch (e) {}
		if (!nu || typeof nu.x !== "string" || typeof nu.y !== "string") return "";
		if (!daar || typeof daar.x !== "string") return "Dit herstelbestand heeft geen profiel, maar in deze browser staat er wel een.";
		return daar.x === nu.x && daar.y === nu.y ? "" : "Dit herstelbestand is van een ander profiel dan het profiel in deze browser.";
	}
	function bestandsnaam(o) {
		var s = samenvatting(o), d = s.wanneer, twee = function (n) { return (n < 10 ? "0" : "") + n; };
		return "Zaptor-herstel" + (s.naam ? "-" + s.naam.replace(/[^A-Za-z0-9]/g, "") : "") + "-" + d.getFullYear() + twee(d.getMonth() + 1) + twee(d.getDate()) + ".zaptor";
	}
	// het bestand downloaden (blijft op het toestel)
	function bewaarBestand(o) {
		var b = new Blob([JSON.stringify(o)], { type: "application/octet-stream" }), a = document.createElement("a"), u = URL.createObjectURL(b);
		a.href = u; a.download = bestandsnaam(o); document.body.appendChild(a); a.click();
		setTimeout(function () { URL.revokeObjectURL(u); a.remove(); }, 2000);
	}
	function leesBestand(f) {
		return new Promise(function (ok, nee) {
			if (!f) { nee(new Error("Kies eerst een bestand.")); return; }
			if (f.size > MAX) { nee(new Error("Dit bestand is te groot voor een herstelbestand.")); return; }
			var r = new FileReader();
			r.onload = function () { var o = null; try { o = JSON.parse(r.result); } catch (e) {} var fout = nakijken(o); if (fout) nee(new Error(fout)); else ok(o); };
			r.onerror = function () { nee(new Error("Het bestand kon niet gelezen worden.")); };
			r.readAsText(f);
		});
	}

	window.ZAPTOR_HERSTEL = { verzamel: verzamel, nakijken: nakijken, zetTerug: zetTerug, samenvatting: samenvatting, bewaarBestand: bewaarBestand, leesBestand: leesBestand, MAX: MAX, anderProfiel: anderProfiel, WAARSCHUWING: WAARSCHUWING };
})();
