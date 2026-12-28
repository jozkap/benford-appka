# benford-appka

Webová appka na analýzu dát podľa Benfordovho zákona. Zatiaľ je tu pripravený tím agentov pre Claude Code, kód appky ešte nie.

## Agenti

| Agent | Úloha |
|---|---|
| `architekt` | špecifikácia, technológie, plán úloh |
| `matematik` | vzorce a referenčné hodnoty, nezávislý prepočet výsledkov |
| `vyvojar` | implementácia, unit testy, opravy |
| `tester` | end-to-end testy v prehliadači |
| `reviewer` | správnosť, bezpečnosť, prístupnosť |
| `release` | čistá inštalácia, produkčný build, dokumentácia |

Celý postup spustí v Claude Code príkaz `/postav-appku` so zadaním.
