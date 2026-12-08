# TizenBrew Home

Ein schlichter Startbildschirm ohne Werbung für Samsung-TVs, als
[TizenBrew](https://github.com/reisxd/TizenBrew)-Modul. Ohne Root, ohne eigene Signatur.
Gebaut für einen UE49NU8079 (2018, Tizen 4.0), sollte aber auf jedem TV mit TizenBrew laufen.

- Im Stil von Apple tvOS: Bergfoto im Vollbild, Uhr oben rechts, eine Reihe großer Kacheln
- Startreihe: **MagentaTV, YouTube, Prime Video, Netflix** mit ihren Logos, dazu **Alle Apps**
- Die YouTube-Kachel öffnet **TizenTube** (YouTube ohne Werbung), falls in TizenBrew installiert
- Hintergrund wechselt mit der Jahreszeit: Winterbild von November bis März
- **Alle Apps**: alle installierten Apps und TizenBrew-Module, Einstellungen, Bildnachweis
- Navigation mit den Pfeiltasten, **OK** öffnet, **Zurück** führt aus „Alle Apps“ zum Startbildschirm
- **OK gedrückt halten** oder **Rot**: Optionen (hinzufügen, entfernen, verschieben, ausblenden)
- Einstellungen bleiben im TV gespeichert (localStorage von TizenBrew)

## Grenzen

- Die **Home-Taste** öffnet weiterhin Samsungs Startleiste. Ohne Root lässt sie sich auf Tizen 4 nicht umbelegen.
  Dieser Startbildschirm ist eine App, die beim Einschalten automatisch kommen kann (siehe unten).
- **HDMI-Eingänge** lassen sich noch nicht direkt wählen. Ob das ohne Root geht, ist ungetestet.
- Symbole kommen aus den App-Daten des TVs. Fehlen sie oder sind sie gesperrt, steht der App-Name auf der Kachel.

## Wie es funktioniert

| Teil | Datei | Aufgabe |
|---|---|---|
| Oberfläche | `app/index.html`, `app/app.js`, `app/style.css` | Läuft im Fenster von TizenBrew (Chromium 56) |
| Dienst | `service/service.js` | Läuft in TizenBrews Hintergrunddienst (Node.js 4), hört auf `127.0.0.1:8082`, listet und startet Apps über `tizen.application` |

TizenBrew-Module wie TizenTube startet die Oberfläche über TizenBrews eigenen WebSocket (`127.0.0.1:8081`),
genau wie TizenBrews Modulliste. Beide Dateien sind ES5, weil der TV nichts Neueres versteht.

## Vorschau am Computer

```sh
node dev/dev-server.js
```

Dann <http://127.0.0.1:8090> öffnen. Pfeiltasten, Enter, Enter halten oder `m` für Optionen, Esc für Zurück.
Der Vorschau-Server lädt den echten Dienst mit einem nachgebauten `tizen`-Objekt und Beispiel-Apps.

## Auf den TV bringen

TizenBrew lädt Module über jsDelivr aus einem **öffentlichen** GitHub-Repo oder npm-Paket.

1. Diesen Ordner als öffentliches GitHub-Repo hochladen, z. B. `DEIN-NAME/tizenbrew-home`.
2. Am TV TizenBrew öffnen → **Module Manager** → **Add GitHub Module** → `DEIN-NAME/tizenbrew-home` eingeben.
3. Das Modul **Home** in TizenBrew öffnen.
4. Für den Start beim Einschalten: in TizenBrew unter **Module Manager → Autolaunch Settings** das Modul
   **Home** wählen und am TV
   *Einstellungen → Allgemein → Smart-Funktionen → Letzte App automatisch starten* einschalten.

jsDelivr hält GitHub-Dateien bis zu 12 Stunden im Cache. Für Updates einen Git-Tag setzen und das Modul
als `DEIN-NAME/tizenbrew-home@v0.1.1` eintragen, oder den Cache unter <https://www.jsdelivr.com/tools/purge> leeren.

## Bild- und Logo-Nachweise

- Hintergrundfotos: „Isar zwischen Wallgau und Vorderriss“ (Sommer) und „Isar zwischen Vorderriß und Wallgau.
  Im Hintergrund Wetterstein mit Zugspitze“ (Winter), beide von **Miosta**,
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0), Wikimedia Commons:
  <https://commons.wikimedia.org/wiki/File:Isar_zwischen_Wallgau_und_Vorderriss.jpg>,
  <https://commons.wikimedia.org/wiki/File:Isar_zwichen_Vorderri%C3%9F_und_Wallgau._Im_Hintergrund_Wetterstein_mit_Zugspitze.jpg>.
  Für den Bildschirm auf 1920×1080 zugeschnitten und komprimiert.
- Logos von Netflix, YouTube und Telekom (für MagentaTV): [Simple Icons](https://simpleicons.org) 16.40.0, CC0.
  Die Marken gehören ihren Inhabern. Prime Video ist eine Schrift-Kachel, weil Simple Icons kein Logo dafür hat.
- Dieses Projekt ist mit keinem der Anbieter verbunden.

## Entfernen

Modul im Module Manager von TizenBrew löschen. Der Startbildschirm ändert nichts am TV selbst.
