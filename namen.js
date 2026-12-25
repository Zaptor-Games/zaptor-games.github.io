/* Zaptor Games: mag deze spelersnaam? (gemaakt door tools/maak_namen.ps1, de woordenlijst niet hier aanpassen)
   Het filter kijkt ook door trucjes heen: K.U.T., kuuut, sh1t, hoofdletters, spaties en cijfers ertussen.
   Geen enkel filter is perfect: ziet iemand toch een lelijke naam, dan kan die een vriend verwijderen. */
(function () {
	var L = JSON.parse(atob("fV0idGhjaWxyZWtraWxmIiwiZG5lcmVra2lsZiIsImduaXJla2tpbGYiLCJlaWdvbG9kZXAiLCJuaW9jdGliIiwiZG5lcmVnZW4iLCJuZXJlZ2VuIiwibmFhaXJlZ2luIiwiYWlyZWdpbiIsImVrYXRpaWhzIiwiZWthdGlocyIsInJlaHN0dWsiLCJ1a2lhaCIsImFyZW9oIls6Im0iLF0ibmVkb2QiLCJkb29kIiwicmFhbmVkcm9vbSIsImxlZWljaWZmbyIsImxhaWNpZmZvIiwicm90YXJlZG9tIiwicmVkcmVlaGViIiwibmltZGEiLCJwYW5zIiwiYXRzbmkiLCJnaXJlb2giLCJya25rIiwia2siLCJya2siLCJkdmciLCJraXMiLCJrbWEiLCJlcnVoIiwiZXRpYiIsImd0IiwicGRmIiwibXRuIiwiZXVxaW4iLCJsdWMiLCJub2MiLCJhdHVwIiwiZXR1cCIsImpzYWgiLCJzZ3VyZCIsImN0eCIsImVrb2MiLCJ0ZWl3IiwidG9vbGIiLCJ0a2FhbiIsInNlZHVuIiwiZWR1biIsImZsaW0iLCJoY3RiIiwidGhzIiwia2N1aHAiLCJxdWYiLCJrdWYiLCJrY2YiLCJ1ZnRzIiwiZnR3Iiwic3lrIiwiZ2FmIiwidHVscyIsInRpdCIsInN0aXQiLCJzYm9vYiIsImtjaWQiLCJrY29jIiwibXVjIiwibGFuYSIsInhlcyIsImRlcGFyIiwiZXBhciIsInNpc2kiLCJra2siLCJsaWVoIiwiaXphbiIsImFtcmVwcyIsIm11dG9yY3MiLCJzcmFhIiwibGFhbmEiLCJzdW5hIiwiZmViIiwibGllZyIsImtpcmV6ZWl2IiwiZWxpdXYiLCJlbW1vdHMiLCJtb3RzIiwibGVra3VzIiwiZ2l1dCIsInRoY2luIiwibGVpZm9tb2giLCJ0b29pZGkiLCJuZXBlb3AiLCJwZW9wIiwibmVzc2lwIiwic2lwIiwidGVlciIsInRub2siLCJuZWtraXAiLCJraXAiLCJ0ZWl0IiwiZ25pcmV0IiwiZmVldCIsInRlbHMiLCJuZWxsdWwiLCJsdWwiWzoidyIsXSJyb3RwYXoiLCJtYXJnZWxldCIsInNuYWZ5bG5vIiwiZHJvY3NpZCIsIm1hcmdhdHNuaSIsInRhaGNwYW5zIiwia290a2l0IiwicHBhc3RhaHciLCJyZXZpdW5zZWtvYyIsImVuaWFjb2MiLCJvamVkbmVwIiwibm9yYmFjIiwiYWRyZWltIiwiYWJoYWsiLCJhdHVtcmFocyIsImF0dW9tcmFocyIsInJpdGtpcyIsInVwc29ybyIsImVwbWFsaGNzIiwicmVzaGNpdyIsImV6dG9mIiwiaGNvbGhjc3JhIiwiZXNzaWVoY3MiLCJkcmF0YWIiLCJyZXVxaW4iLCJyZWx1Y25lIiwiZWx1Y25lIiwiZXBvbGFzIiwiZXNzYW5ub2MiLCJkcmFubm9jIiwiZWRyZW0iLCJuaWF0dXAiLCJ0c2lwYXIiLCJlZGljaXVzIiwiZmxlc3J1b3lsbGlrIiwiYW5pZ2F2Iiwic2luZXAiLCJib2pkbmFoIiwiYm9qd29sYiIsImRhZWhrY2lkIiwiZWxvaHNzYSIsImRyYXRlciIsInRvZ2dhZiIsImFnZ2luIiwicmVnZ2luIiwiZXJvaHciLCJ5c3N1cCIsInRudWMiLCJoY3RpYiIsInRpaHMiLCJmcmVodG9tIiwicmVrY3VmIiwia2N1ZiIsImlhdG5laCIsInl4ZXMiLCJza2VzIiwibnJvcCIsIm9ucm9wIiwib2RlcCIsImxlaWZvZGVwIiwidGhjYXJrcmV2IiwiZHJvb21mbGV6IiwidHNpcm9ycmV0IiwiZGFoaWoiLCJ0c3VhY29sb2giLCJpemFub2VuIiwic3NpemFuIiwicmVsdGloIiwibHVjYWplIiwiZW1zYWdybyIsImJydXRzYW0iLCJlbGllZyIsImRyYWFsaWVnIiwicmVnZW5kbmF6IiwiZ29vdGVlbHBzIiwia2FrYW0iLCJsZWtlb2p0cmF3eiIsInJlZ2VuIiwicmVra2luIiwicmVra2lsZiIsImtqaWxyZXRoY2EiLCJsZWljZWJtaSIsImxlaWJlZCIsImxvZ25vbSIsImxvb2dub20iLCJuZXRqaWhjcyIsInRqaWhjcyIsInRub3J0cyIsIm5ldGVpdCIsImxlbWVpcCIsInRydWVicGppcCIsIm5lZmZlYiIsImt1ZW4iLCJyZXZkb2ciLCJlcmVsb2siLCJzdWhweXQiLCJzdWZlaXQiLCJzdWZ5dCIsInJla25hayIsImthYmV0dGVscyIsImVqdGVscyIsInJlb2giLCJzZW5uYWhsdWwiLCJwb2tsdWwiLCJldG9sayIsImthenRvb2xrIiwidHVrIls6Im8iew==").split("").reverse().join(""));
	var A = { 0: "o", 1: "i", 2: "z", 3: "e", 4: "a", 5: "s", 6: "g", 7: "t", 8: "b", 9: "g" };
	// elke letter mag herhaald zijn; een dubbele letter moet dan ook minstens dubbel zijn
	function rek(w) { return w.replace(/(.)\1*/g, function (r, c) { return r.length > 1 ? c + "{" + r.length + ",}" : c + "+"; }); }
	var overal = new RegExp(L.o.map(rek).join("|")), woord = new RegExp("^(?:" + L.w.map(rek).join("|") + ")(?:s|en|je|jes)?$"), mag = new RegExp(L.m.join("|"), "g");
	function letters(t, een) { return t.replace(/[0-9]/g, function (c) { return c === "1" && een ? "l" : A[c]; }); }
	function schoon(t) { return String(t == null ? "" : t).replace(/\s+/g, " ").trim(); }
	// "" = goed, anders de reden in gewone woorden
	function keur(t) {
		if (typeof t !== "string" || t !== schoon(t)) return "Zonder spaties vooraan of achteraan.";
		if (t.length < 3) return "Minstens 3 tekens.";
		if (t.length > 14) return "Hoogstens 14 tekens.";
		if (!/^[A-Za-z0-9 ]+$/.test(t)) return "Alleen letters, cijfers en spaties.";
		if (!/[A-Za-z].*[A-Za-z]/.test(t)) return "Gebruik minstens 2 letters.";
		if (t.replace(/[^0-9]/g, "").length > 4) return "Hoogstens 4 cijfers (geen telefoonnummer).";
		var nee = "Die naam mag niet. Kies een vriendelijke naam.";
		if (/1488|(^|[^0-9])88([^0-9]|$)|(^|[^0-9])69([^0-9]|$)/.test(t)) return nee;
		var laag = t.toLowerCase().replace(mag, " "), versies = [laag, letters(laag), letters(laag, true), laag.replace(/[0-9]/g, "")], i, j;
		for (i = 0; i < versies.length; i++) if (overal.test(versies[i].replace(/ /g, "")) ) return nee;
		// losse woorden: gescheiden door een spatie, een cijfer of een hoofdletter (StommeNaam), en losse letters na elkaar (l u l)
		var delen = [];
		[t, letters(t), letters(t, true), t.replace(/[0-9]/g, ""), t.replace(/[0-9]/g, " ")].forEach(function (v) {
			var met = v.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().replace(mag, " ");
			delen = delen.concat(v.toLowerCase().replace(mag, " ").split(" "), met.split(" "), [met.replace(/ /g, "")]);
			var los = met.match(/(?:^| )(?:[a-z] )+[a-z](?= |$)/g) || [];
			for (j = 0; j < los.length; j++) delen.push(los[j].replace(/ /g, ""));
		});
		for (i = 0; i < delen.length; i++) if (delen[i] && woord.test(delen[i])) return nee;
		return "";
	}
	window.ZAPTOR_NAMEN = { keur: keur, schoon: schoon };
})();