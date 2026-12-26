<p align="center"><img src="public/icon.svg" width="112" alt="NetDoku Icon"></p>

# NetDoku

Lokale Netzwerk-Dokumentation für Arch Linux (Electron). Alle Daten bleiben auf dem eigenen Rechner in einer JSON-Datei.

- **VLANs** mit Subnetz, Gateway und Farbe, dazu ein Raster aller Adressen
- **IP-Adressen**: das VLAN ergibt sich automatisch aus dem Subnetz
- **Geräte** mit Hostname, Bezeichnung, MAC, einer oder mehreren IPs und Diensten
- **Scan mit nmap**: der Knopf «Scannen» in der Geräteliste sucht Hostname, MAC und Dienste und schlägt sie zum Übernehmen vor
- **Netzwerk scannen**: pro VLAN alle erreichbaren Geräte suchen und ausgewählte samt Diensten hinzufügen
- **DHCP** pro VLAN mit Bereich; die nächste freie IP liegt immer ausserhalb
- **DHCP-Geräte**: nur das VLAN eintragen, die aktuelle IP findet der Scan über die MAC (ARP, nur im eigenen Netz) oder den Hostnamen (DNS)
- **Switches** mit frei wählbarer Anzahl Ports: Gerät oder Uplink, VLAN (untagged/tagged), Geschwindigkeit und PoE pro Port
- **LAN/WLAN** pro Gerät, bei WLAN auf Wunsch mit SSID
- **Mehrere Interfaces** pro Gerät, je mit Name, MAC, IPs (fest oder DHCP) und Verbindung: Switch-Port, direkt an ein Gerät, WLAN oder Internet
- **Firewall** mit ihren Anschlüssen und Adressen
- **Übersicht** zu jedem VLAN, jeder IP, jedem Gerät und jedem Switch mit allen Verknüpfungen
- **Uplink-Port** am Switch: zeigt Richtung Firewall/Internet
- **Netzplan**: zeichnet die Topologie aus Switch-Ports, Uplinks und WLAN-Angaben
- Eigene **Gerätetypen** (in den Einstellungen)
- Suche mit `Ctrl K`, Export und Import, hell/dunkel

## Installieren

Einmalig das Pacman-Repo [arch-repo](https://github.com/Memurame/arch-repo) ans Ende von `/etc/pacman.conf` eintragen (die Pakete sind nicht signiert):

```ini
[memurame]
SigLevel = Optional TrustAll
Server = https://github.com/Memurame/arch-repo/releases/download/repo
```

Dann installieren:

```sh
sudo pacman -Syu netdoku
```

NetDoku erscheint danach im App-Starter. Updates kommen mit `sudo pacman -Syu`.

Entfernen: `sudo pacman -R netdoku` (die Daten bleiben erhalten).

### Selbst bauen

```sh
cd packaging/arch
makepkg -si
```

## Daten

- Datei: `~/Dokumente/NetDoku/netdoku.json`, beim ersten Start wählbar und später unter *Einstellungen* änderbar
- Beim Start angeben: `netdoku --data ~/pfad/netz.json` (Datei oder Ordner, wird gemerkt; wirkt nur, wenn NetDoku noch nicht läuft)
- Tägliche Sicherung im Unterordner `backups/`
- Gemerkter Speicherort: `~/.config/netdoku/config.json`

## Entwicklung

```sh
npm install
npm run dev        # Oberfläche im Browser (Daten in localStorage)
npm run dev:app    # Electron gegen den Dev-Server (parallel zu npm run dev)
npm start          # bauen und in Electron starten
npm test
```

Änderungen kommen zuerst auf den Branch `dev`, `main` enthält den Stand des letzten Releases.

Neue Version: Nummer in `package.json`, `package-lock.json` und `packaging/arch/PKGBUILD` erhöhen, `dev` nach `main` mergen und ein GitHub-Release `vX.Y.Z` veröffentlichen. Der Workflow baut das Arch-Paket und hängt es an, das Pacman-Repo übernimmt es innerhalb eines Tages.

## Lizenz

[MIT](LICENSE)
