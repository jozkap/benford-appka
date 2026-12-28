---
name: postav-appku
description: Postaví webovú appku alebo väčšiu funkciu od zadania po hotové vydanie pomocou agentov architekt, matematik, vyvojar, tester, reviewer a release. Použi, keď používateľ zadá, akú appku alebo funkciu chce postaviť.
---

# Postav appku

Zadanie: $ARGUMENTS

Ak zadanie chýba, opýtaj sa, čo má appka robiť a pre koho. Potom riaď agentov ty, z hlavnej konverzácie. Agent nevidí túto konverzáciu, preto mu vždy odovzdaj zadanie, rozhodnutia používateľa a relevantné výstupy predošlých agentov.

1. **architekt** vytvorí `docs/SPEC.md` a `docs/PLAN.md`. Používateľovi ukáž krátke zhrnutie a opýtaj sa len na to, čo by výrazne zmenilo výsledok. Pri zvyšku použi odporúčané varianty.
2. **matematik** (režim A) napíše `docs/MATH.md`: vzorce, testy a referenčné hodnoty. Ak zmení požiadavky, architekt upraví plán. Kroky matematika vynechaj len pri appke bez výpočtov a štatistiky.
3. **vyvojar** implementuje plán po zmysluplných celkoch. Paralelne spúšťaj len úlohy, ktoré nemenia tie isté súbory.
4. **matematik** (režim B) nezávisle prepočíta výsledky a skontroluje texty, ktoré ich vysvetľujú. Pri NESPRÁVNE ide oprava vývojárovi a prepočet sa opakuje.
5. **tester** overí každý väčší celok a na záver celú appku. Pri ZLYHALO pošli chyby vývojárovi a testuj znova.
6. **reviewer** skontroluje celok. Pri VRÁTENÉ ide oprava vývojárovi, potom znova testerovi a reviewerovi. Ak sa oprava dotkla výpočtov, aj matematikovi.
7. **release** overí čistú inštaláciu, produkčný build a README. Pri NEPRIPRAVENÉ sa vráť na krok 3.

Pravidlá:
- Krok sa nepreskakuje a verdikt agenta sa neprikrášľuje.
- Ak tá istá chyba prežije tri kolá opráv, zastav sa a povedz používateľovi, čo sa skúsilo a aké sú možnosti.
- Nasadenie, push a platené služby až po výslovnom súhlase používateľa.
- Po každej fáze napíš používateľovi jednu až dve vety o stave.

Na záver zhrň: čo appka vie, ako ju spustiť, výsledky testov podľa AK a čo hotové alebo overené nie je.
