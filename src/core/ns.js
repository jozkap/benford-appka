// Zakladá globálny objekt BF. Načítava sa prvý v stránke, vo Workeri aj v Node.
// Ostatné súbory jadra siahajú na BF.* iných súborov až vo vnútri funkcií, nie pri načítaní.
(function () {
  'use strict';
  const BF = globalThis.BF || (globalThis.BF = {});

  // Očakávaná chyba; code je zo zoznamu „error“ v docs/SPEC.md, časť 5.
  BF.Err = class Err extends Error {
    constructor(code, params = {}) {
      super(code);
      this.name = 'BF.Err';
      this.code = code;
      this.params = params;
    }
  };
})();
