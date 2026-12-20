// Países de entrega (checkout e moradas da conta). Código ISO → nome em PT.
export const COUNTRIES: [string, string][] = [
  ['PT', 'Portugal'], ['ES', 'Espanha'], ['FR', 'França'], ['DE', 'Alemanha'], ['IT', 'Itália'], ['NL', 'Países Baixos'],
  ['BE', 'Bélgica'], ['LU', 'Luxemburgo'], ['IE', 'Irlanda'], ['AT', 'Áustria'], ['DK', 'Dinamarca'], ['SE', 'Suécia'],
  ['FI', 'Finlândia'], ['PL', 'Polónia'], ['CZ', 'Chéquia'], ['GR', 'Grécia'], ['RO', 'Roménia'], ['HU', 'Hungria'],
  ['SK', 'Eslováquia'], ['SI', 'Eslovénia'], ['HR', 'Croácia'], ['BG', 'Bulgária'], ['EE', 'Estónia'], ['LV', 'Letónia'],
  ['LT', 'Lituânia'], ['CY', 'Chipre'], ['MT', 'Malta'], ['GB', 'Reino Unido'], ['CH', 'Suíça'], ['NO', 'Noruega'],
  ['US', 'Estados Unidos'], ['CA', 'Canadá'], ['BR', 'Brasil'], ['AO', 'Angola'], ['CV', 'Cabo Verde'], ['MZ', 'Moçambique'],
];

export const countryName = (code: string) => COUNTRIES.find(([c]) => c === code)?.[1] ?? code;
