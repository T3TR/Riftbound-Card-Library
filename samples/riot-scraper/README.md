# Riot scraper samples

Real output from the `riftbound-card-data` scraper (Riot's public card gallery), used as test fixtures.

| File | What it is |
| --- | --- |
| `scraper-cards.json` | A cut-down `cards.json` exactly as the scraper writes it (`data/raw/riot-cards.json`): every Jinx printing, the Jinx Legend's three printings, the four Starter Legends, a Signature spell, a Rune and two Equip gear cards |
| `scraper-extras.json` | Fields recovered from Riot's raw rows that the scraper drops: Gear `effect` text and `mightBonus` (`data/raw/riot-extras.json`) |
| `raw-gallery-row-boots-of-swiftness.json` | One raw row from Riot's gallery feed, before the scraper normalizes it |
| `mapped-cards.json`, `mapped-sets.json` | The same cards and the sets after `server/src/sources/riot-scraper.js` maps them to the app's internal card shape |
